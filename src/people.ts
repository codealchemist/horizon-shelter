// Robots, step by step: where each one goes and what happens to it each turn. Every concern has its own file; a new behaviour
// is a step there and a line in one of the lists below. The code still calls robots people (`Person`, `s.people`).
//
// Older imports and open branches keep working through these re-exports: import from the concern's own file instead.
import {
  dispatchRescues,
  drainBattery,
  goCharge,
  goOnRescue,
  goSwap,
  returnBattery,
  waitParked,
} from './batteries';
import { CLOCK } from './config';
import { seekCover, waitInShelter } from './cover';
import { goToEmergency, goToJob, goToRepair } from './crews';
import { getRepaired, lieDamaged, wearOut } from './damage';
import {
  buildingById,
  DestStep,
  setDest,
  Turn,
  TurnStep,
} from './dest';
import { carryCrate, goToCrate } from './drones';
import { dropService, goToService } from './maintenance';
import { walk } from './movement';
import { hasSignal } from './orders';
import {
  allocateStations,
  goOnPickup,
  isCarried,
  layDown,
  moveLoad,
} from './pickup';
import { flat, GameState, Person, Report } from './state';

export {
  backToWork,
  canCancelCharge,
  canSetUntilFlat,
  chargeHours,
  chargePlugs,
  chargersAt,
  freeSpares,
  hasSpare,
  orderCharge,
  orderSpare,
  rechargeBatteries,
  setUntilFlat,
} from './batteries';
export { cancelAction, cancelRobotOrder } from './cancel';
export {
  canShelterHere,
  coverException,
  guestRoom,
  inCoverArea,
  insideAt,
  mustCover,
  reservedAt,
  restartPaused,
  restartWorker,
  shelterCounts,
} from './cover';
export {
  assignJob,
  evacuate,
  finishRepair,
  joinRepair,
  releasePerson,
  repairCandidates,
  shelterHere,
  syncBuildings,
  trimCrew,
  unassignJob,
  workerCap,
  workingCounts,
} from './crews';
export { injure, kill, strikeRobot } from './damage';
export { coverageAt, defenseRadius, domesOver } from './domes';
export { droneMaterials, neededCargo, nextDroneIn, updateDrones } from './drones';
export { sendForService, serviceCandidates, serviceWorn } from './maintenance';
export { hasSignal, orderArrives, signalLeft } from './orders';
export {
  bootProgress,
  carrierOf,
  freeStations,
  helperOf,
  isCarried,
  joinQueue,
  leaveQueue,
  nearestFacility,
  needPickup,
  pickupHelpers,
  repairQueue,
  repairStations,
  sendPickup,
  sendPickups,
  stranded,
  truckFor,
} from './pickup';

/** Reasons to go somewhere, most pressing first: the first one that applies sets the destination. */
const DEST_STEPS: DestStep[] = [
  dropService,
  goToEmergency,
  seekCover,
  goOnRescue,
  goOnPickup,
  returnBattery,
  goSwap,
  carryCrate,
  goToCrate,
  goCharge,
  goToRepair,
  goToService,
  waitParked,
  goToJob,
  standIdle,
];

/** What happens to a robot each turn, in order, until a step ends its turn. */
const TURN_STEPS: TurnStep[] = [
  walk,
  moveLoad,
  drainBattery,
  wearOut,
  getRepaired,
  lieDamaged,
];

/** Nothing to do: stay where it idles, if that building still stands. */
function standIdle(s: GameState, p: Person): boolean {
  if (p.dest.kind !== 'loiter' || !buildingById(s, p.dest.uid)) setDest(p, 'loiter', null);
  return true;
}

/** Decide where a robot goes. Returns false when it stays put this turn. */
function decide(s: GameState, p: Person, dt: number, carried: boolean): boolean {
  if (p.injured) { if (!carried) layDown(s, p); return true; }
  if (flat(p)) return false; // stands still until a helper brings a spare
  if (waitInShelter(s, p, dt)) return false;
  DEST_STEPS.some((step) => step(s, p));
  return true;
}

export function updatePeople(s: GameState, dt: number, report: Report | null) {
  dispatchRescues(s);
  allocateStations(s);
  for (const p of [...s.people]) {
    // it missed the end of the cover order: its exception to it ends once the signal is back
    if (!s.cover && p.repairReturn?.overrideCover && hasSignal(s, p)) p.repairReturn.overrideCover = false;
    const carried = p.injured && isCarried(s, p);
    if (!decide(s, p, dt, carried)) continue;
    const turn: Turn = { s, p, dt, hrs: dt / CLOCK.hourSec, report, b: buildingById(s, p.dest.uid), carried, moving: false };
    TURN_STEPS.some((step) => step(turn));
  }
}
