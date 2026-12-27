import { version } from '../package.json';
import { BuildingType, DISASTER_DEFS, DisasterId, PHASES, SECTOR_RECTS, SectorId, TechId } from './config';
import { getLang, Lang, setLang, t } from './i18n';
import { ic, iconize } from './icons';
import { Install } from './install';
import { cancelRobotOrder, restartWorker, shelterHere, assignJob, backToWork, leaveQueue, needPickup, pickupHelpers, sendPickup, canCancelCharge, canSetUntilFlat, orderCharge, orderSpare, releasePerson, sendForService, serviceWorn, setUntilFlat, shelterCounts, unassignJob } from './people';
import { Area, areaKey, AREAS, areaRect, inRect, Renderer } from './render';
import { regionRect } from './regions';
import { shareReport } from './report';
import { AUTOSAVE, deleteSlot, exportGame, importGame, loadSlot, saveSlot, slotInfo, SLOTS } from './save';
import {
  activeEvents, build, claimLand, collapse, demolish, energy, forecast, goalProgress, regroup, repair, setCover, skipPhase, startResearch, startWave, triggerManual,
  warningLevel,
} from './sim';
import { addPerson, buildingAtPlot, clock, flat, fmtClock, GameState, idleWorkers, lowBattery, materialCap, plotOf, snapshot, coverSectors } from './state';
import { defaultTheme, defaultsDiff, mergeTheme, saveTheme, Theme } from './theme';
import { goalCard, goalSummary, victoryHtml } from './ui/goal';
import { esc, fmt, InfoCtx, keyAttrs, keyCap, r0 } from './ui/helpers';
import { energyHtml } from './ui/panels/energy';
import { materialsHtml } from './ui/panels/materials';
import { populationHtml } from './ui/panels/population';
import { stabilityHtml } from './ui/panels/stability';
import { waveHtml } from './ui/panels/wave';
import { reportHtml } from './ui/report';
import { BADGES_KEY, buildPanel, camLabel, devLive, devPanel, graphicsPanel, logPanel, pickupPanel, reportsPanel, researchPanel, signalNote } from './ui/side';

type Tab = 'build' | 'research' | 'reports' | 'log' | 'graphics' | 'dev';
/** The Dev tab exists only in the dev build (`npm run dev`). */
const TABS: Tab[] = import.meta.env.DEV ? ['build', 'research', 'reports', 'log', 'graphics', 'dev'] : ['build', 'research', 'reports', 'log', 'graphics'];
type InfoKey = 'wave' | 'materials' | 'energy' | 'population' | 'stability';
type Modal = { kind: 'menu' } | { kind: 'info'; key: InfoKey } | { kind: 'report'; id: number } | { kind: 'victory' } | null;

export type View = 'overview' | 'map';

const areaAction = (a: Area) => `area:${a.sector}.${a.wing}`;
const compactCard = matchMedia('(max-width: 860px), (max-height: 500px)');
type Section = 'forecast' | 'goals';
const preferenceKey = 'hs.expandedCard';

export function readExpandedCard(): Section {
  try { return localStorage.getItem(preferenceKey) === 'goals' ? 'goals' : 'forecast'; }
  catch { return 'forecast'; }
}

/** The number key that opens the area at this position in the bottom bar; only the first nine have one. */
const areaShortcut = (i: number) => (i < 9 ? String(i + 1) : undefined);
/** A phone held upright: the game asks to be turned sideways and pauses. */
const portraitPhone = matchMedia('(orientation: portrait) and (max-width: 600px) and (pointer: coarse)');
/** Fields that take typed text; sliders, colour pickers and checkboxes keep focus after use but don't. */
const isTextField = (el: HTMLElement) => el.isContentEditable || el.tagName === 'TEXTAREA'
  || (el.tagName === 'INPUT' && !['range', 'color', 'checkbox', 'file'].includes((el as HTMLInputElement).type));
/** Phones (and small tablets) with a touch screen. */
const isPhone = () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
type OrientationLock = ScreenOrientation & { lock?: (o: string) => Promise<void> };
/** Where the browser allows it (Android), go fullscreen and lock landscape. Needs a tap; does nothing elsewhere (iPhone). */
function goLandscape() {
  const so = screen.orientation as OrientationLock | undefined;
  const root = document.documentElement;
  if (!isPhone() || !so?.lock || !root.requestFullscreen) return;
  const lock = () => so.lock!('landscape').catch(() => {});
  if (document.fullscreenElement) void lock();
  else root.requestFullscreen({ navigationUI: 'hide' }).then(lock).catch(() => {});
}
const canLockLandscape = () => !!(screen.orientation as OrientationLock | undefined)?.lock && !!document.documentElement.requestFullscreen;

