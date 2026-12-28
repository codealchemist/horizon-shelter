// The screen itself: phones are played in landscape, and the "turn your phone" notice.
import { t } from '../i18n';
import { ic } from '../icons';

/** A phone held upright: the game asks to be turned sideways and pauses. */
export const portraitPhone = matchMedia('(orientation: portrait) and (max-width: 600px) and (pointer: coarse)');
/** Phones (and small tablets) with a touch screen. */
const isPhone = () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
type OrientationLock = ScreenOrientation & { lock?: (o: string) => Promise<void> };
/** Where the browser allows it (Android), go fullscreen and lock landscape. Needs a tap; does nothing elsewhere (iPhone). */
export function goLandscape() {
  const so = screen.orientation as OrientationLock | undefined;
  const root = document.documentElement;
  if (!isPhone() || !so?.lock || !root.requestFullscreen) return;
  const lock = () => so.lock!('landscape').catch(() => {});
  if (document.fullscreenElement) void lock();
  else root.requestFullscreen({ navigationUI: 'hide' }).then(lock).catch(() => {});
}
const canLockLandscape = () => !!(screen.orientation as OrientationLock | undefined)?.lock && !!document.documentElement.requestFullscreen;

/** The "turn your phone sideways" screen, shown by CSS on upright phones. */
export const rotateHtml = () => `<div class="rotate-card">${ic('device-mobile-rotated', 'rotate-ic')}<h2>${t('rotate.title')}</h2><p>${t('rotate.body')}</p>`
  + `${canLockLandscape() ? `<button class="big resume" data-act="landscape">${t('rotate.btn')}</button>` : ''}</div>`;
