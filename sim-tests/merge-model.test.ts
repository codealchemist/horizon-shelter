// Merging a model's meshes (src/three/mergeModel.ts): fewer meshes, with every part, place and colour kept.
import { ok } from './setup.ts';
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const { mergeModel } = await import('../src/three/mergeModel.ts');
const { checkModelParts, resolveParts } = await import('../src/three/modelParts.ts');
const { parseModelParts } = await import('../src/three/partsFormat.ts');

const meshesIn = (root: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); });
  return out;
};
const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
/** Triangles, signed volume, summed red and box in a model as shown. */
function measure(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  let tris = 0, volume = 0, red = 0;
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const m of meshesIn(root)) {
    const pos = m.geometry.getAttribute('position'), col = m.geometry.getAttribute('color'), idx = m.geometry.index!;
    const mat = m.material as THREE.MeshToonMaterial;
    const flip = m.matrixWorld.determinant() < 0 ? -1 : 1;
    for (let i = 0; i < idx.count; i += 3) {
      const [i0, i1, i2] = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
      a.fromBufferAttribute(pos, i0).applyMatrix4(m.matrixWorld);
      b.fromBufferAttribute(pos, i1).applyMatrix4(m.matrixWorld);
      c.fromBufferAttribute(pos, i2).applyMatrix4(m.matrixWorld);
      box.expandByPoint(a); box.expandByPoint(b); box.expandByPoint(c);
      tris++;
      volume += flip * a.dot(b.clone().cross(c)) / 6; // signed: catches triangles turned inside out
      red += mat.color.r * (mat.vertexColors && col ? col.getX(i0) : 1);
    }
  }
  return { tris, volume, red, box };
}
const same = (x: ReturnType<typeof measure>, y: ReturnType<typeof measure>) => x.tris === y.tris
  && Math.abs(x.volume - y.volume) <= 1e-3 * Math.max(1, Math.abs(x.volume)) && Math.abs(x.red - y.red) < 0.02 + x.red * 1e-3
  && x.box.min.distanceTo(y.box.min) < 1e-3 && x.box.max.distanceTo(y.box.max) < 1e-3;

// ── a small made-up model ───────────────────────────────────────────────────
const mesh = (name: string, color: string, x: number) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshToonMaterial({ color }));
  m.name = name;
  m.position.x = x;
  return m;
};
{
  const root = new THREE.Group();
  const rotor = mesh('rotor', '#00ff00', 10);
  rotor.add(mesh('blade', '#0000ff', 3));
  const mirrored = mesh('mirrored', '#ff0000', -20);
  mirrored.scale.x = -1;
  const team = mesh('team', '#ffffff', 30);
  team.userData.team = true;
  root.add(mesh('wall', '#ff0000', 0), mesh('roof', '#808080', 4), mirrored, rotor, team, mesh('lamp_1', '#ffffff', 6), mesh('lamp_2', '#ffffff', 8));
  const parts = {
    model: 'test', values: { height: 3 },
    parts: [{ node: 'rotor', spin: { axis: 'x' as const, speed: 2 } }, { node: 'lamp_1', light: '#ffd36b' }, { node: 'lamp_2', light: '#ffd36b' }],
  };
  const before = measure(root);
  const out = mergeModel(root, parts);
  ok(`a merged model covers the same space in the same colours (${meshesIn(root).length} meshes)`, same(before, measure(root)));
  ok('one mesh for the body, one for the rotor, one for the team colour, one for the lights', meshesIn(root).length === 4);
  const r = resolveParts(root.clone(true), out);
  ok('lights of one colour become one light', r.lights.length === 1 && r.lights[0].color === '#ffd36b');
  ok('the rotor still turns by its name, where it was, with its blade', r.spin.length === 1 && r.spin[0].speed === 2
    && near(r.spin[0].obj.position.x, 10) && meshesIn(r.spin[0].obj).length === 1);
  ok('the team mesh is still marked', meshesIn(root).filter((m) => m.userData.team).length === 1);
  ok('model values are kept', out.values.height === 3);
}

// ── every shipped model ─────────────────────────────────────────────────────
const MODELS = new URL('../public/models/', import.meta.url);
for (const file of readdirSync(MODELS).filter((f) => f.endsWith('.glb') && !/^(robot|scenery)\.glb$/.test(f))) {
  const name = file.slice(0, -4);
  const buf = readFileSync(new URL(file, MODELS));
  const gltf = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) as ArrayBuffer, '');
  const { parts } = parseModelParts(JSON.parse(readFileSync(new URL(`${name}.parts.json`, MODELS), 'utf8')), name);
  const root = checkModelParts(gltf.scene, parts!).root!;
  const old = resolveParts(root, parts!);
  const lit = new Set<THREE.Object3D>(old.lights.map((l) => l.mesh));
  for (const m of meshesIn(root)) m.material = new THREE.MeshToonMaterial(
    lit.has(m) ? {} : { color: (m.material as THREE.MeshStandardMaterial).color, vertexColors: !!m.geometry.getAttribute('color') });
  const pieces = name === 'scaffold' || name === 'rubble' ? [...root.children] : [];
  const pieceNames = pieces.map((o) => o.name);
  const count = meshesIn(root).length, before = measure(root);
  const merged = mergeModel(root, parts!, pieces);
  const now = resolveParts(root, merged), after = meshesIn(root).length;
  const colours = (l: typeof old.lights) => [...new Set(l.map((x) => x.color))].sort().join();
  ok(`${name}: ${count} meshes become ${after} and look the same`, after < count && same(before, measure(root)));
  ok(`${name}: lights, turning parts, beam start and pieces are kept`, colours(now.lights) === colours(old.lights)
    && now.spin.map((s) => s.obj.name).join() === old.spin.map((s) => s.obj.name).join() && !!now.beamFrom === !!old.beamFrom
    && pieceNames.every((n) => meshesIn(root.getObjectByName(n)!).length === 1));
}