export class UI {
  tab: Tab = 'build';
  /** Overview = display-only 3D city; map = the interactive 2D map. */
  view: View = 'overview';
  /** False when WebGL is unavailable: the game runs on the 2D map only. */
  onQuality: (q: 'high' | 'low') => void = () => {};
  onTilt: (deg: number) => void = () => {};
  onAngle: (deg: number) => void = () => {};
  /** Overview camera moves from its framed spot (Theme.view zoom / side / forward / height). */
  onCameraMove: (m: { zoom: number; side: number; forward: number; height: number }) => void = () => {};
  onLook: (deg: number) => void = () => {};
  modal: Modal = null;
  /** Active tab and filter inside the open modal (reset when another modal opens). */
  modalTab = '';
  modalFilter = 'all';
  private confirmUid: string | null = null;
  private pointerBusy = false;
  private graphicsDirty = true;
  gameStarted = false;
  private flash = '';
  private installSteps = false;
  /** Build panel: build the next building reinforced; the offered region picked in the claim list (it glows on the minimap). */
  reinforced = false;
  offer: string | null = null;
  /** The Build tab lists the damaged robots that need pickup (opened from the header's alert). */
  pickups = false;
  private desktopCard = readExpandedCard();
  private compactSelection: Section = 'forecast';
  private goalTab: number | null = null;
  private detailsOpen = false;
  private last: Record<string, string> = {};
  private els: Record<string, HTMLElement> = {};

  constructor(
    public getState: () => GameState,
    public renderer: Renderer,
    public theme: Theme,
    private onNewGame: (players: number, bots: boolean) => void,
    private onLoadState: (s: GameState) => void,
    private install: Install,
  ) {
    for (const id of ['hud', 'phasebar', 'forecast', 'banner', 'ticker', 'signal-note', 'tabs', 'panel', 'modal', 'viewbar', 'view-hint', 'pip-btn']) {
      this.els[id] = document.getElementById(id)!;
    }
    const titles = new ResizeObserver(entries => {
      for (const entry of entries) {
        const name = (entry.target as HTMLElement).dataset.title;
        this.els.forecast.style.setProperty('--' + name + '-width', Math.ceil(entry.contentRect.width) + 'px');
      }
    });
    compactCard.addEventListener('change', () => { this.resetCompact(); });
    for (const name of ['forecast', 'goals'] as const) {
      const measure = document.createElement('span');
      measure.dataset.title = name;
      measure.setAttribute('aria-hidden', 'true');
      this.els[name + '-measure'] = measure;
      this.els.forecast.append(measure);
      titles.observe(measure);
      const button = document.createElement('button');
      button.dataset.act = 'section:' + name;
      const details = document.createElement('div');
      const card = document.createElement('div');
      card.className = 'card';
      details.className = 'details';
      if (name === 'goals') {
        const list = document.createElement('div');
        button.id = 'goals-header';
        list.setAttribute('role', 'tablist');
        list.setAttribute('aria-labelledby', button.id);
        for (let i = 0; i < 3; i++) {
          const tab = document.createElement('button');
          tab.setAttribute('role', 'tab');
          tab.setAttribute('aria-controls', 'goal-panel');
          tab.dataset.act = 'goal-tab:' + i;
          tab.id = 'goal-tab-' + i;
          this.els[tab.id] = tab;
          list.append(tab);
        }
        const panel = document.createElement('div');
        panel.id = 'goal-panel';
        panel.setAttribute('role', 'tabpanel');
        this.els[panel.id] = panel;
        details.append(list, panel);
      }
      card.append(button, details);
      this.els.forecast.append(card);
      this.els[name + '-header'] = button;
      this.els[name + '-details'] = details;
    }
    document.addEventListener('click', (e) => this.onClick(e));
    // Don't swap DOM under a pressed pointer, or the click is lost.
    document.addEventListener('pointerdown', () => (this.pointerBusy = true));
    window.addEventListener('pointerup', () => setTimeout(() => (this.pointerBusy = false), 0));
    const panel = this.els.panel;
    panel.addEventListener('input', (e) => this.onThemeInput(e));
    panel.addEventListener('change', (e) => this.onThemeInput(e, true));
    this.els.modal.addEventListener('change', (e) => this.onModalFile(e));
    window.addEventListener('keydown', (e) => this.onKey(e));
    // Map taps pick plots; robots are picked from a building's list (or the Robots panel).
    renderer.onTap = (plot) => {
      if (this.modal) return;
      this.confirmUid = null;
      renderer.selectedPerson = null;
      renderer.selected = plot ? { sector: plot.sector, slot: plot.slotIndex } : null;
      this.offer = null;
      this.pickups = false;
      if (plot) { this.setTab('build'); this.drawer(true); }
    };
    const drawerBtn = document.getElementById('drawer-btn')!;
    drawerBtn.innerHTML = ic('layout-sidebar-right');
    this.renderRotate();
    portraitPhone.addEventListener('change', () => this.renderRotate());
    this.openModal({ kind: 'menu' });
    install.onChange = () => { if (this.modal?.kind === 'menu') this.renderModal(); };
  }

