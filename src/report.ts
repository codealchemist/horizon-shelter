import { DisasterId, PHASES } from './config';
import { t } from './i18n';
import { incomeCapacity } from './sim';
import { GameState, isBuilt, operational, Prosperity, Report, sectorAt, sheltered, standing, struckSectors, Tip, totalPlaces } from './state';

export function prosperity(s: GameState): Prosperity {
  const pop = s.people.length;
  const buildings = s.buildings.filter((b) => isBuilt(b) && b.type !== 'main_shelter').length;
  const techs = s.unlockedTechs.length;
  const incomePerMin = incomeCapacity(s) * 60;
  const stability = s.resources.stability;
  const index = Math.round(pop * 5 + buildings * 4 + techs * 8 + incomePerMin * 0.6 + stability * 0.4);
  return { pop, buildings, techs, incomePerMin, stability, materials: s.resources.materials, index };
}

export function startReport(s: GameState, events: DisasterId[], manual: boolean, warningLevel: number): Report {
  const impactAt = PHASES[2].start * s.wave.durationSec;
  const people = { total: s.people.length, sheltered: 0, inBuildings: 0, moving: 0, open: 0, away: 0, noShelter: 0, injured: 0, killed: 0, healed: 0 };
  const struck = struckSectors(events);
  for (const p of s.people) {
    if (sheltered(p)) people.sheltered++;
    else if (p.inside) people.inBuildings++;
    else if (!struck.has(sectorAt(p.x, p.y))) people.away++;
    else if (p.dest.kind === 'shelter' && !p.dest.uid) { people.open++; people.noShelter++; }
    else if (p.dest.kind === 'loiter' || !p.dest.uid) people.open++;
    else people.moving++;
  }
  const r: Report = {
    id: (s.reports.at(-1)?.id ?? 0) + 1,
    wave: s.wave.number,
    events: [...events],
    manual,
    warningLevel,
    leadTimeSec: !manual && s.wave.revealedAt !== null ? Math.max(0, impactAt - s.wave.revealedAt) : null,
    coverLeadSec: s.cover && s.coverOrderedAt !== null ? Math.max(0, s.wave.elapsedSec - s.coverOrderedAt) : null,
    people,
    structures: { count: s.buildings.length, damaged: 0, destroyed: [], hpRaw: 0, hpDealt: 0 },
    mitigation: { climate: 0, defense: 0, sewer: 0, tech: 0, engineering: 0, warning: 0 },
    resources: { materialsLost: 0, materialsProtected: 0, stabilityLost: 0, stabilityMitigated: 0 },
    before: prosperity(s),
    after: null,
    score: 0,
    grade: '-',
    tips: [],
    damagedUids: [],
  };
  return r;
}

export function finalizeReport(s: GameState, r: Report) {
  r.after = prosperity(s);
  r.structures.damaged = r.damagedUids.length;
  const ppl = r.people;
  const peopleScore = ppl.total ? Math.max(0, 1 - (ppl.killed + ppl.injured * 0.4) / ppl.total) : 1;
  const structScore = r.structures.hpRaw > 0 ? 1 - r.structures.hpDealt / r.structures.hpRaw : 1;
  const stabTotal = r.resources.stabilityLost + r.resources.stabilityMitigated;
  const stabScore = stabTotal > 0 ? 1 - r.resources.stabilityLost / stabTotal : 1;
  const destroyedPenalty = Math.min(0.2, r.structures.destroyed.length * 0.04);
  r.score = Math.round(Math.max(0, Math.min(100, 100 * (0.55 * peopleScore + 0.3 * structScore + 0.15 * stabScore - destroyedPenalty))));
  r.grade = r.score >= 80 ? 'A' : r.score >= 65 ? 'B' : r.score >= 50 ? 'C' : r.score >= 35 ? 'D' : 'F';
  r.tips = buildTips(s, r);
  s.reports.push(r);
  if (s.reports.length > 40) s.reports.shift();
  s.pendingReport = r.id;
}

