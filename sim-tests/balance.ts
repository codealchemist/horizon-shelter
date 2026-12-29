/**
 * Plays whole games with bots and reports collapses per wave, to compare balance between rule changes.
 *   npm run balance                                   1–4 players, 3 games each, 12 waves
 *   npm run balance -- --players 1,3 --runs 5 --waves 18
 *   npm run balance -- --players 1 --waves 30         long enough for the autopilot to climb the mountains and win
 *   npm run balance -- --trace --players 1           one game, wave-by-wave details (pre-strike city, strike report)
 * Co-op games use the real bot allies (runBots), plus the player's take-cover order (playerCover), which allies never give.
 * Solo has no bot in the game, so one bot does every task every 9 s:
 * it never pauses, so it plays solo better than a person would. Disasters and flights are random: compare several runs.
 */
import './setup.ts';
const st = await import('../src/state.ts');
const sim = await import('../src/sim.ts');
const bots = await import('../src/bots.ts');
const { coverageAt } = await import('../src/domes.ts');
const { COOP } = await import('../src/config.ts');

const arg = (name: string, def: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
};
const trace = process.argv.includes('--trace');
const players = arg('players', trace ? '1' : '1,2,3,4').split(',').map(Number);
const runs = Number(arg('runs', trace ? '1' : '3'));
const waves = Number(arg('waves', '12'));

/** Advance one second of game time with bots (or the solo autopilot) playing. */
function playSecond(s: any, solo: { t: number }) {
  for (let i = 0; i < 2; i++) {
    if (s.playersCount === 1) {
      solo.t += 0.5;
      if (solo.t >= COOP.botActionIntervalSec) { solo.t -= COOP.botActionIntervalSec; bots.decide(s, 0); }
    } else { bots.playerCover(s); bots.runBots(s, 0.5); } // the person's part: the cover order
    sim.advanceClock(s, 0.5, true);
  }
}

const r0 = Math.round;
const count = (s: any, type: string) => s.buildings.filter((b: any) => b.type === type).length;

for (const p of players) {
  console.log(`== ${p === 1 ? 'solo (autopilot)' : `${p} players (${p - 1} bots)`}`);
  for (let run = 1; run <= runs; run++) {
    const s = st.createState(p, true);
    const solo = { t: 0 };
    const perWave: number[] = [];
    let lastWave = 1, lastC = 0, pre = '', stab0 = 100;
    while (s.wave.number <= waves) {
      playSecond(s, solo);
      if (trace && s.wave.phase === 'alert' && !pre) {
        const others = s.buildings.filter((b: any) => b.type !== 'main_shelter');
        const domed = others.filter((b: any) => { const pl = st.plotOf(b); return coverageAt(s, pl.x, pl.y, 1) > 0; }).length;
        pre = `pop ${s.people.length} idle ${st.idleWorkers(s)} | ${others.length} buildings, ${domed} domed, ${count(s, 'sewer')} sewers | mat ${r0(s.resources.materials)} | techs [${s.unlockedTechs.join(' ')}] | warning ${sim.warningLevel(s)}`;
      }
      if (s.wave.number !== lastWave) {
        perWave.push(s.metrics.collapses - lastC);
        if (trace) {
          const r = s.reports[s.reports.length - 1];
          console.log(`wave ${lastWave} ${r?.events.join('+') ?? '-'}\n  before: ${pre}\n  strike: damage ${r0(r?.structures.hpDealt ?? 0)}/${r0(r?.structures.hpRaw ?? 0)}, destroyed ${r?.structures.destroyed.length ?? 0}, stability lost ${r0(r?.resources.stabilityLost ?? 0)}, injured ${r?.people.injured ?? 0}, killed ${r?.people.killed ?? 0} | stability ${r0(stab0)} → ${r0(s.resources.stability)}, collapses ${s.metrics.collapses - lastC}`);
        }
        lastC = s.metrics.collapses; lastWave = s.wave.number; pre = ''; stab0 = s.resources.stability;
      }
    }
    if (!trace) {
      console.log(`run ${run}: collapses per wave [${perWave.join(' ')}] total ${s.metrics.collapses}`
        + ` | wave ${waves} end: pop ${s.people.length}, buildings ${s.buildings.length}, defenses ${count(s, 'defense')}, stability ${r0(s.resources.stability)}, materials ${r0(s.resources.materials)}, techs ${s.unlockedTechs.length}, deaths ${s.metrics.deaths}, won ${s.victory ? `in wave ${s.victory.wave}` : 'no'}`);
    }
  }
}
