// The UI class: its state, the modals and what is redrawn each frame. The HTML comes from the files in `src/ui/`, clicks are
// handled in `src/ui/actions/` and keys in `src/ui/keys.ts`.
import { inRect, SECTOR_RECTS, SectorId } from './config';
import { t } from './i18n';
import { ic, iconize } from './icons';
import { Install } from './install';
import { regionRect } from './regions';
import { Area, Renderer } from './render';
import { importGame } from './save';
import { sound } from './sound';
import { GameState, Plot } from './state';
import { saveTheme, Theme } from './theme';
import { disabledAction, runAction } from './ui/actions/index';
import { areaAt } from './ui/areas';
import { compactCard, forecastHtml, readForecastExpanded, saveForecastExpanded } from './ui/forecast';
import { goalCard, goalSummary } from './ui/goal';
import { bannerHtml, hudHtml, phasebarHtml, tickerHtml } from './ui/hud';
import { runShortcut } from './ui/keys';
import { renderLive } from './ui/live';
import { MenuConfirm } from './ui/menu';
import { Modal, modalHtml, modalKey } from './ui/modals';
import { goLandscape, portraitPhone, rotateHtml } from './ui/screen';
import { signalNote } from './ui/side/robot';
import { renderSidePanel, Tab, tabsHtml } from './ui/sidePanel';
import { onThemeInput } from './ui/themeEdit';
import { View, viewbarHtml } from './ui/viewbar';

export { readForecastExpanded } from './ui/forecast';

export class UI {
  tab: Tab = 'build';
  requestRedraw?: () => void;
  /** Overview = display-only 3D city; map = the interactive 2D map. */
  view: View = 'overview';
  /** Set by main once the 3D world is up. */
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
  confirmUid: string | null = null;
  /** The menu action waiting for a yes, because it replaces or erases a game. */
  menuConfirm: MenuConfirm | null = null;
  /** The menu's "Bot allies" checkbox: kept here so writing the menu again doesn't tick it back. */
  menuBots = true;
  private pointerBusy = false;
  private updateDeferred = false;
  private pressedDisabled: HTMLElement | null = null;
  graphicsDirty = true;
  gameStarted = false;
  flash = '';
  installSteps = false;
  /** Build panel: build the next building reinforced; the offered region picked in the claim list (it glows on the minimap). */
  reinforced = false;
  offer: string | null = null;
  /** The Build tab lists the damaged robots that need pickup (opened from the header's alert). */
  pickups = false;
  private desktopExpanded = readForecastExpanded();
  private compactExpanded = true;
  last: Record<string, string> = {};
  els: Record<string, HTMLElement> = {};

  constructor(
    public getState: () => GameState,
    public renderer: Renderer,
    public theme: Theme,
    private onNewGame: (players: number, bots: boolean) => void,
    private onLoadState: (s: GameState) => void,
    public install: Install,
  ) {
    for (const id of ['hud', 'phasebar', 'forecast-header', 'forecast-info', 'goals', 'impact-clock', 'banner', 'ticker', 'signal-note', 'tabs', 'panel', 'modal', 'viewbar', 'view-hint', 'pip-btn']) {
      this.els[id] = document.getElementById(id)!;
    }
    const insets = new ResizeObserver(() => {
      if (this.view === 'map') this.renderer.measureInsets();
    });
    insets.observe(this.els.viewbar);
    insets.observe(this.els['impact-clock']);
    document.addEventListener('click', (e) => this.onClick(e));
    // Don't swap DOM under a pressed pointer, or the click is lost.
    document.addEventListener('pointerdown', () => (this.pointerBusy = true));
    window.addEventListener('pointerup', () => setTimeout(() => this.releasePointer(), 0));
    // Browsers send no click from a switched-off button, only the pointer events.
    document.addEventListener('pointerdown', (e) => this.onPointer(e));
    document.addEventListener('pointerup', (e) => this.onPointer(e));
    for (const type of ['pointerdown', 'pointerup', 'click', 'keydown']) document.addEventListener(type, () => sound.unlock(), true);
    const panel = this.els.panel;
    panel.addEventListener('input', (e) => this.onSoundInput(e));
    panel.addEventListener('change', (e) => this.onSoundInput(e, true));
    panel.addEventListener('input', (e) => onThemeInput(this, e.target as HTMLInputElement, false));
    panel.addEventListener('change', (e) => onThemeInput(this, e.target as HTMLInputElement, true));
    this.els.modal.addEventListener('change', (e) => this.onModalChange(e));
    window.addEventListener('keydown', (e) => this.onKey(e));
    // Map taps pick plots; robots are picked from a building's list (or the Robots panel).
    renderer.onTap = (plot) => this.onMapTap(plot);
    const drawerBtn = document.getElementById('drawer-btn')!;
    drawerBtn.innerHTML = ic('layout-sidebar-right');
    this.renderRotate();
    portraitPhone.addEventListener('change', () => this.renderRotate());
    this.openModal({ kind: 'menu' });
    install.onChange = () => { if (this.modal?.kind === 'menu') this.renderModal(); };
  }

