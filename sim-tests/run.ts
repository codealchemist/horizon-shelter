/**
 * Runs every rule check in sim-tests/*.test.ts and exits non-zero if any fails.
 *   npm test                 all files
 *   npm test -- collapse     only files whose name contains "collapse"
 * Some checks run many random games, so a rare FAIL can be noise: run again before digging in.
 */
import { readdirSync } from 'node:fs';
import { results } from './setup.ts';

const filter = process.argv[2] ?? '';
const files = readdirSync(new URL('.', import.meta.url)).filter((f) => f.endsWith('.test.ts') && f.includes(filter)).sort();
for (const f of files) {
  console.log(`\n== ${f}`);
  await import(`./${f}`);
}
console.log(`\n${results.pass} passed, ${results.fail} failed`);
process.exit(results.fail ? 1 : 0);
