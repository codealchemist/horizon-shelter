import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ok } from './setup.ts';
// @ts-ignore: a plain script without types
import { checkRelease, releaseProblems } from '../.github/workflows/release-guard.mjs';

// The check for release pull requests (.github/workflows/release-guard.*): what passes and what it stops.
const OLD = '# Changelog\n\nThe newest first.\n\n## v1.1.0 (2026-01-02)\n\n### Fixes\n\n- Old fix\n\n## v1.0.0 (2026-01-01)\n\n- First\n';
const ENTRY = '## v1.2.0 (2026-01-03)\n\nAbout it.\n\n### Fixes\n\n- New fix\n\n';
const NEW = OLD.replace('## v1.1.0', `${ENTRY}## v1.1.0`);

const pkg = (version: string, more = {}) => JSON.stringify({ name: 'game', version, ...more });
const lock = (version: string, more = {}) => JSON.stringify({ version, packages: { '': { version }, ...more } });
const side = (version: string, changelog: string | null) => {
  const texts = { 'package.json': pkg(version), 'package-lock.json': lock(version), ...(changelog === null ? {} : { 'CHANGELOG.md': changelog }) };
  return Object.fromEntries(Object.entries(texts).map(([path, text]) => [path, { mode: '100644', text }]));
};
function problems(changelog: string, { old = OLD as string | null, files = {}, changed = [] as string[], title = 'Release v1.2.0' } = {}): string[] {
  const after = side('1.2.0', changelog);
  for (const [path, text] of Object.entries(files)) after[path] = { mode: '100644', text: text as string };
  return releaseProblems({ changed: ['CHANGELOG.md', 'package.json', 'package-lock.json', ...changed], before: side('1.1.0', old), after, title });
}
const passes = (name: string, found: string[]) => ok(`release check passes ${name} (${found.join(' ') || 'no problems'})`, !found.length);
const stops = (name: string, found: string[], why: RegExp) => ok(`release check stops ${name} (${found.join(' ') || 'no problems'})`, found.some((p) => why.test(p)));

passes('a new entry above the older ones', problems(NEW));
passes('the first changelog', problems(`# Changelog\n\nThe newest first.\n\n${ENTRY}`, { old: null }));
passes('the first entry of a changelog with only an introduction', problems(`# Changelog\n\n${ENTRY}`, { old: '# Changelog\n' }));
passes('Windows line ends', problems(NEW.replace(/\n/g, '\r\n')));

const outside = /changes outside the new entry/;
stops('text added under an older release', problems(NEW.replace('- Old fix\n', '- Old fix\n- Slipped in\n')), outside);
stops('text added at the end', problems(`${NEW}- Slipped in\n`), outside);
stops('text added right below an older heading', problems(NEW.replace('(2026-01-02)\n', '(2026-01-02)\nSlipped in\n')), outside);
stops('a repeated line in an older release', problems(NEW.replace('- Old fix\n', '- Old fix\n- Old fix\n')), outside);
stops('text added to the introduction', problems(NEW.replace('first.\n', 'first.\nSlipped in\n')), outside);
stops('an entry that splits the introduction', problems(OLD.replace('The newest', `${ENTRY}The newest`)), outside);
stops('a changed older line', problems(NEW.replace('Old fix', 'Other fix')), /loses or changes an earlier line: - Old fix/);
stops('a removed older line', problems(NEW.replace('- First\n', '')), /loses or changes an earlier line: - First/);
stops('an entry below an older one', problems(OLD.replace('## v1.0.0', `${ENTRY}## v1.0.0`)), /not the first one/);
stops('a second new entry', problems(NEW.replace('## v1.0.0', '## v1.0.5\n\n- Extra\n\n## v1.0.0')), /must get one new entry/);
stops('a missing entry', problems(OLD), /must get one new entry/);

stops('another changed file', problems(NEW, { changed: ['.github/workflows/release-guard.yml'] }), /It changes \.github\/workflows\/release-guard\.yml/);
stops('a new script in package.json', problems(NEW, { files: { 'package.json': pkg('1.2.0', { scripts: { postinstall: 'x' } }) } }), /package\.json changes more/);
stops('a changed dependency', problems(NEW, { files: { 'package-lock.json': lock('1.2.0', { 'node_modules/x': {} }) } }), /package-lock\.json changes more/);
stops('a title with another version', problems(NEW, { title: 'Release v1.3.0' }), /title/);

// The same through Git, as the workflow runs it.
const repo = mkdtempSync(join(tmpdir(), 'release-guard-'));
try {
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=Ana', '-c', 'user.email=ana@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, encoding: 'utf8' });
  const commit = (files: ReturnType<typeof side>) => {
    for (const [path, { text }] of Object.entries(files)) writeFileSync(join(repo, path), text);
    git('add', '.');
    git('commit', '-qm', 'x');
    return git('rev-parse', 'HEAD').trim();
  };
  git('init', '-q');
  const base = commit(side('1.1.0', OLD));
  const good = commit(side('1.2.0', NEW));
  const bad = commit(side('1.2.0', NEW.replace('- First\n', '- First\n- Slipped in\n')));
  const check = (head: string): Promise<string[]> => checkRelease({ git: async (...args: string[]) => git(...args), base, head, title: 'Release v1.2.0' });
  passes('a release commit', await check(good));
  stops('a release commit that adds to an older entry', await check(bad), outside);
} finally {
  rmSync(repo, { recursive: true, force: true });
}

// The workflow must be the trusted one, and must not run anything of the pull request.
const workflow = readFileSync(new URL('../.github/workflows/release-guard.yml', import.meta.url), 'utf8').replace(/^\s*#.*\n/gm, '');
ok('the release check runs the workflow of the default branch', /^  pull_request_target:/m.test(workflow) && !/^  pull_request:/m.test(workflow));
ok('the release check takes its script from the commit of the workflow', workflow.includes('git show "$GITHUB_WORKFLOW_SHA:.github/workflows/release-guard.mjs"'));
ok('the release check only reads, without a checkout or secrets', !/: write|write-all|uses:|secrets\./.test(workflow));
