// Walking, and what a robot does once it gets where it was heading.
import { deliverSpare, fetchSpare, putBatteryBack } from './batteries';
import { PEOPLE } from './config';
import { dist, Stop, Turn, TurnStep } from './dest';
import { handleCrate } from './drones';
import { liftRobot, setRobotDown } from './pickup';
import {
  Building,
  DestKind,
  Inside,
  Person,
  plotOf,
} from './state';

/** Where a robot stands when inside/at a building (small ring around the plot centre). */
function slotPos(b: Building, id: number) {
  const pl = plotOf(b);
  const a = (id * 2.399) % (Math.PI * 2);
  return { x: pl.x + Math.cos(a) * 18, y: pl.y + 30 + Math.sin(a) * 10 };
}

/** The spot a robot walks to, if any: a building, the robot it helps, or where idle robots stand. */
function walkTarget({ s, p, b }: Turn, other: Person | undefined): { x: number; y: number } | null {
  if (p.injured) return null; // it can't walk
  if (b && p.dest.kind !== 'loiter') return slotPos(b, p.id);
  if (other) return { x: other.x + 10, y: other.y };
  if (p.dest.kind !== 'loiter') return null;
  const pl = plotOf(b ?? s.buildings.find((x) => x.type === 'main_shelter')!);
  const a = (p.id * 1.7) % (Math.PI * 2);
  return { x: pl.x + Math.cos(a) * 70, y: pl.y + 70 + Math.sin(a) * 18 };
}

/** Go into the building, to stay there. */
const enter = (inside: Exclude<Inside, null>, seconds: Stop['seconds'] = () => PEOPLE.shelterEntrySec): Stop => ({
  seconds,
  arrive(_s, p, b) {
    if (!b) return;
    p.at = b.uid;
    p.inside = inside;
  },
});

/** What a robot does at the end of its walk, by destination; the others (`loiter`) just stand there. */
const STOPS: Partial<Record<DestKind, Stop>> = {
  cargo: handleCrate,
  charge: enter('charge'),
  deliver: deliverSpare,
  fetch: fetchSpare,
  haul: setRobotDown,
  job: enter('work', (p) => (p.repairReturn?.dest.kind === 'shelter' ? 0 : PEOPLE.jobEntrySec)),
  pickup: liftRobot,
  repair: enter('repair'),
  return: putBatteryBack,
  shelter: enter('shelter'),
};

/** Walk towards the destination; once there, spend the time its stop takes and do what the robot came for. */
export const walk: TurnStep = (turn) => {
  const { s, p, b, dt } = turn;
  const other = p.dest.kind === 'deliver' ? s.people.find((q) => q.id === p.rescue)
    : p.dest.kind === 'pickup' ? s.people.find((q) => q.id === p.pickup) : undefined;
  let target = walkTarget(turn, other);
  if (p.repairReturn && p.repairReturn.delay > 0 && p.dest.kind === 'job') {
    p.repairReturn.delay = Math.max(0, p.repairReturn.delay - dt);
    if (p.repairReturn.delay > 1e-9) target = null;
  }
  if (!target || p.inside) return false;
  const d = dist(p.x, p.y, target.x, target.y);
  const step = PEOPLE.walkSpeed * dt;
  if (d > step) {
    p.x += ((target.x - p.x) / d) * step;
    p.y += ((target.y - p.y) / d) * step;
    turn.moving = true;
    return false;
  }
  p.x = target.x; p.y = target.y;
  const stop = STOPS[p.dest.kind];
  if (!stop || !(b || other)) return false;
  p.enterT += dt;
  if (p.enterT < stop.seconds(p)) return false;
  p.enterT = 0;
  stop.arrive(s, p, b, other);
  return false;
};
