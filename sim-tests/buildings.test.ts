import { ok } from './setup.ts';

const st = await import('../src/state.ts');
const sim = await import('../src/sim.ts');
const {
  assignJob,
  repairCandidates,
  syncBuildings,
  trimCrew,
  unassignJob,
} = await import('../src/crews.ts');
const { coverageAt } = await import('../src/domes.ts');
const { updatePeople } = await import('../src/people.ts');
const fresh = () => { const s = st.createState(1); s.resources.materials = 2000; s.instantBuild = true; return s; };
const strike = (s: any, e: any, sec = 20) => { s.wave.durationSec = 1e9; sim.setCover(s, true); sim.advanceClock(s, 40, true); sim.triggerManual(s, [e]); sim.advanceClock(s, sec + 1, true); };

// 1. Generator and defense run without people; crews leave after construction
{
  const s = fresh();
  s.defects = { periodEnd: 1e9, queue: [] }; // a random defect would stop the dome or the generator
  const g = sim.build(s, 'generator', 'north_ridge', 0)!; const d = sim.build(s, 'defense', 'center', 0)!;
  sim.advanceClock(s, 60, true);
  const gen = sim.energy(s).sources.find((x: any) => x.label === g.uid)?.value ?? 0;
  ok(`generator powers with 0 workers (${g.workers} workers, +${gen.toFixed(1)})`, g.workers === 0 && gen > 20);
  ok(`defense active with 0 workers (${d.workers})`, d.workers === 0 && st.isActive(d));
  sim.setCover(s, true); sim.advanceClock(s, 30, true);
  ok(`defense still covers under cover (coverage ${coverageAt(s, st.plotOf(d).x, st.plotOf(d).y, 1)})`, coverageAt(s, st.plotOf(d).x, st.plotOf(d).y, 1) > 0);
}
// 2. Main Shelter takes no disaster damage; holds 20
{
  const s = fresh(); strike(s, 'earthquake');
  ok(`bunker undamaged by earthquake (${s.buildings[0].hp})`, s.buildings[0].hp === 100);
  ok(`bunker has 20 places`, st.places(s, s.buildings[0]) === 20);
}
// 3. Places (beds and shelter in one): any building 2, charging bay and defense 4; protection varies and drops with damage
{
  const s = fresh();
  const e = sim.build(s, 'extractor', 'lowlands', 0)!, h = sim.build(s, 'charging_bay', 'center', 0)!, d = sim.build(s, 'defense', 'center', 2)!;
  sim.advanceClock(s, 60, true);
  ok(`places: extractor 2, charging bay 4, defense 4`, st.places(s, e) === 2 && st.places(s, h) === 4 && st.places(s, d) === 4);
  ok(`protection: defense > charging bay > extractor`, st.protection(d) > st.protection(h) && st.protection(h) > st.protection(e));
  h.hp = h.maxHp / 2;
  ok(`a half-wrecked house protects half as well (${st.protection(h)})`, Math.abs(st.protection(h) - 0.3) < 1e-9);
}
// 4. Domes cut earthquake damage but not flood damage; sewers cut floods
{
  const dmg = (e: any, setup: (s: any) => void) => {
    let tot = 0;
    for (let i = 0; i < 8; i++) {
      const s = fresh(); setup(s);
      const x = sim.build(s, 'warehouse', 'perimeter', 0)!; sim.advanceClock(s, 60, true);
      const hp0 = x.hp; strike(s, e); tot += hp0 - (s.buildings.find((b: any) => b.uid === x.uid)?.hp ?? 0);
    }
    return tot / 8;
  };
  const none = () => {};
  const dome = (s: any) => { sim.build(s, 'defense', 'perimeter', 1); };
  const sew = (s: any) => { sim.build(s, 'sewer', 'center', 0); sim.build(s, 'sewer', 'center', 2); };
  const eq0 = dmg('earthquake', none), eq1 = dmg('earthquake', dome);
  const fl0 = dmg('flood', none), fl1 = dmg('flood', dome), fl2 = dmg('flood', sew);
  ok(`dome cuts earthquake damage (${eq0.toFixed(1)} → ${eq1.toFixed(1)})`, eq1 < eq0 * 0.9);
  ok(`dome does nothing against floods (${fl0.toFixed(1)} vs ${fl1.toFixed(1)})`, Math.abs(fl1 - fl0) < fl0 * 0.25);
  ok(`2 sewers cut flood damage ~90% (${fl0.toFixed(1)} → ${fl2.toFixed(1)})`, fl2 < fl0 * 0.2);
}
// 5. Defects: 1–2 per 3–6 waves; broken building stops; repair needs a crew and clears it
{
  let total = 0, waves = 0;
  for (let r = 0; r < 20; r++) {
    const s = fresh(); s.wave.durationSec = 600;
    for (const [sec, slot] of [['north_ridge', 0], ['north_ridge', 1], ['center', 0], ['center', 2], ['perimeter', 0]] as any) sim.build(s, slot === 0 && sec === 'center' ? 'warehouse' : 'generator', sec, slot);
    let n = 0; const seen = new Set();
    for (let t = 0; t < 600 * 12; t += 30) {
      s.wave.elapsedSec = 0; // stay in prep: no disasters
      sim.advanceClock(s, 30, true);
      for (const b of s.buildings) if (b.defect && !seen.has(b.uid + ':' + Math.floor(t / 1e9))) { seen.add(b.uid + ':' + Math.floor(t / 1e9)); n++; b.defect = false; b.hp = b.maxHp; }
    }
    total += n; waves += 12;
  }
  const per = total / waves;
  ok(`defects per wave ≈ ${per.toFixed(2)} (expected 0.17–0.67, mean ~0.33)`, per > 0.17 && per < 0.67);
  const s = fresh();
  s.defects = { periodEnd: Infinity, queue: [] }; // only the breakdown below: a random one could strike again after the repair
  const g = sim.build(s, 'generator', 'north_ridge', 0)!; sim.advanceClock(s, 60, true);
  sim.breakDown(s);
  const gen = sim.energy(s).sources.find((x: any) => x.label === g.uid);
  ok(`broken generator makes no power (${gen ? gen.value : 0})`, g.defect && !gen);
  for (const p of s.people) p.job = null;
  sim.repair(s, g); const w = g.workers;
  for (const p of s.people) if (p.job === g.uid) p.job = null;
  sim.advanceClock(s, 30, true);
  ok(`repair without crew makes no progress (auto-assigned ${w}, still defect ${g.defect})`, g.defect && g.hp < g.maxHp);
  assignJob(s, g); assignJob(s, g); sim.advanceClock(s, 60, true);
  ok(`crew repairs and clears the defect (${g.defect}, hp ${Math.round(g.hp)}, crew left ${g.workers})`, !g.defect && g.hp >= g.maxHp && g.workers === 0);
}
// 6. Bunker vault keeps 100 materials from flood loss
{
  const s = fresh(); s.resources.materials = 150; strike(s, 'flood', 60);
  ok(`vault keeps ≥100 materials through a flood (${Math.round(s.resources.materials)})`, s.resources.materials >= 100);
}

