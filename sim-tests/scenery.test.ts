import { ok } from './setup.ts';

const sc = await import('../src/scatter.ts');
const ground = await import('../src/ground.ts');
const { WORLD } = await import('../src/config.ts');

const props = sc.scatterProps();
const again = sc.scatterProps();
const inside = props.filter((p) => p.x > 0 && p.x < WORLD.w && p.y > 0 && p.y < WORLD.h);
ok(`scenery is placed (${props.length} props, ${inside.length} on the map)`, props.length > 800 && props.length < 6000 && inside.length > 200);
ok('the same seed gives the same scenery', JSON.stringify(props) === JSON.stringify(again));
ok('no prop on a building plot', props.every((p) => sc.nearestPlot(p.x, p.y) >= sc.PLOT_CLEAR));
ok('no prop in the river', props.every((p) => Math.abs(p.y - ground.riverY(p.x)) >= sc.RIVER_CLEAR));
ok('no prop on a cliff', props.every((p) => sc.slopeAt(p.x, p.y) <= sc.MAX_SLOPE));
ok('no prop floats above the ground', props.every((p) => p.h <= ground.heightAt(p.x, p.y)));
const kinds = new Set(props.map((p) => p.kind));
ok(`every prop in the kit is used (${kinds.size} kinds)`, kinds.size === 13);
const town = props.filter((p) => ['crates', 'barrels', 'tires', 'sandbags', 'fence'].includes(p.kind));
ok(`junk lies near the buildings (${town.length})`, town.length > 10 && town.every((p) => sc.nearestPlot(p.x, p.y) < 160 || p.x < 0 || p.x > WORLD.w || p.y < 0 || p.y > WORLD.h));
