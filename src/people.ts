import { AIRPORT, BUILDINGS, CLINIC, CLOCK, DEFENSE, FATIGUE, INJURY, PEOPLE, PRODUCTION } from './config';
import { t } from './i18n';
import {
  addPerson, airportOf, airportOpen, Building, coverSectors, emergencyRepair, GameState, hpFrac, isActive, isBuilt, isTired, log,
  performance, Person, places, plotOf, protection, Report, sectorAt, standing,
} from './state';

const rand = ([a, b]: [number, number]) => a + Math.random() * (b - a);
const randInt = ([a, b]: [number, number]) => a + Math.floor(Math.random() * (b - a + 1));

// ── Capacities ──────────────────────────────────────────────────────────────

/** Workers a building can take right now (a bigger crew is allowed while building or repairing). */
export function workerCap(b: Building): number {
  const max = BUILDINGS[b.type].maxWorkers;
  if (!isBuilt(b) || b.repairing) return Math.max(max, PEOPLE.buildCrewMax);
  return b.rotate ? max * 2 : max;
}

/** Shift rotation is offered once a built building could hold two people. */
export const canRotate = (b: Building) => isBuilt(b) && b.hp > 0 && BUILDINGS[b.type].maxWorkers * 2 >= 2;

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

// ── Jobs ────────────────────────────────────────────────────────────────────

function dist(ax: number, ay: number, bx: number, by: number) { return Math.hypot(ax - bx, ay - by); }

export function assignJob(s: GameState, b: Building): boolean {
  if (b.workers >= workerCap(b)) return false;
  const p0 = plotOf(b);
  // Rested people first, then the nearest. Someone on their way out can still be talked into staying.
  const p = s.people
    .filter((q) => !q.job && !q.injured)
    .sort((a, c) => Number(isTired(a)) - Number(isTired(c)) || dist(a.x, a.y, p0.x, p0.y) - dist(c.x, c.y, p0.x, p0.y))[0];
  if (!p) return false;
  if (p.leaving) log(s, t('staying'), 'good');
  p.job = b.uid;
  p.leaving = false;
  p.idleH = 0;
  p.resting = false;
  b.workers++;
  return true;
}

export function unassignJob(s: GameState, b: Building): boolean {
  // Prefer someone who is not on site yet.
  const crew = s.people.filter((p) => p.job === b.uid);
  const p = crew.find((q) => !(q.at === b.uid && q.inside === 'work')) ?? crew[0];
  if (!p) return false;
  p.job = null;
  p.offShift = false;
  p.resting = false;
  b.workers--;
  return true;
}

// ── Rest ────────────────────────────────────────────────────────────────────

/** Send a person home to rest; they return to their job once fully recovered. */
export function sendToRest(p: Person, on = true) {
  if (!p.job) return;
  p.resting = on && p.fatigue > 0;
  if (p.resting) p.offShift = false;
}
export function restCrew(s: GameState, b: Building, on: boolean) {
  for (const p of s.people) if (p.job === b.uid) sendToRest(p, on);
}
/** Send everyone tired (≥ FATIGUE.tiredH) home. Returns how many. */
export function restTired(s: GameState): number {
  let n = 0;
  for (const p of s.people) if (p.job && !p.resting && !p.injured && isTired(p)) { sendToRest(p); n++; }
  return n;
}

export function toggleRotate(s: GameState, b: Building) {
  b.rotate = !b.rotate;
  b.shiftT = 0;
  if (!b.rotate) trimCrew(s, b);
}

/** Drop workers above the building's current cap (e.g. construction crew after completion). */
export function trimCrew(s: GameState, b: Building) {
  while (b.workers > workerCap(b) && unassignJob(s, b)) { /* loop */ }
}

