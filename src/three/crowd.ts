// People in the 3D overview, drawn as instanced batches. With the Blender survivor (public/models/person.glb,
// made by art/person.py) each person is a body, two legs that swing while walking, a head and a helmet; until it
// loads, or if it fails, each person is a simple capsule. The suit always shows the person's status colour.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const PERSON_URL = `${import.meta.env.BASE_URL}models/person.glb`;

/** Skin tones and helmet colours, picked per person by id. */
const SKIN = ['#f1c7a5', '#d9a47c', '#b67a52', '#8a5a3c', '#5e3d2a'].map((c) => new THREE.Color(c));
const HELMET = ['#e0b13a', '#e8e4dc', '#d9743a', '#4f7fa8', '#6f8a4a'].map((c) => new THREE.Color(c));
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

interface Figure { body: THREE.InstancedMesh; legs: THREE.InstancedMesh; head: THREE.InstancedMesh; helmet: THREE.InstancedMesh; hip: number; legX: number }

export class Crowd {
  readonly group = new THREE.Group();
  private capsule: THREE.InstancedMesh;
  private fig: Figure | null = null;
  private n = 0;
  private m = new THREE.Matrix4();
  private leg = new THREE.Matrix4();
  private tmp = new THREE.Matrix4();

  constructor(private max: number) {
    this.capsule = batch(capsuleGeometry(), material(), max);
    this.group.add(this.capsule);
    this.group.name = 'people';
  }

  /** Loads the Blender survivor; on failure the capsules stay. */
  load(url = PERSON_URL) {
    new GLTFLoader().loadAsync(url).then((gltf) => {
      const root = gltf.scene.getObjectByName('person');
      const part = (name: string) => {
        const o = root?.getObjectByName(name) as THREE.Mesh | undefined;
        if (!o?.isMesh) throw new Error(`no ${name} in the file`);
        return o.geometry;
      };
      const mat = material();
      const fig: Figure = {
        body: batch(part('person_body'), mat, this.max),
        legs: batch(part('person_leg'), mat, this.max * 2),
        head: batch(part('person_head'), mat, this.max),
        helmet: batch(part('person_helmet'), mat, this.max),
        hip: Number(root!.userData.hip) || 6,
        legX: Number(root!.userData.leg_x) || 1.35,
      };
      this.group.remove(this.capsule);
      this.group.add(fig.body, fig.legs, fig.head, fig.helmet);
      this.fig = fig;
    }).catch((e) => console.warn('Survivor model not loaded; people stay capsules.', e));
  }

  begin() { this.n = 0; }

  /**
   * Adds one person: `base` places and turns the whole figure, `color` is the suit (status) colour,
   * `id` picks skin and helmet, `stride` (−1…1) is how far the legs are swung.
   */
  add(base: THREE.Matrix4, color: THREE.Color, id: number, stride: number) {
    const i = this.n++;
    const f = this.fig;
    if (!f) {
      this.capsule.setMatrixAt(i, base);
      this.capsule.setColorAt(i, color);
      return;
    }
    f.body.setMatrixAt(i, base); f.body.setColorAt(i, color);
    f.head.setMatrixAt(i, base); f.head.setColorAt(i, SKIN[(id * 7 + 3) % SKIN.length]);
    f.helmet.setMatrixAt(i, base); f.helmet.setColorAt(i, HELMET[(id * 5 + 1) % HELMET.length]);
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
    const list = f ? [f.body, f.head, f.helmet] : [this.capsule];
    for (const b of list) b.count = this.n;
    if (f) f.legs.count = this.n * 2;
    for (const b of f ? [...list, f.legs] : list) {
      b.instanceMatrix.needsUpdate = true;
      if (b.instanceColor) b.instanceColor.needsUpdate = true;
    }
  }
}
