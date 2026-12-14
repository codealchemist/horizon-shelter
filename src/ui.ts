import {
  BUILDING_TYPES, BUILDINGS, BuildingType, DISASTERS, DisasterId, PHASES, SECTORS, SectorId, TECHS, TechId,
} from './config';
import { getLang, Lang, setLang, t } from './i18n';
import { Renderer } from './render';
import {
  build, canBuild, collapse, demolish, energy, forecast, regroup, repair, repairCost, setWorkers, skipPhase,
  startResearch, startWave, techAvailable, triggerManual, warningLevel,
} from './sim';
import {
  buildCost, buildingAtPlot, GameState, hasTech, idleWorkers, isBuilt, materialCap, popCap, snapshot,
} from './state';
import { AssetMode, defaultTheme, mergeTheme, saveTheme, Theme } from './theme';

type Tab = 'build' | 'research' | 'log' | 'debug' | 'graphics';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (sec: number) => {
  const v = Math.max(0, Math.round(sec));
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
};

const SECTOR_BONUS: Partial<Record<BuildingType, SectorId>> = {
  extractor: 'lowlands', generator: 'north_ridge', detection: 'north_ridge', defense: 'perimeter',
};

export class UI {
  tab: Tab = 'build';
  private panelBusy = false;
  private gameStarted = false;
  private graphicsDirty = true;
  private last: Record<string, string> = {};
  private els: Record<string, HTMLElement> = {};

  constructor(
    public getState: () => GameState,
    public renderer: Renderer,
    public theme: Theme,
    private onNewGame: (players: number, bots: boolean) => void,
  ) {
    for (const id of ['hud', 'phasebar', 'forecast', 'banner', 'ticker', 'tabs', 'panel', 'modal']) {
      this.els[id] = document.getElementById(id)!;
    }
    document.addEventListener('click', (e) => this.onClick(e));
    const panel = this.els.panel;
    panel.addEventListener('pointerdown', () => (this.panelBusy = true));
    window.addEventListener('pointerup', () => setTimeout(() => (this.panelBusy = false), 0));
    panel.addEventListener('input', (e) => this.onThemeInput(e));
    panel.addEventListener('change', (e) => this.onThemeInput(e, true));
    renderer.onTap = (plot) => {
      renderer.selected = plot ? { sector: plot.sector, slot: plot.slotIndex } : null;
      if (plot) this.setTab('build');
    };
    this.showMenu();
  }

  setTab(tab: Tab) {
    this.tab = tab;
    if (tab === 'graphics') this.graphicsDirty = true;
  }

  private set(id: string, html: string) {
    if (this.last[id] === html) return;
    this.last[id] = html;
    this.els[id].innerHTML = html;
  }

  // ── Menu ──────────────────────────────────────────────────────────────────

