import { BUILDINGS, CLINIC, DEFENSE, INJURY, PEOPLE, PRODUCTION, SHELTER_CAPACITY } from './config';
import { t } from './i18n';
import {
  Building, GameState, hpFrac, isBuilt, log, Person, plotOf, Report, standing,
} from './state';

// ── Capacities ──────────────────────────────────────────────────────────────

/** Workers a building can take right now (a bigger crew is allowed while building or repairing). */
export function workerCap(b: Building): number {
  const max = BUILDINGS[b.type].maxWorkers;
  return !isBuilt(b) || b.repairing ? Math.max(max, PEOPLE.buildCrewMax) : max;
}

export function isShelter(b: Building) {
  return SHELTER_CAPACITY[b.type] !== undefined;
}

/** How many people a shelter can hold; damage reduces it. The Main Shelter always holds the survivor core. */
export function shelterCapacity(s: GameState, b: Building): number {
  const base = SHELTER_CAPACITY[b.type];
  if (base === undefined || !isBuilt(b) || b.hp <= 0) return 0;
  const cap = Math.floor(base * hpFrac(b));
  return b.type === 'main_shelter' ? Math.max(cap, s.shelter.minSurvivors) : cap;
}

export function clinicBeds(b: Building): number {
  if (b.type !== 'clinic' || !isBuilt(b) || b.hp <= 0) return 0;
  return Math.max(1, Math.floor(CLINIC.beds * hpFrac(b)));
}

/** People heading to or inside a building for a given purpose. */
export function reservedAt(s: GameState, uid: string, kind: 'shelter' | 'clinic') {
  return s.people.filter((p) => p.dest.kind === kind && p.dest.uid === uid).length;
}
export function insideAt(s: GameState, uid: string, kind: 'shelter' | 'clinic' | 'work') {
  return s.people.filter((p) => p.at === uid && p.inside === kind).length;
}

export function totalShelterCapacity(s: GameState) {
  return s.buildings.reduce((a, b) => a + shelterCapacity(s, b), 0);
}

// ── Jobs ────────────────────────────────────────────────────────────────────

function dist(ax: number, ay: number, bx: number, by: number) { return Math.hypot(ax - bx, ay - by); }

export function assignJob(s: GameState, b: Building): boolean {
  if (b.workers >= workerCap(b)) return false;
  const p0 = plotOf(b);
  const p = s.people
    .filter((q) => !q.job && !q.injured)
    .sort((a, c) => dist(a.x, a.y, p0.x, p0.y) - dist(c.x, c.y, p0.x, p0.y))[0];
  if (!p) return false;
  p.job = b.uid;
  b.workers++;
  return true;
}

export function unassignJob(s: GameState, b: Building): boolean {
  // Prefer someone who is not on site yet.
  const crew = s.people.filter((p) => p.job === b.uid);
  const p = crew.find((q) => !(q.at === b.uid && q.inside === 'work')) ?? crew[0];
  if (!p) return false;
  p.job = null;
  b.workers--;
  return true;
}

/** Drop workers above the building's current cap (e.g. construction crew after completion). */
export function trimCrew(s: GameState, b: Building) {
  while (b.workers > workerCap(b) && unassignJob(s, b)) { /* loop */ }
}

/** Free everyone tied to a building that no longer exists. Occupants are thrown into the open. */
export function evacuate(s: GameState, b: Building, report: Report | null) {
  for (const p of [...s.people]) {
    if (p.job === b.uid) p.job = null;
    if (p.dest.uid === b.uid) p.dest = { kind: 'loiter', uid: null };
    if (p.at === b.uid) {
      p.at = null; p.inside = null;
      if (Math.random() < INJURY.collapseInjuryChance) injure(s, p, 'building', 1, report);
    }
  }
}

