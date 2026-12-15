import { iconImage, IconName } from './icons';
import { bakeSatellite, drawRoof, SatelliteGround } from './satellite';
import { BuildingType, DISASTER_DEFS, DisasterId, PLOT_SIZE, SECTOR_RECTS, SECTORS, SectorId, WORLD } from './config';
import { droneTargets } from './bots';
import { t } from './i18n';
import { activeEvents, energy, forecast } from './sim';
import { clinicBeds, defenseRadius, insideAt, reservedAt } from './people';
import {
  Building, buildingAtPlot, emergencyRepair, GameState, isActive, isBuilt, lacksCrew, occupants, personColor, places, planePose, Plot, plotAt, PLOTS,
  protection, sectorAt, struckSectors,
} from './state';
import { imageFor, Theme } from './theme';

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; kind: string; size: number }

const DRONE_COLORS = ['#4ee1c1', '#ffb347', '#ff6b9d'];

/** One area of the map: a sector, or one wing of the split Perimeter. */
export interface Area { sector: SectorId; wing: number }
export const AREAS: Area[] = [
  { sector: 'north_ridge', wing: 0 }, { sector: 'perimeter', wing: 0 }, { sector: 'center', wing: 0 },
  { sector: 'perimeter', wing: 1 }, { sector: 'lowlands', wing: 0 },
];
export const areaRect = (a: Area) => SECTOR_RECTS[a.sector][a.wing];
export const areaKey = (a: Area) => `${a.sector}:${a.wing}`;
export const inRect = (r: { x: number; y: number; w: number; h: number }, x: number, y: number) =>
  x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

