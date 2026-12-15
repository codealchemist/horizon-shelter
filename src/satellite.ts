/**
 * Satellite-style map: the baked ground (pixels from satelliteGround.ts, in a worker) plus roads, bridges,
 * building pads, and rooftops drawn top-down with cast shadows.
 */
import { PLOT_SIZE, WORLD } from './config';
import { riverY } from './ground';
import { hex, mix, SHADOW } from './satelliteGround';
import { PLOTS } from './state';

export interface SatelliteGround { canvas: HTMLCanvasElement; ready: boolean }

/** Bump when the terrain or the ground colours change, so cached images are rebuilt. */
const VERSION = 1;

/**
 * Satellite-style ground for the 2D map: a top-down "photo" of the same terrain as the 3D overview,
 * with roads, bridges and a concrete pad under every plot. The pixels are computed in a worker
 * (the game keeps running smoothly) and cached in the browser, so later visits load it at once.
 */
export function bakeSatellite(scale: number, onReady: () => void): SatelliteGround {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(WORLD.w * scale); canvas.height = Math.round(WORLD.h * scale);
  const out: SatelliteGround = { canvas, ready: false };
  const ctx = canvas.getContext('2d')!;
  const key = `v${VERSION}@${scale}`;
  const done = () => { out.ready = true; onReady(); };
  void (async () => {
    const cached = await cacheGet(key);
    if (cached) {
      try { ctx.drawImage(await createImageBitmap(cached), 0, 0); done(); return; } catch { /* rebuild below */ }
    }
    const worker = new Worker(new URL('./satellite.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ width: number; height: number; data: Uint8ClampedArray }>) => {
      worker.terminate();
      const { width, height, data } = e.data;
      ctx.putImageData(new ImageData(new Uint8ClampedArray(data.buffer as ArrayBuffer), width, height), 0, 0);
      decorate(ctx, scale);
      done();
      canvas.toBlob((b) => { if (b) void cachePut(key, b); }, 'image/webp', 0.9);
    };
    worker.postMessage(scale);
  })();
  return out;
}

// ── Cache (IndexedDB) ───────────────────────────────────────────────────────

function db(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    try {
      const r = indexedDB.open('hs-satellite', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('img');
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch { res(null); }
  });
}
async function cacheGet(key: string): Promise<Blob | null> {
  const d = await db();
  if (!d) return null;
  return new Promise((res) => {
    const r = d.transaction('img').objectStore('img').get(key);
    r.onsuccess = () => res(r.result instanceof Blob ? r.result : null);
    r.onerror = () => res(null);
  });
}
async function cachePut(key: string, blob: Blob) {
  const d = await db();
  if (!d) return;
  const tx = d.transaction('img', 'readwrite');
  tx.objectStore('img').clear();
  tx.objectStore('img').put(blob, key);
}

/** Roads, bridges and building pads, drawn over the baked ground. */
function decorate(ctx: CanvasRenderingContext2D, scale: number) {
  ctx.save();
  ctx.scale(scale, scale);
  const road = (pts: [number, number][], paved: boolean) => {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const path = () => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); };
    path(); ctx.strokeStyle = paved ? 'rgba(40,38,34,0.35)' : 'rgba(90,72,50,0.3)'; ctx.lineWidth = paved ? 20 : 15; ctx.stroke();
    path(); ctx.strokeStyle = paved ? '#5b5952' : '#8d7757'; ctx.lineWidth = paved ? 15 : 10; ctx.stroke();
    if (paved) {
      path(); ctx.setLineDash([9, 11]); ctx.strokeStyle = 'rgba(225,215,170,0.55)'; ctx.lineWidth = 1.4; ctx.stroke(); ctx.setLineDash([]);
    } else {
      path(); ctx.strokeStyle = 'rgba(70,55,38,0.25)'; ctx.lineWidth = 1; ctx.setLineDash([3, 5]); ctx.stroke(); ctx.setLineDash([]);
    }
  };
  // driveways from each plot to its road
  const roadY = (y: number) => (y < 200 ? 178 : y < 540 ? 537 : y < 700 ? 537 : y < 900 ? 725 : 1037);
  for (const p of PLOTS) road([[p.x, p.y], [p.x, roadY(p.y)]], false);
  // roads: ridge track, the main avenue, the Lowlands road and the far track; lanes between them
  road([[40, 178], [1460, 178]], false);
  road([[300, 725], [300, 1037]], false);
  road([[1200, 725], [1200, 1037]], false);
  road([[40, 1037], [1460, 1037]], false);
  road([[600, 178], [600, 1037]], true);
  road([[900, 178], [900, 1037]], true);
  road([[0, 537], [1500, 537]], true);
  road([[0, 725], [1500, 725]], true);
  // bridges where the lanes cross the river
  for (const x of [300, 600, 900, 1200]) {
    const y = riverY(x), w = x === 600 || x === 900 ? 22 : 16;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x - w / 2 + 4, y - 34 + 3, w, 68);
    ctx.fillStyle = '#9d988c'; ctx.fillRect(x - w / 2, y - 34, w, 68);
    ctx.fillStyle = '#6b675e'; ctx.fillRect(x - w / 2, y - 34, 2.5, 68); ctx.fillRect(x + w / 2 - 2.5, y - 34, 2.5, 68);
  }
  // concrete pads under every plot
  const s = PLOT_SIZE * 0.92;
  for (const p of PLOTS) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.roundRect(p.x - s / 2 + 2, p.y - s / 2 + 2, s, s, 6); ctx.fill();
    ctx.fillStyle = 'rgba(196,188,172,0.72)';
    ctx.beginPath(); ctx.roundRect(p.x - s / 2, p.y - s / 2, s, s, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(120,112,98,0.6)'; ctx.lineWidth = 1.2; ctx.stroke();
  }
  ctx.restore();
}

