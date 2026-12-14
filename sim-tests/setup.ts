/**
 * Headless setup for running the game simulation in Node (no browser, no rendering).
 * The game reads localStorage and document on load, so both are stubbed before any game module is imported.
 * Test files import this first, then load game modules with dynamic `await import(...)` so the stubs are in place.
 */
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).document = { documentElement: {} };

export const results = { pass: 0, fail: 0 };

/** Record one check. Prints PASS/FAIL with the measured values in the name. */
export function ok(name: string, cond: boolean) {
  if (cond) results.pass++; else results.fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`);
}
