import {
  AIRPORT, BUILDING_TYPES, BUILDINGS, BuildingType, CLOCK, DISASTER_DEFS, FATIGUE, DISASTERS, DisasterId, PEOPLE, PHASES, PRODUCTION, SECTOR_RECTS, SECTORS, SectorId,
  TECHS, TechId,
} from './config';
import { getLang, Lang, setLang, t } from './i18n';
import {
  assignJob, canRotate, clinicBeds, defenseRadius, insideAt, nextFlightIn, reservedAt, residents, restCrew, restTired,
  sendToRest, shelterCapacity, toggleRotate, totalShelterCapacity, unassignJob, workerCap,
} from './people';
import { Area, areaKey, AREAS, Renderer } from './render';
import { eventNames, shareReport, tipText } from './report';
import { AUTOSAVE, deleteSlot, exportGame, importGame, loadSlot, saveSlot, slotInfo, SLOTS } from './save';
import {
  activeEvents, build, canBuild, collapse, demolish, energy, forecast, regroup, repair, repairCost, setCover, skipPhase,
  startResearch, startWave, techAvailable, triggerManual, warningLevel,
} from './sim';
import {
  addPerson, airportOf, airportOpen, Building, buildCost, buildingAtPlot, clock, energyOf, flightsLeft, fmtClock, GameState,
  hasTech, homeBeds, homeless, lacksCrew, idleWorkers, isBuilt, isExhausted, isTired, materialCap, operational, Person,
  Report, snapshot, totalBeds,
} from './state';
import { AssetMode, defaultTheme, mergeTheme, saveTheme, Theme } from './theme';

type Tab = 'build' | 'research' | 'reports' | 'log' | 'debug' | 'graphics';
type InfoKey = 'wave' | 'materials' | 'energy' | 'population' | 'stability';
type Modal = { kind: 'menu' } | { kind: 'info'; key: InfoKey } | { kind: 'report'; id: number } | null;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (sec: number) => {
  const v = Math.max(0, Math.round(sec));
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
};
const r0 = (n: number) => Math.round(n);
/** Game seconds as hours, e.g. "3.5 h". */
const hrs = (sec: number) => `${Math.max(0, sec / CLOCK.hourSec).toFixed(sec / CLOCK.hourSec < 10 ? 1 : 0)} ${t('h')}`;
/** Small energy bar (green → amber → red). */
const energyBar = (p: Person) => {
  const e = energyOf(p);
  const cls = isExhausted(p) ? 'bad' : isTired(p) ? 'warn' : 'good';
  return `<span class="ebar ${cls}" title="${t('energyLvl')} ${Math.round(e * 100)}%"><i style="width:${(e * 100).toFixed(0)}%"></i></span>`;
};

// ── Shared modal building blocks ────────────────────────────────────────────

type Part = { label: string; value: number; color: string };
/** One stacked bar for a composition, with a legend that always lists every part (zeros dimmed). */
const stackBar = (parts: Part[]) => {
  const sum = parts.reduce((a, p) => a + p.value, 0);
  return `<div class="sbar">${sum ? parts.filter((p) => p.value > 0).map((p) =>
    `<div style="flex:${p.value};background:${p.color}" title="${p.label}: ${p.value}"></div>`).join('') : ''}</div>
    <div class="legend">${parts.map((p) => `<span class="${p.value ? '' : 'dim'}"><i style="background:${p.color}"></i>${p.label} <b>${p.value}</b></span>`).join('')}</div>`;
};
/** A labelled used-of-total meter. */
const meter = (label: string, used: number, total: number, color: string, warn = false) =>
  `<div class="meter"><div class="meter-head"><span>${label}</span><b class="${warn ? 'bad' : ''}">${used} / ${total}</b></div>
    <div class="sbar thin"><div style="width:${total ? Math.min(100, (used / total) * 100) : 0}%;background:${warn ? 'var(--bad)' : color}"></div></div></div>`;
/** Tiny trend line for a header. */
const sparkline = (vals: number[], color: string) => {
  if (vals.length < 2) return '';
  const W = 76, H = 22, min = Math.min(...vals), max = Math.max(...vals);
  const x = (i: number) => 2 + (i / (vals.length - 1)) * (W - 4);
  const y = (v: number) => H - 3 - ((v - min) / Math.max(1, max - min)) * (H - 6);
  const d = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return `<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="${x(vals.length - 1)}" cy="${y(vals[vals.length - 1])}" r="2.5" fill="${color}"/></svg>`;
};
const chip = (text: string, cls: 'ok' | 'warn' | 'bad' | '' = '') => `<span class="schip ${cls}">${text}</span>`;
/** Tabs row; the active tab is kept in UI.modalTab. */
const tabsRow = (tabs: [string, string][], active: string) =>
  `<nav class="mtabs" role="tablist">${tabs.map(([id, label]) =>
    `<button role="tab" aria-selected="${id === active}" class="${id === active ? 'on' : ''}" data-act="mtab:${id}">${label}</button>`).join('')}</nav>`;
/** Filter chips; the active filter is kept in UI.modalFilter. */
const filterRow = (items: [string, string, number][], active: string) =>
  `<div class="mfilters">${items.map(([id, label, n]) =>
    `<button class="fchip ${id === active ? 'on' : ''}" data-act="mfilter:${id}">${label} <span>${n}</span></button>`).join('')}</div>`;
/** Single "what to do now" line, with an optional action button. */
const insight = (icon: string, text: string, cls: 'warn' | 'bad' | 'ok', act?: [string, string]) =>
  `<div class="insight ${cls}"><span class="insight-icon">${icon}</span><span>${text}</span>${act ? `<button data-act="${act[0]}">${act[1]}</button>` : ''}</div>`;
/** Short rule cards for "How it works". */
const ruleCards = (rules: [string, string, string][]) => `<div class="rules">${rules.map(([icon, title, body]) =>
  `<div class="rule"><span class="rule-icon">${icon}</span><div><b>${title}</b><p>${body}</p></div></div>`).join('')}</div>`;

/** Mutually exclusive activity of a person, for grouping and filtering. */
type PStatus = 'working' | 'resting' | 'walking' | 'sheltered' | 'clinic' | 'idle' | 'leaving' | 'injured';
const pStatus = (p: Person): PStatus =>
  p.leaving ? 'leaving'
  : p.inside === 'clinic' ? 'clinic'
  : p.injured ? 'injured'
  : p.inside === 'shelter' ? 'sheltered'
  : p.resting || p.inside === 'home' || p.offShift ? 'resting'
  : p.inside === 'work' ? 'working'
  : !p.job ? 'idle'
  : 'walking';
const STATUS_ICON: Record<PStatus, string> = {
  working: '⛏', resting: '💤', walking: '🚶', sheltered: '🛡', clinic: '✚', idle: '⏸', leaving: '✈', injured: '🩹',
};
const STATUS_COLOR: Record<PStatus, string> = {
  working: '#4ee1c1', resting: '#9b8cff', walking: '#8b95a5', sheltered: '#4ea8de', clinic: '#ff8a7a', idle: '#ffd93d', leaving: '#c9a227', injured: '#ff5d5d',
};

const SECTOR_BONUS: Partial<Record<BuildingType, SectorId>> = {
  extractor: 'lowlands', generator: 'north_ridge', detection: 'north_ridge', defense: 'perimeter',
};

const PEOPLE_COLORS = { sheltered: '#4ee1c1', inBuildings: '#4ea8de', moving: '#ffd93d', open: '#ff5d5d' };

export type View = 'overview' | 'map';

export class UI {
  tab: Tab = 'build';
  /** Overview = display-only 3D city; map = the interactive 2D map. */
  view: View = 'overview';
  /** False when WebGL is unavailable: the game runs on the 2D map only. */
  has3d = true;
  onQuality: (q: 'high' | 'low') => void = () => {};
  modal: Modal = null;
  /** Active tab and filter inside the open modal (reset when another modal opens). */
  modalTab = '';
  modalFilter = 'all';
  private pointerBusy = false;
  private graphicsDirty = true;
  private gameStarted = false;
  private flash = '';
  private last: Record<string, string> = {};
  private els: Record<string, HTMLElement> = {};

