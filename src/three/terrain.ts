// Terrain for the 3D overview: a stylised height field built around the game's
// sector layout. North Ridge is a mesa, the Protected Center a raised plateau,
// the Perimeter open ground and the Lowlands a basin with a river.
import * as THREE from 'three';
import { WORLD } from '../config';

export { clamp01, fbm, HILL_H, heightAt, LOW_H, MESA_H, OX, OZ, padHeight, RIVER_LEVEL, riverY, smooth } from '../ground';
import { fbm, groundRegions, HILL_H, heightAt, lakeLevel, MESA_H, OX, OZ, REGION_LEVEL, RIVER_LEVEL, riverY } from '../ground';
import { regionRect } from '../regions';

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
  acid: C('#9fb83a'), acidCrust: C('#d6d24a'), rock: C('#7d746c'), lakeBed: C('#45534a'),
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

/** The ground mesh around `land` (the starting map plus any regions shown): fine over the land, coarse beyond. */
export function buildTerrain(land = { x: 0, y: 0, w: WORLD.w, h: WORLD.h }): THREE.Mesh {
  const big = land.w * land.h > WORLD.w * WORLD.h * 1.5;
  const xs = axis(land.x - 1700, land.x + land.w + 1700, land.x - 160, land.x + land.w + 160, big ? 17 : 14, 70);
  const ys = axis(land.y - 1500, land.y + land.h + 1300, land.y - 160, land.y + land.h + 160, big ? 17 : 14, 70);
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
    const reg = regionAt(cx, cz);
    if (reg) {
      regionColor(col, reg.r, reg.claimed, cx, cy, cz, slope);
    } else if (slope < 0.72 && cy > -4) {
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

/** The region (claimed or offered) a point lies in, if any. */
function regionAt(x: number, y: number) {
  return groundRegions().find(({ r }) => { const q = regionRect(r); return x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h; });
}

/** Ground colour inside a region: soil by climate, bare rock up mountains, acid stains round geysers, lake beds. */
function regionColor(col: THREE.Color, r: Parameters<typeof lakeLevel>[0], claimed: boolean, x: number, h: number, y: number, slope: number) {
  const level = REGION_LEVEL[r.climate];
  const soil = r.climate === 'north_ridge' ? GROUND.mesa : r.climate === 'lowlands' ? GROUND.lowlands : GROUND.perimeter;
  if (h > level + 40) col.copy(slope < 0.6 ? STRATA[Math.abs(Math.floor(h / 11)) % STRATA.length] : GROUND.rock);
  else if (slope < 0.72 && h > level + 6) col.copy(STRATA[Math.abs(Math.floor(h / 9)) % STRATA.length]);
  else col.copy(soil);
  for (const f of r.features) {
    const d = Math.hypot(x - f.x, y - f.y);
    if (f.kind === 'lake' && h < lakeLevel(r) + 2) col.copy(GROUND.lakeBed);
    if (f.kind === 'geyser' && d < f.r * 2.6) {
      // stained ground: crust near the crater, fading green further out
      const k = 1 - d / (f.r * 2.6) + (fbm(x / 18, y / 18) - 0.5) * 0.5;
      if (k > 0.55) col.copy(GROUND.acidCrust); else if (k > 0.1) col.lerp(GROUND.acid, Math.min(1, k * 1.6));
    }
  }
  if (!claimed) col.lerp(GROUND.desert, 0.3); // offered land looks a little washed out until it is claimed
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
