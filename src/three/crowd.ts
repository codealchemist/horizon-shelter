// Robots in the 3D world, drawn as instanced batches. With the Blender walking utility robot (public/models/robot.glb,
// made by art/robot.py) each robot is a body, two legs that swing while walking, a visor head and a beacon light; until
// it loads (with its sidecar robot.parts.json: hip height, leg offset), or if it fails, each robot is a simple capsule. The chassis shell always shows the robot's status colour.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadModelWithParts } from './modelParts';

/** Head paint, picked per robot by id; the beacon shows the team colour. */
const PAINT = ['#e0b13a', '#e8e4dc', '#d9743a', '#8d949d', '#c9a227'].map((c) => new THREE.Color(c));
const TEAM = new THREE.Color('#7ff3ff');
const OFF = new THREE.Color('#2e3136');
/** Largest leg swing either way, radians. */
const SWING = 0.55;

function material() {
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true });
  m.userData.outlineParameters = { visible: false };
  return m;
}

function batch(geo: THREE.BufferGeometry, mat: THREE.Material, count: number) {
  const m = new THREE.InstancedMesh(geo, mat, count);
  m.castShadow = true;
  m.frustumCulled = false;
  m.setColorAt(0, new THREE.Color('#fff'));
  m.count = 0;
  return m;
}

function capsuleGeometry() {
  const body = new THREE.CylinderGeometry(2.6, 3.4, 10, 6).translate(0, 5, 0).toNonIndexed();
  const head = new THREE.SphereGeometry(2.8, 6, 4).translate(0, 12.5, 0).toNonIndexed();
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal'] as const) {
    const x = body.getAttribute(name).array as Float32Array, y = head.getAttribute(name).array as Float32Array;
    const arr = new Float32Array(x.length + y.length);
    arr.set(x); arr.set(y, x.length);
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  const white = new Float32Array(out.getAttribute('position').count * 3).fill(1);
  out.setAttribute('color', new THREE.BufferAttribute(white, 3));
  return out;
}

interface Figure { body: THREE.InstancedMesh; legs: THREE.InstancedMesh; head: THREE.InstancedMesh; light: THREE.InstancedMesh; hip: number; legX: number }

export class Crowd {
  readonly group = new THREE.Group();
  private capsule: THREE.InstancedMesh;
  private fig: Figure | null = null;
  private n = 0;
  private cargoN = 0;
  private crates: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private leg = new THREE.Matrix4();
  private tmp = new THREE.Matrix4();

  constructor(private max: number) {
    this.capsule = batch(capsuleGeometry(), material(), max);
    this.group.add(this.capsule);
    this.crates = batch(new THREE.BoxGeometry(8, 7, 8), new THREE.MeshLambertMaterial({ color: '#b8793e' }), max);
    this.crates.castShadow = true;
    this.group.add(this.crates);
    this.group.name = 'people';
  }

  /** Loads the Blender robot and its sidecar; on failure the capsules stay. */
  load(onReady: () => void) {
    loadModelWithParts(new GLTFLoader(), 'robot', ['hip', 'leg_x']).then(({ root, parts }) => {
      const part = (name: string) => {
        const o = root.getObjectByName(name) as THREE.Mesh | undefined;
        if (!o?.isMesh) throw new Error(`no ${name} in the file`);
        return o.geometry;
      };
      const mat = material();
      const lamp = new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true }); // unlit: the beacon glows
      lamp.userData.outlineParameters = { visible: false };
      const fig: Figure = {
        body: batch(part('robot_body'), mat, this.max),
        legs: batch(part('robot_leg'), mat, this.max * 2),
        head: batch(part('robot_head'), mat, this.max),
        light: batch(part('robot_light'), lamp, this.max),
        hip: parts.values.hip!,
        legX: parts.values.leg_x!,
      };
      fig.light.castShadow = false;
      this.group.remove(this.capsule);
      this.group.add(fig.body, fig.legs, fig.head, fig.light);
      this.fig = fig;
      onReady();
    }).catch((e) => console.warn(`Robot model not loaded; robots stay capsules.\n${e instanceof Error ? e.message : e}`));
  }

  begin() { this.n = 0; this.cargoN = 0; }

  /**
   * Adds one robot: `base` places and turns the whole figure, `color` is the chassis (status) colour,
   * `id` picks the head paint, `stride` (−1…1) is how far the legs are swung. A flat robot's beacon is off.
   */
  add(base: THREE.Matrix4, color: THREE.Color, id: number, stride: number, lit = true, carrying = false) {
    const i = this.n++;
    const f = this.fig;
    if (carrying) {
      const crate = base.clone().multiply(new THREE.Matrix4().makeTranslation(0, 12.5, 0).multiply(new THREE.Matrix4().makeScale(0.75, 0.75, 0.75)));
      this.crates.setMatrixAt(this.cargoN++, crate);
    }
    if (!f) {
      this.capsule.setMatrixAt(i, base);
      this.capsule.setColorAt(i, color);
      return;
    }
    f.body.setMatrixAt(i, base); f.body.setColorAt(i, color);
    f.head.setMatrixAt(i, base); f.head.setColorAt(i, PAINT[(id * 5 + 1) % PAINT.length]);
    f.light.setMatrixAt(i, base); f.light.setColorAt(i, lit ? TEAM : OFF);
    for (const side of [-1, 1]) {
      this.leg.makeTranslation(side * f.legX, f.hip, 0).multiply(this.tmp.makeRotationX(side * stride * SWING));
      this.m.multiplyMatrices(base, this.leg);
      const k = i * 2 + (side < 0 ? 0 : 1);
      f.legs.setMatrixAt(k, this.m);
      f.legs.setColorAt(k, color);
    }
  }

  end() {
    const f = this.fig;
    const list = f ? [f.body, f.head, f.light] : [this.capsule];
    for (const b of list) b.count = this.n;
    if (f) f.legs.count = this.n * 2;
    this.crates.count = this.cargoN;
    for (const b of f ? [...list, f.legs, this.crates] : [...list, this.crates]) {
      b.instanceMatrix.needsUpdate = true;
      if (b.instanceColor) b.instanceColor.needsUpdate = true;
    }
  }
}
