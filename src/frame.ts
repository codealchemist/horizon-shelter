/** A pending redraw survives a hidden tab and is consumed by the next visible frame. */
export function shouldDrawFrame(paused: boolean, hidden: boolean, redraw: boolean): boolean {
  return !hidden && (!paused || redraw);
}