function buildTips(s: GameState, r: Report): Tip[] {
  const tips: Tip[] = [];
  const ppl = r.people;
  const exposed = ppl.open + ppl.moving;
  if (r.warningLevel === 0 && !r.manual) tips.push({ key: 'tip.research' });
  if (exposed > ppl.total * 0.25) {
    if (r.leadTimeSec !== null && (r.coverLeadSec === null || r.coverLeadSec < 15)) tips.push({ key: 'tip.useWarning', n: Math.round(r.leadTimeSec) });
    else tips.push({ key: 'tip.coverEarlier', n: exposed });
  }
  if (ppl.noShelter > 0 || totalPlaces(s) < s.people.length) tips.push({ key: 'tip.moreShelter', n: ppl.noShelter });
  const dealtRatio = r.structures.hpRaw > 0 ? r.structures.hpDealt / r.structures.hpRaw : 0;
  if (dealtRatio > 0.6 && r.mitigation.defense < r.structures.hpRaw * 0.1) tips.push({ key: 'tip.defenses' });
  if ((ppl.injured > 0 || s.people.some((p) => p.injured)) && standing(s, 'repair_shop').length === 0) tips.push({ key: 'tip.clinic' });
  else if (standing(s, 'repair_shop').some((c) => c.present === 0) && s.people.some((p) => p.injured)) tips.push({ key: 'tip.staffClinic' });
  if (r.events.includes('flood') && r.structures.hpDealt > 20 && !s.buildings.some((b) => b.type === 'sewer')) tips.push({ key: 'tip.sewer' });
  if (r.resources.materialsLost > 25 && operational(s, 'warehouse').length === 0) tips.push({ key: 'tip.warehouse' });
  if (r.structures.destroyed.length > 0 || r.structures.damaged > 2) tips.push({ key: 'tip.repair' });
  if (!tips.length) tips.push({ key: 'tip.great' });
  return tips;
}

export function tipText(tip: Tip): string {
  return t(tip.key).replace('{n}', String(tip.n ?? ''));
}

export const eventNames = (r: Report) => r.events.map((e) => t('d.' + e)).join(' + ');

// ── Shareable image ─────────────────────────────────────────────────────────

const GRADE_COLOR: Record<string, string> = { A: '#7bd389', B: '#4ee1c1', C: '#ffd93d', D: '#ff9f43', F: '#ff5d5d' };