// Floods count starting land once, even with both Lowlands and Perimeter hit.
{
  const { generateRegion, regionSlot } = await import('../src/regions.ts');
  const s = fresh();
  const wet = generateRegion(1, 1, 0, 42), dry = generateRegion(2, -1, 0, 43);
  wet.climate = 'lowlands';
  dry.climate = 'north_ridge';
  s.regions.push(wet, dry);
  st.applyRegions(s);
  const home = sim.build(s, 'sewer', 'center', 0)!;
  home.progress = 1;
  const target = sim.build(s, 'warehouse', wet.climate, regionSlot(wet, 0))!;
  const plot = st.plotOf(target);
  const guard = st.sewerGuard(s);
  ok('one sewer protects starting land only', guard.local(undefined) === 0.75 && guard.local(wet.id) === 0);
  ok('robot position resolves to the claimed zone', st.regionAt(plot.x, plot.y)?.id === wet.id);
  ok('only flooded zones count equally', guard.average === 0.375);
  const loss = (broken: boolean) => {
    home.defect = broken;
    const copy = structuredClone(s);
    copy.resources.materials = 200;
    sim.triggerManual(copy, ['flood']);
    sim.advanceClock(copy, 2.6, true);
    const report = copy.activeReport!;
    ok('home sewer saves no HP in another zone', report.structures.hpDealt > 0 && report.mitigation.sewer === 0);
    return report.resources.materialsLost;
  };
  const full = loss(true), reduced = loss(false);
  ok('first pulse cuts Materials loss by 37.5%', full > 0 && Math.abs(reduced / full - 0.625) < 1e-8);
  for (let i = 1; i <= 3; i++) {
    sim.build(s, 'sewer', wet.climate, regionSlot(wet, i))!.progress = 1;
    ok('local protection caps at two working sewers', st.sewerGuard(s).local(wet.id) === (i === 1 ? 0.75 : 0.9));
  }
}

