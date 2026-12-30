/**
 * The map's information layer: a transparent 2D canvas over the 3D map (World3D, seen straight down with no
 * perspective, so map points line up with no projection). It owns the map camera (one area at a time,
 * pan/zoom/pinch) and the taps, and draws what the player reads: free plots, construction and damage,
 * badges, power lines, coverage, risk, the selection and markers on people.
 */
import { batteryMarker, ChargingRows, drawLowBattery } from './batteryMarkers';
import {
  DisasterId,
  DRONES,
  HOME,
  inRect,
  PLOT_SIZE,
  SECTOR_RECTS,
  SectorId,
  SECTORS,
  TRUCKS,
  WORLD,
} from './config';
import { insideAt, shelterCounts } from './cover';
import { workingCounts } from './crews';
import { coverageAt, defenseRadius } from './domes';
import { t } from './i18n';
import { iconImage, IconName } from './icons';
import { hasSignal } from './orders';
import { bootProgress, repairQueue, repairStations } from './pickup';
import { PlotTag, regionRect } from './regions';
import { activeEvents, energy, forecast, regionName } from './sim';
import {
  Building,
  buildingAtPlot,
  emergencyRepair,
  flat,
  GameState,
  isActive,
  isBuilt,
  lacksCrew,
  LAND,
  Plot,
  plotAt,
  PLOTS,
  protection,
  sectorRects,
} from './state';
import { Theme } from './theme';
import { trucksOf } from './trucks';

/** One area of the map: a sector, one wing of the split Perimeter, or a region of new land (`region`, wing −1). */
export interface Area { sector: SectorId; wing: number; region?: string }
export const AREAS: Area[] = [
  { sector: 'north_ridge', wing: 0 }, { sector: 'perimeter', wing: 0 }, { sector: 'center', wing: 0 },
  { sector: 'perimeter', wing: 1 }, { sector: 'lowlands', wing: 0 },
];
const regionById = (id: string) => LAND.regions.find((r) => r.id === id);
export const areaRect = (a: Area) => {
  const r = a.region ? regionById(a.region) : undefined;
  return r ? regionRect(r) : SECTOR_RECTS[a.sector][Math.max(0, a.wing)];
};
/** The area a plot lies in: its region, or its sector's rect (one wing of the Perimeter). */
const plotArea = (p: Plot) => areaRect({ sector: p.sector, wing: SECTOR_RECTS[p.sector].findIndex((r) => inRect(r, p.x, p.y)), region: p.region });
/** Distance between stacked badges on the map. */
const BADGE_STEP = 24;
export const areaKey = (a: Area) => (a.region ? `r:${a.region}` : `${a.sector}:${a.wing}`);
const TAG_IMG: Record<PlotTag, [IconName, string]> = {
  acid: ['biohazard', '#b6f03c'], geothermal: ['flame', '#ff9a3c'], rockfall: ['mountain', '#e0b07a'], ore: ['diamond', '#8fd3ff'],
  shore: ['ripple', '#6fc3ff'], salvage: ['package', '#ffd36b'],
};
export { inRect } from './config';

