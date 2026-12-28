// Where a robot is heading (`Person.dest`), and distances. The rest of the robot code builds on this file and `orders.ts`.
import { forgetOrder } from './orders';
import {
  Building,
  GameState,
  Person,
  plotOf,
  Report,
} from './state';

export function dist(ax: number, ay: number, bx: number, by: number) { return Math.hypot(ax - bx, ay - by); }

/** How far a robot is from a building. */
export function distTo(p: { x: number; y: number }, b: Building) { const pl = plotOf(b); return dist(p.x, p.y, pl.x, pl.y); }

export function setDest(p: Person, kind: Person['dest']['kind'], uid: string | null) {
  if (p.dest.kind === kind && p.dest.uid === uid) return;
  clearLocalShelter(p);
  p.dest = { kind, uid };
  p.at = null;
  p.inside = null;
  p.enterT = 0;
}

export function clearLocalShelter(p: Person) {
  if (p.localShelter) forgetOrder(p, 'shelter');
  p.localShelter = false;
  delete p.restartIn;
}

export const buildingById = (s: GameState, uid: string | null) => (uid ? s.buildings.find((b) => b.uid === uid) : undefined);

/** One reason for a robot to go somewhere. Returns true when it set the destination, so the steps after it are skipped. */
export type DestStep = (s: GameState, p: Person) => boolean;

/** What a robot does where it was heading (see `STOPS` in movement.ts). */
export interface Stop {
  /** How long that takes at the spot, before `arrive`. */
  seconds(p: Person): number;
  /** `b`: the building it headed to; `other`: the robot it headed to. */
  arrive(s: GameState, p: Person, b: Building | undefined, other: Person | undefined): void;
}

/** One robot's turn in `updatePeople`. */
export interface Turn {
  s: GameState;
  p: Person;
  /** Game seconds, and the same in hours. */
  dt: number;
  hrs: number;
  report: Report | null;
  /** The building it was heading to (or in) when the turn began. */
  b: Building | undefined;
  /** Damaged and on its way in the arms of a helper or on a truck. */
  carried: boolean;
  /** It walked this turn. */
  moving: boolean;
}
/** Something that happens to a robot each turn. Returns true when its turn is over. */
export type TurnStep = (turn: Turn) => boolean;
