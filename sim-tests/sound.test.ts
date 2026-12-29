import { createServer } from 'vite';
import { ok } from './setup.ts';

// Sounds: which one each action and each change of phase asks for, the setting, and the audio code on a fake AudioContext.
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
const real = { random: Math.random, getItem: localStorage.getItem, setItem: localStorage.setItem, navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator')! };
const g = globalThis as any;
try {
  g.matchMedia = () => ({ matches: false });
  const load = (path: string) => server.ssrLoadModule(path);
  const { UI } = await load('/src/ui.ts');
  const { sound, waveSounds, SOUNDS, soundLength, channelOf, loadSoundSettings } = await load('/src/sound.ts');
  const { graphicsPanel } = await load('/src/ui/side/graphics.ts');
  const { defaultTheme, defaultsDiff, mergeTheme } = await load('/src/theme.ts');
  const st = await load('/src/state.ts');
  const sim = await load('/src/sim.ts');
  const { releasePerson, shelterHere } = await load('/src/crews.ts');
  const { injure } = await load('/src/damage.ts');
  const { updatePeople } = await load('/src/people.ts');
  const bots = await load('/src/bots.ts');
  const save = await load('/src/save.ts');
  const { WEAR } = await load('/src/config.ts');

  /** Run with every roll fixed: 0 loses every order the storm can lose, 0.5 loses none. */
  const rolled = <T>(value: number, run: () => T): T => {
    Math.random = () => value;
    try { return run(); } finally { Math.random = real.random; }
  };
  const asked: string[] = [];
  const play = sound.play;
  sound.play = (name: string) => { asked.push(name); };
  /** The sounds asked for while `run` runs. */
  const during = (run: () => void) => { asked.length = 0; run(); return asked.join(); };
  const expect = (what: string, run: () => void, want: string) => {
    const got = during(run);
    ok(`${what}: ${want || 'no sound'}${got === want ? '' : ` (got ${got || 'none'})`}`, got === want);
  };

  /** A city with a crewed extractor in the Center (selected), a lightning storm if asked, and a UI on it. */
  function city(storm = false) {
    const s = st.createState(1);
    Object.assign(s, { instantBuild: true }); s.resources.materials = 2000; s.wave.durationSec = 1e9;
    const b = rolled(0.5, () => {
      for (const [type, slot] of [['repair_shop', 3], ['engineering', 1]]) sim.build(s, type, 'lowlands', slot);
      sim.advanceClock(s, 40, false);
      const site = sim.build(s, 'extractor', 'center', 0);
      sim.advanceClock(s, 60, false);
      return site;
    });
    for (const p of s.people) p.toughness = 1e9;
    if (storm) sim.triggerManual(s, ['lightning_storm']);
    const crew = s.people.filter((p: any) => p.job === b.uid);
    const ui = Object.assign(Object.create(UI.prototype), {
      theme: defaultTheme(), getState: () => s, last: {}, modal: null, view: 'map', gameStarted: true,
      renderer: { selected: { sector: 'center', slot: 0 }, selectedPerson: null, area: null, setArea() {}, fit() {}, zoomBy() {} },
      openArea() {}, setView() {}, drawer() {}, closeModal() {}, renderModal() {}, drawerCovers: () => false,
    });
    const click = (act: string) => ui.onClick({ target: { closest: () => ({ dataset: { act } }) } });
    return { s, b, p: crew[0], crew, ui, click };
  }
  type City = ReturnType<typeof city>;

  // 1. Each action, its result and its rejection
  const away = (c: City) => { for (const p of c.s.people) if (!p.job) p.injured = true; };
  const taken: [string, string, (c: City) => string, ((c: City) => void)?][] = [
    ['build', 'build', (c) => { c.ui.renderer.selected.slot = 2; return 'build:warehouse'; }],
    ['repair', 'repair', () => 'repair:1', (c) => { c.b.hp /= 2; }],
    ['repair by one robot', 'repair', (c) => `repairRobot:${c.p.id}`, (c) => { c.b.hp /= 2; }],
    ['add a worker', 'order', () => 'workers:+', (c) => { releasePerson(c.s, c.p); updatePeople(c.s, 0.1, null); }],
    ['remove a worker', 'cancel', () => 'workers:-'],
    ['charge', 'order', (c) => `pcharge:${c.p.id}`],
    ['cancel charging', 'cancel', (c) => `pcharge:${c.p.id}`, (c) => { c.p.chargeOrder = true; }],
    ['spare battery', 'order', (c) => `pspare:${c.p.id}`, (c) => { c.b.spares = 1; }],
    ['maintenance', 'order', (c) => `pservice:${c.p.id}`],
    ['cancel maintenance', 'cancel', (c) => `pservice:${c.p.id}`, (c) => { c.p.service = true; }],
    ['maintenance for worn robots', 'order', () => 'serviceworn', (c) => { c.p.wear = WEAR.safeH + 1; }],
    ['work until flat', 'order', (c) => `pflat:${c.p.id}`],
    ['stop working until flat', 'cancel', (c) => `pflat:${c.p.id}`, (c) => { c.p.untilFlat = true; }],
    ['back from charging', 'order', (c) => `pback:${c.p.id}`, (c) => { c.p.parked = c.b.uid; }],
    ['shelter here', 'order', (c) => `pshelter:${c.p.id}`],
    ['restart after sheltering', 'order', (c) => `prestart:${c.p.id}`, (c) => { shelterHere(c.s, c.b, [c.p]); }],
    ['leave the job', 'cancel', (c) => `prelease:${c.p.id}`],
    ['× on an order', 'cancel', (c) => `pcancel:${c.p.id}`],
    ['crew: charge', 'order', (c) => `bcharge:${c.b.uid}`],
    ['crew: until flat', 'order', (c) => `bflat:${c.b.uid}`],
    ['crew: until flat off', 'cancel', (c) => `bflat:${c.b.uid}`, (c) => { for (const p of c.crew) p.untilFlat = true; }],
    ['crew: back from charging', 'order', (c) => `bback:${c.b.uid}`, (c) => { for (const p of c.crew) p.parked = c.b.uid; }],
    ['crew: shelter here', 'order', (c) => `bshelter:${c.b.uid}`],
    ['crew: restart', 'order', (c) => `brestart:${c.b.uid}`, (c) => { shelterHere(c.s, c.b); }],
  ];
  for (const [what, want, act, prepare] of taken) {
    const c = city();
    prepare?.(c);
    const a = act(c);
    expect(what, () => rolled(0.5, () => c.click(a)), want);
  }
  // the same orders to robots in the middle of a lightning storm that cuts every one of them off
  for (const [what, , act, prepare] of taken) {
    if (['build', 'repair', 'repair by one robot', 'add a worker'].includes(what)) continue; // a site or repair starts anyway
    const c = city(true);
    rolled(0.5, () => prepare?.(c));
    const a = act(c);
    expect(`${what}, lost in a storm`, () => rolled(0, () => c.click(a)), 'rejected');
  }
  {
    const c = city(true);
    ok('the crew has two robots', c.crew.length === 2);
    c.p.noSignal = { until: 1e9, cover: false };
    expect('a crew order only one robot hears', () => rolled(0.5, () => c.click(`bcharge:${c.b.uid}`)), 'order');
    ok('only that one took it', !c.p.chargeOrder && c.crew[1].chargeOrder);
  }
  {
    const c = city();
    releasePerson(c.s, c.p);
    away(c); c.p.injured = true;
    expect('add a worker with no robot free', () => c.click('workers:+'), 'rejected');
    expect('repair a building with no damage', () => c.click('repair:1'), 'rejected');
    c.s.resources.materials = 0;
    c.ui.renderer.selected.slot = 2;
    expect('build without materials', () => c.click('build:warehouse'), 'rejected');
    expect('research without materials', () => c.click('research:eng_1'), 'rejected');
    expect('regroup when there is no need', () => c.click('regroup'), 'rejected');
    expect('claim land without a claim', () => c.click(`claim:${c.s.frontier[0].id}`), 'rejected');
    expect('leave a queue it is not in', () => c.click(`pqueue:${c.p.id}`), 'rejected');
  }
  {
    const c = city();
    const hurt = c.s.people.find((p: any) => !p.job);
    injure(c.s, hurt, 'open', 0.1, null);
    const free = c.s.people.find((p: any) => !p.job && !p.injured) ?? (releasePerson(c.s, c.p), c.p);
    updatePeople(c.s, 0.1, null);
    Object.assign(hurt, { injured: true }); free.injured = false;
    expect('send a robot to a damaged one', () => rolled(0.5, () => c.click(`psend:${hurt.id}`)), 'order');
    expect('send a second one', () => rolled(0.5, () => c.click(`psendidle:${hurt.id}`)), 'rejected');
    hurt.dest = { kind: 'queue', uid: c.b.uid };
    expect('leave the repair queue', () => c.click(`pqueue:${hurt.id}`), 'cancel');
  }
  {
    const c = city();
    expect('take cover', () => c.click('cover'), 'cover');
    expect('lift the cover', () => c.click('cover'), 'coverOff');
    expect('research', () => c.click('research:eng_1'), 'milestone');
    c.s.shelter.inRecoveryMode = true; c.s.shelter.regroupCooldown = 0;
    expect('regroup', () => c.click('regroup'), 'milestone');
    expect('regroup again too soon', () => c.click('regroup'), 'rejected');
    c.s.claims = 1;
    expect('claim land, which also opens it', () => c.click(`claim:${c.s.frontier[0].id}`), 'milestone');
    expect('ask before demolishing', () => c.click('demolish'), '');
    expect('keep the building', () => c.click('cancelDemolish'), '');
    c.click('demolish');
    expect('demolish', () => c.click('confirmDemolish'), 'cancel');
    ok('it is gone', !c.s.buildings.includes(c.b));
  }

  // 2. Picking things; what stays silent
  {
    const c = city();
    const plot = st.PLOTS[0];
    expect('tap a plot', () => c.ui.onMapTap(plot), 'select');
    expect('tap where there is no plot', () => c.ui.onMapTap(null), '');
    expect('open a sector from the overview', () => c.ui.openSector('center', 0, 0), 'select');
    expect('open an area', () => c.click('area:lowlands.0'), 'select');
    expect('open an area with its number key', () => c.ui.onKey({ key: '1', target: { tagName: 'BODY' } }), 'select');
    expect('pick an offered region', () => c.ui.openOffer(c.s.frontier[0].id), 'select');
    expect('pick it from the header', () => c.click('land:'), 'select');
    expect('the goal card', () => c.click('goal'), '');
    expect('pick a robot', () => c.click(`person:${c.p.id}`), 'select');
    expect('find a robot', () => c.click(`pfocus:${c.p.id}`), 'select');
    expect('pick a building', () => c.click(`pick:${c.b.uid}`), 'select');
    c.s.wave.durationSec = 600; // a length 'skip' can run through
    for (const act of ['tab:research', 'view:map', 'view:overview', 'zoom:in', 'zoom:fit', 'deselect', 'pdeselect', 'close', 'drawer:close', 'reinforce', 'speed:2', 'addmat', 'bots', 'skip']) {
      expect(act, () => c.click(act), '');
    }
    c.ui.modal = { kind: 'menu' };
    expect('taps under an open menu', () => { c.ui.onMapTap(plot); c.ui.openSector('center', 0, 0); c.ui.openOffer('x'); }, '');
  }
  // a switched-off button sends no click: the press itself says "not possible"
  {
    const { ui } = city();
    const button = (act: string, disabled = true) => { const el = { dataset: { act }, disabled }; return { closest: () => el }; };
    const press = (down: any, up = down) => () => { ui.onPointer({ type: 'pointerdown', target: down }); ui.onPointer({ type: 'pointerup', target: up }); };
    expect('press + with no robot free', press(button('workers:+')), 'rejected');
    expect('press a building that costs too much', press(button('build:warehouse')), 'rejected');
    expect('press a button that works (its click sounds)', press(button('workers:+', false)), '');
    expect('press a switched-off button that is no action', press(button('reinforce')), '');
    expect('press one and let go on another', press(button('workers:+'), button('workers:-')), '');
  }

  // 3. Bot allies are silent
  {
    const s = st.createState(4, true);
    const built = s.buildings.length;
    const got = during(() => { for (let t = 0; t < 700; t += 0.5) { bots.runBots(s, 0.5); sim.advanceClock(s, 0.5, true); } });
    ok(`bots played (${built} → ${s.buildings.length} buildings) and asked for no sound`, s.buildings.length > built && got === '');
  }

  // 4. The phases of the wave
  {
    const s = st.createState(1);
    waveSounds.reset(s);
    const to = (frac: number) => () => {
      // frame by frame, up to this part of the wave
      while (s.wave.elapsedSec < frac * s.wave.durationSec) { sim.advanceClock(s, 1, true); waveSounds.update(s); }
    };
    expect('preparation', to(0.41), '');
    expect('the alert starts', to(0.5), 'alert');
    expect('the event starts', to(0.7), 'alarm');
    const mid = JSON.parse(JSON.stringify(save.toSaveFile(s)));
    expect('the event goes on', to(0.83), '');
    expect('the event ends', to(0.9), 'allClear');
    expect('a new wave', () => { while (s.wave.number === 1) { sim.advanceClock(s, 1, true); waveSounds.update(s); } }, 'newWave');

    const loaded = save.fromSaveFile(mid);
    ok('the save is from during the event', st.activeEvents(loaded).length > 0);
    expect('loading it', () => { waveSounds.reset(loaded); waveSounds.update(loaded); }, '');
    expect('its event ends', () => { sim.skipPhase(loaded); waveSounds.update(loaded); }, 'allClear');
    expect('starting a game', () => { const n = st.createState(1); waveSounds.reset(n); waveSounds.update(n); }, '');
  }
  {
    const s = st.createState(1);
    const jump = (skips: number) => () => { waveSounds.reset(s); for (let i = 0; i < skips; i++) sim.skipPhase(s); waveSounds.update(s); };
    expect('two phases at once, up to the event', jump(2), 'alarm');
    expect('two more, up to the next wave', jump(2), 'newWave');
    expect('a whole event at once', jump(3), 'allClear');
    sim.startWave(s, 5);
    waveSounds.reset(s);
    expect('an event triggered from the Dev tab', () => { sim.triggerManual(s, ['flood']); waveSounds.update(s); }, 'alarm');
    expect('its end', () => { sim.advanceClock(s, 21, true); waveSounds.update(s); }, 'allClear');
    sim.triggerManual(s, ['flood']); waveSounds.update(s);
  }

  // 5. The sounds themselves
  const len = (names: string[]) => names.map((n) => soundLength(n));
  const actions = Object.keys(SOUNDS).filter((n) => channelOf(n) === 'action');
  const loudest = (name: string) => Math.max(...SOUNDS[name].map((n: any) => SOUNDS[name]
    .filter((m: any) => (m.at ?? 0) <= (n.at ?? 0) && (m.at ?? 0) + m.dur > (n.at ?? 0)).reduce((a: number, m: any) => a + m.gain, 0)));
  ok('every sound is its own', new Set(Object.values(SOUNDS).map((n) => JSON.stringify(n))).size === Object.keys(SOUNDS).length);
  ok('action sounds last under 0.3 s, Milestone a little longer', Math.max(...len(actions.filter((n) => n !== 'milestone'))) <= 0.3 && soundLength('milestone') < 0.6);
  ok(`the alarm lasts about 3 s (${soundLength('alarm')})`, Math.abs(soundLength('alarm') - 3) < 0.3);
  ok('the other phase sounds are longer than the action sounds and shorter than the alarm',
    len(['alert', 'allClear', 'newWave']).every((l) => l > soundLength('milestone') && l < soundLength('alarm')));
  ok('New wave is the quietest phase sound', ['alert', 'alarm', 'allClear'].every((n) => loudest(n) > loudest('newWave')));

  // 6. The setting
  const store: Record<string, string> = {};
  localStorage.getItem = (k: string) => store[k] ?? null;
  localStorage.setItem = (k: string, v: string) => { store[k] = v; };
  ok('sound is on by default, at a moderate volume', loadSoundSettings().on && loadSoundSettings().volume === 0.5);
  const { ui, click } = city();
  const slide = (value: number, committed: boolean) => ui.onSoundInput({ target: { dataset: { sound: 'volume' }, value: String(value) } }, committed);
  expect('moving the slider', () => slide(30, false), '');
  expect('letting go of it', () => slide(30, true), 'order');
  ok('the volume is saved under its own key', loadSoundSettings().volume === 0.3 && Object.keys(store).join() === 'hs.sound');
  const shown = () => graphicsPanel(ui.theme).match(/aria-checked="(true|false)" data-act="sound"/)?.[1];
  ok('the switch shows sound on', shown() === 'true');
  click('sound');
  ok('the switch turns it off and saves it', shown() === 'false' && !loadSoundSettings().on && loadSoundSettings().volume === 0.3);
  const before = store['hs.sound'];
  ui.renderer.theme = ui.theme;
  click('theme-reset');
  ui.applyTheme(mergeTheme(ui.theme, { sound: { on: true, volume: 1 } }));
  ok('theme reset and import leave it alone', store['hs.sound'] === before);
  ok('themes and the game defaults do not include it', !/sound|volume/i.test(store['hs.theme'] + JSON.stringify(defaultsDiff(ui.theme))));
  click('sound');
  ok('and on again', shown() === 'true' && loadSoundSettings().on);
  for (const bad of ['nonsense', 'null', '{"on":"x","volume":"loud"}']) {
    store['hs.sound'] = bad;
    ok(`a broken setting (${bad}) falls back to the default`, loadSoundSettings().on && loadSoundSettings().volume === 0.5);
  }

  // 7. Playing: nothing without Web Audio or before an interaction, one sound per channel, silent when off
  sound.play = play;
  sound.unlock(); sound.play('select');
  ok('without Web Audio nothing happens', sound.ctx === null);
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = (extra = {}) => ({ connect() {}, gain: param(), frequency: param(), ...extra });
  const sources: { stops: number[] }[] = [];
  const source = () => { const stops: number[] = []; sources.push({ stops }); return node({ start() {}, stop: (at: number) => stops.push(at) }); };
  let refused = false;
  g.AudioContext = class {
    state = 'suspended'; currentTime = 0; sampleRate = 100; destination = {};
    createGain = () => node(); createBiquadFilter = () => node(); createOscillator = source; createBufferSource = source;
    createBuffer = (_c: number, n: number) => ({ sampleRate: 100, getChannelData: () => new Float32Array(n) });
    resume() { if (refused) return Promise.reject(new Error('interrupted')); this.state = 'running'; return Promise.resolve(); }
  };
  const userActivation = { hasBeenActive: false };
  Object.defineProperty(globalThis, 'navigator', { value: { userActivation }, configurable: true });
  sound.unlock();
  ok('no audio before the player interacts', sound.ctx === null);
  userActivation.hasBeenActive = true;
  sound.unlock(); sound.play('alarm');
  const alarm = sources.slice();
  const cut = (list: typeof sources) => list.every((x) => x.stops.length === 2);
  ok('after a click the alarm plays', alarm.length === SOUNDS.alarm.length && !cut(alarm));
  sound.play('select'); sound.play('order');
  ok('an action sound cuts the action before it, not the alarm', !cut(alarm) && cut(sources.slice(alarm.length, alarm.length + 1)));
  sound.play('allClear');
  ok('the all clear stops the alarm', cut(alarm));
  let from = sources.length;
  sound.play('alarm'); waveSounds.reset(st.createState(1));
  ok('a new game stops the alarm', cut(sources.slice(from)));
  from = sources.length;
  sound.play('alarm'); sound.setOn(false);
  ok('switching sound off stops it at once', cut(sources.slice(from)));
  from = sources.length;
  sound.play('select');
  ok('and nothing plays while it is off', sources.length === from);
  sound.setOn(true);
  sound.setVolume(0.8);
  ok('the slider sets the volume', sound.master.gain.value === 0.8);
  sound.ctx.state = 'interrupted'; refused = true;
  sound.unlock(); sound.play('select');
  await new Promise((r) => setTimeout(r));
  ok('a sound the browser refuses is dropped without an error', sources.length === from);
  refused = false;
  sound.unlock(); sound.play('select');
  ok('the next tap brings the sound back', sources.length === from + 1);
} finally {
  Object.assign(localStorage, { getItem: real.getItem, setItem: real.setItem });
  Object.defineProperty(globalThis, 'navigator', real.navigator);
  delete g.AudioContext;
  await server.close();
}