export class Renderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** The map camera: the map point at the middle of the canvas, and CSS pixels per map unit. The 3D map follows it. */
  cam = { x: WORLD.w / 2, y: WORLD.h / 2, zoom: 0.6 };
  dpr = 1;
  selected: { sector: SectorId; slot: number } | null = null;
  /** Id of the person selected on the map or in a panel (null: none). */
  selectedPerson: number | null = null;
  previewFx: DisasterId[] = [];
  /** A tap on the map: the person under it (if any, they win), else the plot. */
  /** A tap on the map: the plot under it, or null. Robots are not picked on the map. */
  onTap: (plot: Plot | null) => void = () => {};
  /** The land to frame when no area is open (the whole map grows with new regions). */
  bounds = { ...HOME };
  /** When set, the map shows only this area and the camera stays inside it. */
  area: Area | null = null;
  /** Where the 3D world draws each person outside (map x and y, as x and z): markers and taps follow them. */
  people: ReadonlyMap<number, { x: number; z: number }> = new Map();

  private fxLevel = 0; // smoothed 0..1
  private userMoved = false; // auto-fit on resize until the player pans/zooms
  private pointers = new Map<number, { x: number; y: number }>();
  private drag: { x: number; y: number; moved: boolean; pinch?: number } | null = null;

  constructor(canvas: HTMLCanvasElement, public theme: Theme) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.bindInput();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    this.fit();
  }

  // ── Camera & input ────────────────────────────────────────────────────────

  requestRedraw?: () => void;

  resize() {
    this.requestRedraw?.();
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
  /** Space covered by overlays (compact warning above, area bar below), in CSS px. */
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
    const bar = below('viewbar');
    const bottom = bar && bar.top > c.top + c.height / 2 ? Math.max(14, c.bottom - bar.top + 10) : 14;
    const style = this.canvas.parentElement?.style;
    if (style && style.getPropertyValue('--bar-inset') !== `${bottom}px`) style.setProperty('--bar-inset', `${bottom}px`);
    // clampCam also uses these insets every frame. Keep them stable after manual camera movement.
    if (refit && this.userMoved) return;
    const clock = below('impact-clock');
    const next = { top: clock ? clock.bottom - c.top + 10 : 14, bottom };
    const changed = Math.abs(next.top - this.insets.top) > 2 || Math.abs(next.bottom - this.insets.bottom) > 2;
    this.insets = next;
    if (changed && refit && !this.userMoved) this.fit();
  }

  /** Screen space (CSS px) the area card may use: the canvas minus the compact warning and area bar. */
  private viewBox() {
    const { w, h } = this.size;
    if (!this.area) return { W: w, H: h, left: 0, top: 0, right: w, bottom: h };
    return { W: w, H: h, left: 14, top: this.insets.top, right: w - 14, bottom: h - this.insets.bottom };
  }

  /** Zoom that fits the current area (or the whole world) in the canvas. */
  private fitZoom() {
    const v = this.viewBox();
    if (!this.area) return Math.max(0.01, Math.min(v.W / this.bounds.w, v.H / this.bounds.h) * 0.96);
    const r = areaRect(this.area);
    return Math.max(0.01, Math.min(3, (v.right - v.left) / r.w, (v.bottom - v.top) / r.h));
  }

  fit() {
    this.userMoved = false;
    const v = this.viewBox();
    if (v.W < 2) return;
    this.cam.zoom = this.fitZoom();
    const r = this.area ? areaRect(this.area) : this.bounds;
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
  clampCam() {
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
      if (!this.drag.moved && Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 12 : 6)) return;
      this.drag.moved = true;
      this.userMoved = true;
      this.cam.x -= dx / this.cam.zoom;
      this.cam.y -= dy / this.cam.zoom;
      this.drag.x = e.clientX; this.drag.y = e.clientY;
    });
    const up = (e: PointerEvent) => {
      const wasTap = e.type === 'pointerup' && this.pointers.has(e.pointerId) && this.drag && !this.drag.moved && this.pointers.size === 1;
      this.pointers.delete(e.pointerId);
      if (wasTap) {
        const r = c.getBoundingClientRect();
        const w = this.toWorld(e.clientX - r.left, e.clientY - r.top);
        const h = PLOT_SIZE / 2;
        const p = PLOTS.find((pl) => Math.abs(pl.x - w.x) <= h && Math.abs(pl.y - w.y) <= h
          && (!this.area || inRect(areaRect(this.area), pl.x, pl.y))) ?? null;
        this.onTap(p);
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


  // ── Main draw ─────────────────────────────────────────────────────────────

  draw(s: GameState, dt: number, time: number) {
    const { ctx, canvas } = this;
    const events = [...new Set([...activeEvents(s), ...this.previewFx])];
    this.fxLevel += ((events.length ? 1 : 0) - this.fxLevel) * Math.min(1, dt * 1.5);
    const fx = this.fxLevel * this.theme.fxIntensity;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const cw = canvas.width / this.dpr, ch = canvas.height / this.dpr;
    this.clampCam();
    const z = this.cam.zoom * this.dpr;
    const left = (cw / 2 - this.cam.x * this.cam.zoom) * this.dpr, top = (ch / 2 - this.cam.y * this.cam.zoom) * this.dpr;
    ctx.setTransform(z, 0, 0, z, left, top);
    const area = this.area ? areaRect(this.area) : null;
    if (area) {
      // the open area stands out as a card: the land around it is dimmed, and nothing outside it is labelled
      const k = 1 / this.cam.zoom;
      ctx.fillStyle = 'rgba(8,10,14,0.62)';
      ctx.beginPath();
      ctx.rect(this.cam.x - (cw / 2) * k - 10, this.cam.y - (ch / 2) * k - 10, cw * k + 20, ch * k + 20);
      ctx.roundRect(area.x, area.y, area.w, area.h, 14);
      ctx.fill('evenodd');
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2 * k;
      ctx.beginPath(); ctx.roundRect(area.x, area.y, area.w, area.h, 14); ctx.stroke();
      ctx.save();
      ctx.beginPath(); ctx.roundRect(area.x, area.y, area.w, area.h, 14); ctx.clip();
    }

    this.drawRisk(s, time);
    this.drawPlots(s, z, left, top);
    this.drawPowerLines(s, time);
    this.drawCoverage(s);
    for (const b of this.shown(s)) this.drawBuilding(b, time);
    const charging = new ChargingRows();
    this.drawPeople(s, time, charging);
    this.drawSelection(time); // under the badges, so its outline never crosses their text
    this.drawBadges(s);
    this.drawNoSignal(s);
    const size = Math.max(24, Math.min(34, 20 / this.cam.zoom));
    charging.draw(ctx, size, 30 + size / 2);
    this.drawLabels();
    if (area) ctx.restore();

    // screen-space tints: the 3D map has no sky, so the weather's mood shows here
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawOverlays(events, fx, cw, ch, time);
  }

  /** Areas at risk in the coming wave pulse red. */
  private drawRisk(s: GameState, time: number) {
    const fc = forecast(s);
    if (!fc.riskSectors.length || s.wave.impactEnded) return;
    const { ctx } = this;
    const a = 0.35 + 0.25 * Math.sin(time * 4);
    ctx.strokeStyle = `rgba(255,70,70,${a})`;
    ctx.fillStyle = `rgba(255,60,60,${a * 0.18})`;
    ctx.lineWidth = 8;
    for (const sec of fc.riskSectors) for (const r of sectorRects(sec)) {
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeRect(r.x + 4, r.y + 4, r.w - 8, r.h - 8);
    }
  }

  /** Whether a plot is in the open area (always, on the whole map). */
  private inArea(p: Plot) { return !this.area || inRect(areaRect(this.area), p.x, p.y); }

  /** The buildings in the open area: marks on the others would be clipped away. */
  private shown(s: GameState) {
    return this.area ? s.buildings.filter((b) => { const p = this.plotOf(b); return p && this.inArea(p); }) : s.buildings;
  }

  /** Free plots in the open area: a dashed square with a "+". `z`, `left`, `top`: map to device pixels, as set in draw. */
  private drawPlots(s: GameState, z: number, left: number, top: number) {
    const { ctx } = this;
    const taken = new Set(s.buildings.map((b) => `${b.sector}:${b.slotIndex}`));
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0); // the pictures are in device pixels: placed on whole ones they stay sharp
    for (const p of PLOTS) {
      if (taken.has(`${p.sector}:${p.slotIndex}`) || !this.inArea(p)) continue;
      const img = this.plotImage(p.tags, z);
      ctx.drawImage(img, Math.round(p.x * z + left - img.width / 2), Math.round(p.y * z + top - img.height / 2));
    }
    ctx.restore();
  }

  /** Pictures of a free plot by its tags, at `plotScale` device pixels per map unit (drawing blurred shadows is slow). */
  private plotImages = new Map<string, HTMLCanvasElement>();
  private plotScale = 0;
  private plotImage(tags: PlotTag[], scale: number): HTMLCanvasElement {
    if (scale !== this.plotScale) { this.plotImages.clear(); this.plotScale = scale; }
    const key = tags.join();
    const cached = this.plotImages.get(key);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2 * Math.ceil((PLOT_SIZE / 2 + 1) * scale + 8); // 8: room for the shadow
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);
    const h = PLOT_SIZE / 2;
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = tags.includes('acid') ? 'rgba(182,240,60,0.8)' : 'rgba(255,255,255,0.6)';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '28px system-ui';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 4;
    ctx.strokeRect(-h, -h, PLOT_SIZE, PLOT_SIZE);
    ctx.fillText('+', 0, tags.length ? -10 : 0);
    // what the plot is like: one small icon per tag along its bottom edge
    const sz = 20, gap = 3, w = tags.length * (sz + gap) - gap;
    let loaded = true;
    tags.forEach((tag, i) => {
      const img = iconImage(...TAG_IMG[tag]);
      if (img.complete) ctx.drawImage(img, -w / 2 + i * (sz + gap), h - sz - 8, sz, sz);
      else loaded = false;
    });
    if (loaded) this.plotImages.set(key, canvas);
    return canvas;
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
    const named = (a: Area) => (a.region ? regionName(regionById(a.region)!) : t(a.sector === 'perimeter' ? `area.perimeter.${a.wing}` : `area.${a.sector}`));
    const list = this.area ? [{ label: named(this.area), r: areaRect(this.area) }]
      : [...SECTORS.map((sec) => ({ label: t('s.' + sec), r: SECTOR_RECTS[sec][0] })), ...LAND.regions.map((g) => ({ label: regionName(g), r: regionRect(g) }))];
    for (const { label: name, r } of list) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      const label = name.toUpperCase();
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

  /** Construction progress, health and repairs (the building itself is the 3D model underneath). */
  private drawBuilding(b: Building, time: number) {
    const p = this.plotOf(b);
    if (!p) return;
    const { ctx } = this;
    const size = PLOT_SIZE * 0.8;
    const built = isBuilt(b);
    ctx.save();
    ctx.translate(p.x, p.y);
    if (!built) {
      ctx.strokeStyle = '#4ee1c1'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(0, 0, size * 0.55, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * b.progress); ctx.stroke();
    }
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

  /** Markers on the 3D robots: damaged, battery flat or low, carrying a spare to a flat one, and the selected one. */
  private drawPeople(s: GameState, time: number, charging: ChargingRows) {
    const { ctx } = this;
    const mark = (name: IconName, color: string, x: number, y: number) => {
      const img = iconImage(name, color);
      if (img.complete) ctx.drawImage(img, x, y, 14, 14);
    };
    for (const p of s.people) {
      if (p.inside === 'shelter') continue;
      const d = this.people.get(p.id);
      if (!d) continue;
      const x = d.x + 5, y = d.z - 18;
      const boot = bootProgress(p);
      if (boot !== null) {
        // restarting on its own: a ring that fills up
        ctx.strokeStyle = '#7bd389'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(d.x, d.z, 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * boot); ctx.stroke();
      }
      const marker = batteryMarker(p);
      if (marker === 'charging') charging.add(p, d.x, d.z);
      else if (p.injured) mark('settings-exclamation', '#ff5d5d', x, y);
      else if (flat(p)) mark('battery-off', '#ffb347', x, y - Math.abs(Math.sin(time * 3 + p.id)) * 3);
      else if (p.carrying || p.returning) mark('battery-charging', '#c6f68d', x, y);
      else if (marker === 'low') drawLowBattery(ctx, x, y, 12);
    }
    this.drawSelectedPerson(s, time);
  }

  /** Robots without signal, above the building badges; over its building when the robot is inside and not drawn. */
  private drawNoSignal(s: GameState) {
    const { ctx } = this;
    const img = iconImage('antenna-bars-off', '#ff5d5d');
    for (const p of s.people) {
      if (hasSignal(s, p)) continue;
      const d = this.people.get(p.id);
      const x = (d?.x ?? p.x) - 13, y = (d?.z ?? p.y) - 13; // left of the robot's other markers
      ctx.fillStyle = 'rgba(8,10,14,0.8)';
      ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fill();
      if (img.complete) ctx.drawImage(img, x - 9, y - 9, 18, 18);
    }
  }

  /** A ring on the selected person, or around the building they are inside (people inside aren't drawn). */
  private drawSelectedPerson(s: GameState, time: number) {
    const id = this.selectedPerson;
    if (id === null) return;
    const p = s.people.find((q) => q.id === id);
    if (!p) { this.selectedPerson = null; return; }
    const { ctx } = this;
    const pulse = Math.sin(time * 6) * 2;
    const d = this.people.get(id);
    ctx.strokeStyle = '#4ee1c1'; ctx.lineWidth = 3;
    if (d) {
      const scale = p.injured ? Math.max(1, 1 / this.cam.zoom) : 1;
      ctx.lineWidth *= scale;
      ctx.beginPath(); ctx.arc(d.x, d.z, (14 + pulse) * scale, 0, Math.PI * 2); ctx.stroke();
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
   * Finished buildings show robots sheltering out of the building's places ("+n" on the way; the colour shows how well
   * it protects) and, where robots work, robots working out of its most workers. Clinic beds,
   * and warnings on buildings nobody is working.
   * They are stacked at the building's bottom edge, always inside the open area.
   * On top of the stack, how much damage the domes over a building cut (the bunker needs none).
   * The Building badges setting hides the stack; the red warnings along the top edge always show, they ask the player to act.
   */
  private drawBadges(s: GameState) {
    const ratio = energy(s).ratio;
    for (const b of this.shown(s)) {
      const p = this.plotOf(b);
      if (!p) continue;
      const cut = b.type !== 'main_shelter' ? coverageAt(s, p.x, p.y, ratio) : 0;
      const stack: [IconName, string, string][] = []; // icon, label, colour; top to bottom
      if (cut > 0) stack.push(['shield', `${Math.round(cut * 100)}%`, '#7bd389']);
      if (b.type === 'drone_pad') stack.push(['tool', `${b.cargo.length}/${DRONES.maxCrates}`, b.cargo.length >= DRONES.maxCrates ? '#ffb347' : '#c6f68d']);
      const { sheltered: inside, incoming: coming, places: cap } = shelterCounts(s, b);
      if (cap > 0) {
        const pr = protection(b);
        const bg = inside >= cap ? '#ffd93d' : pr >= 0.75 ? '#4ee1c1' : pr >= 0.45 ? '#9fe6d6' : '#d8e1ea';
        stack.push(['home-shield', `${inside}/${cap}${coming > 0 ? ` +${coming}` : ''}`, bg]);
      }
      const work = workingCounts(b);
      if (work.max > 0) stack.push(['pick', `${work.working}/${work.max}`, '#8fcdf0']);
      if (b.type === 'truck_depot' && isBuilt(b)) stack.push(['truck', `${trucksOf(s, b).length}/${TRUCKS.perDepot}`, '#f28482']);
      const queued = repairQueue(s, b).length;
      if (b.type === 'repair_shop' && isBuilt(b)) stack.push(['tool', `${insideAt(s, b.uid, 'repair')}/${repairStations(b)}${queued ? ` +${queued}` : ''}`, '#f4f4f4']);
      if (b.spares > 0 || b.charging.length > 0) stack.push(['battery-charging', `${b.spares}${b.charging.length ? ` +${b.charging.length}` : ''}`, '#c6f68d']);
      // The stack starts at the plot's bottom edge (the domes' badge one step above), and moves up where the area ends too soon
      const area = plotArea(p);
      const top = p.y + PLOT_SIZE * 0.52 - (cut > 0 ? BADGE_STEP : 0);
      const lastFit = area.y + area.h - BADGE_STEP / 2 - 4;
      const y = Math.min(top, lastFit - (stack.length - 1) * BADGE_STEP);
      if (this.theme.layers.badges) stack.forEach(([icon, label, bg], i) => this.pill(p.x, y + i * BADGE_STEP, icon, label, bg));
      // top centre: the corners hold the broken-down and nobody-working badges
      if (emergencyRepair(b)) this.pill(p.x, p.y - PLOT_SIZE * 0.42, 'alert-triangle', '', '#ff5d5d', '#fff');
      if (b.defect) this.pill(p.x - PLOT_SIZE * 0.3, p.y - PLOT_SIZE * 0.42, 'tool', '', '#ff5d5d', '#fff');
      if (lacksCrew(b)) {
        this.pill(p.x + PLOT_SIZE * 0.36, p.y - PLOT_SIZE * 0.42, 'user', '0', '#ff5d5d', '#fff');
      }
    }
  }

  private drawOverlays(events: DisasterId[], fx: number, w: number, h: number, time: number) {
    const { ctx } = this;
    if (fx < 0.02) return;
    if (events.includes('lightning_storm')) {
      ctx.fillStyle = `rgba(10,10,30,${0.35 * fx})`; ctx.fillRect(0, 0, w, h);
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