export function syncBuildings(s: GameState) {
  for (const b of s.buildings) { b.workers = 0; b.present = 0; }
  const byUid = new Map(s.buildings.map((b) => [b.uid, b]));
  for (const p of s.people) {
    if (!p.job) continue;
    const b = byUid.get(p.job);
    if (!b) { p.job = null; continue; }
    b.workers++;
    if (!p.injured && p.at === b.uid && p.inside === 'work') b.present++;
  }
}

// ── Defense coverage ────────────────────────────────────────────────────────

export function defenseRadius(b: Building) {
  return DEFENSE.radius * (b.sector === 'perimeter' ? 1 + DEFENSE.perimeterRadiusBonus : 1);
}

/** Damage/injury reduction at a world position from staffed defenses covering it. */
export function coverageAt(s: GameState, x: number, y: number, energyRatio: number): number {
  let red = 0;
  for (const d of standing(s, 'defense')) {
    if (d.present <= 0) continue;
    const p = plotOf(d);
    if (dist(p.x, p.y, x, y) <= defenseRadius(d)) red += DEFENSE.reductionPerDefense * hpFrac(d) * energyRatio;
  }
  return Math.min(DEFENSE.reductionCap, red);
}

// ── Movement & sheltering ───────────────────────────────────────────────────

function findShelter(s: GameState, p: Person): Building | null {
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of s.buildings) {
    const cap = shelterCapacity(s, b);
    if (cap <= 0) continue;
    if (reservedAt(s, b.uid, 'shelter') >= cap) continue;
    const pl = plotOf(b);
    const d = dist(p.x, p.y, pl.x, pl.y);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}

function findClinic(s: GameState, p: Person): Building | null {
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of standing(s, 'clinic')) {
    if (reservedAt(s, b.uid, 'clinic') >= clinicBeds(b)) continue;
    const pl = plotOf(b);
    const d = dist(p.x, p.y, pl.x, pl.y);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}

function setDest(p: Person, kind: Person['dest']['kind'], uid: string | null) {
  if (p.dest.kind === kind && p.dest.uid === uid) return;
  p.dest = { kind, uid };
  p.at = null;
  p.inside = null;
  p.enterT = 0;
}

/** Where a person stands when inside/at a building (small ring around the plot centre). */
function slotPos(b: Building, id: number) {
  const pl = plotOf(b);
  const a = (id * 2.399) % (Math.PI * 2);
  return { x: pl.x + Math.cos(a) * 18, y: pl.y + 30 + Math.sin(a) * 10 };
}

function chooseDest(s: GameState, p: Person) {
  const byUid = (uid: string | null) => (uid ? s.buildings.find((b) => b.uid === uid) : undefined);

  const seekShelter = () => {
    const cur = p.dest.kind === 'shelter' ? byUid(p.dest.uid) : undefined;
    // People already inside stay put (damage only limits new arrivals); walkers keep a spot that still exists.
    if (cur && cur.hp > 0 && p.inside === 'shelter') return;
    if (cur && reservedAt(s, cur.uid, 'shelter') <= shelterCapacity(s, cur)) return;
    const sh = findShelter(s, p);
    if (sh) setDest(p, 'shelter', sh.uid);
    else setDest(p, 'shelter', null); // no room anywhere: huddle in place, exposed
  };

  if (p.injured) {
    const cur = p.dest.kind === 'clinic' ? byUid(p.dest.uid) : undefined;
    if (cur && clinicBeds(cur) > 0) return;
    const c = findClinic(s, p);
    if (c) setDest(p, 'clinic', c.uid);
    else if (s.cover) seekShelter();
    else setDest(p, 'loiter', null); // untreated: rest near the Main Shelter
    return;
  }
  if (s.cover) { seekShelter(); return; }
  const job = byUid(p.job);
  if (job) setDest(p, 'job', job.uid);
  else setDest(p, 'loiter', null);
}