  setView(v: View) {
    this.view = v;
    const wrap = document.querySelector('.map-wrap')!;
    wrap.classList.toggle('view-overview', this.view === 'overview');
    wrap.classList.toggle('view-map', this.view === 'map');
    // On the map, the side panel shows the overview as a small preview (desktop only).
    document.getElementById('pip-slot')!.classList.toggle('on', this.view === 'map');
    this.last.viewbar = '';
  }

  /** Open the interactive map framed on one sector (wing) picked in the overview. */
  openSector(sector: SectorId, x: number, y: number) {
    if (this.modal) return;
    const reg = this.getState().regions.find((r) => inRect(regionRect(r), x, y));
    if (reg) { this.openArea({ sector: reg.climate, wing: -1, region: reg.id }); this.setTab('build'); return; }
    const rects = SECTOR_RECTS[sector];
    const wing = Math.max(0, rects.findIndex((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h));
    this.openArea({ sector, wing });
    this.setTab('build');
  }

  /** An offered region: its card in the Build tab, with the claim button. With null, the tab with nothing picked. */
  openOffer(id: string | null) {
    if (this.modal) return;
    this.offer = id;
    this.pickups = false;
    this.renderer.selected = null;
    this.renderer.selectedPerson = null;
    this.setTab('build');
    this.drawer(true);
  }

  /** Show one area on the map (switching to the map view if needed). */
  openArea(a: Area) {
    this.confirmUid = null;
    this.renderer.selected = null;
    this.setView('map');
    this.renderer.setArea(a);
    requestAnimationFrame(() => this.renderer.fit()); // after the layout settles
    this.last.viewbar = '';
  }

  /** The map area a point is in, or the nearest one. */
  private areaAt(x: number, y: number): Area {
    const areas: Area[] = [...AREAS, ...this.getState().regions.map((r) => ({ sector: r.climate, wing: -1, region: r.id }))];
    const off = (a: Area) => {
      const r = areaRect(a);
      return Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));
    };
    return areas.reduce((best, a) => (off(a) < off(best) ? a : best));
  }

  /** Show the robot’s area and ring the robot, leaving the pickup list open. */
  private focusRobot(id: number) {
    const p = this.getState().people.find((q) => q.id === id);
    if (!p) return;
    this.openArea(this.areaAt(p.x, p.y));
    this.renderer.selectedPerson = id;
    this.drawer(false);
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
    const chips = AREAS.map((a, i) => {
      const on = cur !== null && areaKey(cur) === areaKey(a);
      const label = t(a.sector === 'perimeter' ? `area.perimeter.${a.wing}` : `area.${a.sector}`);
      return `<button class="${on ? 'on' : ''} ${risk.has(a.sector) ? 'risk' : ''}" data-act="${areaAction(a)}"${keyAttrs(areaShortcut(i))}>${risk.has(a.sector) ? '⚠ ' : ''}${label}${keyCap(areaShortcut(i))}</button>`;
    }).join('');
    return `<button data-act="view:overview" title="${t('view.overview')}">🌍</button><span class="sep"></span>${chips}`;
  }

  /** The game (clock, events, animations) is frozen while any modal is open. */
  get paused() { return this.modal !== null || portraitPhone.matches; }

  /** Landscape phones show the side panel as a drawer from the right (CSS); elsewhere the class does nothing. */
  drawer(open: boolean) {
    if (!open) this.confirmUid = null;
    document.getElementById('app')!.classList.toggle('drawer-open', open);
  }

  /** Whether the open drawer covers the game. The class alone isn't enough: only small landscape screens have a drawer. */
  private drawerCovers() {
    return getComputedStyle(document.getElementById('drawer-scrim')!).display !== 'none';
  }

  /** The "turn your phone sideways" screen, shown by CSS on upright phones. */
  private renderRotate() {
    const el = document.getElementById('rotate')!;
    el.innerHTML = `<div class="rotate-card">${ic('device-mobile-rotated', 'rotate-ic')}<h2>${t('rotate.title')}</h2><p>${t('rotate.body')}</p>`
      + `${canLockLandscape() ? `<button class="big resume" data-act="landscape">${t('rotate.btn')}</button>` : ''}</div>`;
    document.getElementById('drawer-btn')!.title = t('panels');
  }

  setTab(tab: Tab) {
    this.confirmUid = null;
    this.tab = tab;
    if (tab === 'graphics' || tab === 'dev') this.graphicsDirty = true;
  }

  private set(id: string, html: string) {
    if (this.last[id] === html) return;
    this.last[id] = html;
    this.els[id].innerHTML = iconize(html);
  }

  // ── Modals ────────────────────────────────────────────────────────────────

  openModal(m: Modal) {
    this.modal = m;
    this.installSteps = false;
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
    this.els.modal.innerHTML = iconize(m.kind === 'menu' ? this.menuHtml()
      : m.kind === 'info' ? this.infoHtml(m.key)
      : m.kind === 'victory' ? victoryHtml(this.getState(), this.modalTab)
      : reportHtml(this.infoCtx(), m.id));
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
    const install = this.install.kind;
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
        <small class="muted">v${version}</small>
        <p class="muted">${this.gameStarted ? `⏸ ${t('paused')}` : t('subtitle')}</p>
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
        ${this.gameStarted || install ? `<footer class="menu-foot">
          ${this.installSteps && install && install !== 'prompt' ? `<div>${t(`install.${install}`)}</div>` : ''}
          ${this.gameStarted ? `<button class="big resume" data-act="resume">▶ ${t('resume')}</button>` : ''}
          ${install ? `<button class="big install" data-act="install">⬇ ${t('install')}</button>` : ''}
        </footer>` : ''}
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
    this.goalTab = null;
    this.resetCompact();
    this.confirmUid = null;
    this.onLoadState(st);
    goLandscape();
    this.renderer.selected = null;
    this.closeModal();
  }

  // ── Keyboard ──────────────────────────────────────────────────────────────

  private onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      if (this.modal) this.closeModal();
      else if (this.confirmUid !== null) this.confirmUid = null;
      else if (this.gameStarted) this.openModal({ kind: 'menu' });
      return;
    }
    // Shortcuts: only in a running game, and never while typing or as part of a browser shortcut.
    if (!this.gameStarted || this.paused) return;
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTextField(e.target as HTMLElement)) return;
    const key = e.key.toUpperCase();
    if ((key === 'ARROWLEFT' || key === 'ARROWRIGHT') && (e.target as HTMLElement).id?.startsWith('goal-tab-')) {
      e.preventDefault();
      const index = Number((e.target as HTMLElement).id.slice(-1));
      this.goalTab = (index + (key === 'ARROWLEFT' ? 2 : 1)) % 3;
      this.els['goal-tab-' + this.goalTab].focus();
      return;
    }
    if (key === 'F' || key === 'G') {
      if (!this.drawerCovers()) this.selectCard(key === 'F' ? 'forecast' : 'goals');
      return;
    }
    const area = AREAS.find((_, i) => areaShortcut(i) === e.key);
    if (area && !this.drawerCovers()) this.openArea(area);
    if (this.view !== 'map') return; // the badges only show on the map
    if (key === BADGES_KEY) this.toggleBadges();
  }

  private toggleBadges() {
    this.theme.layers.badges = !this.theme.layers.badges;
    saveTheme(this.theme);
    this.graphicsDirty = true;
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
        this.goalTab = null;
        this.resetCompact();
        this.confirmUid = null;
        this.onNewGame(+arg, bots);
        goLandscape();
        this.closeModal();
        break;
      }
      case 'menu': this.openModal({ kind: 'menu' }); break;
      case 'install':
        if (this.install.kind === 'prompt') void this.install.prompt();
        else { this.installSteps = !this.installSteps; this.renderModal(); }
        break;
      case 'resume': if (this.gameStarted) goLandscape(); this.closeModal(); break;
      case 'close': this.closeModal(); break;
      case 'landscape': goLandscape(); break;
      case 'drawer': this.drawer(arg === 'close' ? false : !document.getElementById('app')!.classList.contains('drawer-open')); break;
      case 'goal-tab': this.goalTab = Number(arg); break;
      case 'section': this.selectCard(arg as Section, true); break;
      case 'lang': setLang(arg as Lang); this.last = {}; this.graphicsDirty = true; this.renderRotate(); this.renderModal(); break;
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
      case 'area': {
        const area = AREAS.find((a) => el.dataset.act === areaAction(a));
        if (area) this.openArea(area);
        break;
      }
      case 'claim':
        if (claimLand(s, arg)) {
          this.offer = null;
          const reg = s.regions.find((r) => r.id === arg);
          if (reg) this.openArea({ sector: reg.climate, wing: -1, region: reg.id });
        }
        break;
      // offered land is not drawn: show where it is on the overview's minimap, where its box glows
      case 'landlook': if (s.frontier.some((r) => r.id === arg)) { this.offer = arg; this.setView('overview'); this.drawer(false); } break;
      // the climb: its card in the Build tab, or the victory screen once won
      case 'goal': if (s.victory) this.openModal({ kind: 'victory' }); break;
      case 'home': this.onHome(); break;
      case 'land': this.openOffer(arg || s.frontier[0]?.id || ''); break;
      case 'reinforce': this.reinforced = !this.reinforced; break;
      case 'quality': this.theme.view.quality = this.theme.view.quality === 'high' ? 'low' : 'high'; saveTheme(this.theme); this.onQuality(this.theme.view.quality); this.graphicsDirty = true; break;
      case 'autooverview': this.theme.view.autoOverview = !this.theme.view.autoOverview; saveTheme(this.theme); this.graphicsDirty = true; break;
      case 'cover': setCover(s, !s.cover); break;
      case 'build': if (sel) build(s, arg as BuildingType, sel.sector, sel.slot, 0, this.reinforced); break;
      case 'workers': if (selB) { if (arg === '+') assignJob(s, selB, true); else unassignJob(s, selB); } break;
      case 'repair': if (selB) repair(s, selB, +arg, 'player'); break;
      case 'repairRobot': if (selB) repair(s, selB, 1, +arg); break;
      case 'mtab': this.modalTab = arg; this.modalFilter = 'all'; this.renderModal(); break;
      case 'mfilter': this.modalFilter = arg; this.renderModal(); break;
      case 'demolish':
        if (selB && selB.type !== 'main_shelter') this.confirmUid = selB.uid;
        break;
      case 'cancelDemolish': this.confirmUid = null; break;
      case 'confirmDemolish':
        if (selB && this.confirmUid === selB.uid) demolish(s, selB);
        this.confirmUid = null;
        break;
      case 'deselect': this.confirmUid = null; this.renderer.selected = null; break;
      // one robot: select (from a building's list or the robots list), deselect, take off its job
      // a robot picked from a building's list keeps the building selected: closing the robot goes back to it
      case 'person': this.pickups = false; this.renderer.selectedPerson = +arg; this.closeModal(); this.setTab('build'); this.drawer(true); break;
      case 'pdeselect': this.renderer.selectedPerson = null; break;
      case 'pickups':
        this.closeModal();
        this.pickups = true; this.renderer.selected = null; this.renderer.selectedPerson = null;
        this.setTab('build'); this.drawer(true);
        break;
      case 'pickclose': this.pickups = false; this.renderer.selectedPerson = null; break;
      case 'pfocus': this.focusRobot(+arg); break;
      case 'psend': case 'psendidle': {
        const p = s.people.find((q) => q.id === +arg);
        if (p) { const h = pickupHelpers(s, p); sendPickup(s, p, act === 'psend' ? h.closest : h.idle); }
        break;
      }
      case 'pqueue': { const p = s.people.find((q) => q.id === +arg); if (p) leaveQueue(p); break; }
      case 'pick': {
        const b = s.buildings.find((x) => x.uid === arg);
        if (!b) break;
        this.renderer.selectedPerson = null;
        if (this.view === 'map' && this.renderer.area && !inRect(areaRect(this.renderer.area), plotOf(b).x, plotOf(b).y)) {
          const pl = plotOf(b);
          const wing = SECTOR_RECTS[b.sector].findIndex((r) => inRect(r, pl.x, pl.y));
          this.openArea(pl.region ? { sector: b.sector, wing: -1, region: pl.region } : { sector: b.sector, wing: Math.max(0, wing) });
        }
        this.renderer.selected = { sector: b.sector, slot: b.slotIndex };
        break;
      }
      case 'pshelter': {
        const p = s.people.find((q) => q.id === +arg);
        const b = s.buildings.find((x) => x.uid === p?.job);
        if (p && b) shelterHere(s, b, [p]);
        break;
      }
      case 'bshelter': if (selB && selB.uid === arg) shelterHere(s, selB); break;
      case 'prestart':
      case 'brestart':
        for (const p of s.people) if (p.localShelter && (act === 'prestart' ? p.id === +arg : p.job === arg)) restartWorker(s, p);
        break;
      case 'pcancel': { const p = s.people.find((q) => q.id === +arg); if (p) cancelRobotOrder(s, p); break; }
      case 'prelease': { const p = s.people.find((q) => q.id === +arg); if (p) releasePerson(s, p); break; }
      case 'pspare': { const p = s.people.find((q) => q.id === +arg); if (p) orderSpare(s, p); break; }
      case 'pcharge': { const p = s.people.find((q) => q.id === +arg); if (p) orderCharge(s, p, !canCancelCharge(p)); break; }
      case 'pflat': { const p = s.people.find((q) => q.id === +arg); if (p && canSetUntilFlat(p)) setUntilFlat(s, p, !p.untilFlat); break; }
      case 'pback': { const p = s.people.find((q) => q.id === +arg); if (p) backToWork(s, p); break; }
      case 'bcharge': for (const p of s.people) if (p.job === arg && canSetUntilFlat(p) && !p.parked && !p.chargeOrder) orderCharge(s, p, true); break;
      case 'bflat': {
        const crew = s.people.filter((p) => p.job === arg && canSetUntilFlat(p));
        const on = !crew.every((p) => p.untilFlat);
        for (const p of crew) setUntilFlat(s, p, on);
        break;
      }
      case 'bback': for (const p of s.people) if (p.parked && (p.job === arg || p.parked === arg)) backToWork(s, p); break;
      case 'pservice': { const p = s.people.find((q) => q.id === +arg); if (p) sendForService(s, p, !p.service); break; }
      case 'serviceworn': serviceWorn(s); if (this.modal) this.renderModal(); break;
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
      case 'badges': this.toggleBadges(); break;
      case 'fx': this.renderer.previewFx = arg === 'combo' ? ['earthquake', 'flood'] : arg === 'stop' ? [] : [arg as DisasterId]; this.graphicsDirty = true; break;
      case 'theme-export': this.exportTheme(); break;
      case 'theme-import': (document.getElementById('theme-file') as HTMLInputElement).click(); break;
      case 'theme-reset': this.applyTheme(defaultTheme()); break;
      case 'save-defaults': if (import.meta.env.DEV) void this.saveDefaults(); break;
      case 'share-images': if (import.meta.env.DEV) void this.saveShareImages(); break;
      case 'cam-reset': {
        const v = this.theme.view; Object.assign(v, { zoom: 1, side: 0, forward: 0, height: 0 });
        saveTheme(this.theme); this.onCameraMove({ zoom: 1, side: 0, forward: 0, height: 0 }); this.graphicsDirty = true;
        break;
      }
    }
    // A game action taken from inside an info panel (cover, regroup, rest…) shows its result there at once.
    if (this.modal?.kind === 'info' && ['cover', 'regroup'].includes(act)) this.renderModal();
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

  /** Set by main once the 3D world is up: fly the overview back to the starting land. */
  onHome: () => void = () => {};
  /** Set by main once the 3D world is up: the overview at a fixed size (for the share images). */
  capture: ((w: number, h: number) => HTMLCanvasElement) | null = null;

  private async saveShareImages() {
    if (!import.meta.env.DEV) return;
    const msg = (text: string) => { const el = document.getElementById('share-images-msg'); if (el) el.textContent = text; };
    if (!this.capture) { msg(t('dev.saveFailed')); return; }
    msg('…');
    try {
      const { saveShareImages } = await import('./poster');
      const files = await saveShareImages(this.capture);
      msg(`${t('dev.shareSaved')}: ${files.join(', ')}`);
    } catch (err) {
      msg(`${t('dev.saveFailed')}: ${String(err)}`);
    }
  }

  /** Dev build only: write the current Graphics settings to src/theme.defaults.json as the game's defaults. */
  private async saveDefaults() {
    if (!import.meta.env.DEV) return;
    const msg = (text: string) => { const el = document.getElementById('save-defaults-msg'); if (el) el.textContent = text; };
    msg('…');
    try {
      const res = await fetch('/__dev/theme-defaults', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(defaultsDiff(this.theme)) });
      // An older dev server, started before the save endpoint existed, answers 404 with no body.
      if (res.status === 404) { msg(t('dev.restartServer')); return; }
      const out = await res.json();
      msg(out.ok ? t('dev.saved') : `${t('dev.saveFailed')}: ${out.error}`);
    } catch (err) {
      msg(`${t('dev.saveFailed')}: ${String(err)}`);
    }
  }

  private onThemeInput(e: Event, committed = false) {
    const el = e.target as HTMLInputElement;
    const key = el.dataset.theme;
    if (!key) return;
    const [kind, id, prop] = key.split('.');
    if (kind === 'fx') { this.theme.fxIntensity = +el.value; }
    else if (kind === 'tilt') {
      this.theme.view.tilt = +el.value;
      this.onTilt(this.theme.view.tilt);
      const out = document.getElementById('tilt-val');
      if (out) out.textContent = `${el.value}°`;
    } else if (kind === 'look') {
      this.theme.view.look = +el.value;
      this.onLook(this.theme.view.look);
      const out = document.getElementById('look-val');
      if (out) out.textContent = `${+el.value > 0 ? '+' : ''}${el.value}°`;
    } else if (kind === 'angle') {
      this.theme.view.angle = +el.value;
      this.onAngle(this.theme.view.angle);
      const out = document.getElementById('angle-val');
      if (out) out.textContent = `${el.value}°`;
    } else if (kind === 'cam') {
      const v = this.theme.view, k = id as 'zoom' | 'side' | 'forward' | 'height';
      v[k] = +el.value;
      this.onCameraMove({ zoom: v.zoom, side: v.side, forward: v.forward, height: v.height });
      const out = document.getElementById(`cam-${k}-val`);
      if (out) out.textContent = camLabel(k, v[k]);
    }
    else if (kind === 'b' && prop === 'color') this.theme.buildings[id as BuildingType].color = el.value;
    else if (kind === 'import' && committed && el.files?.[0]) {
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
    if (s.pendingVictory && !this.modal && this.gameStarted) {
      s.pendingVictory = false;
      this.openModal({ kind: 'victory' });
    }
    if (this.pointerBusy) return;
    this.renderHud(s);
    this.renderForecast(s);
    this.renderBanner(s);
    this.renderTicker(s);
    this.set('signal-note', signalNote(s));
    this.set('viewbar', this.viewbar(s));
    if (this.view === 'map') this.renderer.measureInsets();
    this.set('view-hint', t('view.hint'));
    this.els['pip-btn'].title = t('view.pip');
    this.set('tabs', TABS
      .map((tb) => `<button class="tab ${tb === this.tab ? 'on' : ''}" data-act="tab:${tb}">${t('tab.' + tb)}</button>`).join(''));
    if (this.tab === 'graphics') {
      if (this.graphicsDirty) {
        this.graphicsDirty = false; this.last.panel = '';
        // Redrawing replaces the switches: keep keyboard focus on the one just used.
        const act = this.els.panel.querySelector<HTMLElement>('[data-act]:focus')?.dataset.act;
        this.set('panel', graphicsPanel(this.theme));
        if (act) this.els.panel.querySelector<HTMLElement>(`[data-act="${act}"]`)?.focus();
      }
      return;
    }
    if (this.tab === 'dev' && import.meta.env.DEV) {
      if (this.graphicsDirty) { this.graphicsDirty = false; this.last.panel = ''; this.last['dev-live'] = ''; this.set('panel', devPanel(this.theme, this.renderer.previewFx)); }
      const live = devLive(s);
      const box = document.getElementById('dev-live');
      if (box && this.last['dev-live'] !== live) { this.last['dev-live'] = live; box.innerHTML = iconize(live); }
      const pre = document.getElementById('snapshot');
      if (pre) pre.textContent = JSON.stringify(snapshot(s), null, 2);
      return;
    }
    const sel = this.renderer.selected;
    if (this.confirmUid !== null && (!sel || this.renderer.selectedPerson !== null ||
        buildingAtPlot(s, sel.sector, sel.slot)?.uid !== this.confirmUid)) this.confirmUid = null;
    const panel = this.els.panel;
    const buttonTop = this.confirmUid === null ? undefined : panel.querySelector('[data-act="demolish"]')?.getBoundingClientRect().top;
    const html = this.tab === 'build' && this.pickups ? pickupPanel(s, this.renderer.selectedPerson)
      : this.tab === 'build' ? buildPanel(s, sel, this.theme, this.renderer.selectedPerson, { reinforced: this.reinforced, offer: this.offer }, this.confirmUid)
      : this.tab === 'research' ? researchPanel(s)
      : this.tab === 'reports' ? reportsPanel(s)
      : logPanel(s);
    this.set('panel', html);
    // Keep Cancel under the opening tap as the warning expands above it.
    if (buttonTop !== undefined) {
      const cancel = panel.querySelector('[data-act="cancelDemolish"]');
      if (cancel) {
        panel.scrollTop += cancel.getBoundingClientRect().top - buttonTop;
        cancel.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  private renderHud(s: GameState) {
    const en = energy(s);
    const cap = materialCap(s);
    const w = s.wave;
    const frac = w.elapsedSec / w.durationSec;
    const stabCls = s.resources.stability < 30 ? 'bad' : s.resources.stability < 60 ? 'warn' : '';
    const injured = s.people.filter((p) => p.injured).length;
    const low = s.people.filter((p) => lowBattery(p)).length;
    const dead = s.people.filter(flat).length;
    const shelter = shelterCounts(s);
    const waiting = needPickup(s).length;
    this.set('hud', `
      <button class="hblock wave" data-act="info:wave"><b>${t('wave')} ${w.number}</b> <span class="phase ph-${w.phase}">${t('phase.' + w.phase)}</span>
        <span class="clock">${fmt(w.elapsedSec)} / ${fmt(w.durationSec)}</span>
        <span class="tod" title="${t('timeOfDay')}">${clock(s).hour >= 20 || clock(s).hour < 6 ? '🌙' : '☀️'} ${t('day')} ${clock(s).day} · ${fmtClock(s)}</span>${s.speed !== 1 ? ` <span class="chip on">${s.speed}x</span>` : ''}
        ${s.playersCount > 1 ? `<span class="chip">👥 ${s.playersCount}</span>` : ''}</button>
      <button class="hblock" data-act="info:materials" title="${t('materials')}">🧱 <b>${Math.floor(s.resources.materials)}</b>/${cap}</button>
      <button class="hblock ${en.ratio < 1 ? 'bad' : ''}" data-act="info:energy" title="${t('energy')}">⚡ <b>${r0(en.generated)}</b>/${r0(en.consumed)}</button>
      <button class="hblock" data-act="info:population" title="${t('population')}">🤖 <b>${idleWorkers(s)}</b> ${t('idleWorkers')} · ${s.people.length} · 🛏 ${shelter.sheltered}/${shelter.places}${shelter.incoming ? ` +${shelter.incoming}` : ''}${injured ? ` <span class="bad">✚${injured}</span>` : ''}${dead ? ` <span class="bad">🪫${dead}</span>` : low ? ` <span class="warn">🔋${low}</span>` : ''}</button>
      <button class="hblock ${stabCls}" data-act="info:stability" title="${t('stability')}">🛡 <b>${r0(s.resources.stability)}%</b></button>
      ${waiting ? `<button class="hblock pick-alert" data-act="pickups">✚ ${waiting === 1 ? t('pick.alert1') : t('pick.alert').replace('{n}', String(waiting))}</button>` : ''}
      ${s.claims > 0 ? `<button class="hblock land-chip" data-act="land:" title="${t('land.claimTitle')}">🧭 <b>${s.claims}</b> ${t(s.claims === 1 ? 'land.chip1' : 'land.chip')}</button>` : ''}
      <button class="cover-btn ${s.cover ? 'on' : activeEvents(s).length ? 'urgent' : ''}" data-act="cover" title="${t('coverAreas')}: ${[...coverSectors(s)].map((x) => t('s.' + x)).join(', ')}">${s.cover ? `⛏ ${t('backToWorkBtn')}` : `🛡 ${t('takeCover')}`}</button>`);
    const segs = PHASES.map((p) => `<div class="seg ph-${p.id}" style="flex:${p.end - p.start}"></div>`).join('');
    this.set('phasebar', `${segs}<div class="cursor" style="left:${(frac * 100).toFixed(2)}%"></div>`);
  }

  private resetCompact() {
    this.compactSelection = 'forecast';
    this.detailsOpen = false;
  }

  private get expandedCard() {
    return compactCard.matches ? this.compactSelection : this.desktopCard;
  }

  private selectCard(name: Section, click = false) {
    if (compactCard.matches) {
      if (click && name === this.compactSelection) this.detailsOpen = !this.detailsOpen;
      this.compactSelection = name;
    } else if (name !== this.desktopCard) {
      this.desktopCard = name;
      try { localStorage.setItem(preferenceKey, name); } catch { /* storage disabled */ }
    }
  }

  private renderSection(name: Section, key: string, summary: string, details: string) {
    const active = this.expandedCard === name;
    const open = active && (!compactCard.matches || this.detailsOpen);
    const header = this.els[name + '-header'];
    header.parentElement!.classList.toggle('mini', !active);
    header.setAttribute('aria-expanded', String(open));
    header.setAttribute('aria-keyshortcuts', key);
    header.setAttribute('aria-pressed', String(active));
    header.title = t('shortcut').replace('{key}', key);
    const caption = t(name) + keyCap(key);
    this.set(name + '-measure', caption);
    const title = `<span class="card-title">${caption}</span>`;
    this.set(name + '-header', title + summary);
    if (name === 'forecast') this.set('forecast-details', open ? details : '');
    else this.els['goals-details'].hidden = !open;
  }

  private renderGoals(card: ReturnType<typeof goalCard>) {
    card.tabs.forEach((html, i) => {
      const id = 'goal-tab-' + i;
      const tab = this.els[id];
      tab.tabIndex = i === card.selected ? 0 : -1;
      tab.setAttribute('aria-selected', String(i === card.selected));
      tab.setAttribute('aria-label', card.labels[i]);
      this.set(id, html);
    });
    this.els['goal-panel'].setAttribute('aria-labelledby', 'goal-tab-' + card.selected);
    this.set('goal-panel', card.panel);
  }

  private renderForecast(s: GameState) {
    const fc = forecast(s);
    const lvl = warningLevel(s);
    const names = s.wave.events.map((e) => t('d.' + e)).join(' + ');
    const mini = this.expandedCard === 'goals';
    let summary = `<b${mini && fc.revealed ? ' class="danger"' : ''}>${mini ? '' : t('forecast.in') + ' '}${fmt(fc.secondsToImpact)}</b>`;
    let body: string;
    if (s.wave.impactTriggered && !s.wave.impactEnded) {
      summary = `<span class="alert">${t('forecast.now')}</span>`;
      body = `<div>${names}</div>`;
    } else if (s.wave.impactEnded) {
      summary = `<b>${mini ? '' : t('nextWave') + ' '}${fmt(s.wave.durationSec - s.wave.elapsedSec)}</b>`;
      body = t('phase.recovery');
    } else if (fc.revealed) {
      body = `<div class="danger">${names}</div>
        ${fc.riskSectors.length ? `<div class="muted">${t('forecast.riskSectors')}: ${fc.riskSectors.map((x) => t('s.' + x)).join(', ')}</div>` : ''}`;
    } else {
      body = `<div class="muted">${lvl === 0 ? t('forecast.unknown') : t('forecast.pending')}</div>`;
    }
    const shelterLine = `<div class="small muted">🛏 ${t(s.people.length === 1 ? 'cover.placesForRobot' : 'cover.placesForRobots').replace('{places}', String(shelterCounts(s).places)).replace('{robots}', String(s.people.length))}</div>`;
    const level = `<div class="lvl">${t('warningLevel')} ${lvl}${s.forcedWarning !== null ? '*' : ''}</div>`;
    this.renderSection('forecast', 'F', summary, level + body + shelterLine);
    const progress = goalProgress(s);
    this.renderSection('goals', 'G', mini ? '' : goalSummary(s, progress), '');
    if (!this.els['goals-details'].hidden) this.renderGoals(goalCard(s, progress, this.goalTab));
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

  private infoCtx(): InfoCtx {
    return { s: this.getState(), tab: this.modalTab, filter: this.modalFilter, theme: this.theme };
  }

  private infoHtml(key: InfoKey): string {
    const c = this.infoCtx();
    return key === 'population' ? populationHtml(c)
      : key === 'materials' ? materialsHtml(c)
      : key === 'energy' ? energyHtml(c)
      : key === 'stability' ? stabilityHtml(c)
      : waveHtml(c);
  }
}