// ── Rooftops ────────────────────────────────────────────────────────────────

type Shape = (c: CanvasRenderingContext2D) => void;
const rect = (x: number, y: number, w: number, h: number, r = 2): Shape => (c) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
const circle = (x: number, y: number, r: number): Shape => (c) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); };
const poly = (pts: [number, number][]): Shape => (c) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
const tint = (a: string, b: string, t: number) => { const m = mix(hex(a), hex(b), t); return `rgb(${m.map(Math.round).join(',')})`; };

/**
 * A building seen from above: each part casts a shadow by its height (sun from the west), then its roof is drawn.
 * `color` is the building's theme colour, used for accents. Drawn centred at the origin, `size` across.
 */
export function drawRoof(ctx: CanvasRenderingContext2D, type: string, size: number, color: string, time: number, active: boolean) {
  const s = size / 2;
  const parts: { shape: Shape; h: number; fill: string | CanvasGradient; detail?: () => void }[] = [];
  const add = (shape: Shape, h: number, fill: string | CanvasGradient, detail?: () => void) => parts.push({ shape, h, fill, detail });
  const dome = (x: number, y: number, r: number, light: string, dark: string) => {
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, light); g.addColorStop(1, dark); return g;
  };
  const lines = (x: number, y: number, w: number, h: number, gap: number, col: string, vertical = true) => {
    ctx.strokeStyle = col; ctx.lineWidth = 1;
    ctx.beginPath();
    if (vertical) for (let xx = x + gap; xx < x + w; xx += gap) { ctx.moveTo(xx, y + 1); ctx.lineTo(xx, y + h - 1); }
    else for (let yy = y + gap; yy < y + h; yy += gap) { ctx.moveTo(x + 1, yy); ctx.lineTo(x + w - 1, yy); }
    ctx.stroke();
  };

  switch (type) {
    case 'main_shelter':
      add(rect(-s * 0.95, -s * 0.95, s * 1.9, s * 1.9, 8), 3, '#8e8a80', () => {
        ctx.fillStyle = '#3d3c38';
        for (const [x, y] of [[-0.75, -0.75], [0.62, -0.75], [-0.75, 0.62], [0.62, 0.62]]) ctx.fillRect(x * s, y * s, s * 0.13, s * 0.13);
      });
      add(circle(0, 0, s * 0.68), 16, dome(0, 0, s * 0.68, '#e2dccd', '#77736a'), () => {
        ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, s * 0.5, 0, Math.PI * 2); ctx.stroke();
      });
      break;
    case 'extractor':
      add(rect(-s * 0.92, -s * 0.92, s * 1.84, s * 1.84, 4), 0, '#8b7658', () => {
        for (let i = 4; i >= 1; i--) { ctx.fillStyle = tint('#5c4a35', '#a88d66', i / 5); ctx.beginPath(); ctx.ellipse(-s * 0.18, s * 0.05, s * 0.17 * i, s * 0.14 * i, 0, 0, Math.PI * 2); ctx.fill(); }
      });
      add(rect(s * 0.38, -s * 0.85, s * 0.18, s * 1.4, 1), 4, color);
      add(rect(s * 0.25, -s * 0.9, s * 0.45, s * 0.38, 2), 12, '#6d6c68', () => {
        ctx.save(); ctx.translate(s * 0.47, -s * 0.71); ctx.rotate(active ? time * 2 : 0);
        ctx.strokeStyle = '#2d2c2a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-s * 0.15, 0); ctx.lineTo(s * 0.15, 0); ctx.moveTo(0, -s * 0.15); ctx.lineTo(0, s * 0.15); ctx.stroke();
        ctx.restore();
      });
      break;
    case 'generator':
      add(rect(-s * 0.9, -s * 0.6, s * 1.05, s * 1.25, 3), 10, '#9c9a93', () => {
        lines(-s * 0.9, -s * 0.6, s * 1.05, s * 1.25, s * 0.21, 'rgba(60,60,55,0.45)');
        ctx.fillStyle = color; ctx.fillRect(-s * 0.9, -s * 0.6, s * 1.05, s * 0.09);
      });
      for (const y of [-0.42, 0.38]) add(circle(s * 0.55, y * s, s * 0.32), 20, dome(s * 0.55, y * s, s * 0.32, '#dcdad3', '#86847d'), () => {
        ctx.fillStyle = '#4a4945'; ctx.beginPath(); ctx.arc(s * 0.55, y * s, s * 0.17, 0, Math.PI * 2); ctx.fill();
        if (active) {
          ctx.fillStyle = `rgba(245,245,240,${0.35 + 0.15 * Math.sin(time * 2 + y * 5)})`;
          ctx.beginPath(); ctx.arc(s * 0.55 + Math.sin(time + y) * 3, y * s - 2, s * 0.22, 0, Math.PI * 2); ctx.fill();
        }
      });
      break;
    case 'warehouse':
      add(rect(-s * 0.95, -s * 0.62, s * 1.9, s * 1.24, 2), 9, (() => { const g = ctx.createLinearGradient(0, -s * 0.62, 0, s * 0.62); g.addColorStop(0, tint(color, '#ffffff', 0.25)); g.addColorStop(0.5, tint(color, '#000000', 0.08)); g.addColorStop(1, tint(color, '#000000', 0.28)); return g; })(), () => {
        lines(-s * 0.95, -s * 0.62, s * 1.9, s * 1.24, 4, 'rgba(40,45,50,0.22)');
        ctx.strokeStyle = 'rgba(40,45,50,0.5)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-s * 0.95, 0); ctx.lineTo(s * 0.95, 0); ctx.stroke();
      });
      break;
    case 'engineering':
      add(rect(-s * 0.9, -s * 0.75, s * 1.8, s * 1.5, 3), 11, tint(color, '#8a8f94', 0.55), () => {
        ctx.fillStyle = 'rgba(30,60,90,0.75)'; ctx.fillRect(-s * 0.7, -s * 0.12, s * 1.4, s * 0.24);
        lines(-s * 0.7, -s * 0.12, s * 1.4, s * 0.24, s * 0.2, 'rgba(200,220,235,0.5)');
      });
      for (const [x, y] of [[-0.6, -0.55], [-0.2, -0.55], [0.35, 0.35]]) add(rect(x * s, y * s, s * 0.28, s * 0.22, 1), 14, '#c9c9c4', () => {
        ctx.strokeStyle = '#7d7d78'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x * s + s * 0.14, y * s + s * 0.11, s * 0.07, 0, Math.PI * 2); ctx.stroke();
      });
      break;
    case 'defense': {
      const hexPts = (r: number) => Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; return [Math.cos(a) * r, Math.sin(a) * r] as [number, number]; });
      add(poly(hexPts(s * 0.92)), 5, '#7d8078', () => { ctx.strokeStyle = 'rgba(40,40,36,0.5)'; ctx.lineWidth = 1.5; poly(hexPts(s * 0.7))(ctx); ctx.stroke(); });
      add(circle(0, 0, s * 0.34), 18, dome(0, 0, s * 0.34, tint(color, '#ffffff', 0.5), tint(color, '#000000', 0.45)), () => {
        if (active) { ctx.fillStyle = `rgba(200,255,210,${0.5 + 0.3 * Math.sin(time * 3)})`; ctx.beginPath(); ctx.arc(0, 0, s * 0.1, 0, Math.PI * 2); ctx.fill(); }
      });
      break;
    }
    case 'detection':
      add(rect(-s * 0.85, -s * 0.85, s * 1.7, s * 1.7, 4), 2, '#8f8b80', () => { ctx.fillStyle = color; ctx.fillRect(s * 0.45, s * 0.45, s * 0.3, s * 0.3); });
      add(circle(0, 0, s * 0.62), 13, dome(0, 0, s * 0.62, '#f4f3ee', '#9c9a92'), () => {
        ctx.strokeStyle = 'rgba(80,80,75,0.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, s * 0.42, 0, Math.PI * 2); ctx.stroke();
        const a = active ? time * 0.8 : 0.6;
        ctx.strokeStyle = '#4b4a46'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * s * 0.5, Math.sin(a) * s * 0.5); ctx.stroke();
      });
      break;
    case 'housing':
      for (const [x, y] of [[-0.48, -0.48], [0.48, -0.48], [-0.48, 0.48], [0.48, 0.48]]) {
        const cx = x * s, cy = y * s, w = s * 0.78, h = s * 0.62;
        add(rect(cx - w / 2, cy - h / 2, w, h, 1), 8, tint(color, '#b5654a', 0.6), () => {
          ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(cx - w / 2, cy, w, h / 2);
          ctx.strokeStyle = 'rgba(60,30,20,0.55)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(cx - w / 2, cy); ctx.lineTo(cx + w / 2, cy); ctx.stroke();
        });
      }
      break;
    case 'clinic':
      add(rect(-s * 0.88, -s * 0.8, s * 1.76, s * 1.6, 3), 9, '#e9e7e1', () => {
        ctx.fillStyle = '#d8343f'; ctx.fillRect(-s * 0.1, -s * 0.42, s * 0.2, s * 0.84); ctx.fillRect(-s * 0.42, -s * 0.1, s * 0.84, s * 0.2);
        ctx.strokeStyle = '#d6d2c8'; ctx.lineWidth = 1; ctx.strokeRect(-s * 0.8, -s * 0.72, s * 1.6, s * 1.44);
        if (active) { ctx.fillStyle = `rgba(230,57,70,${0.5 + 0.5 * Math.sin(time * 4)})`; ctx.beginPath(); ctx.arc(s * 0.68, -s * 0.6, s * 0.07, 0, Math.PI * 2); ctx.fill(); }
      });
      break;
    case 'airport':
      add(rect(-s * 1.0, -s * 0.2, s * 2.0, s * 0.42, 1), 0.5, '#3e3e3b', () => {
        ctx.fillStyle = 'rgba(240,238,230,0.85)';
        for (let i = -4; i <= 3; i++) ctx.fillRect(i * s * 0.22 + s * 0.05, -s * 0.015, s * 0.11, s * 0.03);
        for (const x of [-0.95, 0.88]) for (let k = 0; k < 4; k++) ctx.fillRect(x * s, -s * 0.15 + k * s * 0.09, s * 0.06, s * 0.05);
      });
      add(rect(-s * 0.85, s * 0.38, s * 1.1, s * 0.45, 2), 7, '#d6d2c6', () => { ctx.fillStyle = color; ctx.fillRect(-s * 0.85, s * 0.38, s * 1.1, s * 0.07); });
      add(rect(s * 0.45, s * 0.42, s * 0.28, s * 0.28, 2), 22, '#bdb8ab', () => {
        if (active) { ctx.fillStyle = `rgba(255,74,61,${0.5 + 0.5 * Math.sin(time * 5)})`; ctx.beginPath(); ctx.arc(s * 0.59, s * 0.56, s * 0.06, 0, Math.PI * 2); ctx.fill(); }
      });
      break;
    case 'sewer':
      add(rect(-s * 0.9, -s * 0.9, s * 1.8, s * 1.8, 4), 1, '#918d83');
      for (const [x, y] of [[-0.42, -0.4], [0.42, -0.4]]) add(circle(x * s, y * s, s * 0.38), 4, '#6f7a78', () => {
        ctx.fillStyle = active ? '#3f6a72' : '#4d5a5a'; ctx.beginPath(); ctx.arc(x * s, y * s, s * 0.32, 0, Math.PI * 2); ctx.fill();
        const a = active ? time * 0.6 : 0;
        ctx.strokeStyle = 'rgba(220,225,220,0.7)'; ctx.lineWidth = 1.5; ctx.beginPath();
        ctx.moveTo(x * s - Math.cos(a) * s * 0.32, y * s - Math.sin(a) * s * 0.32); ctx.lineTo(x * s + Math.cos(a) * s * 0.32, y * s + Math.sin(a) * s * 0.32); ctx.stroke();
      });
      add(rect(-s * 0.8, s * 0.2, s * 1.6, s * 0.55, 2), 8, tint(color, '#9aa0a0', 0.5));
      break;
  }

  // shadows first (all parts), then the roofs on top
  ctx.fillStyle = 'rgba(20,18,14,0.38)';
  for (const p of parts) {
    if (p.h <= 0.6) continue;
    ctx.save(); ctx.translate(p.h * SHADOW.x, p.h * SHADOW.y); p.shape(ctx); ctx.fill(); ctx.restore();
  }
  for (const p of parts) {
    ctx.fillStyle = p.fill; p.shape(ctx); ctx.fill();
    ctx.strokeStyle = 'rgba(30,28,24,0.45)'; ctx.lineWidth = 1; ctx.stroke();
    p.detail?.();
  }
}
