// The climb to the win: progress (Goals summary and details, mountain ground line) and the victory screen.
import { MOUNTAIN } from '../config';
import { t } from '../i18n';
import { goalProgress, regionName } from '../sim';
import { clock, GameState } from '../state';
import { fmt } from './helpers';

const fill = (key: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((text, [k, v]) => text.replace(`{${k}}`, String(v)), t(key));

function ring(progress: number, label: string, tone = '', accessible = label) {
  const percent = Math.min(100, progress * 100);
  return `<span class="ring${tone}" style="--fill:${percent}%" role="img" aria-label="${accessible}">${label}</span>`;
}

function waveRing(s: GameState, survived: number) {
  const { elapsedSec, durationSec } = s.wave;
  const progress = Math.min(1, (survived + elapsedSec / durationSec) / MOUNTAIN.waves);
  const label = `${Math.round(progress * 100)}%`;
  return ring(progress, label, '', `${label} · ${survived}/${MOUNTAIN.waves}`);
}

function holdRing(g: ReturnType<typeof goalProgress>) {
  const tone = g.survived < MOUNTAIN.waves ? ' muted' : g.damaged ? ' warn' : '';
  return ring(g.held / g.need, fmt(g.held), tone);
}

export function goalSummary(s: GameState, g = goalProgress(s)): string {
  if (s.victory) return `🏆 ${t('goal.chipWon')}`;
  if (g.survived < MOUNTAIN.waves) return waveRing(s, g.survived);
  return holdRing(g);
}

export function goalCard(s: GameState, g = goalProgress(s)): string {
  if (s.victory) return `<section class="goal"><button class="big" data-act="goal">🏆 ${t('goal.report')}</button></section>`;
  const open = g.survived >= MOUNTAIN.waves;
  const stall = !g.region ? fill('goal.where', { n: -MOUNTAIN.topRow })
    : !g.buildings ? t('goal.noBuildings')
    : open && g.damaged ? fill(g.damaged === 1 ? 'goal.damaged1' : 'goal.damaged', { n: g.damaged })
    : '';
  return `<section class="goal">
    <div class="goal-step">${waveRing(s, g.survived)} ${fill('goal.waves', { n: MOUNTAIN.waves })}</div>
    <div class="goal-step"><span class="claim" role="checkbox" aria-label="${t('goal.claim')}" aria-readonly="true" aria-checked="${!!g.region}">${g.region ? '✓' : '□'}</span> ${t('goal.claim')}</div>
    <div class="goal-step">${holdRing(g)}<span>${t('goal.hold')} <b>${fmt(g.held)} / ${fmt(g.need)}</b></span></div>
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
      <div class="victory-scene"><div class="victory-peak"></div><span class="victory-robot">🤖</span></div>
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