/** Free everyone tied to a building that no longer exists. Occupants are thrown into the open. */
export function evacuate(s: GameState, b: Building, report: Report | null) {
  for (const p of [...s.people]) {
    if (p.job === b.uid) { p.job = null; p.offShift = false; p.resting = false; }
    if (p.home === b.uid) p.home = null;
    if (p.dest.uid === b.uid) p.dest = { kind: 'loiter', uid: null };
    if (p.at === b.uid) {
      p.at = null; p.inside = null;
      if (Math.random() < INJURY.collapseInjuryChance) injure(s, p, 'building', 1, report);
    }
  }
}

/**
 * Recount crews. `present` = on-shift workers on site; `output` = their summed performance
 * (tired people do less). With shift rotation, the least tired `maxWorkers` work while the
 * rest recover on site, reshuffled every FATIGUE.shiftH hours.
 */
export function syncBuildings(s: GameState, dt = 0) {
  const crews = new Map<string, Person[]>();
  for (const b of s.buildings) { b.workers = 0; b.present = 0; b.output = 0; crews.set(b.uid, []); }
  const byUid = new Map(s.buildings.map((b) => [b.uid, b]));
  for (const p of s.people) {
    if (!p.job) continue;
    const b = byUid.get(p.job);
    if (!b) { p.job = null; p.offShift = false; p.resting = false; continue; }
    b.workers++;
    crews.get(b.uid)!.push(p);
  }
  for (const b of s.buildings) {
    const crew = crews.get(b.uid)!;
    const onSite = crew.filter((p) => !p.injured && !p.resting && p.at === b.uid && p.inside === 'work');
    for (const p of crew) if (!onSite.includes(p)) p.offShift = false;
    const max = BUILDINGS[b.type].maxWorkers;
    if (b.rotate && isBuilt(b) && !b.repairing && onSite.length > max) {
      b.shiftT += dt;
      const byFatigue = (a: Person, c: Person) => a.fatigue - c.fatigue;
      if (b.shiftT >= FATIGUE.shiftH * CLOCK.hourSec) {
        b.shiftT = 0;
        onSite.sort(byFatigue).forEach((p, i) => (p.offShift = i >= max));
      } else {
        const on = onSite.filter((p) => !p.offShift).sort(byFatigue);
        const off = onSite.filter((p) => p.offShift).sort(byFatigue);
        while (on.length < max && off.length) { const p = off.shift()!; p.offShift = false; on.push(p); }
        while (on.length > max) on.pop()!.offShift = true;
      }
    } else {
      for (const p of onSite) p.offShift = false;
    }
    for (const p of onSite) {
      if (p.offShift) continue;
      b.present++;
      b.output += performance(p.fatigue);
    }
  }
}

// ── Homes ───────────────────────────────────────────────────────────────────

/**
 * Keep everyone's place valid, in this order: places the player chose ("rest here"); workers live where they
 * work while it has room; everyone else keeps their place; then free places go to people without one (nearest
 * to their job).
 */
export function assignHomes(s: GameState) {
  const used = new Map<string, number>();
  const byUid = new Map(s.buildings.map((b) => [b.uid, b]));
  const room = (b: Building | undefined): b is Building => !!b && places(s, b) > (used.get(b.uid) ?? 0);
  const housed = new Set<Person>();
  const take = (p: Person, b: Building) => { p.home = b.uid; used.set(b.uid, (used.get(b.uid) ?? 0) + 1); housed.add(p); };
  for (const p of s.people) {
    if (!p.homePinned) continue;
    const h = p.home ? byUid.get(p.home) : undefined;
    if (room(h)) take(p, h);
    else { p.home = null; p.homePinned = false; } // their chosen place is gone
  }
  for (const p of s.people) {
    if (housed.has(p) || p.leaving) continue;
    const job = p.job ? byUid.get(p.job) : undefined;
    if (room(job)) take(p, job);
  }
  for (const p of s.people) {
    if (housed.has(p)) continue;
    const h = p.home ? byUid.get(p.home) : undefined;
    if (room(h)) take(p, h);
    else p.home = null;
  }
  const free = s.buildings.filter((b) => room(b));
  if (!free.length) return;
  for (const p of s.people) {
    if (p.home || p.leaving) continue;
    const near = (p.job ? byUid.get(p.job) : undefined) ?? null;
    const from = near ? plotOf(near) : p;
    const h = free.filter((b) => places(s, b) > (used.get(b.uid) ?? 0))
      .sort((a, c) => dist(plotOf(a).x, plotOf(a).y, from.x, from.y) - dist(plotOf(c).x, plotOf(c).y, from.x, from.y))[0];
    if (!h) return;
    p.home = h.uid;
    used.set(h.uid, (used.get(h.uid) ?? 0) + 1);
  }
}