  private onMapTap(plot: Plot | null) {
    if (this.modal) return;
    this.confirmUid = null;
    this.renderer.selectedPerson = null;
    this.renderer.selected = plot ? { sector: plot.sector, slot: plot.slotIndex } : null;
    this.offer = null;
    this.pickups = false;
    if (plot) { this.setTab('build'); this.drawer(true); sound.play('select'); }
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
    sound.play('select');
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
    if (id) sound.play('select');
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

  /** Show the robot’s area and ring the robot, leaving the pickup list open. */
  focusRobot(id: number): boolean {
    const p = this.getState().people.find((q) => q.id === id);
    if (!p) return false;
    this.openArea(areaAt(this.getState(), p.x, p.y));
    this.renderer.selectedPerson = id;
    this.drawer(false);
    return true;
  }

  private viewbar(s: GameState): string {
    return viewbarHtml(s, this.view, this.renderer.area);
  }

  /** The game (clock, events, animations) is frozen while any modal is open. */
  get paused() { return this.modal !== null || portraitPhone.matches; }

  /** Landscape phones show the side panel as a drawer from the right (CSS); elsewhere the class does nothing. */
  drawer(open: boolean) {
    if (!open) this.confirmUid = null;
    document.getElementById('app')!.classList.toggle('drawer-open', open);
  }

  /** Whether the open drawer covers the game. The class alone isn't enough: only small landscape screens have a drawer. */
  drawerCovers() {
    return getComputedStyle(document.getElementById('drawer-scrim')!).display !== 'none';
  }

  /** The "turn your phone sideways" screen, shown by CSS on upright phones. */
  private renderRotate() {
    this.requestRedraw?.();
    document.getElementById('rotate')!.innerHTML = rotateHtml();
    document.getElementById('drawer-btn')!.title = t('panels');
  }

  setTab(tab: Tab) {
    this.confirmUid = null;
    this.tab = tab;
    if (tab === 'graphics' || tab === 'dev') this.graphicsDirty = true;
  }

  set(id: string, html: string) {
    if (this.last[id] === html) return;
    const root = this.els[id];
    const livePanel = id === 'panel' && (this.tab === 'build' || this.tab === 'research');
    const live = livePanel || ['hud', 'phasebar', 'goals', 'impact-clock', 'forecast-info', 'banner'].includes(id);
    renderLive(root, iconize(html), live);
    this.last[id] = html;
  }

  // ── Modals ────────────────────────────────────────────────────────────────

  openModal(m: Modal) {
    this.modal = m;
    this.requestRedraw?.();
    this.installSteps = false;
    this.modalTab = '';
    this.modalFilter = 'all';
    this.menuConfirm = null;
    this.menuBots = true;
    this.renderModal();
  }

  closeModal() {
    if (!this.gameStarted) return; // the start menu stays until a game begins
    this.modal = null;
    this.requestRedraw?.();
    this.menuConfirm = null;
    this.els.modal.hidden = true;
    this.els.modal.innerHTML = '';
  }

  renderModal() {
    const m = this.modal;
    if (!m) return;
    this.els.modal.hidden = false;
    const key = modalKey(m, this.modalTab);
    const prev = this.els.modal.querySelector<HTMLElement>('.card');
    const keep = prev && prev.dataset.key === key ? prev.scrollTop : 0;
    this.els.modal.innerHTML = iconize(modalHtml(this, m));
    const card = this.els.modal.querySelector<HTMLElement>('.card');
    if (card) { card.dataset.key = key; card.scrollTop = keep; }
  }

  /** Opens a confirmation in the menu, with Cancel focused. With null, cancels the open one and returns to its button. */
  confirmInMenu(ask: MenuConfirm | null) {
    const back = this.menuConfirm;
    this.menuConfirm = ask;
    this.renderModal();
    const focus = ask ? 'cancelmenu' : back?.data;
    this.els.modal.querySelector<HTMLElement>(`[data-act="${focus}"]`)?.focus({ preventScroll: true });
    this.els.modal.querySelector('.menu-confirm')?.scrollIntoView({ block: 'nearest' });
  }

  private onModalChange(e: Event) {
    const el = e.target as HTMLInputElement;
    if (el.id === 'menu-bots') this.menuBots = el.checked;
    if (el.id !== 'game-file' || !el.files?.[0]) return;
    importGame(el.files[0]).then((st) => this.loadState(st)).catch((err) => {
      this.flash = `${t('loadFailed')}: ${err.message}`;
      this.renderModal();
    });
  }

  /** From the menu: a new game with this many players. */
  startGame(players: number, bots: boolean) {
    this.beginGame(() => this.onNewGame(players, bots));
  }

  loadState(st: GameState) {
    this.beginGame(() => this.onLoadState(st));
    this.renderer.selected = null;
  }

  private beginGame(start: () => void) {
    this.gameStarted = true;
    this.flash = '';
    this.confirmUid = null;
    start();
    goLandscape();
    this.closeModal();
  }

  /** After a change of language: everything is written again. */
  redrawAll() {
    this.last = {};
    this.graphicsDirty = true;
    this.menuConfirm = null;
    this.renderRotate();
    this.renderModal();
  }

  /** An order given from inside an info panel (cover, regroup) shows its result there at once. */
  refreshInfo() {
    if (this.modal?.kind !== 'info') return;
    this.renderModal();
    this.requestRedraw?.();
  }

  // ── Keys, clicks and inputs ───────────────────────────────────────────────

  private releasePointer() {
    this.pointerBusy = false;
    if (!this.updateDeferred) return;
    this.updateDeferred = false;
    this.requestRedraw?.();
  }

  private onKey(e: KeyboardEvent) { runShortcut(this, e); }

  toggleBadges() {
    this.theme.layers.badges = !this.theme.layers.badges;
    this.themeChanged();
  }

  /** A press and release on the same switched-off action: it was tried and nothing happens. */
  private onPointer(e: PointerEvent) {
    const el = disabledAction(e.target);
    if (e.type === 'pointerdown') this.pressedDisabled = el;
    else if (el && el === this.pressedDisabled) sound.play('rejected');
  }

  private onClick(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (el && !(el as HTMLButtonElement).disabled) runAction(this, el.dataset.act ?? '');
  }

  /** Saves the theme and redraws the Graphics or Dev tab. */
  themeChanged() {
    saveTheme(this.theme);
    this.requestRedraw?.();
    this.graphicsDirty = true;
  }

  applyTheme(next: Theme) {
    Object.assign(this.theme, next);
    this.renderer.theme = this.theme;
    this.themeChanged();
  }

  /** Set by main once the 3D world is up: fly the overview back to the starting land. */
  onHome: () => void = () => {};
  /** Set by main once the 3D world is up: the overview at a fixed size (for the share images). */
  capture: ((w: number, h: number) => HTMLCanvasElement) | null = null;

  /** The volume slider. It isn't part of the theme; letting go of it plays a sample. */
  private onSoundInput(e: Event, committed = false) {
    const el = e.target as HTMLInputElement;
    if (el.dataset.sound !== 'volume') return;
    sound.setVolume(+el.value / 100);
    if (committed) sound.play('order');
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
    if (this.pointerBusy) {
      // While paused there is no periodic update to retry after the click.
      this.updateDeferred = this.paused;
      return;
    }
    this.set('hud', hudHtml(s));
    this.set('phasebar', phasebarHtml(s));
    this.renderForecast(s);
    this.renderBanner(s);
    this.set('ticker', tickerHtml(s));
    this.set('signal-note', signalNote(s));
    this.set('viewbar', this.viewbar(s));
    this.set('view-hint', t('view.hint'));
    if (this.els['pip-btn'].title !== t('view.pip')) this.els['pip-btn'].title = t('view.pip');
    this.set('tabs', tabsHtml(this.tab));
    renderSidePanel(this, s);
  }

  toggleForecast() {
    if (compactCard.matches) {
      this.compactExpanded = !this.compactExpanded;
      return;
    }
    this.desktopExpanded = !this.desktopExpanded;
    saveForecastExpanded(this.desktopExpanded);
  }

  private renderForecast(s: GameState) {
    const expanded = compactCard.matches ? this.compactExpanded : this.desktopExpanded;
    const header = this.els['forecast-header'];
    if (header.ariaExpanded !== String(expanded)) header.setAttribute('aria-expanded', String(expanded));
    this.set('forecast-header', `<span>${t('forecast')}</span><span>${t('goals')}</span><i aria-hidden="true"></i>`);
    const { summary, details } = forecastHtml(s);
    this.set('impact-clock', summary);
    this.set('forecast-info', summary + (expanded ? details : ''));
    this.set('goals', expanded ? goalCard(s) : goalSummary(s));
  }

  private renderBanner(s: GameState) {
    const hidden = !s.shelter.inRecoveryMode;
    if (this.els.banner.hidden !== hidden) this.els.banner.hidden = hidden;
    if (hidden) return;
    this.set('banner', bannerHtml(s));
  }
}
