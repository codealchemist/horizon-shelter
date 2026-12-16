// The overview's minimap: the whole land at a glance, small and low-resolution (drawn at one canvas pixel per CSS
// pixel and scaled up pixelated, like the corner preview). The starting land and each claimed region are delimited
// areas; offered regions are dashed boxes with a "?". It frames everything there is, so it zooms out as land is claimed.
// Tap an area to fly the overview there; tap an offered box to see its claim card.
import { DISASTER_DEFS, REGIONS, SECTOR_RECTS, SECTORS, SectorId, WORLD } from './config';
import { t } from './i18n';
import { FeatureKind, Region, regionRect } from './regions';
import { activeEvents, forecast, regionName } from './sim';
import { GameState, landBounds, plotOf, sectorRects } from './state';

type Rect = { x: number; y: number; w: number; h: number };
export const HOME: Rect = { x: 0, y: 0, w: WORLD.w, h: WORLD.h };

/** Ground colour of each area, by climate (the starting land's sectors and the regions that share it). */
const SOIL: Record<SectorId, string> = { center: '#6d6a62', north_ridge: '#8a7356', lowlands: '#55703e', perimeter: '#9a8258' };
const FEATURE: Record<FeatureKind, string> = { mountain: '#c9b79a', lake: '#4f9fd1', geyser: '#b8f04a', rocks: '#8d8479', ruins: '#b0714a' };

const inside = (q: Rect, x: number, y: number) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h;

export class Minimap {
  /** Fly the overview to an area: 'home' (the starting land) or a claimed region's id. */
  onFocus: (id: string, rect: Rect) => void = () => {};
  /** An offered region was tapped. */
  onOffer: (id: string) => void = () => {};
  private ctx: CanvasRenderingContext2D;
  /** World → canvas: canvas = (world - origin) * k + pad. */
  private view = { ox: 0, oy: 0, k: 1, px: 0, py: 0 };
  private state: GameState | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    canvas.addEventListener('click', (e) => {
      const hit = this.hit(e);
      if (!hit) return;
      if (hit.offered) this.onOffer(hit.id);
      else this.onFocus(hit.id, hit.rect);
    });
    canvas.addEventListener('pointermove', (e) => {
      const hit = this.hit(e);
      canvas.title = hit ? hit.name : '';
      canvas.style.cursor = hit ? 'pointer' : 'default';
    });
  }

  /** What is under the pointer: an offered region, a claimed one, or the starting land. */
  private hit(e: MouseEvent) {
    const s = this.state;
    if (!s) return null;
    const r = this.canvas.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * this.canvas.width, sy = ((e.clientY - r.top) / r.height) * this.canvas.height;
    const x = (sx - this.view.px) / this.view.k + this.view.ox, y = (sy - this.view.py) / this.view.k + this.view.oy;
    const offered = s.frontier.find((g) => inside(regionRect(g), x, y));
    if (offered) return { id: offered.id, rect: regionRect(offered), offered: true, name: `🧭 ${t('land.offered')} · ${regionName(offered)}` };
    const claimed = s.regions.find((g) => inside(regionRect(g), x, y));
    if (claimed) return { id: claimed.id, rect: regionRect(claimed), offered: false, name: regionName(claimed) };
    if (inside(HOME, x, y)) return { id: 'home', rect: HOME, offered: false, name: t('minimap.homeLand') };
    return null;
  }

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
    const X = (x: number) => Math.round((x - b.x) * k + px), Y = (y: number) => Math.round((y - b.y) * k + py);
    const box = (q: Rect) => [X(q.x), Y(q.y), X(q.x + q.w) - X(q.x), Y(q.y + q.h) - Y(q.y)] as const;

    // the starting land, by sector
    for (const sec of SECTORS) for (const q of SECTOR_RECTS[sec]) { g.fillStyle = SOIL[sec]; g.fillRect(...box(q)); }
    // claimed regions: their soil and features
    for (const r of s.regions) this.region(r, X, Y, box);

    // threatened areas pulse red
    const fc = forecast(s);
    const risk = new Set<SectorId>([...(fc.revealed && !s.wave.impactEnded ? fc.riskSectors : []), ...activeEvents(s).flatMap((e) => DISASTER_DEFS[e].sectors)]);
    if (risk.size) {
      g.fillStyle = `rgba(255,70,50,${0.25 + 0.15 * Math.sin(time * 5)})`;
      for (const sec of risk) for (const q of sectorRects(sec)) g.fillRect(...box(q));
    }

    // buildings: one dot each
    g.fillStyle = '#e8edf2';
    for (const bd of s.buildings) { const p = plotOf(bd); g.fillRect(X(p.x) - 1, Y(p.y) - 1, 2, 2); }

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
    const f = focusId === 'home' ? HOME : s.regions.find((r) => r.id === focusId);
    if (f) {
      const [x, y, bw, bh] = box('gx' in f ? regionRect(f) : f);
      g.strokeStyle = '#4ee1c1';
      g.lineWidth = 2;
      g.strokeRect(x + 1, y + 1, bw - 2, bh - 2);
    }
  }

  private region(r: Region, X: (x: number) => number, Y: (y: number) => number, box: (q: Rect) => readonly [number, number, number, number]) {
    const g = this.ctx;
    g.fillStyle = SOIL[r.climate];
    g.fillRect(...box(regionRect(r)));
    for (const f of r.features) {
      const x = X(f.x), y = Y(f.y), rad = Math.max(2, Math.round(f.r * this.view.k));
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
