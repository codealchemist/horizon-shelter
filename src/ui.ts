import { BuildingType, DISASTER_DEFS, DisasterId, PHASES, SECTOR_RECTS, SectorId, TechId } from './config';
import { getLang, Lang, setLang, t } from './i18n';
import { ic, iconize } from './icons';
import { assignJob, releasePerson, restCrew, restIn, restTired, sendToRest, toggleRotate, unassignJob, unpinHome } from './people';
import { Area, areaKey, areaRect, AREAS, inRect, Renderer } from './render';
import { shareReport } from './report';
import { AUTOSAVE, deleteSlot, exportGame, importGame, loadSlot, saveSlot, slotInfo, SLOTS } from './save';
import {
  activeEvents, build, collapse, demolish, energy, forecast, regroup, repair, setCover, skipPhase, startResearch, startWave, triggerManual,
  warningLevel,
} from './sim';
import { addPerson, buildingAtPlot, clock, fmtClock, GameState, homeless, idleWorkers, isTired, materialCap, plotOf, snapshot, totalPlaces, coverSectors } from './state';
import { AssetMode, defaultTheme, defaultsDiff, mergeTheme, saveTheme, Theme } from './theme';
import { esc, fmt, InfoCtx, r0 } from './ui/helpers';
import { energyHtml } from './ui/panels/energy';
import { materialsHtml } from './ui/panels/materials';
import { populationHtml } from './ui/panels/population';
import { stabilityHtml } from './ui/panels/stability';
import { waveHtml } from './ui/panels/wave';
import { reportHtml } from './ui/report';
import { buildPanel, camLabel, devLive, devPanel, graphicsPanel, logPanel, reportsPanel, researchPanel } from './ui/side';

type Tab = 'build' | 'research' | 'reports' | 'log' | 'graphics' | 'dev';
/** The Dev tab exists only in the dev build (`npm run dev`). */
const TABS: Tab[] = import.meta.env.DEV ? ['build', 'research', 'reports', 'log', 'graphics', 'dev'] : ['build', 'research', 'reports', 'log', 'graphics'];
type InfoKey = 'wave' | 'materials' | 'energy' | 'population' | 'stability';
type Modal = { kind: 'menu' } | { kind: 'info'; key: InfoKey } | { kind: 'report'; id: number } | null;

export type View = 'overview' | 'map';