export const residents = (s: GameState, b: Building) => s.people.filter((p) => p.home === b.uid).length;

/** Can `p` take a place in `b` (they live there already, or it has a free place)? */
export const canLiveIn = (s: GameState, p: Person, b: Building) => p.home === b.uid || places(s, b) - residents(s, b) > 0;

/**
 * The player's choice: `p` rests in `b` from now on (their place there is kept even if their job is elsewhere),
 * and a worker goes to rest there now. Returns false if `b` has no free place.
 */
export function restIn(s: GameState, p: Person, b: Building): boolean {
  if (!canLiveIn(s, p, b)) return false;
  p.home = b.uid;
  p.homePinned = true;
  if (p.job) sendToRest(p);
  return true;
}

/** Drop the player's choice of place: the person lives where they work again (when it has room). */
export function unpinHome(p: Person) { p.homePinned = false; }

/** Take one person off their job. */
export function releasePerson(s: GameState, p: Person) {
  const b = p.job ? s.buildings.find((x) => x.uid === p.job) : undefined;
  p.job = null; p.offShift = false; p.resting = false;
  if (b) b.workers = Math.max(0, b.workers - 1);
}

// ── Airport ─────────────────────────────────────────────────────────────────

/**
 * Flights land a few times per game, 1–2 people each, only while the airport is staffed and the
 * sky is clear (`calm`). A late flight holds until then.
 */
export function updateAirport(s: GameState, calm: boolean) {
  const A = s.airport;
  const ap = airportOf(s);
  if (!ap || A.flights >= AIRPORT.maxFlights) { A.nextAt = null; return; }
  if (A.nextAt === null) {
    A.nextAt = s.time + rand(A.flights === 0 ? AIRPORT.firstFlightH : AIRPORT.intervalH) * CLOCK.hourSec;
    return;
  }
  // Flights wait for a clear sky, and for the airport's own area to be out of a take-cover order.
  if (s.time < A.nextAt || !airportOpen(s) || !calm || (s.cover && coverSectors(s).has(ap.sector))) return;
  const n = randInt(AIRPORT.pax);
  const pl = plotOf(ap);
  for (let i = 0; i < n; i++) addPerson(s, pl, 2 + Math.random() * 4); // tired from the trip
  A.flights++;
  A.arrivals += n;
  A.landedAt = s.time;
  s.resources.stability = Math.min(100, s.resources.stability + AIRPORT.stabilityPerArrival * n);
  A.nextAt = A.flights < AIRPORT.maxFlights ? s.time + rand(AIRPORT.intervalH) * CLOCK.hourSec : null;
  log(s, `✈ ${n} ${t(n === 1 ? 'arrival1' : 'arrivalN')}`, 'good');
}

/** Seconds until the next landing (≤ 0: waiting for the airport to open or the sky to clear). */
export const nextFlightIn = (s: GameState) => (s.airport.nextAt === null ? null : s.airport.nextAt - s.time);

// ── Defense coverage ────────────────────────────────────────────────────────

export function defenseRadius(b: Building) {
  return DEFENSE.radius * (b.sector === 'perimeter' ? 1 + DEFENSE.perimeterRadiusBonus : 1);
}