export function drawShareCard(r: Report, history: Report[]): HTMLCanvasElement {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#141a22'); bg.addColorStop(1, '#0b0e13');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);

  const text = (s: string, x: number, y: number, size: number, color = '#e6e9ee', weight = '400', align: CanvasTextAlign = 'left') => {
    g.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic';
    g.fillText(s, x, y);
  };

  // header
  const tg = g.createLinearGradient(70, 0, 600, 0);
  tg.addColorStop(0, '#f2c14e'); tg.addColorStop(1, '#4ee1c1');
  g.font = '800 64px system-ui, sans-serif'; g.fillStyle = tg; g.textAlign = 'left';
  g.fillText('Horizon & Shelter', 70, 120);
  text(`${t('report.title')} · ${t('wave')} ${r.wave}`, 70, 180, 38, '#8b95a5');
  text(eventNames(r), 70, 245, 46, '#ff8a7a', '700');

  // grade
  g.fillStyle = GRADE_COLOR[r.grade] ?? '#ccc';
  g.beginPath(); g.arc(W - 160, 170, 95, 0, Math.PI * 2); g.fill();
  text(r.grade, W - 160, 205, 110, '#0b0e13', '900', 'center');
  text(`${r.score}/100`, W - 160, 310, 34, '#e6e9ee', '600', 'center');

  // stat tiles
  const tiles: [string, string][] = [
    [t('report.sheltered'), `${r.people.sheltered}/${r.people.total}`],
    [t('report.injured'), String(r.people.injured)],
    [t('report.killed'), String(r.people.killed)],
    [t('report.destroyed'), String(r.structures.destroyed.length)],
    [t('report.damageBlocked'), `${pct(r.structures.hpRaw - r.structures.hpDealt, r.structures.hpRaw)}`],
    [t('report.leadTime'), r.leadTimeSec === null ? '—' : `${Math.round(r.leadTimeSec)}s`],
  ];
  tiles.forEach(([label, value], i) => {
    const x = 70 + (i % 3) * 320, y = 380 + Math.floor(i / 3) * 190;
    g.fillStyle = '#1b222c'; roundRect(g, x, y, 290, 160, 22); g.fill();
    text(value, x + 28, y + 92, 64, '#e6e9ee', '800');
    text(label, x + 28, y + 136, 28, '#8b95a5');
  });

  // people at strike bar
  let y = 810;
  text(t('report.atStrike'), 70, y, 32, '#8b95a5', '600');
  const parts: [number, string, string][] = [
    [r.people.sheltered, '#4ee1c1', t('report.sheltered')],
    [r.people.inBuildings, '#4ea8de', t('report.inBuildings')],
    [r.people.moving, '#ffd93d', t('report.moving')],
    [r.people.open, '#ff5d5d', t('report.open')],
  ];
  const total = Math.max(1, r.people.total);
  let x = 70;
  const bw = W - 140;
  for (const [n, col] of parts) {
    if (!n) continue;
    const w = (n / total) * bw;
    g.fillStyle = col; roundRect(g, x, y + 24, Math.max(4, w - 4), 44, 8); g.fill();
    x += w;
  }
  let lx = 70, ly = y + 96;
  for (const [n, col, label] of parts) {
    const s = `${label} ${n}`;
    g.font = '400 26px system-ui';
    const w = g.measureText(s).width + 70;
    if (lx + w > W - 40) { lx = 70; ly += 40; }
    g.fillStyle = col; g.fillRect(lx, ly, 22, 22);
    text(s, lx + 32, ly + 20, 26, '#c9d1dc');
    lx += w;
  }

  // prosperity trend (pushed down if the legend wrapped)
  y = Math.max(980, ly + 100);
  const after = r.after ?? r.before;
  const delta = after.index - r.before.index;
  text(t('report.prosperity'), 70, y, 32, '#8b95a5', '600');
  text(`${after.index}`, 70, y + 80, 72, '#e6e9ee', '800');
  text(`${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)}`, 280, y + 78, 40, delta >= 0 ? '#7bd389' : '#ff5d5d', '700');
  const pts = history.slice(-12).map((h) => (h.after ?? h.before).index);
  if (pts.length > 1) {
    const px = 520, pw = W - 590, py = y + 10, ph = 110;
    const min = Math.min(...pts), max = Math.max(...pts);
    g.strokeStyle = '#4ee1c1'; g.lineWidth = 5; g.lineJoin = 'round';
    g.beginPath();
    pts.forEach((v, i) => {
      const xx = px + (i / (pts.length - 1)) * pw;
      const yy = py + ph - ((v - min) / Math.max(1, max - min)) * ph;
      if (i) g.lineTo(xx, yy); else g.moveTo(xx, yy);
    });
    g.stroke();
  }
  text(`${t('population')} ${after.pop} · ${t('report.buildings')} ${after.buildings} · ${t('report.techs')} ${after.techs} · ${Math.round(after.incomePerMin)} ${t('materials').toLowerCase()}/min`, 70, y + 140, 30, '#c9d1dc');
  const footerY = y + 210;

  // footer: first lesson, wrapped
  g.font = '400 28px system-ui, sans-serif';
  const words = (r.tips[0] ? tipText(r.tips[0]) : '').split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (g.measureText(next).width > W - 140 && line) { lines.push(line); line = w; } else line = next;
  }
  if (line) lines.push(line);
  lines.slice(0, 3).forEach((l, i) => text(l, 70, footerY + i * 38, 28, '#8b95a5'));
  return c;
}

function pct(a: number, b: number) { return b > 0 ? `${Math.round((a / b) * 100)}%` : '—'; }

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export async function shareReport(r: Report, history: Report[], mode: 'share' | 'download') {
  const canvas = drawShareCard(r, history);
  const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) return;
  const name = `horizon-shelter-wave-${r.wave}-report.png`;
  const file = new File([blob], name, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (mode === 'share' && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: 'Horizon & Shelter', text: `${t('wave')} ${r.wave}: ${eventNames(r)} — ${r.grade} (${r.score}/100)` });
      return;
    } catch { /* cancelled: fall through to download */ return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