/** A phone held upright: the game asks to be turned sideways and pauses. */
const portraitPhone = matchMedia('(orientation: portrait) and (max-width: 600px) and (pointer: coarse)');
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
  has3d = true;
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
  private pointerBusy = false;
  private graphicsDirty = true;
  gameStarted = false;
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
    renderer.onTap = (plot, person) => {
      if (this.modal) return;
      renderer.selectedPerson = person;
      renderer.selected = person === null && plot ? { sector: plot.sector, slot: plot.slotIndex } : null;
      if (plot || person !== null) { this.setTab('build'); this.drawer(true); }
    };
    const drawerBtn = document.getElementById('drawer-btn')!;
    drawerBtn.innerHTML = ic('layout-sidebar-right');
    this.renderRotate();
    portraitPhone.addEventListener('change', () => this.renderRotate());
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
  get paused() { return this.modal !== null || portraitPhone.matches; }

  /** Landscape phones show the side panel as a drawer from the right (CSS); elsewhere the class does nothing. */
  drawer(open: boolean) {
    document.getElementById('app')!.classList.toggle('drawer-open', open);
  }

  /** The "turn your phone sideways" screen, shown by CSS on upright phones. */
  private renderRotate() {
    const el = document.getElementById('rotate')!;
    el.innerHTML = `<div class="rotate-card">${ic('device-mobile-rotated', 'rotate-ic')}<h2>${t('rotate.title')}</h2><p>${t('rotate.body')}</p>`
      + `${canLockLandscape() ? `<button class="big resume" data-act="landscape">${t('rotate.btn')}</button>` : ''}</div>`;
    document.getElementById('drawer-btn')!.title = t('panels');
  }

  setTab(tab: Tab) {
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
    goLandscape();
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
        goLandscape();
        this.closeModal();
        break;
      }
      case 'menu': this.openModal({ kind: 'menu' }); break;
      case 'resume': if (this.gameStarted) goLandscape(); this.closeModal(); break;
      case 'close': this.closeModal(); break;
      case 'landscape': goLandscape(); break;
      case 'drawer': this.drawer(arg === 'close' ? false : !document.getElementById('app')!.classList.contains('drawer-open')); break;
      case 'forecast': this.els.forecast.classList.toggle('open'); break;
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
      // one person: select (from a building's list), go to a building, rest somewhere, live at work again, leave job
      case 'person': this.renderer.selectedPerson = +arg; this.renderer.selected = null; this.setTab('build'); break;
      case 'pdeselect': this.renderer.selectedPerson = null; break;
      case 'pick': {
        const b = s.buildings.find((x) => x.uid === arg);
        if (!b) break;
        this.renderer.selectedPerson = null;
        if (this.view === 'map' && this.renderer.area && !inRect(areaRect(this.renderer.area), plotOf(b).x, plotOf(b).y)) {
          const wing = SECTOR_RECTS[b.sector].findIndex((r) => inRect(r, plotOf(b).x, plotOf(b).y));
          this.openArea({ sector: b.sector, wing: Math.max(0, wing) });
        }
        this.renderer.selected = { sector: b.sector, slot: b.slotIndex };
        break;
      }
      case 'prestin': {
        const [pid, uid] = arg.split(',');
        const p = s.people.find((q) => q.id === +pid), b = s.buildings.find((x) => x.uid === uid);
        if (p && b) restIn(s, p, b);
        break;
      }
      case 'punpin': { const p = s.people.find((q) => q.id === +arg); if (p) unpinHome(p); break; }
      case 'prelease': { const p = s.people.find((q) => q.id === +arg); if (p) releasePerson(s, p); break; }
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
      case 'save-defaults': if (import.meta.env.DEV) void this.saveDefaults(); break;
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
    this.set('tabs', TABS
      .map((tb) => `<button class="tab ${tb === this.tab ? 'on' : ''}" data-act="tab:${tb}">${t('tab.' + tb)}</button>`).join(''));
    if (this.tab === 'graphics') {
      if (this.graphicsDirty) { this.graphicsDirty = false; this.last.panel = ''; this.set('panel', graphicsPanel(this.theme, this.has3d)); }
      return;
    }
    if (this.tab === 'dev' && import.meta.env.DEV) {
      if (this.graphicsDirty) { this.graphicsDirty = false; this.last.panel = ''; this.last['dev-live'] = ''; this.set('panel', devPanel(this.theme, this.has3d, this.renderer.previewFx)); }
      const live = devLive(s);
      const box = document.getElementById('dev-live');
      if (box && this.last['dev-live'] !== live) { this.last['dev-live'] = live; box.innerHTML = iconize(live); }
      const pre = document.getElementById('snapshot');
      if (pre) pre.textContent = JSON.stringify(snapshot(s), null, 2);
      return;
    }
    const html = this.tab === 'build' ? buildPanel(s, this.renderer.selected, this.theme, this.renderer.selectedPerson)
      : this.tab === 'research' ? researchPanel(s)
      : this.tab === 'reports' ? reportsPanel(s)
      : logPanel(s);
    this.set('panel', html);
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
      <button class="hblock" data-act="info:population" title="${t('population')}">👷 <b>${idleWorkers(s)}</b> ${t('idleWorkers')} · ${s.people.length} · 🛏 ${Math.min(s.people.length, totalPlaces(s))}/${totalPlaces(s)}${injured ? ` <span class="bad">✚${injured}</span>` : ''}${tired ? ` <span class="warn">💤${tired}</span>` : ''}${noHome ? ` <span class="bad">⚠🏠${noHome}</span>` : ''}</button>
      <button class="hblock ${stabCls}" data-act="info:stability" title="${t('stability')}">🛡 <b>${r0(s.resources.stability)}%</b></button>
      <button class="cover-btn ${s.cover ? 'on' : activeEvents(s).length ? 'urgent' : ''}" data-act="cover" title="${t('coverAreas')}: ${[...coverSectors(s)].map((x) => t('s.' + x)).join(', ')}">${s.cover ? `⛏ ${t('backToWorkBtn')}` : `🛡 ${t('takeCover')}`}</button>`);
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
    const shelterLine = `<div class="small muted">🛏 ${t('places')}: ${totalPlaces(s)} · 👷 ${s.people.length}</div>`;
    this.els.forecast.dataset.act = 'forecast';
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