/** Damage/injury reduction at a world position from working defense domes covering it (useless against floods). */
export function coverageAt(s: GameState, x: number, y: number, energyRatio: number): number {
  let red = 0;
  for (const d of standing(s, 'defense')) {
    if (!isActive(d)) continue;
    const p = plotOf(d);
    if (dist(p.x, p.y, x, y) <= defenseRadius(d)) red += DEFENSE.reductionPerDefense * hpFrac(d) * energyRatio;
  }
  return Math.min(DEFENSE.reductionCap, red);
}

// ── Movement & sheltering ───────────────────────────────────────────────────

/** Places left for people sheltering away from home: the places nobody lives in, minus other guests. */
export function guestRoom(s: GameState, b: Building): number {
  return places(s, b) - residents(s, b) - reservedAt(s, b.uid, 'shelter');
}

/**
 * Where someone takes cover: their own home, or a building with guest room. The walk is weighed against how
 * much safer the place is (PEOPLE.shelterDetour); a building outside the threatened areas counts as fully safe.
 */
function findShelter(s: GameState, p: Person): Building | null {
  const threatened = coverSectors(s);
  let best: Building | null = null;
  let bestScore = Infinity;
  for (const b of s.buildings) {
    const mine = p.home === b.uid;
    if (places(s, b) <= 0 || (!mine && guestRoom(s, b) <= 0)) continue;
    const pl = plotOf(b);
    const safety = threatened.has(b.sector) ? protection(b) : 1;
    const score = dist(p.x, p.y, pl.x, pl.y) + (1 - safety) * PEOPLE.shelterDetour - (mine ? PEOPLE.homeBias : 0);
    if (score < bestScore) { bestScore = score; best = b; }
  }
  return best;
}

/** The sector someone's duties keep them in: their job (when on duty), else their home, else where they stand. */
function dutySector(s: GameState, p: Person) {
  const uid = p.job && !p.resting ? p.job : p.home;
  const b = uid ? s.buildings.find((x) => x.uid === uid) : undefined;
  return b ? b.sector : sectorAt(p.x, p.y);
}

/** Under a take-cover order, does this person go to shelter? Only in the areas it covers (see coverSectors). */
export function mustCover(s: GameState, p: Person): boolean {
  return s.cover && coverSectors(s).has(dutySector(s, p));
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
    const cur = (p.dest.kind === 'shelter' || p.dest.kind === 'home') ? byUid(p.dest.uid) : undefined;
    // Keep a place that still stands: at home, or a guest spot already taken.
    if (cur && places(s, cur) > 0 && (p.dest.kind === 'home' ? cur.uid === p.home : guestRoom(s, cur) >= 0)) return;
    const sh = findShelter(s, p);
    if (sh) setDest(p, sh.uid === p.home ? 'home' : 'shelter', sh.uid);
    else setDest(p, 'shelter', null); // no room anywhere: huddle in place, exposed
  };

  if (p.leaving && !mustCover(s, p) && !p.injured) {
    const ap = airportOf(s);
    if (ap && airportOpen(s)) { setDest(p, 'airport', ap.uid); return; }
  }
  if (p.injured) {
    const cur = p.dest.kind === 'clinic' ? byUid(p.dest.uid) : undefined;
    if (cur && clinicBeds(cur) > 0) return;
    const c = findClinic(s, p);
    if (c) setDest(p, 'clinic', c.uid);
    else if (mustCover(s, p)) seekShelter();
    else setDest(p, 'loiter', null); // untreated: rest near the Main Shelter
    return;
  }
  const job = byUid(p.job);
  // An emergency repair crew works through the strike; everyone else in the covered areas takes cover.
  if (job && emergencyRepair(job) && !p.resting) { setDest(p, 'job', job.uid); return; }
  if (mustCover(s, p)) { seekShelter(); return; }
  if (job && !p.resting) { setDest(p, 'job', job.uid); return; }
  // Off duty: home to bed, or sleep rough by the Main Shelter.
  const home = byUid(p.home);
  if (home) setDest(p, 'home', home.uid);
  else setDest(p, 'loiter', null);
}

