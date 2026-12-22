/** Runs the Python script inside the Copilot assignment workflow against an in-memory GitHub (no network, no waiting). */
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { ok } from './setup.ts';

const workflow = readFileSync(new URL('../.github/workflows/assign-copilot-on-label.yml', import.meta.url), 'utf8');
const script = workflow.split(/^ {8}run: \|\n/m)[1].replace(/^ {10}/gm, '');

// Stands in for GitHub: `during` is merged into the issue at the first wait, as if someone edited it meanwhile.
const fakeGitHub = `
import io, json, os, sys, time, urllib.request
from urllib.parse import parse_qs, unquote, urlsplit

case = json.loads(os.environ['CASE'])
issue = {'state': 'open', 'assignees': [], 'labels': ['agent:copilot', 'status:ready'],
         'updated_at': '2026-01-02T00:00:00Z', **case.get('issue', {})}
waits = []

def sleep(seconds):
    waits.append(seconds)
    if len(waits) == 1:
        issue.update(case.get('during', {}))

def view():
    return {**issue, 'labels': [{'name': n} for n in issue['labels']],
            'assignees': [{'login': n} for n in issue['assignees']]}

def urlopen(request, timeout):
    url = urlsplit(request.full_url)
    path = url.path.removeprefix('/repos/o/r/issues/7')
    data = json.loads(request.data) if request.data else None
    result = None
    if request.method == 'GET' and path == '':
        result = view()
    elif request.method == 'GET' and path == '/comments':
        since = parse_qs(url.query)['since'][0]
        result = [{**c, 'user': {'login': c['user']}} for c in case.get('comments', [])
                  if waits and c['updated_at'] >= since]
    elif path == '/assignees':
        assert data == {'assignees': ['copilot-swe-agent[bot]']}
        if request.method not in case.get('ignore', []):
            issue['assignees'] = [n for n in issue['assignees'] if n != 'Copilot']
            if request.method == 'POST':
                issue['assignees'].append('Copilot')
        result = view()
    elif request.method == 'POST' and path == '/labels':
        issue['labels'] += [n for n in data['labels'] if n not in issue['labels']]
    elif request.method == 'DELETE' and path.startswith('/labels/'):
        issue['labels'].remove(unquote(path.removeprefix('/labels/')))
    else:
        raise AssertionError(f'Unexpected request: {request.method} {path}')
    return io.BytesIO(json.dumps(result).encode())

time.sleep = sleep
urllib.request.urlopen = urlopen
error = None
try:
    exec(sys.stdin.read(), {'__name__': '__main__'})
except SystemExit as stop:
    error = stop.code or None
print('\\n' + json.dumps({'error': error, 'labels': issue['labels'], 'assignees': issue['assignees']}))
`;

interface Comment { user: string; body: string; created_at: string; updated_at: string }
interface Case {
  issue?: { state?: string; labels?: string[]; assignees?: string[] };
  during?: { labels?: string[]; assignees?: string[] };
  comments?: Comment[];
  /** Assignee requests GitHub accepts but does nothing with. */
  ignore?: ('POST' | 'DELETE')[];
}

function check(name: string, scenario: Case, error: RegExp | null, status: string[], assignees: string[]) {
  const r = spawnSync('python3', ['-c', fakeGitHub], {
    input: script, encoding: 'utf8', timeout: 20_000,
    env: {
      ...process.env, CASE: JSON.stringify(scenario), TOKEN: 'test', NUMBER: '7',
      GITHUB_API_URL: 'https://github.invalid', GITHUB_REPOSITORY: 'o/r',
    },
  });
  if (r.status !== 0) {
    console.log(r.stderr || r.error);
    ok(name, false);
    return;
  }
  const end = JSON.parse(r.stdout.trim().split('\n').at(-1)!);
  const good = (error ? error.test(end.error ?? '') : end.error === null)
    && JSON.stringify(end.labels.filter((l: string) => l.startsWith('status:'))) === JSON.stringify(status)
    && JSON.stringify(end.assignees) === JSON.stringify(assignees);
  if (!good) console.log(end);
  ok(name, good);
}

const READY = ['status:ready'], STARTED = ['status:in-progress'];
const failure: Comment = {
  user: 'Copilot', body: 'Copilot was unable to start: no credits.',
  created_at: '2026-01-02T00:00:05Z', updated_at: '2026-01-02T00:00:05Z',
};

if (spawnSync('python3', ['--version']).error) {
  console.log('Skipped: python3 is not installed.');
} else {
  check('assigns Copilot and moves the issue to in progress', {}, null, STARTED, ['Copilot']);
  check('an interrupted run finishes the label change', { issue: { assignees: ['Copilot'] } }, null, STARTED, ['Copilot']);
  check('an issue that is not ready is left alone', { issue: { labels: ['agent:copilot'] } }, null, [], []);
  check('an ignored assignment fails', { ignore: ['POST'] }, /did not assign/, READY, []);
  check('a startup error unassigns only Copilot', { issue: { assignees: ['ana'] }, comments: [failure] }, /no credits/, READY, ['ana']);
  check('an ignored unassignment asks for a manual one', { comments: [failure], ignore: ['DELETE'] }, /Unassign Copilot/, READY, ['Copilot']);
  check('someone else quoting the error does not stop the run', { comments: [{ ...failure, user: 'ana' }] }, null, STARTED, ['Copilot']);
  check('an old startup error edited during the wait is ignored',
    { comments: [{ ...failure, created_at: '2026-01-01T00:00:00Z' }] }, null, STARTED, ['Copilot']);
  check('Copilot unassigned during the wait leaves the issue ready', { during: { assignees: [] } }, /was unassigned/, READY, []);
  check('ready removed during the wait is respected', { during: { labels: ['agent:copilot'] } }, null, [], ['Copilot']);
}
