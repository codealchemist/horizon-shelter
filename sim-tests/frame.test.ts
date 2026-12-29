import { ok } from './setup.ts';
import { shouldDrawFrame } from '../src/frame.ts';

ok('playing draws on every visible frame', shouldDrawFrame(false, false, false) && shouldDrawFrame(false, false, true));
ok('pause draws once on request, then idles', shouldDrawFrame(true, false, true) && !shouldDrawFrame(true, false, false));
for (const paused of [false, true]) {
  ok(`hidden tab skips even requested frames (paused=${paused})`,
    !shouldDrawFrame(paused, true, false) && !shouldDrawFrame(paused, true, true));
}
