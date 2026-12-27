import { iconImage } from './icons';
import { flat, lowBattery, Person } from './state';

export function batteryMarker(p: Person) {
  if (p.inside === 'charge' && p.battery < 1) return 'charging';
  if (p.inside === 'shelter' || p.inside === 'repair' || p.injured || flat(p) || p.carrying || p.returning) return null;
  return lowBattery(p) ? 'low' : null;
}

export function drawLowBattery(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const img = iconImage('battery-2', '#ff8a3d');
  if (img.complete) ctx.drawImage(img, x, y, size, size);
}

/** Keep a station's plugs together, in screen order even when the camera turns. */
export class ChargingRows {
  private rows = new Map<string, { x: number; y: number; level: number }[]>();

  add(p: Person, x: number, y: number) {
    const key = p.at ?? String(p.id);
    const row = this.rows.get(key) ?? [];
    row.push({ x, y, level: p.battery });
    this.rows.set(key, row);
  }

  draw(ctx: CanvasRenderingContext2D, size: number, rise: number) {
    const spacing = size + 2;
    const placed: { x: number; y: number; halfWidth: number }[] = [];
    for (const row of this.rows.values()) {
      row.sort((a, b) => a.x - b.x);
      const center = row.reduce((sum, p) => sum + p.x, 0) / row.length;
      const halfWidth = row.length * spacing / 2;
      let y = Math.min(...row.map(p => p.y)) - rise;
      // Neighbouring stations can project onto the same spot in the overview.
      while (placed.some(r => Math.abs(center - r.x) < halfWidth + r.halfWidth && Math.abs(y - r.y) < size + 1)) {
        y -= spacing;
      }
      placed.push({ x: center, y, halfWidth });
      row.forEach(({ level }, i) => {
        const x = center + (i - (row.length - 1) / 2) * spacing;
        ctx.fillStyle = '#080a0e';
        ctx.beginPath(); ctx.arc(x, y, size / 2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#76ef93'; ctx.lineWidth = size * 0.09;
        ctx.beginPath(); ctx.arc(x, y, size * 0.44, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * level); ctx.stroke();
        const img = iconImage('battery-charging', '#c6f68d');
        const w = size * 0.74;
        if (img.complete) ctx.drawImage(img, x - w / 2, y - w / 2, w, w);
      });
    }
    return placed;
  }
}
