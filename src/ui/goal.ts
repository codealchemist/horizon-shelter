// The climb to the win: progress (HUD chip, Build tab card, mountain ground line) and the victory screen.
import { MOUNTAIN } from '../config';
import { t } from '../i18n';
import { goalProgress, regionName } from '../sim';
import { clock, GameState } from '../state';
import { fmt } from './helpers';

const fill = (key: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((text, [k, v]) => text.replace(`{${k}}`, String(v)), t(key));

/** HUD chip: the step the player is on. Hidden until the wave goal is reached or mountain land is claimed. */
export function goalChip(s: GameState): string {
  const g = goalProgress(s);
  const open = g.survived >= MOUNTAIN.waves;
  if (!s.victory && !open && !g.region) return '';
  const text = s.victory ? t('goal.chipWon')
    : !open ? fill('goal.chipWaves', { n: g.survived, of: MOUNTAIN.waves })
    : !g.region ? t('goal.chipClimb')
    : `<b>${fmt(g.held)}</b> / ${fmt(g.need)}`;
  return `<button class="hblock ${!s.victory && open && g.damaged ? 'warn' : ''}" data-act="goal" title="${t('goal.title')}">${s.victory ? '🏆' : '⛰'} ${text}</button>`;
}

/** Build tab card: the three steps to win, and what is holding up the last one. */
export function goalCard(s: GameState): string {
  if (s.victory) return `<section class="goal"><button class="big" data-act="goal">🏆 ${t('goal.report')}</button></section>`;
  const g = goalProgress(s);
  const open = g.survived >= MOUNTAIN.waves;
  const step = (done: boolean, text: string, value = '') =>
    `<div class="goal-step ${done ? 'good' : ''}"><span>${done ? '✓' : '○'} ${text}</span>${value ? `<b>${value}</b>` : ''}</div>`;
  const stall = !g.region ? fill('goal.where', { n: -MOUNTAIN.topRow })
    : !g.buildings ? t('goal.noBuildings')
    : open && g.damaged ? fill(g.damaged === 1 ? 'goal.damaged1' : 'goal.damaged', { n: g.damaged })
    : '';
  return `<section class="goal">
    <b>⛰ ${t('goal.title')}</b>
    ${step(open, fill('goal.waves', { n: MOUNTAIN.waves }), `${g.survived}/${MOUNTAIN.waves}`)}
    ${step(!!g.region, t('goal.claim'), g.region ? regionName(g.region) : '')}
    ${step(false, t('goal.hold'), `${fmt(g.held)} / ${fmt(g.need)}`)}
    <div class="sbar thin"><div style="width:${Math.min(100, (g.held / g.need) * 100).toFixed(1)}%;background:var(--accent)"></div></div>
    ${stall ? `<div class="small ${g.region ? 'warn' : 'muted'}">${stall}</div>` : ''}
  </section>`;
}

/** What building in the mountain area costs, from config. */
export const mountainRule = () => {
  const more = (x: number) => Math.round((x - 1) * 100);
  return fill('mtn.rule', { c: more(MOUNTAIN.costMult), w: more(MOUNTAIN.wearMult), h: more(1 / MOUNTAIN.hazardGap) });
};

/** The win: first the scene (a placeholder until the rendered video exists), then the final report. */
export function victoryHtml(s: GameState, tab: string): string {
  const v = s.victory;
  if (!v) return '';
  const region = s.regions.find((r) => r.id === v.region);
  const title = region ? regionName(region) : t('mtn.area');
  if (tab !== 'report') {
    return `<div class="card victory">
      <div class="victory-scene"><span class="victory-peak">⛰</span><span class="victory-robot">🤖</span></div>
      <h1>${t('goal.won')}</h1>
      <p>${fill('goal.scene', { r: title })}</p>
      <button class="big resume" data-act="mtab:report">${t('goal.report')}</button>
    </div>`;
  }
  const kpi = (icon: string, value: string | number, label: string) =>
    `<div class="kpi"><span class="kpi-icon">${icon}</span><b>${value}</b><span>${label}</span></div>`;
  return `<div class="card report dash">
    <header class="dash-head"><div class="dash-title"><span class="eyebrow">${t('goal.report')} · ${t('wave')} ${v.wave} · ${t('day')} ${clock(v).day}</span><h2 class="good">🏆 ${title}</h2></div></header>
    <div class="kpis victory-kpis">
      ${kpi('🤖', v.robots, t('population'))}
      ${kpi('🏗', v.buildings, t('report.buildings'))}
      ${kpi('🗺', v.regions, t('goal.regions'))}
      ${kpi('🔬', v.techs, t('report.techs'))}
      ${kpi('◎', v.score === null ? '—' : `${v.score}<small>/100</small>`, t('goal.score'))}
      ${kpi('🏚', v.collapses, t('collapses'))}
      ${kpi('✝', v.deaths, t('goal.lost'))}
    </div>
    <p class="muted">${t('goal.keepPlaying')}</p>
    <footer class="dash-foot"><button class="big resume" data-act="close">▶ ${t('report.continue')}</button></footer>
  </div>`;
}
