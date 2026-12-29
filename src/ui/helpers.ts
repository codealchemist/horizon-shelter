import { CLOCK, DEFENSE } from '../config';
import { t } from '../i18n';
import { flat, GameState, isBuilt, lowBattery, Person, Report, rescuing } from '../state';
import { Theme } from '../theme';

/** What an info panel needs from the UI: the state, the open tab and filter, and the theme colours. */
export type InfoCtx = { s: GameState; tab: string; filter: string; theme: Theme };

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const fmt = (sec: number) => {
  const v = Math.max(0, Math.round(sec));
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
};
export const r0 = (n: number) => Math.round(n);
/** Game seconds as hours, e.g. "3.5 h". */
export const hrs = (sec: number) => `${Math.max(0, sec / CLOCK.hourSec).toFixed(sec / CLOCK.hourSec < 10 ? 1 : 0)} ${t('h')}`;
/** How overlapping defense domes add up, and their limits. */
export const domeRule = () => {
  const pct = (n: number) => String(Math.round(n * 100));
  return t('dome.rule').replace('{each}', pct(DEFENSE.reductionPerDefense)).replace('{cap}', pct(DEFENSE.reductionCap))
    .replace('{n}', String(DEFENSE.stackedDomes)).replace('{top}', pct(DEFENSE.stackedReductionCap));
};
const compactBar = (label: string, pct: number, cls: string) => {
  const text = `${label} ${pct}%`;
  return `<span class="ebar ${cls}" role="img" title="${text}" aria-label="${text}"><i style="width:${pct}%"></i></span>`;
};
export const damagePercent = (p: Person) => Math.min(p.injured ? 100 : 99, Math.ceil(p.damage * 100));
export const compactDamageBar = (pct: number) => compactBar(t('ps.damage'), pct, 'bad');
/** Small battery bar (green → amber → red). */
export const energyBar = (p: Person) => {
  const e = p.battery;
  const cls = flat(p) || lowBattery(p) ? 'bad' : e < 0.5 ? 'warn' : 'good';
  return compactBar(t('energyLvl'), Math.round(e * 100), cls);
};
/** Attributes that announce a button's keyboard shortcut, and the key cap that shows it (hidden on touch screens). */
export const keyAttrs = (key?: string) => (key ? ` aria-keyshortcuts="${key}" title="${t('shortcut').replace('{key}', key)}"` : '');
export const keyCap = (key?: string) => (key ? ` <kbd aria-hidden="true">${key}</kbd>` : '');

// ── Shared modal building blocks ────────────────────────────────────────────

export type Part = { label: string; value: number; color: string };
/** One stacked bar for a composition, with a legend that always lists every part (zeros dimmed). */
export const stackBar = (parts: Part[]) => {
  const sum = parts.reduce((a, p) => a + p.value, 0);
  return `<div class="sbar">${sum ? parts.filter((p) => p.value > 0).map((p) =>
    `<div style="flex:${p.value};background:${p.color}" title="${p.label}: ${p.value}"></div>`).join('') : ''}</div>
    <div class="legend">${parts.map((p) => `<span class="${p.value ? '' : 'dim'}"><i style="background:${p.color}"></i>${p.label} <b>${p.value}</b></span>`).join('')}</div>`;
};
const meterRow = (label: string, value: string, pct: number, color: string, warn: boolean) =>
  `<div class="meter"><div class="meter-head"><span>${label}</span><b class="${warn ? 'bad' : ''}">${value}</b></div>
    <div class="sbar thin"><div style="width:${pct}%;background:${warn ? 'var(--bad)' : color}"></div></div></div>`;
/** A labelled used-of-total meter. */
export const meter = (label: string, used: number, total: number, color: string, warn = false) =>
  meterRow(label, `${used} / ${total}`, total ? Math.min(100, (used / total) * 100) : 0, color, warn);
/** A robot's damage: a red bar with its percentage. It only reads 100% once the robot can't work. */
export const damageBar = (p: Person) => {
  const pct = damagePercent(p);
  return meterRow(`✚ ${t('ps.damage')}`, `${pct}%`, pct, 'var(--bad)', pct > 0);
};
/** Tiny trend line for a header. */
export const sparkline = (vals: number[], color: string) => {
  if (vals.length < 2) return '';
  const W = 76, H = 22, min = Math.min(...vals), max = Math.max(...vals);
  const x = (i: number) => 2 + (i / (vals.length - 1)) * (W - 4);
  const y = (v: number) => H - 3 - ((v - min) / Math.max(1, max - min)) * (H - 6);
  const d = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return `<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="${x(vals.length - 1)}" cy="${y(vals[vals.length - 1])}" r="2.5" fill="${color}"/></svg>`;
};
/** A changing value that always takes the width of its longest form, so the layout around it never moves. */
export const steady = (value: string, longest: string) => `<span class="steady" data-longest="${longest}">${value}</span>`;
export const steadyPct = (fraction: number) => steady(`${Math.round(fraction * 100)}%`, '100%');
export const chip = (text: string, cls: 'ok' | 'warn' | 'bad' | '' = '') => `<span class="schip ${cls}">${text}</span>`;
/** Tabs row; the active tab is kept in UI.modalTab. */
export const tabsRow = (tabs: [string, string][], active: string) =>
  `<nav class="mtabs" role="tablist">${tabs.map(([id, label]) =>
    `<button role="tab" aria-selected="${id === active}" class="${id === active ? 'on' : ''}" data-act="mtab:${id}">${label}</button>`).join('')}</nav>`;