// Detection runs without a crew and stops giving new warnings during a breakdown.
{
  const s = fresh();
  s.defects = { periodEnd: 1e9, queue: [] };
  s.unlockedTechs.push('det_1');
  const b = sim.build(s, 'detection', 'north_ridge', 0)!;
  ok('unfinished station gives no warning', sim.warningLevel(s) === 0);
  sim.advanceClock(s, 60, true);
  ok('station releases builders and runs automatically', b.workers === 0 && !assignJob(s, b) && sim.warningLevel(s) === 1);

  const { fromSaveFile, toSaveFile } = await import('../src/save.ts');
  const save = structuredClone(toSaveFile(s));
  save.state.wave.warnLevel = 1;
  const old = save.state.buildings.find(x => x.uid === b.uid)!;
  old.workers = old.present = old.output = 1;
  Object.assign(save.state.people[0], { job: b.uid, at: b.uid, inside: 'work', dest: { kind: 'job', uid: b.uid } });
  const loaded = fromSaveFile(save);
  ok('unrevealed legacy sensor level grants no protection', loaded.wave.warnLevel === 0);
  const robot = loaded.people[0];
  ok('saved station releases its operator', !robot.job && !robot.at && robot.dest.kind === 'loiter' && !old.workers && !old.present && !old.output);

  ok('breakdown disables live sensors', sim.breakDown(s) === b && sim.warningLevel(s) === 0);
  s.unlockedTechs.push('det_2', 'det_3');
  ok('broken station cannot reveal a forecast', !sim.forecast(s).revealed);
  sim.repair(s, b);
  sim.advanceClock(s, 60, true);
  ok('repair restores warning and releases crew', sim.warningLevel(s) === 3 && sim.forecast(s).revealed && b.workers === 0);
  const backup = sim.build(s, 'detection', 'center', 0)!;
  sim.advanceClock(s, 60, true);
  b.defect = true;
  ok('a second working station keeps sensors online', st.isActive(backup) && sim.warningLevel(s) === 3);
  backup.hp = 0;
  ok('losing all sensors preserves only the known forecast', sim.warningLevel(s) === 0 && sim.forecast(s).revealed);
  s.wave.events = ['lightning_storm'];
  s.wave.elapsedSec = s.wave.durationSec * 0.67;
  sim.advanceClock(s, 5, true);
  ok('known forecast protects after sensors go offline', (s.activeReport?.mitigation.warning ?? 0) > 0);
}

{
  const s = fresh();
  s.defects = { periodEnd: 1e9, queue: [] };
  const { researchPanel } = await import('../src/ui/side/research.ts');
  const { t } = await import('../src/i18n.ts');
  const warned = () => researchPanel(s).includes(t('researchNeedsHub'));
  const det = sim.build(s, 'detection', 'north_ridge', 0)!;
  const gen = sim.build(s, 'generator', 'north_ridge', 1)!;
  sim.advanceClock(s, 60, true);
  ok('research cannot start without an Engineering Hub', !sim.startResearch(s, 'det_1') && !sim.startResearch(s, 'pwr_1'));
  const hub = sim.build(s, 'engineering', 'center', 0)!;
  sim.advanceClock(s, 60, true);
  while (unassignJob(s, hub)) { /* empty the hub */ }
  sim.advanceClock(s, 20, true);
  s.instantBuild = false; // listed research times

  // Robots in the Detection Station (a repair crew) make no progress; one robot in the hub does, for every branch.
  det.hp = 1;
  sim.repair(s, det);
  for (let i = 0; i < 60 && !det.present; i++) sim.advanceClock(s, 0.5, true);
  for (const id of ['det_1', 'eng_1', 'pwr_1'] as const) {
    s.activeResearch = null;
    s.resources.materials = 200;
    ok(`${id} starts with an empty hub`, sim.startResearch(s, id));
    det.hp = 1; // keep the crew busy
    sim.advanceClock(s, 1, true);
    ok(`${id} stalls with robots only in the Detection Station (${det.present} there)`,
      det.present > 0 && hub.present === 0 && s.activeResearch!.progress === 0 && warned());
  }
  assignJob(s, hub);
  for (let i = 0; i < 60 && !hub.present; i++) sim.advanceClock(s, 0.5, true);
  for (const id of ['det_1', 'eng_1', 'pwr_1'] as const) {
    s.activeResearch = null;
    s.resources.materials = 200;
    sim.startResearch(s, id);
    sim.advanceClock(s, 1, true);
    ok(`${id} progresses with one robot in the hub`, hub.present === 1 && s.activeResearch!.progress > 0 && !warned());
  }

  // The branch's building is needed to start, not to go on; the tech works as soon as it is done.
  s.activeResearch = null;
  s.resources.materials = 200;
  det.hp = 0;
  gen.hp = 0;
  ok('detection and power techs need their own building to start', !sim.techAvailable(s, 'det_1') && !sim.techAvailable(s, 'pwr_1') && sim.techAvailable(s, 'eng_1'));
  det.hp = det.maxHp;
  sim.startResearch(s, 'det_1');
  det.defect = true;
  sim.advanceClock(s, 1, true);
  ok('started research depends only on the hub', s.activeResearch!.progress > 0);
  det.defect = false;
  s.activeResearch!.progress = 0.9999;
  sim.advanceClock(s, 1, true);
  ok('a finished tech works at once', s.unlockedTechs.includes('det_1') && sim.warningLevel(s) === 1);
}

