// The climb to the win: progress (Goals summary and details, mountain ground line) and the victory screen.
import { MOUNTAIN } from '../config';
import { t } from '../i18n';
import { goalProgress, regionName } from '../sim';
import { clock, GameState } from '../state';
import { esc, fmt } from './helpers';

const fill = (key: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((text, [k, v]) => text.replace(`{${k}}`, String(v)), t(key));

function ring(progress: number, label: string, tone = '', accessible = label) {
  const percent = Math.round(Math.min(100, progress * 100));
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
  const fraction = g.held / g.need;
  return ring(fraction, Math.round(100 * fraction) + '%', tone, t('goal.hold'));
}

export function goalSummary(s: GameState, g = goalProgress(s)): string {
  if (s.victory) return ring(1, '✓', ' won', t('goal.chipWon')) + t('goal.chipWon');
  return g.survived < MOUNTAIN.waves
    ? `${waveRing(s, g.survived)}<b>${g.survived}/${MOUNTAIN.waves}</b>`
    : `${holdRing(g)}<b>${fmt(g.held)} / ${fmt(g.need)}</b>`;
}

export function goalCard(s: GameState, g = goalProgress(s)): string {
  const region = g.region ? esc(regionName(g.region)) : t('goal.pending');
  const claim = g.region ? ring(1, '✓', ' won', t('goal.claimDone')) : ring(0, '', ' muted', t('goal.claimPending'));
  const hint = !g.region ? fill('goal.where', { n: -MOUNTAIN.topRow })
    : !g.buildings ? t('goal.noBuildings')
    : g.survived >= MOUNTAIN.waves && g.damaged ? fill(g.damaged === 1 ? 'goal.damaged1' : 'goal.damaged', { n: g.damaged }) : '';
  return `<div class="goal-row">${waveRing(s, g.survived)}<span>${fill('goal.waves', { n: MOUNTAIN.waves })}<b>${g.survived}/${MOUNTAIN.waves}</b></span></div>
    <div class="goal-row">${claim}<span>${t('goal.claim')}<b title="${region}" aria-label="${region}">${region}</b></span></div>
    <div class="goal-row" title="${t('goal.hold')}">${holdRing(g)}<span>${t('goal.holdShort')}<b>${fmt(g.held)} / ${fmt(g.need)}</b></span></div>
    ${s.victory ? `<button data-act="goal">🏆 ${t('goal.report')}</button>` : hint ? `<div class="small ${g.region ? 'warn' : 'muted'}">${hint}</div>` : ''}`;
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
