// Model parts sidecars (<model>.parts.json, src/three/partsFormat.ts): the format checks, and every shipped model in
// public/models paired with a sidecar that matches it, with no glTF extras left for the game to read.
import { ok } from './setup.ts';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const { MIN_TIER, parseModelParts } = await import('../src/three/partsFormat.ts');
const { BUILDING_TYPES } = await import('../src/config.ts');

const MODELS = new URL('../public/models/', import.meta.url);
const SCULTA = new URL('../art/sculta/models/', import.meta.url);

// ── the format on its own ───────────────────────────────────────────────────
const good = {
  format: 1, model: 'test', root: 'building_test', values: { height: 30 },
  parts: [{ node: 'beacon', light: '#FFB347', spin: { axis: 'y', speed: 3.5 } }, { node: 'beam_from', beam: true }],
};
const p = parseModelParts(good, 'test', ['height']);
ok('a good sidecar is read', !!p.parts && p.errors.length === 0);
ok('a part can be a light and a spinning part at once', p.parts?.parts[0].light === '#ffb347' && p.parts?.parts[0].spin?.speed === 3.5);
ok('values are read', p.parts?.values.height === 30);
ok('root may be left out (Sculta: the whole scene)', !!parseModelParts({ ...good, root: undefined }, 'test').parts);

const bad = (name: string, raw: unknown, expect: RegExp, required: ('height' | 'tier' | 'hip' | 'leg_x')[] = []) => {
  const r = parseModelParts(raw, 'test', required);
  ok(`${name} is reported (${r.errors[0] ?? 'no error'})`, !r.parts && r.errors.some((e) => expect.test(e) && e.startsWith('test.parts.json: ')));
};
bad('not an object', [1, 2], /not a JSON object/);
bad('a wrong format number', { ...good, format: 2 }, /format/);
bad('a sidecar for another model', { ...good, model: 'other' }, /model is "other"/);
bad('a duplicate entry', { ...good, parts: [{ node: 'a', beam: true }, { node: 'a', light: '#ffffff' }] }, /parts\[1\] \(a\): duplicate/);
bad('an entry with no role', { ...good, parts: [{ node: 'a' }] }, /no role/);
bad('an unknown role', { ...good, parts: [{ node: 'a', glow: true }] }, /unknown key "glow"/);
bad('a bad colour', { ...good, parts: [{ node: 'a', light: 'orange' }] }, /light must be a colour/);
bad('a bad spin axis', { ...good, parts: [{ node: 'a', spin: { axis: 'w', speed: 1 } }] }, /spin must be/);
bad('a spin with no speed', { ...good, parts: [{ node: 'a', spin: { axis: 'y' } }] }, /spin must be/);
bad('a node name three.js would change', { ...good, parts: [{ node: 'light_1.001', beam: true }] }, /not a plain node name/);
bad('a missing node name', { ...good, parts: [{ light: '#ffffff' }] }, /node .* is missing/);
bad('a missing required value', { ...good, values: {} }, /values\.tier is missing/, ['tier']);
bad('a value that is not a number', { ...good, values: { height: '30' } }, /values\.height is not a number/);
for (const tier of [0, -14, 1e-9, Number.MIN_VALUE]) bad(`a scaffold tier of ${tier}`, { ...good, values: { tier } }, /values\.tier is .* must be at least 1/, ['tier']);
for (const k of ['height', 'hip', 'leg_x'] as const) {
  bad(`a negative ${k}`, { ...good, values: { [k]: -5 } }, new RegExp(`values\\.${k} is -5, must not be negative`));
  bad(`a required ${k} of 0`, { ...good, values: { [k]: 0 } }, new RegExp(`values\\.${k} is 0, must be above 0`), [k]);
}
ok('an optional height of 0 is read (scaffold, rubble)', parseModelParts({ ...good, values: { height: 0 } }, 'test').parts?.values.height === 0);
ok('the shortest scaffold tier is read', parseModelParts({ ...good, values: { tier: MIN_TIER } }, 'test', ['tier']).parts?.values.tier === MIN_TIER);
bad('an unknown value', { ...good, values: { roof: 3 } }, /unknown key "roof"/);