export class Renderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  cam = { x: WORLD.w / 2, y: WORLD.h / 2, zoom: 0.6 };
  dpr = 1;
  selected: { sector: SectorId; slot: number } | null = null;
  /** Id of the person selected on the map or in a panel (null: none). */
  selectedPerson: number | null = null;
  previewFx: DisasterId[] = [];
  /** A tap on the map: the person under it (if any, they win), else the plot. */
  onTap: (plot: Plot | null, person: number | null) => void = () => {};
  /** When set, the map shows only this area and the camera stays inside it. */
  area: Area | null = null;

  private particles: Particle[] = [];
  private fissures: { pts: [number, number][] }[] = [];
  private bolts: { pts: [number, number][]; life: number }[] = [];
  private drones: { x: number; y: number }[] = [];
  private decor: { x: number; y: number; r: number; s: SectorId }[] = [];
  /** Satellite-style ground, baked in the background after start-up. */
  private sat: SatelliteGround | null = null;
  private fxLevel = 0; // smoothed 0..1
  /** Animation clock: only advances while the game runs, so pausing freezes every animation. */
  private clock = 0;
  private lastDt = 0;
  private disp = new Map<number, { x: number; y: number }>();
  private userMoved = false; // auto-fit on resize until the player pans/zooms
  private pointers = new Map<number, { x: number; y: number }>();
  private drag: { x: number; y: number; moved: boolean; pinch?: number } | null = null;

  constructor(canvas: HTMLCanvasElement, public theme: Theme) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.genDecor();
    this.sat = bakeSatellite(matchMedia('(pointer: coarse)').matches ? 1.25 : 1.5, () => {});
    this.bindInput();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    this.fit();
  }

  // ── Camera & input ────────────────────────────────────────────────────────

  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = this.canvas.getBoundingClientRect();
    this.size = { w: r.width, h: r.height };
    this.canvas.width = Math.max(1, Math.round(r.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * this.dpr));
    this.measureInsets(false);
    if (!this.userMoved) this.fit();
  }

  /** Canvas size in CSS px, cached on resize so drawing never forces a layout. */
  private size = { w: 0, h: 0 };
  /** Space covered by overlays (forecast card on top, area bar below), in CSS px. */
  private insets = { top: 0, bottom: 0 };

  /**
   * Measure the overlays the area card must avoid. Called on resize and by the UI after it
   * redraws (a few times a second), never from the draw loop. Refits if the space changed
   * and the player hasn't moved the camera.
   */
  measureInsets(refit = true) {
    const c = this.canvas.getBoundingClientRect();
    if (c.width < 2) return;
    const below = (id: string) => {
      const el = document.getElementById(id);
      const r = el?.getBoundingClientRect();
      return r && r.height > 0 ? r : null;
    };
    const fc = below('forecast');
    const bar = below('viewbar');
    const next = {
      top: fc ? Math.max(14, fc.bottom - c.top + 10) : 14,
      bottom: bar && bar.top > c.top + c.height / 2 ? Math.max(14, c.bottom - bar.top + 10) : 14,
    };
    const changed = Math.abs(next.top - this.insets.top) > 2 || Math.abs(next.bottom - this.insets.bottom) > 2;
    this.insets = next;
    if (changed && refit && !this.userMoved) this.fit();
  }

  /** Screen space (CSS px) the area card may use: the canvas minus the forecast card and area bar. */
  private viewBox() {
    const { w, h } = this.size;
    const ins = this.area ? { top: this.insets.top, bottom: this.insets.bottom, left: 14, right: 14 } : { top: 0, bottom: 0, left: 0, right: 0 };
    return { W: w, H: h, left: ins.left, top: ins.top, right: w - ins.right, bottom: h - ins.bottom };
  }

  /** Zoom that fits the current area (or the whole world) in the canvas. */
  private fitZoom() {
    const v = this.viewBox();
    if (!this.area) return Math.min(v.W / WORLD.w, v.H / WORLD.h) * 0.96;
    const r = areaRect(this.area);
    return Math.min(3, Math.min((v.right - v.left) / r.w, (v.bottom - v.top) / r.h));
  }

  fit() {
    this.userMoved = false;
    const v = this.viewBox();
    if (v.W < 2) return;
    this.cam.zoom = this.fitZoom();
    const r = this.area ? areaRect(this.area) : { x: 0, y: 0, w: WORLD.w, h: WORLD.h };
    // centre the area inside the free view box, not the whole canvas
    this.cam.x = r.x + r.w / 2 - ((v.left + v.right) / 2 - v.W / 2) / this.cam.zoom;
    this.cam.y = r.y + r.h / 2 - ((v.top + v.bottom) / 2 - v.H / 2) / this.cam.zoom;
  }

  /** Show only one area of the map (null = the whole map). */
  setArea(a: Area | null) {
    this.area = a;
    if (this.selected && a) {
      const p = plotAt(this.selected.sector, this.selected.slot);
      if (!p || !inRect(areaRect(a), p.x, p.y)) this.selected = null;
    }
    this.fit();
  }

  /** Keep the camera inside the current area: no zooming out past it, no panning away from it. */
  private clampCam() {
    if (!this.area) return;
    const v = this.viewBox();
    if (v.W < 2) return;
    const r = areaRect(this.area);
    const z = (this.cam.zoom = Math.max(this.fitZoom(), this.cam.zoom));
    // screen(x) = (x - cam) * z + W/2. While the area is larger than the view box its edges may not
    // move inside the box; while it is smaller it stays centred in the box.
    const axis = (cam: number, r0: number, len: number, lo: number, hi: number, half: number) => {
      if (len * z <= hi - lo) return r0 + len / 2 - ((lo + hi) / 2 - half) / z;
      const least = r0 + (half - lo) / z;        // left/top edge sits on the box edge
      const most = r0 + len - (hi - half) / z;   // right/bottom edge sits on the box edge
      return Math.min(most, Math.max(least, cam));
    };
    this.cam.x = axis(this.cam.x, r.x, r.w, v.left, v.right, v.W / 2);
    this.cam.y = axis(this.cam.y, r.y, r.h, v.top, v.bottom, v.H / 2);
  }

  zoomBy(f: number, sx?: number, sy?: number) {
    const r = this.canvas.getBoundingClientRect();
    const px = sx ?? r.width / 2;
    const py = sy ?? r.height / 2;
    this.userMoved = true;
    const before = this.toWorld(px, py);
    this.cam.zoom = Math.max(0.2, Math.min(3, this.cam.zoom * f));
    const after = this.toWorld(px, py);
    this.cam.x += before.x - after.x;
    this.cam.y += before.y - after.y;
    this.clampCam();
  }

  toWorld(sx: number, sy: number) {
    const r = this.canvas.getBoundingClientRect();
    return { x: (sx - r.width / 2) / this.cam.zoom + this.cam.x, y: (sy - r.height / 2) / this.cam.zoom + this.cam.y };
  }

  private bindInput() {
    const c = this.canvas;
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = c.getBoundingClientRect();
      this.zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });

    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) this.drag = { x: e.clientX, y: e.clientY, moved: false };
      else if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.drag = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, moved: true, pinch: Math.hypot(a.x - b.x, a.y - b.y) };
      }
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId) || !this.drag) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size >= 2 && this.drag.pinch) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const r = c.getBoundingClientRect();
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        this.zoomBy(d / this.drag.pinch, mx - r.left, my - r.top);
        this.cam.x -= (mx - this.drag.x) / this.cam.zoom;
        this.cam.y -= (my - this.drag.y) / this.cam.zoom;
        this.drag = { x: mx, y: my, moved: true, pinch: d };
        return;
      }
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      if (!this.drag.moved && Math.hypot(dx, dy) < 6) return;
      this.drag.moved = true;
      this.userMoved = true;
      this.cam.x -= dx / this.cam.zoom;
      this.cam.y -= dy / this.cam.zoom;
      this.drag.x = e.clientX; this.drag.y = e.clientY;
    });
    const up = (e: PointerEvent) => {
      const wasTap = this.drag && !this.drag.moved && this.pointers.size === 1;
      this.pointers.delete(e.pointerId);
      if (wasTap) {
        const r = c.getBoundingClientRect();
        const w = this.toWorld(e.clientX - r.left, e.clientY - r.top);
        const h = PLOT_SIZE / 2;
        const p = PLOTS.find((pl) => Math.abs(pl.x - w.x) <= h && Math.abs(pl.y - w.y) <= h
          && (!this.area || inRect(areaRect(this.area), pl.x, pl.y))) ?? null;
        this.onTap(p, this.personAt(w.x, w.y));
      }
      if (this.pointers.size === 0) this.drag = null;
      else if (this.pointers.size === 1) {
        const [a] = [...this.pointers.values()];
        this.drag = { x: a.x, y: a.y, moved: true };
      }
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  }

  // ── Decoration ────────────────────────────────────────────────────────────

  private genDecor() {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const s of SECTORS) {
      for (const r of SECTOR_RECTS[s]) {
        const n = Math.round((r.w * r.h) / 9000);
        for (let i = 0; i < n; i++) this.decor.push({ x: r.x + rnd() * r.w, y: r.y + rnd() * r.h, r: 2 + rnd() * 6, s });
      }
    }
    for (let i = 0; i < 9; i++) {
      const r = i % 2 ? SECTOR_RECTS.center[0] : SECTOR_RECTS.perimeter[i % 4 < 2 ? 0 : 1];
      let x = r.x + rnd() * r.w, y = r.y + rnd() * r.h;
      const pts: [number, number][] = [[x, y]];
      for (let k = 0; k < 6; k++) { x += (rnd() - 0.5) * 80; y += (rnd() - 0.3) * 50; pts.push([x, y]); }
      this.fissures.push({ pts });
    }
  }

  // ── Main draw ─────────────────────────────────────────────────────────────

  draw(s: GameState, dt: number) {
    const { ctx, canvas } = this;
    const events = [...new Set([...activeEvents(s), ...this.previewFx])];
    const target = events.length ? 1 : 0;
    this.fxLevel += (target - this.fxLevel) * Math.min(1, dt * 1.5);
    const fx = this.fxLevel * this.theme.fxIntensity;
    this.clock += dt;
    this.lastDt = dt;
    const time = this.clock;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#12161c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const cw = canvas.width / this.dpr, ch = canvas.height / this.dpr;
    let shakeX = 0, shakeY = 0;
    if (events.includes('earthquake') && fx > 0.05 && dt > 0) {
      shakeX = (Math.random() - 0.5) * 14 * fx;
      shakeY = (Math.random() - 0.5) * 10 * fx;
    }
    this.clampCam();
    const z = this.cam.zoom * this.dpr;
    ctx.setTransform(z, 0, 0, z, (cw / 2 - this.cam.x * this.cam.zoom + shakeX) * this.dpr, (ch / 2 - this.cam.y * this.cam.zoom + shakeY) * this.dpr);
    const area = this.area ? areaRect(this.area) : null;
    if (area) {
      // the selected area floats as a card; nothing outside it is drawn
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 30;
      ctx.fillStyle = this.theme.sectors[this.area!.sector];
      ctx.beginPath(); ctx.roundRect(area.x, area.y, area.w, area.h, 14); ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.beginPath(); ctx.roundRect(area.x, area.y, area.w, area.h, 14); ctx.clip();
    }

    this.drawSectors(s, time);
    if (events.includes('earthquake')) this.drawFissures(fx);
    if (events.includes('flood')) this.drawFlood(fx, time);
    if (this.theme.layers.grid) this.drawPlots(s);
    this.drawPowerLines(s, time);
    if (this.theme.layers.coverage) this.drawCoverage(s);
    for (const b of s.buildings) this.drawBuilding(b, time);
    if (this.theme.layers.workers) { this.drawPeople(s, dt, time, events); this.drawDrones(s, dt, time); }
    this.drawPlane(s);
    this.drawBadges(s);
    if (this.theme.layers.labels) this.drawLabels();
    this.drawSelection(time);
    this.updateParticles(events, fx, dt);
    this.drawParticles();
    if (area) ctx.restore();

    // screen-space overlays
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawOverlays(events, fx, cw, ch, dt, time);
  }

  /** True when the map shows the satellite ground and rooftops. */
  private get satellite() { return this.theme.layers.satellite && !!this.sat?.ready; }

  private drawSectors(s: GameState, time: number) {
    const { ctx } = this;
    const fc = forecast(s);
    if (this.satellite) {
      ctx.drawImage(this.sat!.canvas, 0, 0, WORLD.w, WORLD.h);
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 2;
      for (const sec of SECTORS) for (const r of SECTOR_RECTS[sec]) ctx.strokeRect(r.x, r.y, r.w, r.h);
    } else {
    for (const sec of SECTORS) {
      for (const r of SECTOR_RECTS[sec]) {
        ctx.fillStyle = this.theme.sectors[sec];
        ctx.fillRect(r.x, r.y, r.w, r.h);
      }
    }
    // terrain texture
    for (const d of this.decor) {
      ctx.fillStyle = d.s === 'lowlands' ? 'rgba(120,200,170,0.10)' : d.s === 'north_ridge' ? 'rgba(255,240,220,0.08)' : 'rgba(255,255,255,0.05)';
      ctx.beginPath();
      if (d.s === 'north_ridge') { ctx.moveTo(d.x - d.r * 2, d.y + d.r); ctx.lineTo(d.x, d.y - d.r); ctx.lineTo(d.x + d.r * 2, d.y + d.r); }
      else ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // sector borders
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 4;
    for (const sec of SECTORS) for (const r of SECTOR_RECTS[sec]) ctx.strokeRect(r.x, r.y, r.w, r.h);
    }
    // risk highlight
    if (fc.riskSectors.length && !s.wave.impactEnded) {
      const a = 0.35 + 0.25 * Math.sin(time * 4);
      ctx.strokeStyle = `rgba(255,70,70,${a})`;
      ctx.fillStyle = `rgba(255,60,60,${a * 0.18})`;
      ctx.lineWidth = 8;
      for (const sec of fc.riskSectors) for (const r of SECTOR_RECTS[sec]) {
        ctx.fillRect(r.x, r.y, r.w, r.h);
        ctx.strokeRect(r.x + 4, r.y + 4, r.w - 8, r.h - 8);
      }
    }
  }

  private drawPlots(s: GameState) {
    const { ctx } = this;
    const h = PLOT_SIZE / 2;
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    const sat = this.satellite;
    for (const p of PLOTS) {
      const occupied = s.buildings.some((b) => b.sector === p.sector && b.slotIndex === p.slotIndex);
      if (sat && occupied) continue; // the pad is part of the satellite ground
      ctx.strokeStyle = sat ? 'rgba(255,255,255,0.55)' : occupied ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.22)';
      ctx.strokeRect(p.x - h, p.y - h, PLOT_SIZE, PLOT_SIZE);
      if (!occupied) {
        ctx.fillStyle = sat ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.18)';
        ctx.font = '28px system-ui';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('+', p.x, p.y);
      }
    }
    ctx.setLineDash([]);
  }

  /** The person drawn nearest a world point, within a finger's reach (people inside buildings aren't drawn). */
  private personAt(x: number, y: number): number | null {
    const reach = Math.max(12, 22 / this.cam.zoom);
    let best: number | null = null, bestD = reach;
    for (const [id, d] of this.disp) {
      const dd = Math.hypot(d.x - x, d.y - y);
      if (dd < bestD) { bestD = dd; best = id; }
    }
    return best;
  }

  private drawSelection(time: number) {
    if (!this.selected) return;
    const p = plotAt(this.selected.sector, this.selected.slot);
    if (!p) return;
    const { ctx } = this;
    const h = PLOT_SIZE / 2 + 6 + Math.sin(time * 5) * 2;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.strokeRect(p.x - h, p.y - h, h * 2, h * 2);
  }

  private drawLabels() {
    const { ctx } = this;
    ctx.font = 'bold 22px system-ui';
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    const list = this.area ? [{ sec: this.area.sector, r: areaRect(this.area) }] : SECTORS.map((sec) => ({ sec, r: SECTOR_RECTS[sec][0] }));
    for (const { sec, r } of list) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      const a = this.area;
      const label = (a ? t(a.sector === 'perimeter' ? `area.perimeter.${a.wing}` : `area.${a.sector}`) : t('s.' + sec)).toUpperCase();
      const w = ctx.measureText(label).width;
      ctx.fillRect(r.x + 10, r.y + 8, w + 16, 30);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(label, r.x + 18, r.y + 12);
    }
  }

  private plotOf(b: Building) { return plotAt(b.sector, b.slotIndex); }

  private drawPowerLines(s: GameState, time: number) {
    const { ctx } = this;
    const shelter = s.buildings.find((b) => b.type === 'main_shelter');
    const sp = shelter && this.plotOf(shelter);
    if (!sp) return;
    const ratio = energy(s).ratio;
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -time * 40;
    for (const b of s.buildings) {
      if (b.type !== 'generator' || !isBuilt(b)) continue;
      const p = this.plotOf(b);
      if (!p) continue;
      ctx.strokeStyle = ratio < 1 ? 'rgba(255,120,80,0.7)' : 'rgba(255,220,90,0.7)';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.quadraticCurveTo((p.x + sp.x) / 2, Math.min(p.y, sp.y) - 60, sp.x, sp.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  private drawBuilding(b: Building, time: number) {
    const p = this.plotOf(b);
    if (!p) return;
    const { ctx } = this;
    const style = this.theme.buildings[b.type];
    const size = PLOT_SIZE * 0.8 * style.scale;
    const built = isBuilt(b);

    ctx.save();
    ctx.translate(p.x, p.y);
    if (!built) ctx.globalAlpha = 0.35 + 0.4 * b.progress;

    const roof = this.satellite && style.mode === 'vector';
    if (!roof) {
      // shadow pad
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(0, size * 0.42, size * 0.48, size * 0.12, 0, 0, Math.PI * 2); ctx.fill();
    }

    const src = style.mode === 'image' ? style.url : style.mode === 'upload' ? style.dataUrl : '';
    const img = src ? imageFor(src) : null;
    if (img) {
      const ar = img.naturalWidth / img.naturalHeight;
      const w = ar >= 1 ? size : size * ar, h = ar >= 1 ? size / ar : size;
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
    } else if (style.mode === 'emoji' || (src && !img)) {
      ctx.font = `${Math.round(size * 0.75)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(style.emoji, 0, 0);
    } else if (roof) {
      drawRoof(ctx, b.type, size * 1.12, style.color, time, built && b.hp > 0);
    } else {
      drawVector(ctx, b.type, size, style.color, time, built && b.hp > 0);
    }
    ctx.globalAlpha = 1;

    // radar sweep
    if (b.type === 'detection' && built) {
      const a = time * 2;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 1.4);
      g.addColorStop(0, 'rgba(199,125,255,0.35)'); g.addColorStop(1, 'rgba(199,125,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, size * 1.4, a, a + 0.7); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(199,125,255,0.25)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, 0, size * 1.4, 0, Math.PI * 2); ctx.stroke();
    }

    // construction ring
    if (!built) {
      ctx.strokeStyle = '#4ee1c1'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(0, 0, size * 0.55, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * b.progress); ctx.stroke();
    }

    // hp bar
    if (built && b.hp < b.maxHp) {
      const w = size * 0.9;
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(-w / 2, -size * 0.62, w, 8);
      const f = Math.max(0, b.hp / b.maxHp);
      ctx.fillStyle = f > 0.6 ? '#7bd389' : f > 0.3 ? '#ffd93d' : '#ff5d5d';
      ctx.fillRect(-w / 2, -size * 0.62, w * f, 8);
      if (b.repairing) {
        const img = iconImage('tool', '#4ea8de');
        if (img.complete) ctx.drawImage(img, size * 0.5 - 11, -size * 0.55 - 11 + Math.sin(time * 8) * 3, 22, 22);
      }
    }
    ctx.restore();

    // damage smoke
    if (built && this.lastDt > 0 && b.hp < b.maxHp * 0.6 && Math.random() < 0.15) {
      this.particles.push({ x: p.x + (Math.random() - 0.5) * 30, y: p.y - 10, vx: (Math.random() - 0.5) * 8, vy: -25 - Math.random() * 15, life: 0, max: 2.2, kind: 'smoke', size: 8 + Math.random() * 6 });
    }
  }

  private drawCoverage(s: GameState) {
    const { ctx } = this;
    const sel = this.selected ? buildingAtPlot(s, this.selected.sector, this.selected.slot) : undefined;
    for (const d of s.buildings) {
      if (d.type !== 'defense' || !isBuilt(d)) continue;
      const p = this.plotOf(d);
      if (!p) continue;
      const active = isActive(d); // defenses need no crew: built, standing and not broken down
      const focus = sel === d;
      ctx.fillStyle = active ? `rgba(123,211,137,${focus ? 0.14 : 0.06})` : 'rgba(160,160,160,0.05)';
      ctx.strokeStyle = active ? `rgba(123,211,137,${focus ? 0.9 : 0.45})` : 'rgba(180,180,180,0.35)';
      ctx.lineWidth = focus ? 4 : 2;
      ctx.setLineDash(active ? [] : [10, 8]);
      ctx.beginPath(); ctx.arc(p.x, p.y, defenseRadius(d), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  private drawPeople(s: GameState, dt: number, time: number, events: DisasterId[]) {
    const { ctx } = this;
    const danger = struckSectors(events);
    const seen = new Set<number>();
    for (const p of s.people) {
      seen.add(p.id);
      const work = p.inside === 'work' && p.at ? s.buildings.find((x) => x.uid === p.at) : undefined;
      if (p.inside === 'shelter' || p.inside === 'clinic' || p.inside === 'home') { this.disp.delete(p.id); continue; }
      let tx = p.x, ty = p.y;
      if (p.inside === 'work' && p.at) {
        const b = s.buildings.find((x) => x.uid === p.at);
        const pl = b && this.plotOf(b);
        if (pl && p.offShift) {
          // off shift: resting at the side of the plot
          tx = pl.x - PLOT_SIZE * 0.42 + (p.id % 3) * 12;
          ty = pl.y + PLOT_SIZE * 0.42;
        } else if (pl) {
          const a = time * 1.3 + p.id * 2.1;
          tx = pl.x + Math.cos(a) * PLOT_SIZE * 0.42;
          ty = pl.y + Math.sin(a) * PLOT_SIZE * 0.22 + PLOT_SIZE * 0.25;
        }
      }
      let d = this.disp.get(p.id);
      if (!d) { d = { x: tx, y: ty }; this.disp.set(p.id, d); }
      const k = Math.min(1, dt * 8);
      d.x += (tx - d.x) * k; d.y += (ty - d.y) * k;

      // In the open, or on an emergency repair crew, inside a struck area.
      const exposed = (!p.inside || emergencyRepair(work)) && danger.has(sectorAt(d.x, d.y));
      if (exposed) {
        ctx.strokeStyle = `rgba(255,70,70,${0.5 + 0.5 * Math.sin(time * 10)})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(d.x, d.y, 12, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = personColor(p); ctx.strokeStyle = '#1b1f26'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(d.x, d.y, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (p.offShift || (p.resting && !p.inside)) {
        ctx.fillStyle = '#e6f6ff'; ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        ctx.fillText('z', d.x + 6, d.y - 4 - Math.abs(Math.sin(time * 2 + p.id)) * 3);
      }
      if (p.injured) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(d.x - 4, d.y - 1.2, 8, 2.4); ctx.fillRect(d.x - 1.2, d.y - 4, 2.4, 8);
      }
    }
    for (const id of this.disp.keys()) if (!seen.has(id)) this.disp.delete(id);
    this.drawSelectedPerson(s, time);
  }

  /** A ring on the selected person, or around the building they are inside (people inside aren't drawn). */
  private drawSelectedPerson(s: GameState, time: number) {
    const id = this.selectedPerson;
    if (id === null) return;
    const p = s.people.find((q) => q.id === id);
    if (!p) { this.selectedPerson = null; return; }
    const { ctx } = this;
    const pulse = Math.sin(time * 6) * 2;
    const d = this.disp.get(id);
    ctx.strokeStyle = '#4ee1c1'; ctx.lineWidth = 3;
    if (d) {
      ctx.beginPath(); ctx.arc(d.x, d.y, 14 + pulse, 0, Math.PI * 2); ctx.stroke();
      return;
    }
    const b = p.at ? s.buildings.find((x) => x.uid === p.at) : undefined;
    const pl = b && this.plotOf(b);
    if (!pl) return;
    ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.arc(pl.x, pl.y, PLOT_SIZE * 0.62 + pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }

  /** A rounded badge: an icon, then a label (either may be left out). */
  private pill(x: number, y: number, icon: IconName | null, label: string, bg: string, fg = '#0b0e13') {
    const { ctx } = this;
    ctx.font = 'bold 15px system-ui';
    const iw = icon ? 16 : 0, gap = icon && label ? 4 : 0;
    const tw = label ? ctx.measureText(label).width : 0;
    const w = iw + gap + tw + 14;
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - 11, w, 22, 11); ctx.fill();
    let cx = x - w / 2 + 7;
    if (icon) {
      const img = iconImage(icon, fg);
      if (img.complete) ctx.drawImage(img, cx, y - 8, 16, 16);
      cx += iw + gap;
    }
    if (label) {
      ctx.fillStyle = fg; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(label, cx, y + 1);
    }
  }

  /**
   * One places badge per building (beds and shelter are the same places): people inside now out of its places,
   * "+n" on the way; its colour shows how well it protects. Clinic beds, and warnings on buildings nobody is working.
   */
  private drawBadges(s: GameState) {
    for (const b of s.buildings) {
      const p = this.plotOf(b);
      if (!p) continue;
      let y = p.y + PLOT_SIZE * 0.52;
      const cap = places(s, b);
      if (cap > 0) {
        const inside = occupants(s, b);
        const coming = reservedAt(s, b.uid, 'shelter') - insideAt(s, b.uid, 'shelter');
        const pr = protection(b);
        const bg = inside >= cap ? '#ffd93d' : pr >= 0.75 ? '#4ee1c1' : pr >= 0.45 ? '#9fe6d6' : '#d8e1ea';
        this.pill(p.x, y, 'home-shield', `${inside}/${cap}${coming > 0 ? ` +${coming}` : ''}`, bg);
        y += 24;
      }
      if (b.type === 'clinic' && isBuilt(b)) this.pill(p.x, y, 'first-aid-kit', `${insideAt(s, b.uid, 'clinic')}/${clinicBeds(b)}`, '#f4f4f4');
      // top centre: the corners hold the broken-down and nobody-working badges
      if (emergencyRepair(b)) this.pill(p.x, p.y - PLOT_SIZE * 0.42, 'alert-triangle', '', '#ff5d5d', '#fff');
      if (b.defect) this.pill(p.x - PLOT_SIZE * 0.3, p.y - PLOT_SIZE * 0.42, 'tool', '', '#ff5d5d', '#fff');
      if (lacksCrew(b)) {
        this.pill(p.x + PLOT_SIZE * 0.36, p.y - PLOT_SIZE * 0.42, 'user', '0', '#ff5d5d', '#fff');
      }
    }
  }

  /** The supply plane: approaching, taxiing or climbing out (top-down, with a ground shadow). */
  private drawPlane(s: GameState) {
    const pose = planePose(s);
    if (!pose) return;
    const { ctx } = this;
    const sc = 1 + pose.alt / 250;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(pose.x, pose.y, 26, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.translate(pose.x, pose.y - pose.alt * 0.5);
    ctx.rotate(pose.heading);
    ctx.scale(sc, sc);
    ctx.fillStyle = '#e8e4dc'; ctx.strokeStyle = '#1b1f26'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, 26, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3f6e9e';
    ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(-6, -26); ctx.lineTo(-12, -26); ctx.lineTo(-6, 0); ctx.lineTo(-12, 26); ctx.lineTo(-6, 26); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-20, 0); ctx.lineTo(-25, -10); ctx.lineTo(-28, -10); ctx.lineTo(-26, 0); ctx.lineTo(-28, 10); ctx.lineTo(-25, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  private drawDrones(s: GameState, dt: number, time: number) {
    const bots = s.botAllies ? s.playersCount - 1 : 0;
    while (this.drones.length < bots) this.drones.push({ x: WORLD.w / 2, y: WORLD.h / 2 });
    this.drones.length = bots;
    const { ctx } = this;
    this.drones.forEach((d, i) => {
      const tg = droneTargets[i];
      if (tg) {
        const k = Math.min(1, dt * 2);
        d.x += (tg.x + Math.cos(time + i * 2) * 50 - d.x) * k;
        d.y += (tg.y - 70 + Math.sin(time * 1.7 + i) * 20 - d.y) * k;
      }
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.fillStyle = DRONE_COLORS[i % 3];
      ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(12, 8); ctx.lineTo(-12, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#111'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 2), 0, 2);
      ctx.restore();
    });
  }

  // ── Disaster FX ───────────────────────────────────────────────────────────

  private drawFissures(fx: number) {
    const { ctx } = this;
    ctx.strokeStyle = `rgba(20,10,5,${0.8 * fx})`;
    ctx.lineWidth = 5;
    for (const f of this.fissures) {
      ctx.beginPath();
      f.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
  }

  private drawFlood(fx: number, time: number) {
    const { ctx } = this;
    for (const sec of DISASTER_DEFS.flood.sectors) {
      for (const r of SECTOR_RECTS[sec]) {
        const h = r.h * 0.85 * fx;
        const top = r.y + r.h - h;
        ctx.fillStyle = 'rgba(40,110,200,0.45)';
        ctx.beginPath();
        ctx.moveTo(r.x, r.y + r.h);
        for (let x = 0; x <= r.w; x += 20) ctx.lineTo(r.x + x, top + Math.sin(x * 0.03 + time * 2) * 6);
        ctx.lineTo(r.x + r.w, r.y + r.h);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private spawn(p: Particle) { if (this.particles.length < 900) this.particles.push(p); }

  private updateParticles(events: DisasterId[], fx: number, dt: number) {
    const rand = (sec: SectorId[]) => {
      const rects = sec.flatMap((s) => SECTOR_RECTS[s]);
      const r = rects[Math.floor(Math.random() * rects.length)];
      return { x: r.x + Math.random() * r.w, y: r.y + Math.random() * r.h };
    };
    if (fx > 0.05) {
      if (events.includes('flood') || events.includes('lightning_storm')) {
        for (let i = 0; i < 12 * fx; i++) {
          this.spawn({ x: Math.random() * WORLD.w, y: Math.random() * WORLD.h - 200, vx: -80, vy: 700, life: 0, max: 0.5, kind: 'rain', size: 1 });
        }
      }
      if (events.includes('blizzard')) {
        for (let i = 0; i < 8 * fx; i++) {
          this.spawn({ x: Math.random() * (WORLD.w + 400) - 200, y: -20 + Math.random() * WORLD.h * 0.3, vx: 120, vy: 160, life: 0, max: 5, kind: 'snow', size: 2 + Math.random() * 3 });
        }
      }
      if (events.includes('meteor_shower') && Math.random() < 0.08 * fx * 6 * dt * 10) {
        const tgt = rand(DISASTER_DEFS.meteor_shower.sectors);
        this.spawn({ x: tgt.x - 300, y: tgt.y - 500, vx: 300 / 0.8, vy: 500 / 0.8, life: 0, max: 0.8, kind: 'meteor', size: 7 });
      }
      if (events.includes('heatwave') && Math.random() < 0.5 * fx) {
        const p = rand(DISASTER_DEFS.heatwave.sectors);
        this.spawn({ x: p.x, y: p.y, vx: 0, vy: -20, life: 0, max: 2, kind: 'heat', size: 20 });
      }
      if (events.includes('lightning_storm') && Math.random() < 1.2 * dt * fx) {
        const tgt = rand(DISASTER_DEFS.lightning_storm.sectors);
        const pts: [number, number][] = [[tgt.x + (Math.random() - 0.5) * 100, tgt.y - 600]];
        for (let k = 1; k <= 8; k++) pts.push([tgt.x + (Math.random() - 0.5) * 60, tgt.y - 600 + (600 * k) / 8]);
        this.bolts.push({ pts, life: 0.25 });
      }
    }
    for (const p of this.particles) {
      p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.kind === 'meteor' && p.life >= p.max) {
        p.kind = 'ring'; p.life = 0; p.max = 0.7; p.vx = 0; p.vy = 0;
        for (let k = 0; k < 6; k++) this.spawn({ x: p.x, y: p.y, vx: (Math.random() - 0.5) * 160, vy: -Math.random() * 160, life: 0, max: 0.6, kind: 'spark', size: 3 });
      }
    }
    this.particles = this.particles.filter((p) => p.life < p.max);
    for (const b of this.bolts) b.life -= dt;
    this.bolts = this.bolts.filter((b) => b.life > 0);
  }

  private drawParticles() {
    const { ctx } = this;
    for (const p of this.particles) {
      const k = 1 - p.life / p.max;
      switch (p.kind) {
        case 'smoke':
          ctx.fillStyle = `rgba(70,70,70,${0.45 * k})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (2 - k), 0, Math.PI * 2); ctx.fill(); break;
        case 'rain':
          ctx.strokeStyle = 'rgba(170,200,255,0.5)'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - 4, p.y + 22); ctx.stroke(); break;
        case 'snow':
          ctx.fillStyle = `rgba(255,255,255,${0.85 * Math.min(1, k * 2)})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill(); break;
        case 'meteor': {
          const g = ctx.createLinearGradient(p.x - p.vx * 0.15, p.y - p.vy * 0.15, p.x, p.y);
          g.addColorStop(0, 'rgba(255,120,30,0)'); g.addColorStop(1, 'rgba(255,230,150,1)');
          ctx.strokeStyle = g; ctx.lineWidth = p.size;
          ctx.beginPath(); ctx.moveTo(p.x - p.vx * 0.15, p.y - p.vy * 0.15); ctx.lineTo(p.x, p.y); ctx.stroke(); break;
        }
        case 'ring':
          ctx.strokeStyle = `rgba(255,160,60,${k})`; ctx.lineWidth = 5;
          ctx.beginPath(); ctx.arc(p.x, p.y, 10 + (1 - k) * 70, 0, Math.PI * 2); ctx.stroke(); break;
        case 'spark':
          ctx.fillStyle = `rgba(255,200,80,${k})`; ctx.fillRect(p.x, p.y, p.size, p.size); break;
        case 'heat':
          ctx.strokeStyle = `rgba(255,170,60,${0.25 * k})`; ctx.lineWidth = 2;
          ctx.beginPath();
          for (let i = 0; i < 5; i++) ctx.lineTo(p.x + Math.sin(i + p.life * 6) * 5, p.y - i * 8);
          ctx.stroke(); break;
      }
    }
    for (const b of this.bolts) {
      ctx.strokeStyle = `rgba(230,240,255,${Math.min(1, b.life * 6)})`;
      ctx.lineWidth = 4; ctx.shadowColor = '#9cf'; ctx.shadowBlur = 20;
      ctx.beginPath(); b.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }

  private drawOverlays(events: DisasterId[], fx: number, w: number, h: number, _dt: number, time: number) {
    const { ctx } = this;
    if (fx < 0.02) return;
    if (events.includes('lightning_storm')) {
      ctx.fillStyle = `rgba(10,10,30,${0.35 * fx})`; ctx.fillRect(0, 0, w, h);
      if (this.bolts.some((b) => b.life > 0.18)) { ctx.fillStyle = `rgba(220,230,255,${0.15 * fx})`; ctx.fillRect(0, 0, w, h); }
    }
    if (events.includes('flood')) { ctx.fillStyle = `rgba(20,40,80,${0.18 * fx})`; ctx.fillRect(0, 0, w, h); }
    if (events.includes('heatwave')) {
      ctx.fillStyle = `rgba(255,140,30,${(0.16 + 0.04 * Math.sin(time * 2)) * fx})`; ctx.fillRect(0, 0, w, h);
    }
    if (events.includes('blizzard')) {
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.7);
      g.addColorStop(0, 'rgba(200,230,255,0)'); g.addColorStop(1, `rgba(210,235,255,${0.55 * fx})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    if (events.includes('meteor_shower')) { ctx.fillStyle = `rgba(60,10,0,${0.15 * fx})`; ctx.fillRect(0, 0, w, h); }
    if (events.includes('earthquake')) { ctx.fillStyle = `rgba(60,40,20,${0.12 * fx})`; ctx.fillRect(0, 0, w, h); }
  }
}

// ── Vector building art ─────────────────────────────────────────────────────

function drawVector(ctx: CanvasRenderingContext2D, type: BuildingType, size: number, color: string, time: number, active: boolean) {
  const s = size / 2;
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1b1f26';
  ctx.fillStyle = color;
  const spin = active ? time : 0;
  const box = (x: number, y: number, w: number, h: number, fill = color) => {
    ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
  };
  const gear = (cx: number, cy: number, r: number, a: number) => {
    ctx.fillStyle = '#e8e8e8';
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const rr = i % 2 ? r : r * 1.3;
      const ang = a + (i / 16) * Math.PI * 2;
      ctx.lineTo(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1b1f26'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.35, 0, Math.PI * 2); ctx.fill();
  };

  switch (type) {
    case 'main_shelter':
      box(-s * 0.95, s * 0.05, s * 1.9, s * 0.65, '#59606b');
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, s * 0.1, s * 0.8, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1b1f26'; ctx.beginPath(); ctx.arc(0, s * 0.7, s * 0.25, Math.PI, 0); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(-s * 0.3, -s * 0.3, s * 0.12, 0, Math.PI * 2); ctx.fill();
      break;
    case 'extractor':
      box(-s * 0.8, s * 0.35, s * 1.6, s * 0.4, '#5d5d5d');
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-s * 0.55, s * 0.35); ctx.lineTo(0, -s * 0.85); ctx.lineTo(s * 0.55, s * 0.35); ctx.closePath(); ctx.fill(); ctx.stroke();
      gear(0, -s * 0.2, s * 0.22, spin * 2);
      break;
    case 'generator':
      box(-s * 0.85, -s * 0.25, s * 1.3, s * 1.0);
      box(s * 0.5, -s * 0.85, s * 0.3, s * 1.6, '#7a7a7a');
      ctx.fillStyle = '#1b1f26'; ctx.beginPath();
      ctx.moveTo(-s * 0.15, -s * 0.15); ctx.lineTo(-s * 0.45, s * 0.3); ctx.lineTo(-s * 0.2, s * 0.3); ctx.lineTo(-s * 0.35, s * 0.7);
      ctx.lineTo(s * 0.1, s * 0.15); ctx.lineTo(-s * 0.15, s * 0.15); ctx.closePath(); ctx.fill();
      if (active) { ctx.fillStyle = `rgba(220,220,220,${0.4 + 0.2 * Math.sin(time * 3)})`; ctx.beginPath(); ctx.arc(s * 0.65, -s * 1.0, s * 0.18, 0, Math.PI * 2); ctx.fill(); }
      break;
    case 'warehouse':
      box(-s * 0.95, -s * 0.2, s * 1.9, s * 0.95);
      ctx.fillStyle = '#6b737c'; ctx.beginPath(); ctx.moveTo(-s, -s * 0.2); ctx.lineTo(0, -s * 0.75); ctx.lineTo(s, -s * 0.2); ctx.closePath(); ctx.fill(); ctx.stroke();
      for (let i = -1; i <= 1; i++) box(i * s * 0.55 - s * 0.2, s * 0.25, s * 0.4, s * 0.4, '#c49a6c');
      break;
    case 'engineering':
      box(-s * 0.85, -s * 0.5, s * 1.7, s * 1.25);
      gear(0, s * 0.05, s * 0.38, spin);
      break;
    case 'defense': {
      ctx.fillStyle = color; ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        ctx.lineTo(Math.cos(a) * s * 0.9, Math.sin(a) * s * 0.9);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.moveTo(0, -s * 0.5); ctx.lineTo(s * 0.4, -s * 0.2); ctx.lineTo(s * 0.3, s * 0.35); ctx.lineTo(0, s * 0.55);
      ctx.lineTo(-s * 0.3, s * 0.35); ctx.lineTo(-s * 0.4, -s * 0.2); ctx.closePath(); ctx.fill();
      break;
    }
    case 'detection':
      box(-s * 0.15, -s * 0.1, s * 0.3, s * 0.85, '#7a7a7a');
      box(-s * 0.6, s * 0.55, s * 1.2, s * 0.25, '#5d5d5d');
      ctx.save(); ctx.translate(0, -s * 0.2); ctx.rotate(Math.sin(spin * 0.8) * 0.5 - 0.4);
      ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.75, s * 0.4, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      break;
    case 'housing':
      box(-s * 0.7, -s * 0.1, s * 1.4, s * 0.85, '#d9d3c7');
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-s * 0.9, -s * 0.05); ctx.lineTo(0, -s * 0.8); ctx.lineTo(s * 0.9, -s * 0.05); ctx.closePath(); ctx.fill(); ctx.stroke();
      box(-s * 0.15, s * 0.3, s * 0.3, s * 0.45, '#6b4f3a');
      ctx.fillStyle = '#ff5d5d'; ctx.fillRect(s * 0.3, s * 0.05, s * 0.25, s * 0.08); ctx.fillRect(s * 0.385, -s * 0.03, s * 0.08, s * 0.25);
      break;
    case 'sewer':
      box(-s * 0.9, s * 0.3, s * 1.8, s * 0.4, '#5d646e');
      box(-s * 0.75, -s * 0.5, s * 0.75, s * 0.8, color);
      ctx.fillStyle = '#9a5b3a';
      ctx.fillRect(s * 0.05, -s * 0.2, s * 0.85, s * 0.22); ctx.strokeRect(s * 0.05, -s * 0.2, s * 0.85, s * 0.22);
      ctx.fillStyle = '#3a3d42';
      for (let i = 0; i < 4; i++) ctx.fillRect(-s * 0.6 + i * s * 0.4, s * 0.4, s * 0.06, s * 0.2);
      if (active) { ctx.fillStyle = `rgba(127,243,255,${0.4 + 0.3 * Math.sin(time * 3)})`; ctx.fillRect(-s * 0.55, -s * 0.25, s * 0.35, s * 0.12); }
      break;
    case 'airport':
      box(-s * 0.95, s * 0.2, s * 1.9, s * 0.45, '#3a3d42');
      ctx.fillStyle = '#e8e4dc';
      for (let i = -3; i <= 3; i++) ctx.fillRect(i * s * 0.25 - s * 0.06, s * 0.4, s * 0.12, s * 0.05);
      box(s * 0.35, -s * 0.85, s * 0.25, s * 1.05, '#d9d3c7');
      box(s * 0.22, -s * 0.95, s * 0.5, s * 0.22, color);
      ctx.save(); ctx.translate(-s * 0.35, -s * 0.3); ctx.rotate(-0.15);
      ctx.fillStyle = color; ctx.beginPath();
      ctx.moveTo(s * 0.5, 0); ctx.lineTo(-s * 0.45, -s * 0.08); ctx.lineTo(-s * 0.45, s * 0.08); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillRect(-s * 0.1, -s * 0.35, s * 0.14, s * 0.7);
      ctx.fillRect(-s * 0.45, -s * 0.15, s * 0.08, s * 0.3);
      ctx.restore();
      if (active) { ctx.fillStyle = `rgba(255,74,61,${0.5 + 0.5 * Math.sin(time * 5)})`; ctx.beginPath(); ctx.arc(s * 0.47, -s * 1.0, s * 0.07, 0, Math.PI * 2); ctx.fill(); }
      break;
    case 'clinic':
      box(-s * 0.85, -s * 0.45, s * 1.7, s * 1.2, color);
      ctx.fillStyle = '#e63946';
      ctx.fillRect(-s * 0.12, -s * 0.3, s * 0.24, s * 0.75);
      ctx.fillRect(-s * 0.4, -s * 0.04, s * 0.8, s * 0.24);
      if (active) { ctx.fillStyle = `rgba(230,57,70,${0.5 + 0.5 * Math.sin(time * 4)})`; ctx.beginPath(); ctx.arc(s * 0.65, -s * 0.6, s * 0.1, 0, Math.PI * 2); ctx.fill(); }
      break;
  }
}
