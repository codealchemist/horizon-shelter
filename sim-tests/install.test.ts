import { ok } from './setup.ts';
import { Install } from '../src/install.ts';

const chrome = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36';
const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1';
const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15';
const firefox = 'Mozilla/5.0 (Windows NT 10.0; rv:130.0) Gecko/20100101 Firefox/130.0';

function setup(ua = chrome, platform = 'Win32', touches = 0, standalone = false) {
  const win = new EventTarget();
  const media = Object.assign(new EventTarget(), { matches: false });
  const nav = { userAgent: ua, platform, maxTouchPoints: touches, standalone };
  Object.assign(win, { matchMedia: () => media });
  const install = new Install(win as unknown as Window, nav as Navigator);
  return { win, media, nav, install };
}

function offer(win: EventTarget, outcome: 'accepted' | 'dismissed') {
  let calls = 0;
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: async () => { calls++; },
    userChoice: Promise.resolve({ outcome }),
  });
  win.dispatchEvent(event);
  return { event, calls: () => calls };
}

const c = setup();
ok('Chrome has no install option before the event', c.install.kind === null);
const dismissed = offer(c.win, 'dismissed');
ok('install event is captured and browser prompt suppressed', dismissed.event.defaultPrevented && c.install.kind === 'prompt');
await c.install.prompt();
ok('dismissed prompt is called once and leaves a menu option', dismissed.calls() === 1 && c.install.kind === 'browser');
await c.install.prompt();
ok('a consumed prompt is not reused', dismissed.calls() === 1);
const accepted = offer(c.win, 'accepted');
ok('a new install event enables the prompt again', c.install.kind === 'prompt');
await c.install.prompt();
ok('accepting the prompt hides the option', accepted.calls() === 1 && c.install.kind === null);

const installed = setup();
offer(installed.win, 'dismissed');
installed.win.dispatchEvent(new Event('appinstalled'));
ok('appinstalled hides the option', installed.install.kind === null);
offer(installed.win, 'dismissed');
ok('a later event cannot restore an installed option', installed.install.kind === null);

const safari = setup(ios, 'iPhone');
ok('iPhone Safari offers home screen instructions', safari.install.kind === 'ios');
safari.nav.standalone = true;
ok('iOS standalone hides the option', safari.install.kind === null);
const ipad = setup(mac, 'MacIntel', 5);
ok('desktop-mode iPad Safari offers home screen instructions', ipad.install.kind === 'ios');
ipad.media.matches = true;
ok('standalone display mode hides the option', ipad.install.kind === null);
ok('Safari 17 on macOS offers Dock instructions', setup(mac, 'MacIntel').install.kind === 'mac');
ok('older macOS Safari has no option', setup(mac.replace('Version/17', 'Version/16'), 'MacIntel').install.kind === null);
ok('Firefox has no option', setup(firefox).install.kind === null);
ok('Chrome on iOS is not mistaken for Safari', setup(ios.replace('Version/17.0', 'CriOS/130.0'), 'iPhone').install.kind === null);