// ── every shipped model with its sidecar ────────────────────────────────────
/** The JSON chunk of a .glb (node names, meshes, materials, extras); no geometry decoding. */
function glbJson(file: URL) {
  const b = readFileSync(file);
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as {
    nodes: { name?: string; mesh?: number; children?: number[]; extras?: object }[];
    meshes: { primitives: { material?: number }[] }[];
    materials?: { name?: string }[];
    scenes: { nodes: number[] }[];
  };
}

// the values each model needs (the loaders ask for the same: buildingModels.ts, crowd.ts)
const REQUIRED: Record<string, ('height' | 'tier' | 'hip' | 'leg_x')[]> = {
  ...Object.fromEntries(BUILDING_TYPES.map((t) => [t, ['height']])), scaffold: ['tier'], robot: ['hip', 'leg_x'], cargo: [], drone: [], truck: [], rubble: [],
};
const NO_SIDECAR = ['scenery'];  // the scenery kit has no roles: its props are found by name (scenery.ts)

const glbs = readdirSync(MODELS).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4));
ok(`every model the game loads is shipped (${glbs.length} files)`, Object.keys(REQUIRED).every((m) => glbs.includes(m)));
for (const model of glbs) {
  if (NO_SIDECAR.includes(model)) continue;
  const side = new URL(`${model}.parts.json`, MODELS);
  if (!existsSync(side)) { ok(`${model}: has a sidecar`, false); continue; }
  const r = parseModelParts(JSON.parse(readFileSync(side, 'utf8')), model, REQUIRED[model] ?? []);
  if (!r.parts) { ok(`${model}: sidecar is valid (${r.errors.join('; ')})`, false); continue; }
  const g = glbJson(new URL(`${model}.glb`, MODELS));
  const problems: string[] = [];
  // nodes under the root (or the whole scene when the sidecar names no root)
  const rootIdx = r.parts.root ? g.nodes.findIndex((n) => n.name === r.parts!.root) : -1;
  if (r.parts.root && rootIdx < 0) problems.push(`no root node ${r.parts.root}`);
  const under: number[] = [];
  const walk = (i: number) => { under.push(i); for (const c of g.nodes[i].children ?? []) walk(c); };
  (rootIdx >= 0 ? [rootIdx] : g.scenes[0].nodes).forEach(walk);
  for (const e of r.parts.parts) {
    const hits = under.filter((i) => g.nodes[i].name === e.node);
    if (hits.length !== 1) { problems.push(`${hits.length} nodes named ${e.node}`); continue; }
    const n = g.nodes[hits[0]];
    if (e.light) {
      // the light's own material is named light_<hex> by both tools (lib_blender.py light(), lib.sculta glow())
      const mats = n.mesh === undefined ? [] : g.meshes[n.mesh].primitives.map((pr) => g.materials?.[pr.material ?? -1]?.name);
      if (!mats.includes(`light_${e.light.slice(1)}`)) problems.push(`light ${e.node} is ${e.light} but its materials are ${mats.join(', ') || 'none'}`);
    }
  }
  const extras = g.nodes.filter((n) => n.extras && Object.keys(n.extras).length).map((n) => n.name);
  if (extras.length) problems.push(`glTF extras left on ${extras.join(', ')}`);
  ok(`${model}: sidecar matches the model (${r.parts.parts.length} parts${problems.length ? '; ' + problems.join('; ') : ''})`, problems.length === 0);
}
ok('every sidecar has its model', readdirSync(MODELS).filter((f) => f.endsWith('.parts.json')).every((f) => glbs.includes(f.slice(0, -'.parts.json'.length))));