// Extra robots across all hubs speed up research, each adding half of the one before.
{
  const { researchPanel } = await import('../src/ui/side/research.ts');
  const { t } = await import('../src/i18n.ts');
  const { BUILDINGS, RESEARCH } = await import('../src/config.ts');
  const s = fresh();
  s.defects = { periodEnd: 1e9, queue: [] };
  const hubs = [0, 2].map((slot) => sim.build(s, 'engineering', 'center', slot)!);
  sim.advanceClock(s, 60, true);
  s.instantBuild = false;
  /** Set the working output of each hub (one fresh robot = 1). */
  const staff = (...outputs: number[]) => hubs.forEach((h, i) => { h.output = outputs[i] ?? 0; h.present = Math.ceil(h.output); });
  const speed = (...outputs: number[]) => { staff(...outputs); return sim.researchSpeed(s); };
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  const one = speed(1);
  ok(`one robot keeps its speed (${one})`, near(one, 0.8 * sim.energy(s).ratio));
  for (const [outputs, times] of [[[2], 1.2], [[1, 1], 1.2], [[2, 1], 1.3], [[2, 2], 1.35]] as const) {
    ok(`${outputs.join(' + ')} robots research ×${times}`, near(speed(...outputs) / one, times));
    ok('the Research panel shows it', researchPanel(s).includes(t('researchBonus').replace('{n}', String(Math.round((times - 1) * 100)))));
  }
  ok('a second robot with a low battery adds part of its bonus', speed(1.7) > one && speed(1.7) < one * 1.2);
  ok('a lone robot with a low battery is slower, as before', near(speed(0.7) / one, 0.77 / 0.8) && sim.researchBonus(s) === 0);
  ok('the bonus never exceeds 40%', speed(50, 50) / one <= 1.4 + 1e-9);

  staff(2, 1);
  const solo = sim.researchSpeed(s);
  ok('the construction and repair bonus of hubs is unchanged', near(sim.worksSpeed(s), 1 + (2 * 0.35 + 3 * 0.1) * sim.energy(s).ratio));
  s.playersCount = 3;
  ok('co-op speed still applies', near(sim.researchSpeed(s) / solo, st.coopSpeed(s)) && st.coopSpeed(s) > 1);
  s.playersCount = 1;
  const full = solo / sim.energy(s).ratio;
  const need = BUILDINGS.engineering.energy;
  BUILDINGS.engineering.energy = -20;
  const ratio = sim.energy(s).ratio;
  ok(`low power still slows research (${ratio.toFixed(2)})`, ratio < 1 && near(sim.researchSpeed(s), full * Math.max(RESEARCH.minPower, ratio)));
  BUILDINGS.engineering.energy = need;

  // Real robots, through the clock: two in one hub, one in the other.
  for (const h of hubs) while (unassignJob(s, h)) { /* empty the hubs */ }
  assignJob(s, hubs[0]); assignJob(s, hubs[0]); assignJob(s, hubs[1]);
  for (let i = 0; i < 60 && hubs[0].present + hubs[1].present < 3; i++) sim.advanceClock(s, 0.5, true);
  s.resources.materials = 200;
  sim.startResearch(s, 'eng_1');
  sim.advanceClock(s, 1, true);
  ok(`three working robots research ×1.3 (${hubs.map((h) => h.present).join(' + ')})`,
    hubs[0].present + hubs[1].present === 3 && near(s.activeResearch!.progress * 70, 0.8 * 1.3 * sim.energy(s).ratio));
}

