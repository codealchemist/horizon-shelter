// Terrain for the 3D overview: a stylised height field built around the game's
// sector layout. North Ridge is a mesa, the Protected Center a raised plateau,
// the Perimeter open ground and the Lowlands a basin with a river.
import * as THREE from 'three';
import { WORLD } from '../config';

export const MESA_H = 118;
export const HILL_H = 58;
export const LOW_H = -6;
export const RIVER_LEVEL = -11;

/** World (2D game) coordinates → scene coordinates. Ground plane is XZ, Y is up. */
export const OX = WORLD.w / 2;
export const OZ = WORLD.h / 2;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

function hash(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x: number, y: number) => noise(x, y) * 0.6 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.1;

/** River centreline (game y) for a game x: runs between the two Lowlands plot rows. */
export const riverY = (x: number) => 897 + Math.sin(x / 170) * 13 + Math.sin(x / 61) * 4;

function mesaMask(x: number, y: number) {
  const edge = (fbm(x / 60, 3.1) - 0.5) * 22;
  // the mesa ends some way behind the playable ridge so the horizon shows
  const back = smooth(-520, -380, y - edge * 3);
  return smooth(340, 316, y + edge) * back;
}
function hillMask(x: number, y: number) {
  const n = (fbm(x / 50 + 9, y / 50) - 0.5) * 14;
  return Math.min(smooth(372, 400, x + n), smooth(1128, 1100, x + n), smooth(742, 716, y + n));
}

/** Ground height at a game-space point. */
export function heightAt(x: number, y: number): number {
  const n = fbm(x / 90, y / 90);
  const mesa = MESA_H * mesaMask(x, y) + (n - 0.5) * 5;
  const hill = HILL_H * hillMask(x, y) + (n - 0.5) * 3;
  const top = Math.max(mesa, hill);
  const flat = 1 - smooth(0, 10, top);
  let h = top + flat * (LOW_H * smooth(700, 770, y) + (n - 0.5) * 4);
  // river channel
  const d = Math.abs(y - riverY(x));
  h -= 14 * smooth(44, 16, d) * flat;
  // gentle rise toward the far desert, outside the playable area
  const out = Math.max(0, -x, x - WORLD.w, y - WORLD.h - 60);
  h += out * 0.06 * (0.6 + n);
  return h;
}

/** Height a building sits at: the average over its footprint so it never floats. */
export function padHeight(x: number, y: number) {
  let m = -Infinity;
  for (const [dx, dy] of [[0, 0], [-40, -40], [40, -40], [-40, 40], [40, 40]]) m = Math.max(m, heightAt(x + dx, y + dy));
  return m - 1;
}

// ── Toon helpers ────────────────────────────────────────────────────────────

let gradient: THREE.DataTexture | null = null;
export function toonGradient() {
  if (gradient) return gradient;
  const data = new Uint8Array([70, 140, 210, 255]);
  gradient = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.needsUpdate = true;
  return gradient;
}

// ── Terrain mesh ────────────────────────────────────────────────────────────

const C = (hex: string) => new THREE.Color(hex);
const GROUND = {
  mesa: C('#b0915a'), hill: C('#a08a58'), perimeter: C('#98794c'), lowlands: C('#6f8a45'),
  bank: C('#587a3a'), desert: C('#a7875a'), riverBed: C('#3e5450'),
};
const STRATA = [C('#8a4f34'), C('#a4643f'), C('#7a442e'), C('#b7774b'), C('#934f36')];

function axis(min: number, max: number, inMin: number, inMax: number, fine: number, coarse: number) {
  const out: number[] = [];
  let v = min;
  while (v < max) {
    out.push(v);
    v += v >= inMin && v < inMax ? fine : coarse;
  }
  out.push(max);
  return out;
}