/** Filter chips; the active filter is kept in UI.modalFilter. */
export const filterRow = (items: [string, string, number][], active: string) =>
  `<div class="mfilters">${items.map(([id, label, n]) =>
    `<button class="fchip ${id === active ? 'on' : ''}" data-act="mfilter:${id}">${label} <span>${n}</span></button>`).join('')}</div>`;
/** Single "what to do now" line, with an optional action button. */
export const insight = (icon: string, text: string, cls: 'warn' | 'bad' | 'ok', act?: [string, string]) =>
  `<div class="insight ${cls}"><span class="insight-icon">${icon}</span><span>${text}</span>${act ? `<button data-act="${act[0]}">${act[1]}</button>` : ''}</div>`;
/** Short rule cards for "How it works". */
export const ruleCards = (rules: [string, string, string][]) => `<div class="rules">${rules.map(([icon, title, body]) =>
  `<div class="rule"><span class="rule-icon">${icon}</span><div><b>${title}</b><p>${body}</p></div></div>`).join('')}</div>`;

/** Small vertical bars per wave (latest highlighted). */
export const miniBars = (items: { label: string; value: number; title: string; cur?: boolean }[], color: string) => {
  const max = Math.max(1, ...items.map((i) => i.value));
  return `<div class="mbars">${items.map((i) => `<div class="mbar ${i.cur ? 'cur' : ''}" title="${i.title}">
    <b>${i.value ? Math.round(i.value) : ''}</b><i style="height:${i.value ? Math.max(4, (i.value / max) * 100) : 0}%;background:${color}"></i><span>${i.label}</span></div>`).join('')}</div>`;
};
/** "+3 since wave 4" next to a headline, from the value at an earlier report. */
export const trendDelta = (now: number, past: number | undefined, wave: number | undefined, unit = '', digits = 0) => {
  if (past === undefined || wave === undefined) return '';
  const d = now - past;
  if (Math.abs(d) < 0.5 * 10 ** -digits) return '';
  return `<span class="${d > 0 ? 'good' : 'bad'} small">${d > 0 ? '+' : ''}${d.toFixed(digits)}${unit} ${t('m.since').replace('{n}', String(wave))}</span>`;
};

/** Mutually exclusive activity of a robot, for grouping and filtering. */
export type PStatus = 'working' | 'walking' | 'sheltered' | 'repair' | 'idle' | 'charging' | 'rescuing' | 'flat' | 'injured';
export const pStatus = (p: Person): PStatus =>
  p.inside === 'repair' ? 'repair'
  : p.inside === 'shelter' ? 'sheltered'
  : p.injured ? 'injured'
  : flat(p) ? 'flat'
  : rescuing(p) ? 'rescuing'
  : p.inside === 'charge' || p.dest.kind === 'charge' ? 'charging'
  : p.inside === 'work' ? 'working'
  : !p.job ? 'idle'
  : 'walking';
// More specific labels for job trips and work, without changing population groups.
export function crewActivity(s: GameState, p: Person) {
  const working = p.inside === 'work';
  if (!working && p.dest.kind !== 'job') return;
  if (p.repairReturn) return working ? 'repairing' : 'toRepair';
  const uid = working ? p.at : p.dest.uid;
  const site = s.buildings.find(b => b.uid === uid);
  if (site && !isBuilt(site)) return working ? 'building' : 'toBuild';
}

export const STATUS_ICON: Record<PStatus, string> = {
  working: '⛏', walking: '🚶', sheltered: '🛡', repair: '🔧', idle: '⏸', charging: '🔋', rescuing: '🔌', flat: '🪫', injured: '✚',
};
export const STATUS_COLOR: Record<PStatus, string> = {
  working: '#4ee1c1', walking: '#8b95a5', sheltered: '#4ea8de', repair: '#ff8a7a', idle: '#ffd93d', charging: '#ff8a3d', rescuing: '#9b8cff',
  flat: '#5b616b', injured: '#ff5d5d',
};

/** Shared modal frame: icon, headline, status chips, one action line, tabs, body, pinned Resume. */
export function mxFrame(o: { icon: string; hue: string; eyebrow: string; headline: string; chips?: string; insight?: string; tabs: [string, string][]; tab: string; body: string }): string {
  return `<div class="card info mx">
    <header class="mx-head">
      <span class="modal-icon hue-${o.hue}">${o.icon}</span>
      <div class="mx-title"><span class="eyebrow">${o.eyebrow}</span><div class="mx-headline">${o.headline}</div></div>
      <button class="x" data-act="close" aria-label="✕">✕</button>
    </header>
    <div class="mx-chips">${o.chips ?? ''}</div>
    ${o.insight ?? ''}
    ${tabsRow(o.tabs, o.tab)}
    <div class="mx-body">${o.body}</div>
    <footer class="modal-foot"><button class="big resume" data-act="close">▶ ${t('resume')}</button></footer>
  </div>`;
}

export function bLabel(s: GameState, uid: string): string {
  const b = s.buildings.find((x) => x.uid === uid);
  return b ? `${t('b.' + b.type)} <span class="muted">· ${t('s.' + b.sector)}</span>` : uid === 'base' ? t('info.baseGrid') : uid;
}

/** Reports from about three waves ago, for "since wave N" deltas. */
export function pastReport(s: GameState): Report | undefined {
  return s.reports.length >= 3 ? s.reports[s.reports.length - 3] : s.reports[0];
}
