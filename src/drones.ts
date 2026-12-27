// Cargo drones: what they bring, when they land, and the robots that carry their crates to the Main Shelter.
import { BATTERY, CLOCK, DRONES } from './config';
import { buildingById, DestStep, setDest, Stop } from './dest';
import { t } from './i18n';
import {
  batteryStock,
  Cargo,
  coverSectors,
  departDrone,
  dronePose,
  flat,
  GameState,
  hpFrac,
  isBuilt,
  log,
  lowBattery,
  materialCap,
  padOf,
  padOpen,
} from './state';

const rand = ([a, b]: [number, number]) => a + Math.random() * (b - a);

/** What the city needs most right now, for the next cargo drone. */
export function neededCargo(s: GameState): Cargo {
  const bat = batteryStock(s);
  if (bat.charging > 0 && (bat.charged === 0 || s.people.some(flat))) return 'batteries';
  if (s.resources.materials < materialCap(s) * DRONES.lowMaterials) return 'materials';
  if (s.buildings.some((b) => isBuilt(b) && b.hp > 0 && b.hp < b.maxHp * 0.7)) return 'repairs';
  if (bat.charging > 0) return 'batteries';
  return 'materials';
}

/** Materials a drone brings (more in later waves). */
export const droneMaterials = (s: GameState) => DRONES.materials + DRONES.materialsPerWave * (s.wave.number - 1);

function unload(s: GameState, cargo: Cargo) {
  if (cargo === 'materials') {
    const before = s.resources.materials;
    s.resources.materials = Math.min(materialCap(s), s.resources.materials + droneMaterials(s));
    log(s, `🛸 ${t('drone.materials')} +${Math.round(s.resources.materials - before)}`, 'good');
  } else if (cargo === 'batteries') {
    let n = 0;
    for (const b of s.buildings) { n += b.charging.length; b.spares += b.charging.length; b.charging = []; }
    log(s, `🛸 ${t('drone.batteries')} (${n})`, 'good');
  } else {
    let hp = DRONES.repairHp;
    const hurt = s.buildings.filter((b) => isBuilt(b) && b.hp > 0 && b.hp < b.maxHp).sort((a, b) => hpFrac(a) - hpFrac(b));
    for (const b of hurt) {
      if (hp <= 0) break;
      const add = Math.min(hp, b.maxHp - b.hp);
      b.hp += add; hp -= add;
    }
    log(s, `🛸 ${t('drone.repairs')}`, 'good');
  }
}

/** Apply a crate after a robot carries it to the Main Shelter. */
function deliverCargo(s: GameState, cargo: Cargo) {
  unload(s, cargo);
  log(s, t('cargo.reachedShelter'), 'good');
}

/**
 * Cargo drones land every few hours while the pad stands, has room, and the sky is clear (`calm`).
 * Each completed unload stores a crate; stock changes only after a robot carries it to the Main Shelter.
 */
export function updateDrones(s: GameState, calm: boolean) {
  const D = s.drones;
  const pad = padOf(s);
  if (D.departure && s.time - D.departure.since >= DRONES.approachSec) D.departure = null;
  if (!pad) { D.nextAt = null; D.unloading = null; D.held = false; return; }
  if (D.unloading) {
    const done = s.time - D.unloading.since >= DRONES.unloadSec;
    if (!done && calm) return;
    if (done) {
      pad.cargo.push(D.unloading.cargo);
      D.last = D.unloading.cargo;
      D.deliveries++;
    } else log(s, t('cargo.lost'), 'bad');
    departDrone(s, dronePose(s)!);
    D.unloading = null;
    return;
  }
  if (D.nextAt === null) {
    if (!padOpen(s)) return;
    D.nextAt = s.time + rand(D.deliveries === 0 ? DRONES.firstH : DRONES.intervalH) * CLOCK.hourSec;
    return;
  }
  if (s.time < D.nextAt - DRONES.approachSec) return;
  if (!padOpen(s) || !calm || (s.cover && coverSectors(s).has(pad.sector))) {
    D.held = true;
    return;
  }
  if (D.held) {
    D.nextAt = s.time + DRONES.approachSec;
    D.held = false;
    return;
  }
  if (s.time < D.nextAt) return;
  D.unloading = { since: s.time, cargo: neededCargo(s) };
  D.nextAt = s.time + rand(DRONES.intervalH) * CLOCK.hourSec;
}

/** Seconds until the next landing (≤ 0: waiting for the pad to open or the sky to clear). */
export const nextDroneIn = (s: GameState) => (s.drones.nextAt === null ? null : s.drones.nextAt - s.time);

/** Carrying a crate: to the Main Shelter. */
export const carryCrate: DestStep = (s, p) => {
  if (!p.cargo || p.repairReturn) return false;
  const heading = buildingById(s, p.dest.uid);
  const shelter = heading?.type === 'main_shelter' ? heading : s.buildings.find((b) => b.type === 'main_shelter');
  if (shelter) { setDest(p, 'cargo', shelter.uid); return true; }
  p.cargo = null;
  return false;
};

/** Idle robots automatically clear pad crates, one robot per unclaimed crate. */
export const goToCrate: DestStep = (s, p) => {
  if (p.job || p.service || p.chargeOrder || lowBattery(p)) return false;
  const pad = padOf(s);
  if (!pad) return false;
  const claimed = s.people.filter((q) => q !== p && q.dest.kind === 'cargo' && q.dest.uid === pad.uid && q.cargo === null).length;
  if (pad.cargo.length <= claimed) return false;
  setDest(p, 'cargo', pad.uid);
  return true;
};

/** At the pad: pick a crate up. At the Main Shelter: unpack it. */
export const handleCrate: Stop = {
  seconds: () => BATTERY.swapSec,
  arrive(s, p, b) {
    if (b?.type === 'drone_pad' && !p.cargo) {
      const crate = b.cargo.shift();
      if (!crate) { setDest(p, 'loiter', null); return; }
      p.cargo = crate;
      setDest(p, 'cargo', s.buildings.find((x) => x.type === 'main_shelter')?.uid ?? null);
    } else if (b?.type === 'main_shelter' && p.cargo) {
      deliverCargo(s, p.cargo);
      p.cargo = null;
      setDest(p, 'loiter', null);
    }
  },
};