  constructor(
    public getState: () => GameState,
    public renderer: Renderer,
    public theme: Theme,
    private onNewGame: (players: number, bots: boolean) => void,
    private onLoadState: (s: GameState) => void,
  ) {
    for (const id of ['hud', 'phasebar', 'forecast', 'banner', 'ticker', 'tabs', 'panel', 'modal', 'viewbar', 'view-hint', 'pip-btn']) {
      this.els[id] = document.getElementById(id)!;
    }
    document.addEventListener('click', (e) => this.onClick(e));
    // Don't swap DOM under a pressed pointer, or the click is lost.
    document.addEventListener('pointerdown', () => (this.pointerBusy = true));
    window.addEventListener('pointerup', () => setTimeout(() => (this.pointerBusy = false), 0));
    const panel = this.els.panel;
    panel.addEventListener('input', (e) => this.onThemeInput(e));
    panel.addEventListener('change', (e) => this.onThemeInput(e, true));
    this.els.modal.addEventListener('change', (e) => this.onModalFile(e));
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { if (this.modal) this.closeModal(); else if (this.gameStarted) this.openModal({ kind: 'menu' }); }
    });
    renderer.onTap = (plot) => {
      if (this.modal) return;
      renderer.selected = plot ? { sector: plot.sector, slot: plot.slotIndex } : null;
      if (plot) this.setTab('build');
    };
    this.openModal({ kind: 'menu' });
  }

  setView(v: View) {
    this.view = this.has3d ? v : 'map';
    const wrap = document.querySelector('.map-wrap')!;
    wrap.classList.toggle('view-overview', this.view === 'overview');
    wrap.classList.toggle('view-map', this.view === 'map');
    wrap.classList.toggle('no3d', !this.has3d);
    // The 3D canvas lives in the map area for the overview, and in the side panel as a preview on the map.
    const canvas = document.getElementById('world3d');
    const slot = document.getElementById('pip-slot')!;
    if (canvas && this.has3d) {
      if (this.view === 'map') slot.prepend(canvas);
      else wrap.insertBefore(canvas, document.getElementById('world-labels'));
    }
    slot.classList.toggle('on', this.view === 'map' && this.has3d);
    this.last.viewbar = '';
  }

  /** Open the interactive map framed on one sector (wing) picked in the overview. */
  openSector(sector: SectorId, x: number, y: number) {
    if (this.modal) return;
    const rects = SECTOR_RECTS[sector];
    const wing = Math.max(0, rects.findIndex((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h));
    this.openArea({ sector, wing });
    this.setTab('build');
  }

  /** Show one area on the map (switching to the map view if needed). */
  openArea(a: Area) {
    this.renderer.selected = null;
    this.setView('map');
    this.renderer.setArea(a);
    requestAnimationFrame(() => this.renderer.fit()); // after the layout settles
    this.last.viewbar = '';
  }

  /** Overview: [Overview][Map]. Map: [🌍] followed by one chip per area (⚠ when it's threatened). */
  private viewbar(s: GameState): string {
    if (this.view === 'overview') {
      return (['overview', 'map'] as View[]).map((v) =>
        `<button class="${this.view === v ? 'on' : ''}" data-act="view:${v}">${v === 'overview' ? '🌍' : '🗺'} ${t('view.' + v)}</button>`).join('');
    }
    const fc = forecast(s);
    const risk = new Set([...(fc.revealed && !s.wave.impactEnded ? fc.riskSectors : []), ...activeEvents(s).flatMap((e) => DISASTER_DEFS[e].sectors)]);
    const cur = this.renderer.area;
    const chips = AREAS.map((a) => {
      const on = cur !== null && areaKey(cur) === areaKey(a);
      const label = t(a.sector === 'perimeter' ? `area.perimeter.${a.wing}` : `area.${a.sector}`);
      return `<button class="${on ? 'on' : ''} ${risk.has(a.sector) ? 'risk' : ''}" data-act="area:${a.sector}.${a.wing}">${risk.has(a.sector) ? '⚠ ' : ''}${label}</button>`;
    }).join('');
    return `${this.has3d ? `<button data-act="view:overview" title="${t('view.overview')}">🌍</button><span class="sep"></span>` : ''}${chips}`;
  }

  /** The game (clock, events, animations) is frozen while any modal is open. */
  get paused() { return this.modal !== null; }

  setTab(tab: Tab) {
    this.tab = tab;
    if (tab === 'graphics') this.graphicsDirty = true;
  }

  private set(id: string, html: string) {
    if (this.last[id] === html) return;
    this.last[id] = html;
    this.els[id].innerHTML = html;
  }

  // ── Modals ────────────────────────────────────────────────────────────────

  openModal(m: Modal) {
    this.modal = m;
    this.modalTab = '';
    this.modalFilter = 'all';
    if (m?.kind === 'menu' && this.gameStarted) saveSlot(AUTOSAVE, this.getState());
    this.renderModal();
  }

  closeModal() {
    if (!this.gameStarted) return; // the start menu stays until a game begins
    this.modal = null;
    this.els.modal.hidden = true;
    this.els.modal.innerHTML = '';
  }

  private renderModal() {
    const m = this.modal;
    if (!m) return;
    this.els.modal.hidden = false;
    const prev = this.els.modal.querySelector<HTMLElement>('.card');
    const keep = prev && prev.dataset.key === this.modalKey() ? prev.scrollTop : 0;
    this.els.modal.innerHTML = m.kind === 'menu' ? this.menuHtml()
      : m.kind === 'info' ? (m.key === 'population' ? this.populationHtml() : this.infoHtml(m.key))
      : this.reportHtml(m.id);
    const card = this.els.modal.querySelector<HTMLElement>('.card');
    if (card) { card.dataset.key = this.modalKey(); card.scrollTop = keep; }
  }

  /** Identifies the open modal and tab, so filter clicks keep the scroll position but a new tab starts at the top. */
  private modalKey(): string {
    const m = this.modal;
    return !m ? '' : `${m.kind}:${m.kind === 'info' ? m.key : m.kind === 'report' ? m.id : ''}:${this.modalTab}`;
  }

  private menuHtml(): string {
    const lang = getLang();
    const slotRow = (slot: string, label: string) => {
      const info = slotInfo(slot);
      const meta = info
        ? `${t('wave')} ${info.wave} · 👷 ${info.pop} · 👥 ${info.players} · <span class="muted">${new Date(info.savedAt).toLocaleString()}</span>`
        : `<span class="muted">${t('empty')}</span>`;
      return `<div class="slot ${info ? '' : 'empty'}"><div><b>${label}</b><div class="small">${meta}</div></div><div class="row">
        ${this.gameStarted && slot !== AUTOSAVE ? `<button class="chip" data-act="save:${slot}">${t('saveGame')}</button>` : ''}
        ${info ? `<button class="chip" data-act="load:${slot}">${t('load')}</button>` : ''}
        ${info && slot !== AUTOSAVE ? `<button class="chip" data-act="delslot:${slot}" title="${t('delete')}">✕</button>` : ''}
      </div></div>`;
    };
    return `
      <div class="card menu">
        <div class="menu-lang">${(['en', 'es'] as Lang[]).map((l) => `<button class="chip ${l === lang ? 'on' : ''}" data-act="lang:${l}">${l.toUpperCase()}</button>`).join('')}</div>
        <div class="menu-logo">🏙️</div>
        <h1>${t('title')}</h1>
        <p class="muted">${this.gameStarted ? `⏸ ${t('paused')}` : t('subtitle')}</p>
        ${this.gameStarted ? `<button class="big resume" data-act="resume">▶ ${t('resume')}</button>` : ''}
        ${this.flash ? `<div class="flash">${esc(this.flash)}</div>` : ''}
        <h4>${t('newGame')}</h4>
        <div class="menu-grid">
          <button class="big mode" data-act="new:1"><span class="mode-icon">👤</span>${t('solo')}</button>
          ${[2, 3, 4].map((n) => `<button class="big mode" data-act="new:${n}"><span class="mode-icon">${'👤'.repeat(n)}</span>${t('coop')} · ${n} ${t('players')}</button>`).join('')}
        </div>
        <label class="row center bots-toggle"><input type="checkbox" id="menu-bots" checked> 🤖 ${t('botAllies')}</label>
        <h4>${t('savesTitle')}</h4>
        <div class="slots">
        ${SLOTS.map((sl) => slotRow(sl, `${t('slot')} ${sl}`)).join('')}
        ${slotRow(AUTOSAVE, t('autosave'))}
        </div>
        <div class="row center wrap" style="margin-top:10px">
          ${this.gameStarted ? `<button class="chip" data-act="exportgame">⬇ ${t('exportJson')}</button>` : ''}
          <button class="chip" data-act="importgame">⬆ ${t('importJson')}</button>
          <input type="file" id="game-file" accept="application/json,.json" hidden>
        </div>
      </div>`;
  }

  private onModalFile(e: Event) {
    const el = e.target as HTMLInputElement;
    if (el.id !== 'game-file' || !el.files?.[0]) return;
    importGame(el.files[0]).then((st) => this.loadState(st)).catch((err) => {
      this.flash = `${t('loadFailed')}: ${err.message}`;
      this.renderModal();
    });
  }

  private loadState(st: GameState) {
    this.gameStarted = true;
    this.flash = '';
    this.onLoadState(st);
    this.renderer.selected = null;
    this.closeModal();
  }

  // ── Clicks ────────────────────────────────────────────────────────────────

  private onClick(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!el || (el as HTMLButtonElement).disabled) return;
    const [act, arg] = (el.dataset.act ?? '').split(':');
    const s = this.getState();
    const sel = this.renderer.selected;
    const selB = sel ? buildingAtPlot(s, sel.sector, sel.slot) : undefined;
    switch (act) {
      // menu & modals
      case 'new': {
        const bots = (document.getElementById('menu-bots') as HTMLInputElement | null)?.checked ?? true;
        this.gameStarted = true;
        this.flash = '';
        this.onNewGame(+arg, bots);
        this.closeModal();
        break;
      }
      case 'menu': this.openModal({ kind: 'menu' }); break;
      case 'resume': case 'close': this.closeModal(); break;
      case 'lang': setLang(arg as Lang); this.last = {}; this.graphicsDirty = true; this.renderModal(); break;
      case 'info': this.openModal({ kind: 'info', key: arg as InfoKey }); break;
      case 'report': this.openModal({ kind: 'report', id: +arg }); break;
      case 'share': case 'download': {
        const r = s.reports.find((x) => x.id === +arg);
        if (r) shareReport(r, s.reports, act);
        break;
      }
      case 'save': this.flash = saveSlot(arg, s) ? `${t('saved')} (${t('slot')} ${arg})` : t('loadFailed'); this.renderModal(); break;
      case 'load':
        try { const st = loadSlot(arg); if (st) this.loadState(st); } catch (err) { this.flash = `${t('loadFailed')}: ${(err as Error).message}`; this.renderModal(); }
        break;
      case 'delslot': deleteSlot(arg); this.renderModal(); break;
      case 'exportgame': exportGame(s); break;
      case 'importgame': (document.getElementById('game-file') as HTMLInputElement).click(); break;
      // game
      case 'tab': this.setTab(arg as Tab); break;
      case 'view': if (arg === 'map') this.openArea(this.renderer.area ?? { sector: 'center', wing: 0 }); else this.setView('overview'); break;
      case 'area': { const [sec, wing] = arg.split('.'); this.openArea({ sector: sec as SectorId, wing: +wing }); break; }
      case 'quality': this.theme.view.quality = arg as 'high' | 'low'; saveTheme(this.theme); this.onQuality(this.theme.view.quality); this.graphicsDirty = true; break;
      case 'autooverview': this.theme.view.autoOverview = !this.theme.view.autoOverview; saveTheme(this.theme); this.graphicsDirty = true; break;
      case 'cover': setCover(s, !s.cover); break;
      case 'build': if (sel) build(s, arg as BuildingType, sel.sector, sel.slot); break;
      case 'workers': if (selB) { if (arg === '+') assignJob(s, selB); else unassignJob(s, selB); } break;
      case 'repair': if (selB) repair(s, selB); break;
      case 'rotate': if (selB) toggleRotate(s, selB); break;
      case 'restcrew': if (selB) restCrew(s, selB, arg === 'on'); break;
      case 'prest': { const p = s.people.find((q) => q.id === +arg); if (p) sendToRest(p, !p.resting); if (this.modal) this.renderModal(); break; }
      case 'resttired': restTired(s); if (this.modal) this.renderModal(); break;
      case 'mtab': this.modalTab = arg; this.modalFilter = 'all'; this.renderModal(); break;
      case 'mfilter': this.modalFilter = arg; this.renderModal(); break;
      case 'demolish': if (selB) demolish(s, selB); break;
      case 'deselect': this.renderer.selected = null; break;
      case 'research': startResearch(s, arg as TechId); break;
      case 'regroup': regroup(s); break;
      case 'zoom': if (arg === 'fit') this.renderer.fit(); else this.renderer.zoomBy(arg === 'in' ? 1.25 : 0.8); break;
      // debug
      case 'speed': s.speed = +arg; break;
      case 'skip': skipPhase(s); break;
      case 'nextwave': startWave(s, s.wave.number + 1); break;
      case 'wave7': startWave(s, 7); break;
      case 'trigger': triggerManual(s, arg === 'combo' ? (s.wave.events.length > 1 ? [...s.wave.events] : ['earthquake', 'flood']) : [arg as DisasterId]); break;
      case 'warn': s.forcedWarning = arg === 'auto' ? null : +arg; break;
      case 'players': s.playersCount = +arg; s.mode = +arg > 1 ? 'coop' : 'solo'; s.shelter.minSurvivors = +arg; break;
      case 'bots': s.botAllies = !s.botAllies; break;
      case 'collapse': collapse(s, true); break;
      case 'addmat': s.resources.materials = Math.min(materialCap(s), s.resources.materials + 100); break;
      case 'addenergy': s.resources.baseEnergy += 25; break;
      case 'addpop': for (let i = 0; i < 3; i++) addPerson(s); break;
      case 'fullstab': s.resources.stability = 100; break;
      case 'instant': s.instantBuild = !s.instantBuild; break;
      case 'copy': navigator.clipboard?.writeText(JSON.stringify(snapshot(s), null, 2)); break;
      // graphics
      case 'layer': {
        const k = arg as keyof Theme['layers'];
        this.theme.layers[k] = !this.theme.layers[k]; saveTheme(this.theme); this.graphicsDirty = true; break;
      }
      case 'fx': this.renderer.previewFx = arg === 'combo' ? ['earthquake', 'flood'] : arg === 'stop' ? [] : [arg as DisasterId]; this.graphicsDirty = true; break;
      case 'theme-export': this.exportTheme(); break;
      case 'theme-import': (document.getElementById('theme-file') as HTMLInputElement).click(); break;
      case 'theme-reset': this.applyTheme(defaultTheme()); break;
    }
  }

  // ── Theme editing ─────────────────────────────────────────────────────────

  private applyTheme(next: Theme) {
    Object.assign(this.theme, next);
    this.renderer.theme = this.theme;
    saveTheme(this.theme);
    this.graphicsDirty = true;
  }

  private exportTheme() {
    const blob = new Blob([JSON.stringify(this.theme, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'horizon-shelter-theme.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  private onThemeInput(e: Event, committed = false) {
    const el = e.target as HTMLInputElement;
    const key = el.dataset.theme;
    if (!key) return;
    const [kind, id, prop] = key.split('.');
    if (kind === 'fx') { this.theme.fxIntensity = +el.value; }
    else if (kind === 'sector') { this.theme.sectors[id as SectorId] = el.value; }
    else if (kind === 'b') {
      const st = this.theme.buildings[id as BuildingType];
      if (prop === 'mode') { st.mode = el.value as AssetMode; this.graphicsDirty = true; }
      else if (prop === 'emoji') st.emoji = el.value;
      else if (prop === 'url') st.url = el.value;
      else if (prop === 'color') st.color = el.value;
      else if (prop === 'scale') st.scale = +el.value;
      else if (prop === 'upload' && committed && el.files?.[0]) {
        const reader = new FileReader();
        reader.onload = () => { st.dataUrl = String(reader.result); st.mode = 'upload'; saveTheme(this.theme); this.graphicsDirty = true; };
        reader.readAsDataURL(el.files[0]);
      }
    } else if (kind === 'import' && committed && el.files?.[0]) {
      el.files[0].text().then((txt) => {
        try { this.applyTheme(mergeTheme(this.theme, JSON.parse(txt))); } catch { alert('Invalid theme JSON'); }
      });
    }
    saveTheme(this.theme);
  }

  // ── Per-frame update ──────────────────────────────────────────────────────

  update() {
    const s = this.getState();
    if (s.pendingReport !== null && !this.modal && this.gameStarted) {
      const id = s.pendingReport;
      s.pendingReport = null;
      this.openModal({ kind: 'report', id });
    }
    if (this.pointerBusy) return;
    this.renderHud(s);
    this.renderForecast(s);
    this.renderBanner(s);
    this.renderTicker(s);
    this.set('viewbar', this.viewbar(s));
    if (this.view === 'map') this.renderer.measureInsets();
    this.set('view-hint', t('view.hint'));
    this.els['pip-btn'].title = t('view.pip');
    this.set('tabs', (['build', 'research', 'reports', 'log', 'debug', 'graphics'] as Tab[])
      .map((tb) => `<button class="tab ${tb === this.tab ? 'on' : ''}" data-act="tab:${tb}">${t('tab.' + tb)}</button>`).join(''));
    if (this.tab === 'graphics') {
      if (this.graphicsDirty) { this.graphicsDirty = false; this.last.panel = ''; this.set('panel', this.graphicsPanel()); }
      return;
    }
    const html = this.tab === 'build' ? this.buildPanel(s)
      : this.tab === 'research' ? this.researchPanel(s)
      : this.tab === 'reports' ? this.reportsPanel(s)
      : this.tab === 'log' ? this.logPanel(s)
      : this.debugPanel(s);
    this.set('panel', html);
    if (this.tab === 'debug') {
      const pre = document.getElementById('snapshot');
      if (pre) pre.textContent = JSON.stringify(snapshot(s), null, 2);
    }
  }

  private renderHud(s: GameState) {
    const en = energy(s);
    const cap = materialCap(s);
    const w = s.wave;
    const frac = w.elapsedSec / w.durationSec;
    const stabCls = s.resources.stability < 30 ? 'bad' : s.resources.stability < 60 ? 'warn' : '';
    const injured = s.people.filter((p) => p.injured).length;
    const tired = s.people.filter((p) => p.job && !p.resting && isTired(p)).length;
    const noHome = homeless(s);
    this.set('hud', `
      <button class="hblock wave" data-act="info:wave"><b>${t('wave')} ${w.number}</b> <span class="phase ph-${w.phase}">${t('phase.' + w.phase)}</span>
        <span class="clock">${fmt(w.elapsedSec)} / ${fmt(w.durationSec)}</span>
        <span class="tod" title="${t('timeOfDay')}">${clock(s).hour >= 20 || clock(s).hour < 6 ? '🌙' : '☀️'} ${t('day')} ${clock(s).day} · ${fmtClock(s)}</span>${s.speed !== 1 ? ` <span class="chip on">${s.speed}x</span>` : ''}
        ${s.playersCount > 1 ? `<span class="chip">👥 ${s.playersCount}</span>` : ''}</button>
      <button class="hblock" data-act="info:materials" title="${t('materials')}">🧱 <b>${Math.floor(s.resources.materials)}</b>/${cap}</button>
      <button class="hblock ${en.ratio < 1 ? 'bad' : ''}" data-act="info:energy" title="${t('energy')}">⚡ <b>${r0(en.generated)}</b>/${r0(en.consumed)}</button>
      <button class="hblock" data-act="info:population" title="${t('population')}">👷 <b>${idleWorkers(s)}</b> ${t('idleWorkers')} · ${s.people.length} · 🛏 ${Math.min(s.people.length, totalBeds(s))}/${totalBeds(s)}${injured ? ` <span class="bad">✚${injured}</span>` : ''}${tired ? ` <span class="warn">💤${tired}</span>` : ''}${noHome ? ` <span class="bad">⚠🏠${noHome}</span>` : ''}</button>
      <button class="hblock ${stabCls}" data-act="info:stability" title="${t('stability')}">🛡 <b>${r0(s.resources.stability)}%</b></button>
      <button class="cover-btn ${s.cover ? 'on' : ''}" data-act="cover">${s.cover ? `⛏ ${t('backToWorkBtn')}` : `🛡 ${t('takeCover')}`}</button>`);
    const segs = PHASES.map((p) => `<div class="seg ph-${p.id}" style="flex:${p.end - p.start}"></div>`).join('');
    this.set('phasebar', `${segs}<div class="cursor" style="left:${(frac * 100).toFixed(2)}%"></div>`);
  }

  private renderForecast(s: GameState) {
    const fc = forecast(s);
    const lvl = warningLevel(s);
    let body: string;
    if (s.wave.impactTriggered && !s.wave.impactEnded) {
      body = `<div class="alert">${t('forecast.now')}</div><div>${s.wave.events.map((e) => t('d.' + e)).join(' + ')}</div>`;
    } else if (s.wave.impactEnded) {
      body = `<div class="muted">${t('phase.recovery')} · ${t('nextWave')} ${fmt(s.wave.durationSec - s.wave.elapsedSec)}</div>`;
    } else if (fc.revealed) {
      body = `<div class="danger">${s.wave.events.map((e) => t('d.' + e)).join(' + ')}</div>
        <div>${t('forecast.in')} <b>${fmt(fc.secondsToImpact)}</b></div>
        ${fc.riskSectors.length ? `<div class="muted">${t('forecast.riskSectors')}: ${fc.riskSectors.map((x) => t('s.' + x)).join(', ')}</div>` : ''}`;
    } else {
      body = `<div class="muted">${lvl === 0 ? t('forecast.unknown') : t('forecast.pending')}</div>
        <div>${t('forecast.in')} <b>${fmt(fc.secondsToImpact)}</b></div>`;
    }
    const shelterLine = `<div class="small muted">🛡 ${t('shelterCap')}: ${totalShelterCapacity(s)} · 👷 ${s.people.length}</div>`;
    this.set('forecast', `<div class="title">${t('forecast')} <span class="lvl">${t('warningLevel')} ${lvl}${s.forcedWarning !== null ? '*' : ''}</span></div>${body}${shelterLine}`);
  }

  private renderBanner(s: GameState) {
    this.els.banner.hidden = !s.shelter.inRecoveryMode;
    if (!s.shelter.inRecoveryMode) return;
    const cd = s.shelter.regroupCooldown;
    this.set('banner', `<span>${t('recoveryMode')}</span>
      <button data-act="regroup" ${cd > 0 ? 'disabled' : ''}>${t('regroup')}${cd > 0 ? ` (${Math.ceil(cd)}s)` : ''}</button>`);
  }

  private renderTicker(s: GameState) {
    this.set('ticker', s.log.slice(0, 3).map((l) => `<div class="log-${l.kind}">${esc(l.msg)}</div>`).join(''));
  }

  // ── Info modals ───────────────────────────────────────────────────────────

  private infoHtml(key: InfoKey): string {
    const s = this.getState();
    const rows = (pairs: [string, string][]) => `<div class="stat-grid">${pairs.map(([k, v]) => `<div class="stat"><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;
    const list = (pairs: [string, string][]) => `<table class="kv">${pairs.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`;
    const bName = (uid: string) => {
      const b = s.buildings.find((x) => x.uid === uid);
      return b ? `${t('b.' + b.type)} <span class="muted">· ${t('s.' + b.sector)}</span>` : uid;
    };
    let detail = '';
    if (key === 'wave') {
      const w = s.wave;
      const fc = forecast(s);
      detail = rows([
        [t('info.phaseNow'), t('phase.' + w.phase)],
        [t('info.timeLeft'), fmt(w.durationSec - w.elapsedSec)],
        [t('info.events'), fc.revealed ? w.events.map((e) => t('d.' + e)).join(' + ') : '?'],
        [t('warningLevel'), String(warningLevel(s))],
      ]) + `<div class="phase-strip">${PHASES.map((p) => `<div class="ph-${p.id}" style="flex:${p.end - p.start}">${t('phase.' + p.id)} ${Math.round((p.end - p.start) * 100)}%</div>`).join('')}</div>`;
    } else if (key === 'materials') {
      const prot = operational(s, 'warehouse').length > 0 ? PRODUCTION.warehouseProtection : 0;
      const extractors = s.buildings.filter((b) => b.type === 'extractor');
      detail = rows([
        [t('info.stock'), `${Math.floor(s.resources.materials)}`],
        [t('info.cap'), `${materialCap(s)}`],
        [t('info.income'), `${(s.incomePerSec * 60).toFixed(1)} /min`],
        [t('info.protected'), `${Math.round(prot * 100)}%`],
        [t('b.extractor'), extractors.length ? extractors.map((b) => `${b.present}/${b.workers} 👷`).join(' · ') : t('info.none')],
      ]);
    } else if (key === 'energy') {
      const en = energy(s);
      detail = rows([
        [t('info.generated'), r0(en.generated).toString()],
        [t('info.consumed'), r0(en.consumed).toString()],
        [t('info.efficiency'), `${Math.round(en.ratio * 100)}%`],
      ]) + `<h4>${t('info.sources')}</h4>` + list(en.sources.map((x) => [x.label === 'base' ? t('info.baseGrid') : bName(x.label), `+${x.value.toFixed(1)}`]))
        + `<h4>${t('info.consumers')}</h4>` + (en.consumers.length ? list(en.consumers.map((x) => [bName(x.label), `−${x.value.toFixed(0)}`])) : `<p class="muted">${t('info.none')}</p>`);
    } else {
      const regen = PRODUCTION.stabilityRegenPerSec + operational(s, 'housing').length * PRODUCTION.housingRegenPerSec;
      detail = rows([
        [t('stability'), `${r0(s.resources.stability)}%`],
        [t('info.regen'), `+${(regen * 60 * (hasTech(s, 'eng_3') ? 2 : 1)).toFixed(1)}% /min`],
        [t('collapses'), String(s.metrics.collapses)],
      ]);
    }
    const icon = { wave: '⏱', materials: '🧱', energy: '⚡', population: '👷', stability: '🛡' }[key];
    return `<div class="card info">
      <header class="modal-head"><span class="modal-icon">${icon}</span><h2>${t(`info.${key}.title`)}</h2><button class="x" data-act="close" aria-label="✕">✕</button></header>
      <p class="lead">${t(`info.${key}.body`)}</p>
      ${detail}
      <footer class="modal-foot"><button class="big resume" data-act="close">▶ ${t('resume')}</button></footer>
    </div>`;
  }

  // ── Operatives modal ──────────────────────────────────────────────────────

  private populationHtml(): string {
    const s = this.getState();
    const ppl = s.people;
    const tab = this.modalTab || 'overview';
    const count = (st: PStatus) => ppl.filter((p) => pStatus(p) === st).length;
    const tired = ppl.filter((p) => isTired(p) && !isExhausted(p)).length;
    const exhausted = ppl.filter(isExhausted).length;
    const injured = ppl.filter((p) => p.injured).length;
    const noBed = homeless(s);
    const beds = totalBeds(s);
    const shelter = totalShelterCapacity(s);

    // Header: headline, trend across waves, status chips
    const hist = [...s.reports.map((r) => r.before.pop), ppl.length];
    const since = s.reports.length >= 3 ? s.reports[s.reports.length - 3] : s.reports[0];
    const d = since ? ppl.length - since.before.pop : 0;
    const deltaTxt = since && d !== 0 ? `<span class="${d > 0 ? 'good' : 'bad'} small">${d > 0 ? '+' : ''}${d} ${t('m.since').replace('{n}', String(since.wave))}</span>` : '';
    const chips = [
      noBed ? chip(`⚠ ${noBed} ${t('pop.noHome')}`, 'bad') : chip(`🛏 ${t('pop.allBed')}`, 'ok'),
      tired + exhausted ? chip(`💤 ${tired + exhausted} ${t('pop.tired')}`, exhausted ? 'bad' : 'warn') : '',
      injured ? chip(`✚ ${injured} ${t('pop.st.injured')}`, 'bad') : '',
    ].join('');

    // One thing to do now, most urgent first
    const clinicUp = operational(s, 'clinic').length > 0;
    const untreated = ppl.filter((p) => p.injured && p.inside !== 'clinic').length;
    const restless = ppl.filter((p) => !p.job && !p.leaving && p.idleH >= AIRPORT.restlessH).length;
    const tiredWorkers = ppl.filter((p) => p.job && !p.resting && !p.injured && isTired(p)).length;
    const fc = forecast(s);
    let ins = '';
    if (untreated && !clinicUp) ins = insight('✚', t('ins.injuredNoClinic').replace('{n}', String(untreated)), 'bad');
    else if (tiredWorkers) {
      const strike = fc.revealed && !s.wave.impactTriggered ? t('ins.tiredStrike').replace('{t}', fmt(fc.secondsToImpact)) : '';
      ins = insight('💤', (tiredWorkers === 1 ? t('ins.tired1') : t('ins.tired').replace('{n}', String(tiredWorkers))) + strike, exhausted ? 'bad' : 'warn', ['resttired', t('ins.sendHome')]);
    } else if (noBed) ins = insight('🛏', t('ins.homeless').replace('{n}', String(noBed)), 'warn');
    else if (restless) ins = insight('⏸', t('ins.restless').replace('{n}', String(restless)), 'warn');

    let body = '';
    if (tab === 'overview') {
      const doing: PStatus[] = ['working', 'resting', 'walking', 'sheltered', 'clinic', 'idle', 'leaving'];
      const ap = airportOf(s);
      const next = nextFlightIn(s);
      const done = s.airport.flights;
      const dots = Array.from({ length: AIRPORT.maxFlights }, (_, i) => `<i class="${i < done ? 'on' : ''}"></i>`).join('');
      body = `<div class="groups">
        <section class="group"><h4>⛏ ${t('pop.doing')}</h4>${stackBar(doing.map((st) => ({ label: t('pop.st.' + st), value: count(st), color: STATUS_COLOR[st] })))}</section>
        <section class="group"><h4>🔋 ${t('pop.energy')}</h4>${stackBar([
          { label: t('pop.rested'), value: ppl.length - tired - exhausted, color: '#7bd389' },
          { label: t('pop.tired'), value: tired, color: '#ffb347' },
          { label: t('pop.exhausted'), value: exhausted, color: '#ff6b5a' },
        ])}</section>
        <section class="group"><h4>🛏 ${t('pop.homes')}</h4>
          ${meter(t('pop.beds'), Math.min(ppl.length, beds), beds, '#4ea8de', noBed > 0)}
          ${meter(t('pop.shelterFit'), ppl.length, shelter, '#4ea8de', ppl.length > shelter)}</section>
        <section class="group"><h4>✈ ${t('pop.arrivals')}</h4>
          <div class="flight-dots" title="${done}/${AIRPORT.maxFlights}">${dots}</div>
          <div class="legend"><span>${!ap ? t('info.noAirport') : next === null ? t('info.noMoreFlights') : `${t('info.nextArrival')} <b>${next > 0 ? hrs(next) : t('info.flightHolding')}</b>`}</span>
            <span>${t('pop.arrivedLeft').replace('{a}', String(s.airport.arrivals)).replace('{l}', String(s.airport.departures))}</span>
            ${flightsLeft(s) > 0 ? `<span>${t('pop.flightsLeft').replace('{n}', String(flightsLeft(s)))}</span>` : ''}</div></section>
      </div>`;
    } else if (tab === 'people') {
      const f = this.modalFilter;
      const filters: [string, (p: Person) => boolean][] = [
        ['all', () => true], ['working', (p) => pStatus(p) === 'working'], ['resting', (p) => pStatus(p) === 'resting'],
        ['tired', (p) => isTired(p)], ['injured', (p) => p.injured], ['idle', (p) => !p.job], ['nobed', (p) => !p.home],
      ];
      const label: Record<string, string> = {
        all: t('m.all'), working: t('pop.st.working'), resting: t('pop.st.resting'), tired: t('pop.tired'),
        injured: t('pop.st.injured'), idle: t('pop.st.idle'), nobed: t('pop.noHome'),
      };
      const test = (filters.find(([id]) => id === f) ?? filters[0])[1];
      const rows = ppl.filter(test).sort((a, b) => b.fatigue - a.fatigue);
      const bName = (uid: string | null) => {
        const b = uid ? s.buildings.find((x) => x.uid === uid) : undefined;
        return b ? `${t('b.' + b.type)} <span class="muted">· ${t('s.' + b.sector)}</span>` : `<span class="muted">${t('pop.noJob')}</span>`;
      };
      body = filterRow(filters.filter(([id]) => id === 'all' || ppl.some(filters.find(([x]) => x === id)![1]))
        .map(([id, fn]) => [id, label[id], ppl.filter(fn).length]), f)
        + (rows.length ? `<div class="plist">${rows.map((p) => {
          const st = pStatus(p);
          return `<div class="prow">
            <span class="pdot" style="background:${STATUS_COLOR[st]}" title="${t('pop.st.' + st)}">${STATUS_ICON[st]}</span>
            <span class="pname"><span>#${p.id} · ${bName(p.job)}</span><small>${t('pop.st.' + st)}${p.home ? '' : ` · <span class="bad">${t('pop.noHome')}</span>`}</small></span>
            <span class="pfat">${energyBar(p)}<small>${t('pop.awake').replace('{h}', `${p.fatigue.toFixed(1)} ${t('h')}`)}</small></span>
            ${p.injured || !p.job ? '<span></span>' : `<button class="chip ${p.resting ? 'on' : ''}" data-act="prest:${p.id}" title="${t(p.resting ? 'callBack' : 'sendRest')}">${p.resting ? '↩' : '💤'}</button>`}
          </div>`;
        }).join('')}</div>` : `<p class="muted empty-note">${t('pop.none')}</p>`);
    } else {
      body = ruleCards([1, 2, 3, 4, 5].map((i) => [['✈', '🛏', '💤', '⛏', '🛡'][i - 1], t(`rule.pop.${i}.t`), t(`rule.pop.${i}.b`)]));
    }

    return `<div class="card info mx">
      <header class="mx-head">
        <span class="modal-icon hue-people">👷</span>
        <div class="mx-title"><span class="eyebrow">${t('population')}</span>
          <div class="mx-headline"><b>${ppl.length}</b>${sparkline(hist, '#4ea8de')}${deltaTxt}</div></div>
        <button class="x" data-act="close" aria-label="✕">✕</button>
      </header>
      <div class="mx-chips">${chips}</div>
      ${ins}
      ${tabsRow([['overview', t('m.overview')], ['people', `${t('m.people')} <span class="muted">${ppl.length}</span>`], ['how', t('m.how')]], tab)}
      <div class="mx-body">${body}</div>
      <footer class="modal-foot"><button class="big resume" data-act="close">▶ ${t('resume')}</button></footer>
    </div>`;
  }

  // ── Event report ──────────────────────────────────────────────────────────

  private reportHtml(id: number): string {
    const s = this.getState();
    const r = s.reports.find((x) => x.id === id);
    if (!r) return '';
    const ppl = r.people;
    const after = r.after ?? r.before;
    const delta = after.index - r.before.index;
    const blocked = r.structures.hpRaw > 0 ? Math.round((1 - r.structures.hpDealt / r.structures.hpRaw) * 100) : 100;
    const lost = r.structures.destroyed.length;
    const kpi = (icon: string, v: string, l: string, cls = '') =>
      `<div class="kpi ${cls}"><span class="kpi-icon">${icon}</span><b>${v}</b><span>${l}</span></div>`;
    const panel = (title: string, body: string, cls = '') => `<section class="dpanel ${cls}"><h4>${title}</h4>${body}</section>`;

    // People at the moment of the strike
    const parts: [keyof typeof PEOPLE_COLORS, number][] = [
      ['sheltered', ppl.sheltered], ['inBuildings', ppl.inBuildings], ['moving', ppl.moving], ['open', ppl.open],
    ];
    const total = Math.max(1, ppl.total);
    const stack = `<div class="stack">${parts.filter(([, n]) => n > 0).map(([k, n]) =>
      `<div style="flex:${n / total};background:${PEOPLE_COLORS[k]}" title="${t('report.' + k)}: ${n}"></div>`).join('')}</div>
      <div class="legend">${parts.map(([k, n]) => `<span class="${n ? '' : 'dim'}"><i style="background:${PEOPLE_COLORS[k]}"></i>${t('report.' + k)} <b>${n}</b></span>`).join('')}</div>`;
    const leadTxt = r.manual ? t('report.manual')
      : r.leadTimeSec === null ? t('report.noWarning') : `${r0(r.leadTimeSec)}s · ${t('warningLevel')} ${r.warningLevel}`;
    const coverTxt = r.coverLeadSec === null ? t('report.notOrdered') : `${r0(r.coverLeadSec)}s ${t('report.beforeStrike')}`;
    const fact = (k: string, v: string, cls = '') => `<div class="fact"><span>${k}</span><b class="${cls}">${v}</b></div>`;
    const people = stack + `<div class="facts">
      ${fact(t('report.leadTime'), leadTxt, r.leadTimeSec === null ? 'bad' : '')}
      ${fact(t('report.coverLead'), coverTxt, r.coverLeadSec === null ? 'warn' : '')}
      ${fact(t('report.healed'), String(ppl.healed))}
    </div>`;

    // What absorbed the damage: the damage taken first, then what helped (biggest first); zero rows folded into one line
    const mit = r.mitigation;
    const mitRows: [string, number][] = ([
      [t('mit.defense'), mit.defense], [t('mit.sewer'), mit.sewer ?? 0], [t('mit.warning'), mit.warning], [t('mit.tech'), mit.tech],
      [t('mit.engineering'), mit.engineering], [t('mit.climate'), mit.climate],
    ] as [string, number][]).sort((x, y) => y[1] - x[1]);
    const helped = mitRows.filter(([, v]) => r0(v) > 0);
    const idle = mitRows.filter(([, v]) => r0(v) <= 0).map(([l]) => l);
    const mitMax = Math.max(1, r.structures.hpRaw);
    const bar = (label: string, v: number, cls = '') => `<div class="hbar-row ${cls}"><span>${label}</span><div class="hbar"><div style="width:${Math.max(1, (v / mitMax) * 100)}%"></div></div><b>${r0(v)}</b></div>`;
    const destroyed = lost ? r.structures.destroyed.map((b) => t('b.' + b)).join(', ') : t('info.none');
    const damage = `<div class="muted small">${t('report.potential')}: <b>${r0(r.structures.hpRaw)} ${t('hp')}</b></div>`
      + bar(t('report.dealt'), r.structures.hpDealt, 'taken') + helped.map(([l, v]) => bar(l, v)).join('')
      + (idle.length ? `<div class="muted small unused">${t('report.unused')}: ${idle.join(', ')}</div>` : '')
      + `<div class="facts">${fact(t('report.damaged'), `${r.structures.damaged}/${r.structures.count}`)}${fact(t('report.destroyed'), destroyed, lost ? 'bad' : '')}</div>`;

    // Resources: lost vs protected, as one split bar each
    const split = (label: string, lostV: number, savedV: number, unit: string, digits = 0) => {
      const sum = lostV + savedV;
      const lp = sum > 0 ? (lostV / sum) * 100 : 0;
      return `<div class="split"><div class="split-head"><span>${label}</span><span class="muted small">
          <b class="bad">${lostV.toFixed(digits)}${unit}</b> ${t('report.lost')} · <b class="good">${savedV.toFixed(digits)}${unit}</b> ${t('report.saved')}</span></div>
        <div class="split-bar">${sum > 0 ? `<div class="sb-lost" style="flex:${lp}"></div><div class="sb-saved" style="flex:${100 - lp}"></div>` : '<div class="sb-none"></div>'}</div></div>`;
    };
    const resources = split(`🧱 ${t('materials')}`, r.resources.materialsLost, r.resources.materialsProtected, '')
      + split(`🛡 ${t('stability')}`, r.resources.stabilityLost, r.resources.stabilityMitigated, '%', 1);

    // City before → after
    const cmp = (label: string, a: number, b: number, digits = 0) => {
      const d = b - a;
      const cls = d > 0 ? 'up' : d < 0 ? 'down' : 'flat';
      return `<div class="cmp-row"><span>${label}</span><span class="muted">${a.toFixed(digits)}</span><span>→</span><b>${b.toFixed(digits)}</b>
        <span class="pill ${cls}">${d > 0 ? '▲ ' : d < 0 ? '▼ ' : ''}${d === 0 ? '=' : Math.abs(d).toFixed(digits)}</span></div>`;
    };
    const city = `<div class="prosp"><b>${after.index}</b><span class="pill ${delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'}">${delta > 0 ? '▲' : delta < 0 ? '▼' : '='} ${Math.abs(delta)}</span>
        <span class="muted small">${t('report.prosperity')} · ${t('report.vsBefore')}</span></div>
      ${cmp(`👷 ${t('population')}`, r.before.pop, after.pop)}
      ${cmp(`🏗 ${t('report.buildings')}`, r.before.buildings, after.buildings)}
      ${cmp(`🔬 ${t('report.techs')}`, r.before.techs, after.techs)}
      ${cmp(`🧱 ${t('report.income')} /min`, r.before.incomePerMin, after.incomePerMin, 1)}
      ${cmp(`🛡 ${t('stability')}`, r.before.stability, after.stability)}`;

    const tips = `<ul class="tips">${r.tips.map((tip) => `<li>${esc(tipText(tip))}</li>`).join('')}</ul>`;
    const tab = this.modalTab || 'summary';
    let body = '';
    if (tab === 'summary') {
      body = `<div class="dash-grid two">${panel(t('report.city'), city)}${panel(t('report.lessons'), tips)}</div>`;
    } else if (tab === 'damage') {
      body = `<div class="dash-grid two">${panel(t('report.mitigation'), damage)}${panel(t('report.resources'), resources)}</div>`;
    } else if (tab === 'people') {
      body = `<div class="dash-grid two">${panel(t('report.atStrike'), people)}${panel(t('rep.casualties'), this.casualtyBlock(r))}</div>`;
    } else {
      body = this.historyBlock(s.reports, r.id);
    }

    return `<div class="card report dash">
      <header class="dash-head">
        <div class="dash-title">
          <span class="eyebrow">${t('report.title')} · ${t('wave')} ${r.wave}</span>
          <h2>${eventNames(r)}</h2>
        </div>
        <div class="dash-actions">
          <button class="chip" data-act="share:${r.id}">📤 ${t('report.share')}</button>
          <button class="chip" data-act="download:${r.id}">⬇ ${t('report.download')}</button>
        </div>
        <div class="grade-ring g-${r.grade}" style="--p:${r.score}" title="${t('report.score')}"><div><b>${r.grade}</b><span>${r.score}/100</span></div></div>
      </header>
      <div class="kpis">
        ${kpi('🛡', `${ppl.sheltered}<small>/${ppl.total}</small>`, t('report.sheltered'), ppl.sheltered === ppl.total ? 'ok' : 'warn')}
        ${kpi('✚', String(ppl.injured), t('report.injured'), ppl.injured ? 'warn' : 'ok')}
        ${kpi('✝', String(ppl.killed), t('report.killed'), ppl.killed ? 'bad' : 'ok')}
        ${kpi('🏚', String(lost), t('report.destroyed'), lost ? 'bad' : 'ok')}
        ${kpi('◎', `${blocked}%`, t('report.damageBlocked'), blocked >= 50 ? 'ok' : blocked >= 25 ? 'warn' : 'bad')}
        ${kpi('📡', r.leadTimeSec === null ? '—' : `${r0(r.leadTimeSec)}s`, t('report.leadTime'), r.leadTimeSec === null ? 'bad' : 'ok')}
      </div>
      ${tabsRow([['summary', t('rep.summary')], ['damage', t('rep.damage')], ['people', t('rep.people')], ['history', `${t('rep.history')} <span class="muted">${s.reports.length}</span>`]], tab)}
      <div class="mx-body">${body}</div>
      <footer class="dash-foot">
        <button class="big resume" data-act="close">▶ ${t('report.continue')}</button>
      </footer>
    </div>`;
  }

  /** Injured / killed / healed for one event, with where the casualties were. */
  private casualtyBlock(r: Report): string {
    const ppl = r.people;
    const hurt = ppl.injured + ppl.killed;
    const share = ppl.total ? Math.round((hurt / ppl.total) * 100) : 0;
    return stackBar([
      { label: t('report.injured'), value: ppl.injured, color: '#ffb347' },
      { label: t('report.killed'), value: ppl.killed, color: '#ff5d5d' },
      { label: t('report.healed'), value: ppl.healed, color: '#7bd389' },
      { label: t('rep.unhurt'), value: Math.max(0, ppl.total - hurt), color: '#3a4350' },
    ]) + `<div class="facts"><div class="fact"><span>${t('rep.hurtShare')}</span><b class="${share ? 'bad' : 'good'}">${share}%</b></div>
      <div class="fact"><span>${t('report.open')}</span><b class="${ppl.open ? 'bad' : ''}">${ppl.open}</b></div></div>`;
  }

  /** Trend charts plus every past event, filterable by disaster type. Clicking an event opens its report. */
  private historyBlock(reports: Report[], current: number): string {
    const f = this.modalFilter;
    const types = [...new Set(reports.flatMap((r) => r.events))];
    const items: [string, string, number][] = [['all', t('m.all'), reports.length],
      ...types.map((e) => [e, t('d.' + e), reports.filter((r) => r.events.includes(e as DisasterId)).length] as [string, string, number])];
    const list = [...reports].reverse().filter((r) => f === 'all' || r.events.includes(f as DisasterId));
    const charts = reports.length > 1 ? `<div class="charts">${this.trendCharts(reports, current, true)}</div>` : '';
    return `${charts}<section class="dpanel"><h4>${t('rep.pastEvents')}</h4>${filterRow(items, f)}
      <div class="hlist">${list.map((r) => `<button class="hrow ${r.id === current ? 'cur' : ''}" data-act="report:${r.id}">
        <span class="grade-s g-${r.grade}">${r.grade}</span>
        <span class="hname">${t('wave')} ${r.wave} · ${eventNames(r)}${r.id === current ? ` <span class="schip">${t('rep.thisOne')}</span>` : ''}</span>
        <span class="hstat" title="${t('report.injured')}">✚ ${r.people.injured}</span>
        <span class="hstat ${r.people.killed ? 'bad' : ''}" title="${t('report.killed')}">✝ ${r.people.killed}</span>
        <span class="hstat ${r.structures.destroyed.length ? 'bad' : ''}" title="${t('report.destroyed')}">🏚 ${r.structures.destroyed.length}</span>
        <span class="hstat" title="${t('report.prosperity')}">📈 ${(r.after ?? r.before).index}</span>
      </button>`).join('')}</div></section>`;
  }

  /** Two small single-series charts per event: prosperity index (line) and casualties (bars). The open report is highlighted. */
  private trendCharts(reports: Report[], current: number, wide = false): string {
    const list = reports.slice(-12);
    const W = wide ? 520 : 320, H = 120, padX = 12, top = 16, bottom = 20;
    const plotH = H - top - bottom;
    const xs = (i: number) => padX + (list.length === 1 ? 0.5 : i / (list.length - 1)) * (W - padX * 2);
    const prosp = list.map((r) => (r.after ?? r.before).index);
    const pMin = Math.min(...prosp), pMax = Math.max(...prosp);
    const py = (v: number) => top + plotH - ((v - pMin) / Math.max(1, pMax - pMin)) * plotH;
    const line = prosp.map((v, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)},${py(v).toFixed(1)}`).join(' ');
    const area = `${line} L${xs(list.length - 1).toFixed(1)},${top + plotH} L${xs(0).toFixed(1)},${top + plotH} Z`;
    const xLabel = (x: number, r: Report) => `<text x="${x}" y="${H - 5}" class="ax-label ${r.id === current ? 'cur' : ''}">${r.wave}</text>`;
    const dots = prosp.map((v, i) => {
      const cur = list[i].id === current;
      return `<g>${cur ? `<text x="${xs(i)}" y="${py(v) - 9}" class="val-label">${v}</text>` : ''}
        <circle cx="${xs(i)}" cy="${py(v)}" r="${cur ? 5 : 4}" fill="#4ee1c1" stroke="#1a2029" stroke-width="2"/>
        <circle cx="${xs(i)}" cy="${py(v)}" r="12" fill="transparent"><title>${t('wave')} ${list[i].wave}: ${v}</title></circle>${xLabel(xs(i), list[i])}</g>`;
    }).join('');
    const cas = list.map((r) => r.people.injured + r.people.killed);
    const cMax = Math.max(1, ...cas);
    const bw = (W - padX * 2) / list.length;
    const bars = cas.map((v, i) => {
      const h = v ? Math.max(3, (v / cMax) * plotH) : 0;
      const x = padX + i * bw;
      const cur = list[i].id === current;
      return `<g>${h ? `<rect x="${x + 2}" y="${top + plotH - h}" width="${Math.max(3, bw - 4)}" height="${h}" rx="3" fill="#ff8a7a" opacity="${cur ? 1 : 0.65}"/>` : ''}
        ${cur || v === cMax ? `<text x="${x + bw / 2}" y="${top + plotH - h - 4}" class="val-label">${v}</text>` : ''}
        <rect x="${x}" y="0" width="${bw}" height="${H}" fill="transparent"><title>${t('wave')} ${list[i].wave}: ${list[i].people.injured} ${t('report.injured')}, ${list[i].people.killed} ${t('report.killed')}</title></rect>
        ${xLabel(x + bw / 2, list[i])}</g>`;
    }).join('');
    const base = `<line x1="${padX}" x2="${W - padX}" y1="${top + plotH}" y2="${top + plotH}" class="axis"/>`;
    return `<figure><figcaption>${t('report.trend')}</figcaption>
        <svg viewBox="0 0 ${W} ${H}" class="chart${wide ? ' wide' : ''}">${base}<path d="${area}" fill="#4ee1c1" opacity="0.12"/>
        <path d="${line}" fill="none" stroke="#4ee1c1" stroke-width="2" stroke-linejoin="round"/>${dots}</svg></figure>
      <figure><figcaption>${t('report.casualties')}</figcaption>
        <svg viewBox="0 0 ${W} ${H}" class="chart${wide ? ' wide' : ''}">${base}${bars}</svg></figure>`;
  }

  // ── Panels ────────────────────────────────────────────────────────────────

  private buildPanel(s: GameState): string {
    const sel = this.renderer.selected;
    if (!sel) {
      const en = energy(s);
      return `<p class="muted">${t('selectPlot')}</p>
        <div class="stats">
          <div>${t('energy')}: ${r0(en.generated)} / ${r0(en.consumed)} ${en.ratio < 1 ? `<span class="bad">· ${t('powerLow')} (${Math.round(en.ratio * 100)}%)</span>` : ''}</div>
          <div>${t('population')}: ${s.people.length} (${idleWorkers(s)} ${t('idleWorkers')})</div>
          <div>🛏 ${t('info.beds')}: ${totalBeds(s)}${homeless(s) ? ` · <span class="bad">${homeless(s)} ${t('info.homeless')}</span>` : ''}</div>
          <div>🛡 ${t('shelterCap')}: ${totalShelterCapacity(s)}</div>
          <div>✈ ${this.flightLine(s)}</div>
          <div>${t('maxWave')}: ${s.metrics.maxWave} · ${t('collapses')}: ${s.metrics.collapses} · ${t('mitigated')}: ${r0(s.metrics.damageMitigated)}</div>
        </div>
        ${(() => {
          const n = s.people.filter((p) => p.job && !p.resting && !p.injured && isTired(p)).length;
          return n ? `<button data-act="resttired">💤 ${t('restTired')} (${n})</button>` : '';
        })()}
        <p class="muted small">${t('fatigueHint')}</p>`;
    }
    const b = buildingAtPlot(s, sel.sector, sel.slot);
    const head = `<div class="row between"><b>${t('s.' + sel.sector)} · #${sel.slot + 1}</b><button class="x" data-act="deselect">✕</button></div>`;
    if (!b) {
      // cheapest first
      const items = BUILDING_TYPES.filter((ty) => BUILDINGS[ty].buildable)
        .sort((a, b) => BUILDINGS[a].cost - BUILDINGS[b].cost).map((ty) => {
        const def = BUILDINGS[ty];
        const bonus = SECTOR_BONUS[ty] === sel.sector ? '<span class="good">★</span>' : '';
        return `<button class="bitem" data-act="build:${ty}" ${canBuild(s, ty) ? '' : 'disabled'}>
          <span class="dot" style="background:${this.theme.buildings[ty].color}"></span>
          <span class="name">${t('b.' + ty)} ${bonus}<small>${t('bd.' + ty)}</small></span>
          <span class="meta">🧱${buildCost(s, ty)} · ⚡${def.energy > 0 ? '+' : ''}${def.energy} · ${def.buildTime}s${def.unique && s.buildings.some((x) => x.type === ty) ? ` · ${t('onlyOne')}` : ''}</span>
        </button>`;
      }).join('');
      return `${head}<div class="muted">${t('emptyPlot')}</div><div class="blist">${items}</div>`;
    }
    const def = BUILDINGS[b.type];
    const built = isBuilt(b);
    const rc = repairCost(b);
    const cap = workerCap(b);
    const crewMode = !built || b.repairing;
    const status = !built ? `${t('underConstruction')} ${Math.round(b.progress * 100)}%` : b.repairing ? t('repairing') : '';
    const shelterCap = shelterCapacity(s, b);
    const extra: string[] = [];
    if (shelterCap > 0) {
      const inside = insideAt(s, b.uid, 'shelter');
      const coming = reservedAt(s, b.uid, 'shelter') - inside;
      extra.push(`🛡 ${t('sheltered')}: <b>${inside}/${shelterCap}</b>${coming > 0 ? ` · ${coming} ${t('incoming')}` : ''}`);
    }
    if (b.type === 'clinic' && built) extra.push(`✚ ${t('beds')}: <b>${insideAt(s, b.uid, 'clinic')}/${clinicBeds(b)}</b>`);
    if (b.type === 'defense') extra.push(`◎ ${t('coverage')}: ${r0(defenseRadius(b))}`);
    const beds = homeBeds(s, b);
    if (beds > 0) extra.push(`🛏 ${t('residents')}: <b>${residents(s, b)}/${beds}</b>`);
    if (b.type === 'airport' && built) extra.push(`✈ ${this.flightLine(s)}`);
    if (built && b.present > 0 && b.output < b.present - 0.05) extra.push(`<span class="warn">💤 ${t('output')} ${Math.round((b.output / b.present) * 100)}%</span>`);
    const needsCrew = lacksCrew(b);
    if (b.defect) extra.unshift(`<span class="bad">🔧 ${t('defectNeedsRepair')}</span>`);
    return `${head}
      <h3><span class="dot" style="background:${this.theme.buildings[b.type].color}"></span> ${t('b.' + b.type)}</h3>
      <p class="muted">${t('bd.' + b.type)}</p>
      <div class="stats">
        <div>${t('hp')}: ${r0(b.hp)}/${b.maxHp} ${status ? `· <i>${status}</i>` : ''}</div>
        <div>⚡ ${def.energy > 0 ? '+' : ''}${def.energy}</div>
        ${extra.map((x) => `<div>${x}</div>`).join('')}
      </div>
      ${cap === 0 && b.workers === 0 ? `<div class="muted small">${t('noStaffNeeded')}</div>` : `<div class="row">${crewMode ? t('crew') : t('workers')}:
        <button data-act="workers:-" ${b.workers <= 0 ? 'disabled' : ''}>−</button>
        <b>${b.workers}/${cap}</b>
        <button data-act="workers:+" ${b.workers >= cap || idleWorkers(s) <= 0 ? 'disabled' : ''}>+</button>
        <span class="muted">${b.present} ${t('onSite')} · ${idleWorkers(s)} ${t('idleWorkers')}</span>
      </div>`}
      ${needsCrew ? `<div class="warn small">⚠ ${t('noCrew')}</div>` : ''}
      ${crewMode ? `<div class="muted small">+${Math.round(PEOPLE.crewSpeedPerExtraWorker * 100)}% / 👷</div>` : ''}
      ${this.crewList(s, b, crewMode)}
      <div class="row">
        ${built && b.hp < b.maxHp && !b.repairing ? `<button data-act="repair" ${s.resources.materials < rc ? 'disabled' : ''}>🔧 ${t('repair')} (🧱${rc})</button>` : ''}
        ${b.type !== 'main_shelter' ? `<button class="danger-btn" data-act="demolish">${t('demolish')}</button>` : ''}
      </div>`;
  }

  /** "Next flight in 3.2 h" and friends. */
  private flightLine(s: GameState): string {
    if (!airportOf(s)) return t('info.noAirport');
    const next = nextFlightIn(s);
    const left = `${t('flightsLeft')}: ${flightsLeft(s)}`;
    if (next === null) return `${t('info.noMoreFlights')}`;
    if (!airportOpen(s)) return `<span class="warn">${t('airportClosed')}</span> · ${left}`;
    return `${t('info.nextArrival')} ${next > 0 ? hrs(next) : t('info.flightHolding')} · ${left}`;
  }

  /** Crew with energy, status and a rest toggle; shift rotation and rest-all controls. */
  private crewList(s: GameState, b: Building, crewMode: boolean): string {
    const crew = s.people.filter((p) => p.job === b.uid);
    const max = BUILDINGS[b.type].maxWorkers;
    const rot = !crewMode && canRotate(b)
      ? `<div class="row wrap"><button class="chip ${b.rotate ? 'on' : ''}" data-act="rotate">🔁 ${t('rotate')}</button>
          <span class="muted small">${b.rotate
            ? (crew.length > max ? `${t('rotateOn')} ${hrs(FATIGUE.shiftH * CLOCK.hourSec - b.shiftT)}` : t('rotateNeeds').replace('{n}', String(max + 1)))
            : t('rotateHint').replace('{n}', String(max * 2))}</span></div>`
      : '';
    if (!crew.length) return rot;
    const status = (p: Person) => p.injured ? `✚ ${t('st.injured')}`
      : p.resting ? (p.inside === 'home' ? `💤 ${t('st.resting')}` : `🚶 ${t('st.goingHome')}`)
      : p.offShift ? `🔁 ${t('st.offShift')}`
      : p.at === b.uid && p.inside === 'work' ? `⛏ ${t('st.working')}`
      : p.inside === 'shelter' ? `🛡 ${t('st.sheltered')}` : `🚶 ${t('st.onTheWay')}`;
    const rows = crew.map((p) => `<div class="crew-row">
        <span class="muted">#${p.id}</span>${energyBar(p)}<span class="small">${status(p)}${isExhausted(p) && !p.resting ? ' <span class="bad">⚠</span>' : ''}</span>
        <span class="small muted">${p.home ? '' : `⚠🏠`}</span>
        ${p.injured ? '' : `<button class="chip ${p.resting ? 'on' : ''}" data-act="prest:${p.id}" title="${t(p.resting ? 'callBack' : 'sendRest')}">${p.resting ? '↩' : '💤'}</button>`}
      </div>`).join('');
    const anyResting = crew.some((p) => p.resting);
    return `${rot}<div class="crew">${rows}</div>
      <div class="row wrap"><button class="chip" data-act="restcrew:on">💤 ${t('restCrew')}</button>${anyResting ? `<button class="chip" data-act="restcrew:off">↩ ${t('callBackCrew')}</button>` : ''}</div>`;
  }

  private researchPanel(s: GameState): string {
    // one list, cheapest first; each tech shows its branch
    const ids = (Object.keys(TECHS) as TechId[]).sort((a, b) => TECHS[a].cost - TECHS[b].cost || a.localeCompare(b));
    const active = s.activeResearch;
    const top = active
      ? `<div class="research-active">${t('researching')}: <b>${t('t.' + active.id)}</b>
          ${operational(s, TECHS[active.id].station).length === 0 ? `<div class="warn small">⚠ ${t('noCrew')}</div>` : ''}
          <div class="bar"><div style="width:${(active.progress * 100).toFixed(1)}%"></div></div></div>`
      : '';
    return top + `
      ${ids.map((id) => {
        const def = TECHS[id];
        const done = hasTech(s, id);
        const avail = techAvailable(s, id);
        const prereqOk = !def.requires || hasTech(s, def.requires);
        let note = '';
        if (!done && !prereqOk) note = `${t('needs')}: ${t('t.' + def.requires)}`;
        else if (!done && !avail) note = `${t('needsStation')} ${t('b.' + def.station)}`;
        const btn = done ? `<span class="good">✓ ${t('unlocked')}</span>`
          : `<button data-act="research:${id}" ${!avail || !!active || s.resources.materials < def.cost ? 'disabled' : ''}>🧱${def.cost} · ${def.time}s</button>`;
        return `<div class="tech ${done ? 'done' : ''}"><div><b>${t('t.' + id)}</b> <small class="muted">${t('branch.' + id.split('_')[0])}</small>
          <div class="muted">${t('td.' + id)}</div>${note ? `<div class="warn">${note}</div>` : ''}</div>${btn}</div>`;
      }).join('')}`;
  }

  private reportsPanel(s: GameState): string {
    if (!s.reports.length) return `<p class="muted">${t('noReports')}</p>`;
    const list = [...s.reports].reverse().map((r) => `
      <button class="ritem" data-act="report:${r.id}">
        <span class="grade-s g-${r.grade}">${r.grade}</span>
        <span class="name">${t('wave')} ${r.wave} · ${eventNames(r)}<small>✚ ${r.people.injured} · ✝ ${r.people.killed} · 🏚 ${r.structures.destroyed.length} · ${t('report.prosperity')} ${(r.after ?? r.before).index}</small></span>
      </button>`).join('');
    return `${s.reports.length > 1 ? `<div class="charts side">${this.trendCharts(s.reports, s.reports[s.reports.length - 1].id)}</div>` : ''}<div class="blist">${list}</div>`;
  }

  private logPanel(s: GameState): string {
    return `<div class="log">${s.log.map((l) => `<div class="log-${l.kind}"><span class="muted">W${l.wave} ${fmt(l.t)}</span> ${esc(l.msg)}</div>`).join('')}</div>`;
  }

  private debugPanel(s: GameState): string {
    const chip = (act: string, label: string, on = false) => `<button class="chip ${on ? 'on' : ''}" data-act="${act}">${label}</button>`;
    return `
      <h4>${t('speed')}</h4>
      <div class="row wrap">${[0, 1, 2, 5, 10].map((v) => chip(`speed:${v}`, v === 0 ? '⏸ 0x' : `${v}x`, s.speed === v)).join('')}</div>
      <div class="row wrap">${chip('skip', t('skipPhase'))}${chip('nextwave', t('nextWave'))}${chip('wave7', t('jumpWave7'))}</div>
      <h4>${t('trigger')}</h4>
      <div class="row wrap">${DISASTERS.map((d) => chip(`trigger:${d}`, t('d.' + d))).join('')}${chip('trigger:combo', t('combined'))}</div>
      <h4>${t('forceWarning')}</h4>
      <div class="row wrap">${chip('warn:auto', t('auto'), s.forcedWarning === null)}${[0, 1, 2, 3].map((l) => chip(`warn:${l}`, String(l), s.forcedWarning === l)).join('')}</div>
      <h4>${t('playersLive')}</h4>
      <div class="row wrap">${[1, 2, 3, 4].map((n) => chip(`players:${n}`, String(n), s.playersCount === n)).join('')}${chip('bots', t('botAllies'), s.botAllies)}</div>
      <h4>${t('add')}</h4>
      <div class="row wrap">${chip('addmat', '+100 🧱')}${chip('addenergy', '+25 ⚡')}${chip('addpop', '+3 👷')}${chip('fullstab', t('fullStability'))}</div>
      <div class="row wrap">${chip('instant', t('instantBuild'), s.instantBuild)}${chip('collapse', t('forceCollapse'))}</div>
      <h4>${t('snapshot')} ${chip('copy', t('copy'))}</h4>
      <pre id="snapshot"></pre>`;
  }

  private graphicsPanel(): string {
    const th = this.theme;
    const chip = (act: string, label: string, on = false) => `<button class="chip ${on ? 'on' : ''}" data-act="${act}">${label}</button>`;
    const modes: AssetMode[] = ['vector', 'emoji', 'image', 'upload'];
    const prev = this.renderer.previewFx;
    return `
      ${this.has3d ? `<h4>${t('view.section')}</h4>
      <div class="row wrap">${t('view.quality')}: ${chip('quality:high', t('view.high'), th.view.quality === 'high')}${chip('quality:low', t('view.low'), th.view.quality === 'low')}</div>
      <div class="row wrap">${chip('autooverview', t('view.auto'), th.view.autoOverview)}</div>` : ''}
      <h4>${t('layers')}</h4>
      <div class="row wrap">${chip('layer:grid', t('grid'), th.layers.grid)}${chip('layer:labels', t('labels'), th.layers.labels)}${chip('layer:workers', t('showWorkers'), th.layers.workers)}${chip('layer:coverage', t('coverage'), th.layers.coverage)}</div>
      <label class="row">${t('fxIntensity')} <input type="range" min="0" max="2" step="0.1" value="${th.fxIntensity}" data-theme="fx"></label>
      <h4>${t('previewFx')}</h4>
      <div class="row wrap">${DISASTERS.map((d) => chip(`fx:${d}`, t('d.' + d), prev.length === 1 && prev[0] === d)).join('')}
        ${chip('fx:combo', t('combined'), prev.length > 1)}${prev.length ? chip('fx:stop', '■ ' + t('stopPreview')) : ''}</div>
      <h4>${t('buildingAssets')}</h4>
      ${BUILDING_TYPES.map((b) => {
        const st = th.buildings[b];
        return `<div class="asset">
          <div class="row between"><b>${t('b.' + b)}</b>
            <select data-theme="b.${b}.mode">${modes.map((m) => `<option value="${m}" ${st.mode === m ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
          <div class="row wrap">
            ${st.mode === 'emoji' ? `<input class="emoji-in" value="${esc(st.emoji)}" data-theme="b.${b}.emoji">` : ''}
            ${st.mode === 'image' ? `<input placeholder="${t('imageUrl')}" value="${esc(st.url)}" data-theme="b.${b}.url">` : ''}
            ${st.mode === 'upload' ? `<input type="file" accept="image/*" data-theme="b.${b}.upload">${st.dataUrl ? '✓' : ''}` : ''}
            <label>${t('accent')} <input type="color" value="${st.color}" data-theme="b.${b}.color"></label>
            <label>${t('scale')} <input type="range" min="0.5" max="1.6" step="0.05" value="${st.scale}" data-theme="b.${b}.scale"></label>
          </div></div>`;
      }).join('')}
      <h4>${t('sectorColors')}</h4>
      <div class="row wrap">${SECTORS.map((sec) => `<label>${t('s.' + sec)} <input type="color" value="${th.sectors[sec]}" data-theme="sector.${sec}"></label>`).join('')}</div>
      <div class="row wrap" style="margin-top:12px">
        ${chip('theme-export', '⬇ ' + t('exportTheme'))}${chip('theme-import', '⬆ ' + t('importTheme'))}${chip('theme-reset', t('resetTheme'))}
        <input type="file" id="theme-file" accept="application/json" data-theme="import" hidden>
      </div>`;
  }
}
