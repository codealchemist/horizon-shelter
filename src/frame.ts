/** A pending redraw survives a hidden tab and is consumed by the next visible frame. */
export function shouldDrawFrame(paused: boolean, hidden: boolean, redraw: boolean): boolean {
  return !hidden && (!paused || redraw);
}

/** Shortest time between two frames while the game runs: a 60 to 100 Hz screen draws every frame, a faster one every second frame or so. */
const MIN_FRAME_MS = 10;

/** Whether this animation frame comes too soon after the last one drawn (null: none, draw now). */
export function tooSoon(now: number, last: number | null): boolean {
  return last !== null && now - last < MIN_FRAME_MS;
}
