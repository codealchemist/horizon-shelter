/**
 * One command for "is everything still OK?": typecheck, sim tests, production build.
 * Prints one line per step and, on failure, only the lines that matter. Exit code 1 if anything failed.
 *   npm run check
 * The sim tests run random games: if only the tests fail, run `npm test` once more before digging in.
 */
import { spawnSync } from 'node:child_process';

const steps: [string, string, string[], (out: string) => string[]][] = [
  ['types', 'npx', ['tsc', '--noEmit'], (o) => o.split('\n').filter((l) => /error TS/.test(l))],
  ['tests', 'npx', ['tsx', 'sim-tests/run.ts'], (o) => o.split('\n').filter((l) => /^FAIL|Error|passed, \d+ failed/.test(l))],
  ['build', 'npx', ['vite', 'build', '--logLevel', 'error'], (o) => o.split('\n').filter((l) => l.trim()).slice(-15)],
];

let failed = false;
for (const [name, cmd, args, pick] of steps) {
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = `${r.stdout ?? ''}\n${r.stderr ?? ''}`;
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  if (r.status === 0) {
    const summary = name === 'tests' ? out.match(/\d+ passed, \d+ failed/)?.[0] ?? '' : '';
    console.log(`ok    ${name} (${secs}s)${summary ? ` ${summary}` : ''}`);
  } else {
    failed = true;
    console.log(`FAIL  ${name} (${secs}s)`);
    const lines = pick(out);
    console.log((lines.length ? lines : out.trim().split('\n').slice(-20)).map((l) => `      ${l}`).join('\n'));
  }
}
console.log(failed ? 'Some checks failed.' : 'All OK.');
process.exit(failed ? 1 : 0);
