import { ok } from './setup.ts';

const { WEAR } = await import('../src/config.ts');
const { createState, newBuilding } = await import('../src/state.ts');
const { damageBar } = await import('../src/ui/helpers.ts');
const { populationHtml } = await import('../src/ui/panels/population.ts');

const s = createState(1);
const p = s.people[0];
s.people = [p];
p.battery = 0.5;
const list = (filter = 'all') => populationHtml({ s, tab: 'people', filter });
const charge = `data-act="pcharge:${p.id}"`;
const service = `data-act="pservice:${p.id}"`;
const hidden = () => !list().includes(charge) && !list().includes(service);

ok('healthy robot has both orders and labelled bars', list().includes(charge) && list().includes(service)
  && list().includes('aria-label="Battery 50%"') && list().includes('aria-label="Damage 0%"'));
ok('maintenance needs a facility', list().includes('title="Needs a Repair Facility" disabled'));
for (const [damage, pct] of [[0.4, 40], [0.999, 99], [1, 100]]) {
  p.damage = damage;
  p.injured = damage === 1;
  ok(`list and robot panel agree at ${pct}%`, list().includes(`title="Damage ${pct}%" aria-label="Damage ${pct}%"><i style="width:${pct}%"`)
    && list().includes(`left · Damage ${pct}%`) && damageBar(p).includes(`>${pct}%</b>`));
}
ok('broken robot remains selectable', hidden() && list().includes(`data-act="person:${p.id}"`));
p.damage = 0;
p.injured = false;
p.battery = 0;
ok('flat robot hides orders', hidden());
p.battery = 0.5;
p.localShelter = true;
ok('locally sheltered robot hides orders', hidden());
p.localShelter = false;
s.buildings.push({ ...newBuilding('shop', 'repair_shop', 'center', 0, 0), progress: 1 });
p.wear = WEAR.safeH;
ok('worn filter keeps badge and available maintenance', list('worn').includes('class="warn">Worn')
  && list('worn').includes(service) && !list().includes('Needs a Repair Facility'));
p.chargeOrder = true;
ok('cancel charging', list().includes(`toggled" ${charge} aria-label="Cancel charging"`));
p.chargeOrder = false;
p.service = true;
ok('cancel maintenance', list().includes(`toggled" ${service} aria-label="Cancel maintenance"`));
