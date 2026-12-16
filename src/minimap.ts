// The overview's minimap: the whole land at a glance, small and low-resolution (drawn at one canvas pixel per CSS
// pixel and scaled up pixelated, like the corner preview). The starting land and each claimed region are delimited
// areas; offered regions are dashed boxes with a "?". It frames everything there is, so it zooms out as land is claimed.
// Tap an area to fly the overview there; tap an offered box to see its claim card.
import { DISASTER_DEFS, HOME, inRect, Rect, REGIONS, SECTOR_RECTS, SECTORS, SectorId } from './config';
import { t } from './i18n';
import { iconize } from './icons';
import { FeatureKind, Region, regionRect } from './regions';
import { activeEvents, forecast, regionName } from './sim';
import { GameState, landBounds, plotOf, sectorRects } from './state';

/** Ground colour of each area, by climate (the starting land's sectors and the regions that share it). */
const SOIL: Record<SectorId, string> = { center: '#6d6a62', north_ridge: '#8a7356', lowlands: '#55703e', perimeter: '#9a8258' };
const FEATURE: Record<FeatureKind, string> = { mountain: '#c9b79a', lake: '#4f9fd1', geyser: '#b8f04a', rocks: '#8d8479', ruins: '#b0714a' };

export class Minimap {
  /** Fly the overview to an area: 'home' (the starting land) or a claimed region's id. */
  onFocus: (id: string) => void = () => {};
  /** An offered region was tapped. */
  onOffer: (id: string) => void = () => {};
  private ctx: CanvasRenderingContext2D;
  /** World → canvas: canvas = (world - origin) * k + pad. */
  private view = { ox: 0, oy: 0, k: 1, px: 0, py: 0 };
  private state: GameState | null = null;

  /** `home` is the button that flies the overview back to the starting land: shown while it frames somewhere else. */
  constructor(private canvas: HTMLCanvasElement, private home: HTMLElement) {
    this.ctx = canvas.getContext('2d')!;
    canvas.addEventListener('click', (e) => {
      const hit = this.hit(e);
      if (hit?.offered) this.onOffer(hit.id);
      else if (hit) this.onFocus(hit.id);
    });
    canvas.addEventListener('pointermove', (e) => {
      const hit = this.hit(e);
      canvas.title = hit?.name ?? '';
      canvas.style.cursor = hit ? 'pointer' : 'default';
    });
  }

  /** What is under the pointer: an offered region, a claimed one, or the starting land (in that order). */
  private hit(e: MouseEvent) {
    const s = this.state;
    if (!s) return null;
    const r = this.canvas.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * this.canvas.width, sy = ((e.clientY - r.top) / r.height) * this.canvas.height;
    const x = (sx - this.view.px) / this.view.k + this.view.ox, y = (sy - this.view.py) / this.view.k + this.view.oy;
    const areas = [
      ...s.frontier.map((g) => ({ id: g.id, rect: regionRect(g), offered: true, name: `${t('land.offered')} · ${regionName(g)}` })),
      ...s.regions.map((g) => ({ id: g.id, rect: regionRect(g), offered: false, name: regionName(g) })),
      { id: 'home', rect: HOME, offered: false, name: t('minimap.homeLand') },
    ];
    return areas.find((a) => inRect(a.rect, x, y)) ?? null;
  }

  /** World → canvas pixels. */
  private X(x: number) { return Math.round((x - this.view.ox) * this.view.k + this.view.px); }
  private Y(y: number) { return Math.round((y - this.view.oy) * this.view.k + this.view.py); }
  private box(q: Rect) { return [this.X(q.x), this.Y(q.y), this.X(q.x + q.w) - this.X(q.x), this.Y(q.y + q.h) - this.Y(q.y)] as const; }

  draw(s: GameState, focusId: string, offerId: string | null, time: number) {
    this.state = s;
    const c = this.canvas;
    const w = Math.max(1, Math.round(c.clientWidth)), h = Math.max(1, Math.round(c.clientHeight));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = this.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);