export function updatePeople(s: GameState, dt: number, report: Report | null) {
  const main = s.buildings.find((b) => b.type === 'main_shelter')!;
  const hrs = dt / CLOCK.hourSec;
  const open = airportOpen(s);
  assignHomes(s);
  for (const p of [...s.people]) {
    chooseDest(s, p);
    let settled = false; // standing still at a loiter spot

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
        settled = !b;
        if (b) {
          p.enterT += dt;
          const k = p.dest.kind;
          const need = k === 'job' || k === 'airport' ? PEOPLE.jobEntrySec : PEOPLE.shelterEntrySec;
          if (p.enterT >= need) {
            if (k === 'airport') { depart(s, p); continue; }
            p.at = b.uid;
            p.inside = k === 'job' ? 'work' : k === 'shelter' ? 'shelter' : k === 'home' ? 'home' : 'clinic';
          }
        }
      }
    }

    // Fatigue: work and being on your feet tire you; beds, off-shifts and clinic beds restore you.
    const F = FATIGUE;
    let rate: number;
    if (p.inside === 'home') rate = -F.restHomePerH;
    else if (p.inside === 'work') rate = p.offShift ? -F.restShiftPerH : F.workPerH;
    else if (p.inside === 'clinic') rate = -F.restClinicPerH;
    else if (p.inside === 'shelter') rate = 0;
    else if (settled && p.dest.kind === 'loiter') rate = -F.restOpenPerH;
    else rate = F.awakePerH;
    p.fatigue = Math.min(F.capH, Math.max(0, p.fatigue + rate * hrs));
    if (p.resting && p.fatigue <= 0) p.resting = false; // fully rested: back to work

    // Exhausted workers get hurt and break things.
    if (p.inside === 'work' && !p.offShift && p.fatigue > F.dangerH && !p.injured) {
      const over = p.fatigue - F.dangerH;
      const job = s.buildings.find((x) => x.uid === p.job);
      if (job && Math.random() < (F.accidentPerH + F.accidentGrowthPerH * over) * hrs) accident(s, job);
      if (Math.random() < (F.injuryPerH + F.injuryGrowthPerH * over) * hrs) {
        log(s, t('fatigueInjury'), 'bad');
        injure(s, p, 'building', 0.4, report);
        if (!s.people.includes(p)) continue;
      }
    }

    // Idle people get restless and leave when flights run.
    if (!p.job && !p.injured && !p.leaving && !mustCover(s, p)) {
      p.idleH += hrs;
      if (p.idleH >= AIRPORT.leaveH && open && s.people.length > s.shelter.minSurvivors) {
        p.leaving = true;
        log(s, t('leaving'), 'bad');
      }
    } else if (p.job) {
      p.idleH = 0;
    }

    // Injuries
    if (p.injured) {
      const clinic = p.inside === 'clinic' ? s.buildings.find((x) => x.uid === p.at) : undefined;
      if (clinic && clinic.present > 0) {
        const medics = Math.max(0.5, clinic.output);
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

/** A tired crew's mistake damages their building (never below 5% HP; under construction it loses progress). */
function accident(s: GameState, b: Building) {
  const hp = FATIGUE.accidentHp[0] + Math.random() * (FATIGUE.accidentHp[1] - FATIGUE.accidentHp[0]);
  if (!isBuilt(b)) b.progress = Math.max(0, b.progress - hp / 200);
  else b.hp = Math.max(b.maxHp * (b.type === 'main_shelter' ? PEOPLE.mainShelterMinHp : 0.05), b.hp - hp);
  s.resources.stability = Math.max(0, s.resources.stability - FATIGUE.accidentStability);
  log(s, `⚠ ${t('accident')}: ${t('b.' + b.type)}`, 'bad');
}

function depart(s: GameState, p: Person) {
  s.people = s.people.filter((q) => q !== p);
  s.airport.departures++;
  s.airport.departedAt = s.time;
  s.resources.stability = Math.max(0, s.resources.stability - AIRPORT.stabilityPerDeparture);
  log(s, `✈ ${t('departed')}`, 'bad');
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