export function buildTerrain(): THREE.Mesh {
  const xs = axis(-1700, WORLD.w + 1700, -160, WORLD.w + 160, 14, 70);
  const ys = axis(-1500, WORLD.h + 1300, -160, WORLD.h + 160, 14, 70);
  const pos: number[] = [];
  const idx: number[] = [];
  for (const y of ys) for (const x of xs) pos.push(x - OX, heightAt(x, y), y - OZ);
  const W = xs.length;
  for (let j = 0; j < ys.length - 1; j++) {
    for (let i = 0; i < W - 1; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo = geo.toNonIndexed();
  geo.computeVertexNormals();

  // Flat per-face colours: cliffs get red rock strata, flat ground the sector's soil.
  const p = geo.getAttribute('position');
  const colors = new Float32Array(p.count * 3);
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const col = new THREE.Color();
  for (let f = 0; f < p.count; f += 3) {
    v0.fromBufferAttribute(p, f); v1.fromBufferAttribute(p, f + 1); v2.fromBufferAttribute(p, f + 2);
    n.crossVectors(e1.subVectors(v1, v0), e2.subVectors(v2, v0)).normalize();
    const cx = (v0.x + v1.x + v2.x) / 3 + OX, cy = (v0.y + v1.y + v2.y) / 3, cz = (v0.z + v1.z + v2.z) / 3 + OZ;
    const slope = Math.abs(n.y);
    const inside = cx > -40 && cx < WORLD.w + 40 && cz > -40 && cz < WORLD.h + 40;
    if (slope < 0.72 && cy > -4) {
      col.copy(STRATA[Math.abs(Math.floor(cy / 9)) % STRATA.length]);
    } else if (cy < RIVER_LEVEL + 1) {
      col.copy(GROUND.riverBed);
    } else if (cy > MESA_H - 20) {
      col.copy(GROUND.mesa);
    } else if (cy > HILL_H - 12) {
      col.copy(GROUND.hill);
    } else if (cz > 700 && cz < WORLD.h + 260) {
      const nearRiver = Math.abs(cz - riverY(cx)) < 70;
      col.copy(nearRiver ? GROUND.bank : GROUND.lowlands);
      if (!inside) col.lerp(GROUND.desert, 0.45);
    } else {
      col.copy(inside ? GROUND.perimeter : GROUND.desert);
    }
    const jitter = (fbm(cx / 70, cz / 70) - 0.5) * 0.07;
    col.offsetHSL(0, 0, jitter);
    for (let k = 0; k < 3; k++) { colors[(f + k) * 3] = col.r; colors[(f + k) * 3 + 1] = col.g; colors[(f + k) * 3 + 2] = col.b; }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() });
  mat.userData.outlineParameters = { visible: false };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

/** Ring of jagged mountains on the horizon. */
export function buildMountains(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshToonMaterial({ color: '#6e6377', gradientMap: toonGradient() });
  mat.userData.outlineParameters = { visible: false };
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + rnd() * 0.1;
    const r = 2600 + rnd() * 700;
    const h = 180 + rnd() * 380;
    const geo = new THREE.ConeGeometry(260 + rnd() * 320, h, 5 + Math.floor(rnd() * 3), 1);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(Math.cos(a) * r, h / 2 - 30, Math.sin(a) * r * 0.85);
    m.rotation.y = rnd() * Math.PI;
    m.scale.z = 0.6 + rnd() * 0.5;
    g.add(m);
  }
  return g;
}

/** Gradient sky dome; colours are driven by the mood system. */
export function buildSky() {
  const uniforms = {
    top: { value: new THREE.Color('#2b3a4f') },
    horizon: { value: new THREE.Color('#9aa9b4') },
    flash: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform float flash; varying vec3 vPos;
      void main(){ float h = clamp(normalize(vPos).y * 1.6 + 0.05, 0.0, 1.0);
        vec3 c = mix(horizon, top, pow(h, 0.7)); c += flash * vec3(0.55, 0.55, 0.75);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  mat.userData.outlineParameters = { visible: false };
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(6000, 24, 12), mat);
  mesh.name = 'sky';
  return { mesh, uniforms };
}

/** Low-poly cloud puffs drifting over the city. */
export function buildClouds(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshToonMaterial({ color: '#59606b', gradientMap: toonGradient(), transparent: true, opacity: 0.92 });
  mat.userData.outlineParameters = { visible: false };
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 16; i++) {
    const c = new THREE.Group();
    const puffs = 4 + Math.floor(rnd() * 4);
    for (let k = 0; k < puffs; k++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(60 + rnd() * 70, 0), mat);
      m.position.set((k - puffs / 2) * 70 + rnd() * 30, rnd() * 30, rnd() * 60);
      m.scale.y = 0.55;
      c.add(m);
    }
    c.position.set(-2100 + rnd() * 4200, 380 + rnd() * 320, -2900 + rnd() * 1300);
    c.scale.setScalar(1.4 + rnd());
    c.userData.speed = 8 + rnd() * 10;
    g.add(c);
  }
  return g;
}