// a scan beam start, spinning parts and lights are all there where the game uses them
const side = (m: string) => parseModelParts(JSON.parse(readFileSync(new URL(`${m}.parts.json`, MODELS), 'utf8')), m).parts!;
ok('the detection tower has a scan beam start and a turning head', side('detection').parts.some((e) => e.beam) && side('detection').parts.some((e) => e.spin));
ok('cargo drone rotors turn', side('cargo').parts.filter((e) => e.spin).length === 6);
ok('truck wheels turn', side('truck').parts.filter((e) => e.spin).length === 4);
ok('the Main Shelter has lights and a radar', side('main_shelter').parts.filter((e) => e.light).length >= 5 && side('main_shelter').parts.some((e) => e.spin));

// Sculta sidecars (art/sculta/models/<name>.parts.json) follow the same format
for (const f of readdirSync(SCULTA).filter((f) => f.endsWith('.parts.json'))) {
  const m = f.slice(0, -'.parts.json'.length);
  const r = parseModelParts(JSON.parse(readFileSync(new URL(f, SCULTA), 'utf8')), m);
  ok(`Sculta ${m}: sidecar is valid${r.errors.length ? ` (${r.errors.join('; ')})` : ''}`, !!r.parts && existsSync(new URL(`${m}.sculta`, SCULTA)));
}

// ── the game's loader path: three.js reads the model, the sidecar finds the parts ──
const THREE = await import('three');
const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
const { checkModelParts, loadModelWithParts, resolveParts } = await import('../src/three/modelParts.ts');
const load = (m: string) => {
  const b = readFileSync(new URL(`${m}.glb`, MODELS));
  return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
};
for (const m of ['main_shelter', 'detection', 'repair_shop', 'drone']) {
  const gltf = await load(m);
  const parts = side(m);
  const check = checkModelParts(gltf.scene, parts);
  const copy = (check.root ?? gltf.scene).clone(true);
  const got = resolveParts(copy, parts);
  const lights = parts.parts.filter((e) => e.light).length, spins = parts.parts.filter((e) => e.spin).length;
  ok(`${m} in three.js: every part found in a copy (${got.lights.length}/${lights} lights, ${got.spin.length}/${spins} spinning${check.errors.length + check.warnings.length ? '; ' + [...check.errors, ...check.warnings].join('; ') : ''})`,
    check.errors.length === 0 && check.warnings.length === 0 && got.lights.length === lights && got.spin.length === spins
    && got.lights.every((l) => l.mesh instanceof THREE.Mesh) && (m !== 'detection' || !!got.beamFrom));
}
// a part with two roles: a spinning light resolves as both
{
  const gltf = await load('repair_shop');
  const parts = side('repair_shop');
  const both = { ...parts, parts: parts.parts.map((e) => (e.node === 'light_3' ? { ...e, spin: { axis: 'y' as const, speed: 2 } } : e)) };
  const got = resolveParts(gltf.scene.getObjectByName(parts.root!)!, both);
  ok('a spinning light is both lit and turning', got.lights.some((l) => l.mesh.name === 'light_3') && got.spin.some((s) => s.obj.name === 'light_3'));
}

