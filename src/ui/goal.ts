// The climb to the win: progress (Goals summary and details, mountain ground line) and the victory screen.
import { MOUNTAIN } from '../config';
import { t } from '../i18n';
import { goalProgress, regionName } from '../sim';
import { clock, GameState } from '../state';
import { esc, fmt } from './helpers';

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
  if (s.victory) return ring(1, '✓', ' won', t('goal.chipWon'));
  if (g.survived < MOUNTAIN.waves) return waveRing(s, g.survived);
  return holdRing(g);
}

export function goalCard(s: GameState, g = goalProgress(s), picked: number | null = null) {
  const open = g.survived >= MOUNTAIN.waves;
  const selected = picked ?? (!open ? 0 : !g.region ? 1 : 2);
  const regionLabel = g.region ? regionName(g.region) : '—';
  const region = esc(regionLabel);
  const claimLabel = t(g.region ? 'goal.claimDone' : 'goal.claimPending');
  const claim = g.region
    ? ring(1, '✓', ' won', claimLabel)
    : ring(0, '', ' muted', claimLabel);
  const descriptions = [fill('goal.waves', { n: MOUNTAIN.waves }), t('goal.claim'), t('goal.hold')];
  const waves = `${g.survived}/${MOUNTAIN.waves}`;
  const time = `${fmt(g.held)} / ${fmt(g.need)}`;
  const labels = [descriptions[0] + ' ' + waves, claimLabel + ' ' + regionLabel, descriptions[2] + ' ' + time];
  const tabs = [
    `${waveRing(s, g.survived)}<b>${waves}</b>`,
    `${claim}<b title="${region}" aria-label="${region}">${region}</b>`,
    `${holdRing(g)}<b>${time}</b>`,
  ];
  let hint = '';
  if (selected === 1 && !g.region) hint = fill('goal.where', { n: -MOUNTAIN.topRow });
  if (selected === 2 && g.region) {
    if (!g.buildings) hint = t('goal.noBuildings');
    else if (open && g.damaged) hint = fill(g.damaged === 1 ? 'goal.damaged1' : 'goal.damaged', { n: g.damaged });
  }
  const panel = s.victory ? `<button data-act="goal">🏆 ${t('goal.report')}</button>`
    : descriptions[selected] + (hint ? `<div class="small ${g.region ? 'warn' : 'muted'}">${hint}</div>` : '');
  return { selected, tabs, labels, panel };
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
