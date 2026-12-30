import { ok } from './setup.ts';
import { tooSoon } from '../src/frame.ts';

/** Frames drawn in one second on a screen of `hz`, its frames landing up to 0.4 ms off. */
function drawn(hz: number) {
  let last: number | null = null, n = 0;
  for (let i = 0; i < hz; i++) {
    const now = (i * 1000) / hz + (i % 3) * 0.2;
    if (tooSoon(now, last)) continue;
    last = now;
    n++;
  }
  return n;
}

for (const hz of [30, 60, 75, 90]) ok(`a ${hz} Hz screen draws every frame (${drawn(hz)})`, drawn(hz) === hz);
ok(`a 120 Hz screen draws 60 frames a second (${drawn(120)})`, drawn(120) === 60);
for (const hz of [144, 165, 240]) ok(`a ${hz} Hz screen draws 60 to 90 frames a second (${drawn(hz)})`, drawn(hz) >= 60 && drawn(hz) <= 90);
ok('the first frame after a pause is drawn at once', !tooSoon(5, null));