// names used twice in the file: GLTFLoader renames the second one, so the check must go by the file's own names
/** A .glb with only nodes (no meshes), as an ArrayBuffer. */
function nodesGlb(nodes: { name: string; children?: number[] }[], top: number[]) {
  const text = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: top }], nodes });
  const json = new TextEncoder().encode(text.padEnd(Math.ceil(text.length / 4) * 4));
  const out = new Uint8Array(20 + json.length), head = new DataView(out.buffer);
  [0x46546c67, 2, out.length, json.length, 0x4e4f534a].forEach((v, i) => head.setUint32(i * 4, v, true));
  out.set(json, 20);
  return out.buffer;
}
const spin = { axis: 'y', speed: 1 };
/** Loads a nodes-only model the way the game does; returns the error text, or '' when it loads. */
async function loadNodes(nodes: { name: string; children?: number[] }[], top: number[], sidecar: object) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ format: 1, model: 'test', ...sidecar });
  try {
    await loadModelWithParts({ loadAsync: () => new GLTFLoader().parseAsync(nodesGlb(nodes, top), '') }, 'test', [], 'models/');
    return '';
  } catch (e) { return (e as Error).message; } finally { globalThis.fetch = realFetch; }
}
const twoRadars = [{ name: 'root', children: [1, 2] }, { name: 'radar' }, { name: 'radar' }];
{
  const { scene } = await new GLTFLoader().parseAsync(nodesGlb(twoRadars, [0]), '');
  ok('three.js renames a duplicate node (what the check has to see through)', !!scene.getObjectByName('radar') && !!scene.getObjectByName('radar_1'));
}
const reported = (name: string, msg: string, expect: RegExp) => ok(`${name} (${msg || 'no error'})`, expect.test(msg));
reported('unique names load', await loadNodes([{ name: 'root', children: [1] }, { name: 'radar' }], [0], { root: 'root', parts: [{ node: 'radar', spin }] }), /^$/);
reported('a duplicate node name is reported', await loadNodes(twoRadars, [0], { root: 'root', parts: [{ node: 'radar', spin }] }), /2 nodes are named "radar"/);
reported('a name three.js made up is not a node', await loadNodes(twoRadars, [0], { root: 'root', parts: [{ node: 'radar_1', spin }] }), /no node named "radar_1"/);
reported('a name taken by a renamed duplicate is reported', await loadNodes([...twoRadars, { name: 'radar_1' }], [0, 3], { parts: [{ node: 'radar_1', spin }] }), /also uses the name "radar_1"/);
reported('a duplicate root name is reported', await loadNodes([{ name: 'root' }, { name: 'root' }], [0, 1], { root: 'root', parts: [] }), /2 nodes are named "root"/);
reported('a part outside the root is reported', await loadNodes([{ name: 'root' }, { name: 'radar' }], [0, 1], { root: 'root', parts: [{ node: 'radar', spin }] }), /"radar" is outside the root/);

// ── scaffold tiers: a bad tier must never stack without end ─────────────────
{
  const { makeScaffold, setPieceTemplate } = await import('../src/three/models.ts');
  const { scene } = await load('scaffold');
  const parts = side('scaffold');
  const root = checkModelParts(scene, parts).root!;
  const tiers = (tier: number) => {
    setPieceTemplate('scaffold', root, { ...parts, values: { ...parts.values, tier } });
    return makeScaffold(80).children.length - 1;  // the last child is the top rail
  };
  ok(`an 80-high scaffold stacks the shipped tiers (${tiers(14)})`, tiers(14) === 6);
  ok(`tiny or zero tiers stop at a limit (${tiers(1e-9)}, ${tiers(0)})`, tiers(1e-9) === 100 && tiers(0) === 100);
}

// The robot needs both painted details and white surfaces for per-instance tints.
const robot = await load('robot');
const robotParts = side('robot');
const checked = checkModelParts(robot.scene, robotParts);
ok('robot sidecar matches without warnings', !checked.errors.length && !checked.warnings.length);
ok('robot leg placement is unchanged', robotParts.values.hip === 5.6 && robotParts.values.leg_x === 1.7);
for (const name of ['robot_body', 'robot_head', 'robot_leg', 'robot_light']) {
  const mesh = checked.root!.getObjectByName(name) as import('three').Mesh;
  const colors = mesh.geometry.getAttribute('color');
  let white = 0;
  for (let i = 0; i < colors.count; i++) {
    if (colors.getX(i) === 1 && colors.getY(i) === 1 && colors.getZ(i) === 1) white++;
  }
  ok(`${name} keeps white vertices for tinting`, white > 0);
  if (name === 'robot_light') ok('beacon takes the full team colour', white === colors.count);
  else ok(`${name} keeps painted details`, white < colors.count);
}