  showMenu() {
    const lang = getLang();
    this.els.modal.hidden = false;
    this.els.modal.innerHTML = `
      <div class="card menu">
        <h1>${t('title')}</h1>
        <p class="muted">${t('subtitle')}</p>
        <div class="row center">${(['en', 'es'] as Lang[]).map((l) => `<button class="chip ${l === lang ? 'on' : ''}" data-act="lang:${l}">${l.toUpperCase()}</button>`).join('')}</div>
        <div class="menu-grid">
          <button class="big" data-act="new:1">${t('solo')}</button>
          ${[2, 3, 4].map((n) => `<button class="big" data-act="new:${n}">${t('coop')} · ${n} ${t('players')}</button>`).join('')}
        </div>
        <label class="row center"><input type="checkbox" id="menu-bots" checked> ${t('botAllies')}</label>
        ${this.gameStarted ? `<button class="big resume" data-act="resume">▶ ${t('resume')}</button>` : ''}
      </div>`;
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
      case 'new': {
        const bots = (document.getElementById('menu-bots') as HTMLInputElement | null)?.checked ?? true;
        this.els.modal.hidden = true;
        this.gameStarted = true;
        this.onNewGame(+arg, bots);
        break;
      }
      case 'menu': this.showMenu(); break;
      case 'resume': this.els.modal.hidden = true; break;
      case 'lang': setLang(arg as Lang); this.last = {}; this.graphicsDirty = true; if (!this.els.modal.hidden) this.showMenu(); break;
      case 'tab': this.setTab(arg as Tab); break;
      case 'build': if (sel) build(s, arg as BuildingType, sel.sector, sel.slot); break;
      case 'workers': if (selB) setWorkers(s, selB, selB.workers + (arg === '+' ? 1 : -1)); break;
      case 'repair': if (selB) repair(s, selB); break;
      case 'demolish': if (selB) { demolish(s, selB); } break;
      case 'deselect': this.renderer.selected = null; break;
      case 'research': startResearch(s, arg as TechId); break;
      case 'regroup': regroup(s); break;
      case 'zoom': if (arg === 'fit') this.renderer.fit(); else this.renderer.zoomBy(arg === 'in' ? 1.25 : 0.8); break;
      // debug
      case 'speed': s.speed = +arg; break;
      case 'skip': skipPhase(s); break;
      case 'nextwave': startWave(s, s.wave.number + 1); break;
      case 'wave7': startWave(s, 7); break;
      case 'trigger': triggerManual(s, arg === 'combo' ? [...s.wave.events.length > 1 ? s.wave.events : ['earthquake', 'flood'] as DisasterId[]] : [arg as DisasterId]); break;
      case 'warn': s.forcedWarning = arg === 'auto' ? null : +arg; break;
      case 'players': s.playersCount = +arg; s.mode = +arg > 1 ? 'coop' : 'solo'; s.shelter.minSurvivors = +arg; break;
      case 'bots': s.botAllies = !s.botAllies; break;
      case 'collapse': collapse(s); break;
      case 'addmat': s.resources.materials = Math.min(materialCap(s), s.resources.materials + 100); break;
      case 'addenergy': s.resources.baseEnergy += 25; break;
      case 'addpop': s.resources.populationTotal += 3; break;
      case 'fullstab': s.resources.stability = 100; break;
      case 'instant': s.instantBuild = !s.instantBuild; break;
      case 'copy': navigator.clipboard?.writeText(JSON.stringify(snapshot(s), null, 2)); break;
      // graphics
      case 'layer': {
        const k = arg as keyof Theme['layers'];
        this.theme.layers[k] = !this.theme.layers[k]; this.saveTheme(); break;
      }
      case 'fx': this.renderer.previewFx = arg === 'combo' ? ['earthquake', 'flood'] : arg === 'stop' ? [] : [arg as DisasterId]; this.graphicsDirty = true; break;
      case 'theme-export': this.exportTheme(); break;
      case 'theme-import': (document.getElementById('theme-file') as HTMLInputElement).click(); break;
      case 'theme-reset': this.applyTheme(defaultTheme()); break;
    }
  }

  // ── Theme editing ─────────────────────────────────────────────────────────

  private saveTheme() { saveTheme(this.theme); }

  private applyTheme(next: Theme) {
    Object.assign(this.theme, next);
    this.renderer.theme = this.theme;
    this.saveTheme();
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
        reader.onload = () => { st.dataUrl = String(reader.result); st.mode = 'upload'; this.saveTheme(); this.graphicsDirty = true; };
        reader.readAsDataURL(el.files[0]);
      }
    } else if (kind === 'import' && committed && el.files?.[0]) {
      el.files[0].text().then((txt) => {
        try { this.applyTheme(mergeTheme(this.theme, JSON.parse(txt))); } catch { alert('Invalid theme JSON'); }
      });
    }
    if (committed || kind !== 'b' || prop !== 'url') this.saveTheme();
  }

  // ── Per-frame update ──────────────────────────────────────────────────────

  update() {
    const s = this.getState();
    this.renderHud(s);
    this.renderForecast(s);
    this.renderBanner(s);
    this.renderTicker(s);
    this.set('tabs', (['build', 'research', 'log', 'debug', 'graphics'] as Tab[])
      .map((tb) => `<button class="tab ${tb === this.tab ? 'on' : ''}" data-act="tab:${tb}">${t('tab.' + tb)}</button>`).join(''));
    if (this.panelBusy) return;
    if (this.tab === 'graphics') {
      if (this.graphicsDirty) { this.graphicsDirty = false; this.last.panel = ''; this.set('panel', this.graphicsPanel()); }
      return;
    }
    const html = this.tab === 'build' ? this.buildPanel(s)
      : this.tab === 'research' ? this.researchPanel(s)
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
    const enCls = en.ratio < 1 ? 'bad' : '';
    this.set('hud', `
      <div class="wave"><b>${t('wave')} ${w.number}</b> <span class="phase ph-${w.phase}">${t('phase.' + w.phase)}</span>
        <span class="clock">${fmt(w.elapsedSec)} / ${fmt(w.durationSec)}</span>${s.speed !== 1 ? ` <span class="chip on">${s.speed}x</span>` : ''}
        ${s.playersCount > 1 ? `<span class="chip">👥 ${s.playersCount}</span>` : ''}</div>
      <div class="res">
        <span title="${t('materials')}">🧱 <b>${Math.floor(s.resources.materials)}</b>/${cap}</span>
        <span class="${enCls}" title="${t('energy')}">⚡ <b>${Math.round(en.generated)}</b>/${Math.round(en.consumed)}</span>
        <span title="${t('population')}">👷 <b>${idleWorkers(s)}</b> ${t('idleWorkers')} · ${s.resources.populationTotal}/${popCap(s)}</span>
        <span class="${stabCls}" title="${t('stability')}">🛡 <b>${Math.round(s.resources.stability)}%</b></span>
      </div>`);
    // phase bar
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
    this.set('forecast', `<div class="title">${t('forecast')} <span class="lvl">${t('warningLevel')} ${lvl}${s.forcedWarning !== null ? '*' : ''}</span></div>${body}`);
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

  // ── Panels ────────────────────────────────────────────────────────────────

  private buildPanel(s: GameState): string {
    const sel = this.renderer.selected;
    if (!sel) {
      const en = energy(s);
      return `<p class="muted">${t('selectPlot')}</p>
        <div class="stats">
          <div>${t('energy')}: ${Math.round(en.generated)} / ${Math.round(en.consumed)} ${en.ratio < 1 ? `<span class="bad">· ${t('powerLow')} (${Math.round(en.ratio * 100)}%)</span>` : ''}</div>
          <div>${t('population')}: ${s.resources.populationTotal} (${idleWorkers(s)} ${t('idleWorkers')})</div>
          <div>${t('maxWave')}: ${s.metrics.maxWave} · ${t('collapses')}: ${s.metrics.collapses} · ${t('mitigated')}: ${Math.round(s.metrics.damageMitigated)}</div>
        </div>`;
    }
    const b = buildingAtPlot(s, sel.sector, sel.slot);
    const head = `<div class="row between"><b>${t('s.' + sel.sector)} · #${sel.slot + 1}</b><button class="x" data-act="deselect">✕</button></div>`;
    if (!b) {
      const items = BUILDING_TYPES.filter((ty) => BUILDINGS[ty].buildable).map((ty) => {
        const def = BUILDINGS[ty];
        const bonus = SECTOR_BONUS[ty] === sel.sector ? '<span class="good">★</span>' : '';
        const ok = canBuild(s, ty);
        return `<button class="bitem" data-act="build:${ty}" ${ok ? '' : 'disabled'}>
          <span class="dot" style="background:${this.theme.buildings[ty].color}"></span>
          <span class="name">${t('b.' + ty)} ${bonus}<small>${t('bd.' + ty)}</small></span>
          <span class="meta">🧱${buildCost(s, ty)} · ⚡${def.energy > 0 ? '+' : ''}${def.energy} · ${def.buildTime}s</span>
        </button>`;
      }).join('');
      return `${head}<div class="muted">${t('emptyPlot')}</div><div class="blist">${items}</div>`;
    }
    const def = BUILDINGS[b.type];
    const built = isBuilt(b);
    const rc = repairCost(b);
    const status = !built ? `${t('underConstruction')} ${Math.round(b.progress * 100)}%`
      : b.repairing ? t('repairing') : '';
    return `${head}
      <h3><span class="dot" style="background:${this.theme.buildings[b.type].color}"></span> ${t('b.' + b.type)}</h3>
      <p class="muted">${t('bd.' + b.type)}</p>
      <div class="stats">
        <div>${t('hp')}: ${Math.round(b.hp)}/${b.maxHp} ${status ? `· <i>${status}</i>` : ''}</div>
        <div>⚡ ${def.energy > 0 ? '+' : ''}${def.energy}</div>
      </div>
      <div class="row">${t('workers')}:
        <button data-act="workers:-" ${b.workers <= 0 ? 'disabled' : ''}>−</button>
        <b>${b.workers}/${def.maxWorkers}</b>
        <button data-act="workers:+" ${b.workers >= def.maxWorkers || idleWorkers(s) <= 0 ? 'disabled' : ''}>+</button>
        <span class="muted">(${idleWorkers(s)} ${t('idleWorkers')})</span>
      </div>
      <div class="row">
        ${built && b.hp < b.maxHp && !b.repairing ? `<button data-act="repair" ${s.resources.materials < rc ? 'disabled' : ''}>🔧 ${t('repair')} (🧱${rc})</button>` : ''}
        ${b.type !== 'main_shelter' ? `<button class="danger-btn" data-act="demolish">${t('demolish')}</button>` : ''}
      </div>`;
  }

  private researchPanel(s: GameState): string {
    const branches: [string, TechId[]][] = [
      ['det', ['det_1', 'det_2', 'det_3']],
      ['eng', ['eng_1', 'eng_2', 'eng_3']],
      ['pwr', ['pwr_1', 'pwr_2']],
    ];
    const active = s.activeResearch;
    const top = active
      ? `<div class="research-active">${t('researching')}: <b>${t('t.' + active.id)}</b>
          <div class="bar"><div style="width:${(active.progress * 100).toFixed(1)}%"></div></div></div>`
      : '';
    return top + branches.map(([br, ids]) => `
      <h4>${t('branch.' + br)}</h4>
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
        return `<div class="tech ${done ? 'done' : ''}"><div><b>${t('t.' + id)}</b> <small class="muted">${id}</small>
          <div class="muted">${t('td.' + id)}</div>${note ? `<div class="warn">${note}</div>` : ''}</div>${btn}</div>`;
      }).join('')}`).join('');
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
      <h4>${t('layers')}</h4>
      <div class="row wrap">${chip('layer:grid', t('grid'), th.layers.grid)}${chip('layer:labels', t('labels'), th.layers.labels)}${chip('layer:workers', t('showWorkers'), th.layers.workers)}</div>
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