    // frame all the land there is, offered boxes included, with a margin
    const b = landBounds(s, true);
    const pad = 6;
    const k = Math.min((w - pad * 2) / b.w, (h - pad * 2) / b.h);
    const px = (w - b.w * k) / 2, py = (h - b.h * k) / 2;
    this.view = { ox: b.x, oy: b.y, k, px, py };
    const box = (q: Rect) => this.box(q);

    // the starting land, by sector
    for (const sec of SECTORS) for (const q of SECTOR_RECTS[sec]) { g.fillStyle = SOIL[sec]; g.fillRect(...box(q)); }
    // claimed regions: their soil and features
    for (const r of s.regions) this.region(r);

    // threatened areas pulse red
    const fc = forecast(s);
    const risk = new Set<SectorId>([...(fc.revealed && !s.wave.impactEnded ? fc.riskSectors : []), ...activeEvents(s).flatMap((e) => DISASTER_DEFS[e].sectors)]);
    if (risk.size) {
      g.fillStyle = `rgba(255,70,50,${0.25 + 0.15 * Math.sin(time * 5)})`;
      for (const sec of risk) for (const q of sectorRects(sec)) g.fillRect(...box(q));
    }

    // buildings: one dot each
    g.fillStyle = '#e8edf2';
    for (const bd of s.buildings) { const p = plotOf(bd); g.fillRect(this.X(p.x) - 1, this.Y(p.y) - 1, 2, 2); }

    // borders: each area delimited
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    for (const q of [HOME, ...s.regions.map(regionRect)]) { const [x, y, bw, bh] = box(q); g.strokeRect(x + 0.5, y + 0.5, bw - 1, bh - 1); }

    // offered regions: dashed, a "?" in the middle; the one picked in the claim list glows
    g.font = `bold ${Math.max(9, Math.min(16, Math.round(REGIONS.cell.w * k * 0.3)))}px system-ui`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const r of s.frontier) {
      const [x, y, bw, bh] = box(regionRect(r));
      if (r.id === offerId) { g.fillStyle = `rgba(255,211,107,${0.25 + 0.2 * Math.sin(time * 4)})`; g.fillRect(x, y, bw, bh); }
      g.setLineDash([3, 3]);
      g.strokeStyle = r.id === offerId ? '#ffd36b' : 'rgba(255,211,107,0.7)';
      g.strokeRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
      g.setLineDash([]);
      g.fillStyle = 'rgba(255,211,107,0.85)';
      g.fillText('?', x + bw / 2, y + bh / 2 + 1);
    }

    // what the overview frames
    const reg = s.regions.find((r) => r.id === focusId);
    const [fx, fy, fw, fh] = box(reg ? regionRect(reg) : HOME);
    g.strokeStyle = '#4ee1c1';
    g.lineWidth = 2;
    g.strokeRect(fx + 1, fy + 1, fw - 2, fh - 2);

    // the way back home, while the overview frames somewhere else
    this.home.hidden = !reg;
    const label = `🏠 ${t('minimap.home')}`;
    if (this.home.dataset.label !== label) { this.home.dataset.label = label; this.home.innerHTML = iconize(label); }
  }

  /** A claimed region: its soil and a small shape for each feature. */
  private region(r: Region) {
    const g = this.ctx;
    g.fillStyle = SOIL[r.climate];
    g.fillRect(...this.box(regionRect(r)));
    for (const f of r.features) {
      const x = this.X(f.x), y = this.Y(f.y), rad = Math.max(2, Math.round(f.r * this.view.k));
      g.fillStyle = FEATURE[f.kind];
      if (f.kind === 'mountain') {
        g.beginPath(); g.moveTo(x, y - rad); g.lineTo(x + rad, y + rad * 0.7); g.lineTo(x - rad, y + rad * 0.7); g.closePath(); g.fill();
      } else if (f.kind === 'ruins' || f.kind === 'rocks') {
        const d = Math.max(2, Math.round(rad * 0.8));
        g.fillRect(x - d / 2, y - d / 2, d, d);
      } else {
        g.beginPath(); g.arc(x, y, f.kind === 'geyser' ? Math.max(2, rad * 0.8) : rad, 0, Math.PI * 2); g.fill();
      }
    }
  }
}