export function updatePeople(s: GameState, dt: number, report: Report | null) {
  const main = s.buildings.find((b) => b.type === 'main_shelter')!;
  for (const p of [...s.people]) {
    chooseDest(s, p);

    // Movement
    let target: { x: number; y: number } | null = null;
    const b = p.dest.uid ? s.buildings.find((x) => x.uid === p.dest.uid) : undefined;
    if (b) target = slotPos(b, p.id);
    else if (p.dest.kind === 'loiter') {
      const pl = plotOf(main);
      const a = (p.id * 1.7) % (Math.PI * 2);
      target = { x: pl.x + Math.cos(a) * 70, y: pl.y + 70 + Math.sin(a) * 18 };
    }
    if (target && !p.inside) {
      const d = dist(p.x, p.y, target.x, target.y);
      const step = PEOPLE.walkSpeed * dt * (p.injured ? 0.5 : 1);
      if (d > step) {
        p.x += ((target.x - p.x) / d) * step;
        p.y += ((target.y - p.y) / d) * step;
      } else {
        p.x = target.x; p.y = target.y;
        if (b) {
          p.enterT += dt;
          const need = p.dest.kind === 'job' ? PEOPLE.jobEntrySec : PEOPLE.shelterEntrySec;
          if (p.enterT >= need) {
            p.at = b.uid;
            p.inside = p.dest.kind === 'job' ? 'work' : p.dest.kind === 'shelter' ? 'shelter' : 'clinic';
          }
        }
      }
    }

    // Injuries
    if (p.injured) {
      const clinic = p.inside === 'clinic' ? s.buildings.find((x) => x.uid === p.at) : undefined;
      if (clinic && clinic.present > 0) {
        const medics = clinic.present;
        p.heal += dt * (1 + (medics - 1) * CLINIC.extraMedicBonus) * (0.5 + 0.5 * hpFrac(clinic));
        if (p.heal >= CLINIC.healSec) heal(s, p, report);
      } else {
        p.injuredFor += dt;
        if (!p.bleedChecked && p.injuredFor >= CLINIC.bleedOutSec) {
          p.bleedChecked = true;
          if (Math.random() < CLINIC.bleedOutDeathChance) { kill(s, p, report); continue; }
        }
        if (p.injuredFor >= CLINIC.naturalHealSec) heal(s, p, report);
      }
    }
  }
}

function heal(s: GameState, p: Person, report: Report | null) {
  p.injured = false; p.heal = 0; p.injuredFor = 0; p.bleedChecked = false;
  if (p.inside === 'clinic') { p.inside = null; p.at = null; }
  if (report) report.people.healed++;
  log(s, t('healed'), 'good');
}

export function injure(s: GameState, p: Person, exposure: 'open' | 'building', severity: number, report: Report | null) {
  if (p.injured) {
    if (Math.random() < INJURY.reinjuryDeathChance) kill(s, p, report);
    return;
  }
  const deathChance = (exposure === 'open' ? INJURY.deathChanceOpen : INJURY.deathChanceBuilding) * severity;
  if (Math.random() < deathChance) { kill(s, p, report); return; }
  p.injured = true; p.injuredFor = 0; p.heal = 0; p.bleedChecked = false;
  if (p.inside === 'work') { p.inside = null; p.at = null; }
  s.metrics.injuries++;
  s.resources.stability -= PRODUCTION.stabilityPerInjury;
  if (report) report.people.injured++;
  log(s, t('injured'), 'bad');
}

export function kill(s: GameState, p: Person, report: Report | null) {
  if (s.people.length <= s.shelter.minSurvivors) {
    // The survivor core cannot be wiped out: the person survives, injured.
    p.injured = true; p.injuredFor = 0;
    return;
  }
  s.people = s.people.filter((q) => q !== p);
  s.metrics.deaths++;
  s.resources.stability -= PRODUCTION.stabilityPerDeath;
  if (report) report.people.killed++;
  log(s, t('casualty'), 'bad');
}