// Bots keep a robot in the hub while something is being researched, borrowing one when nobody is free.
{
  const bots = await import('../src/bots.ts');
  for (const idle of [true, false]) {
    const s = fresh();
    s.defects = { periodEnd: 1e9, queue: [] };
    const ex = sim.build(s, 'extractor', 'lowlands', 0)!;
    const hub = sim.build(s, 'engineering', 'center', 0)!;
    sim.advanceClock(s, 60, true);
    for (const b of [ex, hub]) while (unassignJob(s, b)) { /* release everyone */ }
    if (!idle) {
      s.people.length = 2;
      while (assignJob(s, ex)) { /* all of them mine */ }
    }
    s.resources.materials = 200;
    sim.startResearch(s, 'eng_1');
    bots.decide(s, 1, ['people']);
    ok(`a bot staffs the hub for research (${idle ? 'idle robots' : 'nobody free'})`, hub.workers === 1);
  }
}

// A repair borrows robots without replacing permanent assignments.
{
  const s = fresh();
  const b = s.buildings[0];
  const [worker, guest, near, far, other, last] = s.people;
  const pl = st.plotOf(b);
  b.hp -= 20;
  sim.setCover(s, true);
  for (const [i, p] of s.people.entries()) Object.assign(p, { x: pl.x + i * 10, y: pl.y });
  Object.assign(worker, { at: b.uid, inside: 'work', dest: { kind: 'job', uid: b.uid } });
  Object.assign(guest, { at: b.uid, inside: 'shelter', dest: { kind: 'shelter', uid: b.uid } });
  other.job = b.uid; last.service = true;
  other.x = pl.x;
  ok('insiders, idle by distance, then busy',
    repairCandidates(s, b).map(p => p.id).join() === [worker, guest, near, far, other, last].map(p => p.id).join());
  ok('pick a sheltered individual', sim.repair(s, b, 1, guest.id) && b.workers === 1 && !st.sheltered(guest) && !b.repairPresent);
  ok('add an insider without paying again', sim.repair(s, b, 1, worker.id) && b.repairPresent === 1);
  updatePeople(s, 2, null);
  syncBuildings(s);
  ok('no repair during shelter exit', !guest.inside && b.repairPresent === 1);
  assignJob(s, b); assignJob(s, b);
  ok('four maximum', b.workers === 4 && !assignJob(s, b));
  sim.advanceClock(s, 20, false);
  ok('shelter and job restored', !b.repairing && st.sheltered(guest) && worker.job === b.uid);
}
{
  const s = fresh();
  const b = sim.build(s, 'warehouse', 'north_ridge', 0)!;
  sim.advanceClock(s, 40, false);
  b.hp -= 10;
  ok('order two', sim.repair(s, b, 2) && b.workers === 2);
  const crew = s.people.filter(p => p.repairReturn);
  sim.advanceClock(s, 40, false);
  ok('idle crew waits nearby', crew.every(p => !p.job && p.dest.kind === 'loiter' && p.dest.uid === b.uid));
}
{
  const s = fresh();
  const site = sim.build(s, 'generator', 'north_ridge', 0)!;
  const builder = s.people.find(p => p.job === site.uid)!;
  const target = s.buildings[0];
  target.hp -= 40;
  s.people = [builder];
  sim.repair(s, target);
  st.addPerson(s);
  assignJob(s, site);
  site.progress = 1;
  trimCrew(s, site);
  sim.advanceClock(s, 40, false);
  ok('completed generator drops borrowed builder', !target.repairing && !builder.job && !site.workers);
}
{
  const s = fresh();
  const b = sim.build(s, 'extractor', 'north_ridge', 0)!;
  sim.advanceClock(s, 40, false);
  assignJob(s, b);
  sim.advanceClock(s, 20, false);
  b.hp -= 20;
  const output = b.output;
  sim.repair(s, b, 1);
  ok('regular staff keep producing while one repairs', output >= 2 && b.output === output && b.repairOutput === 1);
}
