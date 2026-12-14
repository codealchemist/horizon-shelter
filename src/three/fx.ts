// Disaster effects and lighting mood for the 3D overview.
import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { DISASTER_DEFS, DisasterId, PhaseId, SECTOR_RECTS, SectorId, WORLD } from '../config';
import { HILL_H, heightAt, OX, OZ, RIVER_LEVEL, riverY } from './terrain';

// ── Shared textures ─────────────────────────────────────────────────────────

let glowTex: THREE.Texture | null = null;
export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

export function glowSprite(color: string, size: number, opacity = 1) {
  const m = new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  const s = new THREE.Sprite(m);
  s.scale.setScalar(size);
  return s;
}

/** Random point (game coords) inside one of the given sectors. */
export function randomPointIn(sectors: SectorId[]): { x: number; y: number } {
  const rects = sectors.flatMap((s) => SECTOR_RECTS[s]);
  const total = rects.reduce((a, r) => a + r.w * r.h, 0);
  let pick = Math.random() * total;
  for (const r of rects) {
    pick -= r.w * r.h;
    if (pick <= 0) return { x: r.x + 30 + Math.random() * (r.w - 60), y: r.y + 30 + Math.random() * (r.h - 60) };
  }
  const r = rects[0];
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

const v3 = (x: number, y: number) => new THREE.Vector3(x - OX, heightAt(x, y), y - OZ);

// ── Mood (sky, fog, light colours) ──────────────────────────────────────────

interface Mood { top: string; hor: string; fog: string; density: number; sun: string; sunI: number; hemiI: number }
const CALM: Mood = { top: '#34506e', hor: '#a9b6ba', fog: '#9fabad', density: 0.00012, sun: '#fff0d4', sunI: 2.6, hemiI: 0.62 };
const ALERT: Mood = { top: '#29323f', hor: '#7f8a90', fog: '#7c878c', density: 0.00016, sun: '#e9e1d2', sunI: 1.7, hemiI: 1.0 };
const MOODS: Record<DisasterId, Mood> = {
  earthquake: { top: '#4a3f35', hor: '#a38c6c', fog: '#9e8869', density: 0.00022, sun: '#f2d4a2', sunI: 1.7, hemiI: 1.0 },
  flood: { top: '#1e2833', hor: '#56636e', fog: '#5b6874', density: 0.00026, sun: '#bac6d6', sunI: 1.0, hemiI: 0.9 },
  meteor_shower: { top: '#26181c', hor: '#a3563a', fog: '#7a4a3a', density: 0.0002, sun: '#ffb27a', sunI: 1.5, hemiI: 0.85 },
  lightning_storm: { top: '#141a2d', hor: '#4a4f6e', fog: '#3e4361', density: 0.00024, sun: '#aab3e0', sunI: 0.9, hemiI: 0.8 },
  heatwave: { top: '#a45a2c', hor: '#f0c27a', fog: '#e0b072', density: 0.0002, sun: '#ffcf8a', sunI: 2.9, hemiI: 1.2 },
  blizzard: { top: '#8c98a5', hor: '#e2e8ed', fog: '#dfe6eb', density: 0.0004, sun: '#e6eef7', sunI: 1.3, hemiI: 1.25 },
};

function mixMood(parts: [Mood, number][]): { top: THREE.Color; hor: THREE.Color; fog: THREE.Color; density: number; sun: THREE.Color; sunI: number; hemiI: number } {
  const out = { top: new THREE.Color(0, 0, 0), hor: new THREE.Color(0, 0, 0), fog: new THREE.Color(0, 0, 0), density: 0, sun: new THREE.Color(0, 0, 0), sunI: 0, hemiI: 0 };
  const tot = parts.reduce((a, [, w]) => a + w, 0) || 1;
  const c = new THREE.Color();
  for (const [m, w0] of parts) {
    const w = w0 / tot;
    out.top.add(c.set(m.top).multiplyScalar(w));
    out.hor.add(c.set(m.hor).multiplyScalar(w));
    out.fog.add(c.set(m.fog).multiplyScalar(w));
    out.sun.add(c.set(m.sun).multiplyScalar(w));
    out.density += m.density * w; out.sunI += m.sunI * w; out.hemiI += m.hemiI * w;
  }
  return out;
}

// ── Particle volume (rain, snow, embers, dust) ──────────────────────────────

class Volume {
  points: THREE.Points;
  private pos: Float32Array;
  private vel: Float32Array;
  constructor(private n: number, color: string, size: number, private fall: number, private drift: number, private rise = false) {
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n);
    for (let i = 0; i < n; i++) this.respawn(i, true);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const mat = new THREE.PointsMaterial({ color, size, map: glowTexture(), transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.visible = false;
  }
  private respawn(i: number, anywhere: boolean) {
    this.pos[i * 3] = (Math.random() - 0.5) * 1900;
    this.pos[i * 3 + 1] = this.rise ? (anywhere ? Math.random() * 250 : 0) + 10 : anywhere ? Math.random() * 700 : 700;
    this.pos[i * 3 + 2] = (Math.random() - 0.5) * 1400;
    this.vel[i] = 0.6 + Math.random() * 0.8;
  }
  update(dt: number, level: number, time: number) {
    const m = this.points.material as THREE.PointsMaterial;
    m.opacity = level;
    this.points.visible = level > 0.02;
    if (!this.points.visible || dt <= 0) return;
    for (let i = 0; i < this.n; i++) {
      const k = i * 3;
      if (this.rise) {
        this.pos[k + 1] += this.fall * this.vel[i] * dt;
        this.pos[k] += Math.sin(time * 2 + i) * this.drift * dt;
        if (this.pos[k + 1] > 260) this.respawn(i, false);
      } else {
        this.pos[k + 1] -= this.fall * this.vel[i] * dt;
        this.pos[k] += this.drift * dt * (0.6 + Math.sin(time + i) * 0.4);
        if (this.pos[k + 1] < -20) this.respawn(i, false);
      }
    }
    this.points.geometry.getAttribute('position').needsUpdate = true;
  }
}

// ── Meteors ─────────────────────────────────────────────────────────────────

interface Meteor { g: THREE.Group; pos: THREE.Vector3; vel: THREE.Vector3; alive: boolean; trail: THREE.Sprite[] }
interface Flash { s: THREE.Sprite; life: number; max: number; size: number }
interface Crater { m: THREE.Mesh; life: number }

export class DisasterFX {
  group = new THREE.Group();
  shake = 0;
  skyFlash = 0;
  private rain: Volume;
  private snow: Volume;
  private embers: Volume;
  private dust: Volume;
  private meteors: Meteor[] = [];
  private meteorTimer = 0;
  private flashes: Flash[] = [];
  private craters: Crater[] = [];
  private debris: THREE.InstancedMesh;
  private debrisState: { p: THREE.Vector3; v: THREE.Vector3; life: number }[] = [];
  private strikeLight = new THREE.PointLight('#ffb070', 0, 600, 1.4);
  private bolts: { line: LineSegments2; life: number }[] = [];
  private boltTimer = 0;
  private boltMat: LineMaterial;
  private cracks: THREE.Mesh[] = [];
  private crackMat = new THREE.MeshBasicMaterial({ color: '#1e130d', transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  water: THREE.Mesh;
  /** Flood reduction from sewers (0..1), set by the world each frame. */
  floodGuard = 0;
  private waterBase: Float32Array;
  private waterMat: THREE.MeshPhongMaterial;
  private dummy = new THREE.Object3D();
  /** Tall points per sector where lightning likes to strike (set by the world each frame). */
  strikeTargets: { x: number; y: number; z: number; sector: SectorId }[] = [];

  constructor(private resolution: THREE.Vector2) {
    this.rain = new Volume(1400, '#b9c9e0', 7, 900, -120);
    this.snow = new Volume(1600, '#ffffff', 9, 90, 140);
    this.embers = new Volume(260, '#ffb35a', 9, 40, 20, true);
    this.dust = new Volume(500, '#c2a27a', 22, 20, 60, true);
    for (const v of [this.rain, this.snow, this.embers, this.dust]) this.group.add(v.points);

    for (let i = 0; i < 10; i++) {
      const g = new THREE.Group();
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(9, 0), new THREE.MeshBasicMaterial({ color: '#ffd9a0' }));
      core.material.userData.outlineParameters = { visible: false };
      g.add(core);
      g.add(glowSprite('#ff8a3d', 90, 0.95));
      const trail: THREE.Sprite[] = [];
      for (let k = 0; k < 7; k++) {
        const s = glowSprite(k < 2 ? '#ffb15c' : '#ff5a2a', 60 - k * 6, 0.75 - k * 0.09);
        this.group.add(s);
        s.visible = false;
        trail.push(s);
      }
      g.visible = false;
      this.group.add(g);
      this.meteors.push({ g, pos: new THREE.Vector3(), vel: new THREE.Vector3(), alive: false, trail });
    }
    for (let i = 0; i < 8; i++) {
      const s = glowSprite('#ffcf8a', 1, 0);
      this.group.add(s);
      this.flashes.push({ s, life: 0, max: 1, size: 100 });
    }
    const craterGeo = new THREE.CircleGeometry(22, 9).rotateX(-Math.PI / 2);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(craterGeo, new THREE.MeshBasicMaterial({ color: '#24160f', transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
      m.visible = false;
      this.group.add(m);
      this.craters.push({ m, life: 0 });
    }
    const rockMat = new THREE.MeshLambertMaterial({ color: '#5a4636' });
    rockMat.userData.outlineParameters = { visible: false };
    this.debris = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(4), rockMat, 90);
    this.debris.frustumCulled = false;
    for (let i = 0; i < 90; i++) {
      this.debrisState.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0 });
      this.dummy.scale.setScalar(0); this.dummy.updateMatrix();
      this.debris.setMatrixAt(i, this.dummy.matrix);
    }
    this.group.add(this.debris);
    this.group.add(this.strikeLight);

    this.boltMat = new LineMaterial({ color: 0xe9e4ff, linewidth: 3, transparent: true, opacity: 1, depthWrite: false });
    this.boltMat.resolution = this.resolution;
    for (let i = 0; i < 4; i++) {
      const line = new LineSegments2(new LineSegmentsGeometry(), this.boltMat.clone());
      (line.material as LineMaterial).resolution = this.resolution;
      line.visible = false;
      line.frustumCulled = false;
      this.group.add(line);
      this.bolts.push({ line, life: 0 });
    }
    this.buildCracks();

    // Water: river at rest, rises over Lowlands + Perimeter in a flood.
    const wg = new THREE.PlaneGeometry(WORLD.w + 600, WORLD.h + 400, 60, 40).rotateX(-Math.PI / 2);
    wg.translate(0, 0, 60);
    this.waterBase = new Float32Array(wg.getAttribute('position').array);
    this.waterMat = new THREE.MeshPhongMaterial({ color: '#3f86ad', transparent: true, opacity: 0.86, flatShading: true, shininess: 80, specular: '#9fd6ff' });
    this.waterMat.userData.outlineParameters = { visible: false };
    this.water = new THREE.Mesh(wg, this.waterMat);
    this.water.position.y = RIVER_LEVEL;
    this.water.receiveShadow = true;
    this.group.add(this.water);
  }

  private buildCracks() {
    let seed = 3;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 12; i++) {
      const r = i % 3 === 0 ? SECTOR_RECTS.center[0] : SECTOR_RECTS.perimeter[i % 2];
      let x = r.x + 30 + rnd() * (r.w - 60), y = r.y + 30 + rnd() * (r.h - 60);
      let ang = rnd() * Math.PI * 2;
      const pos: number[] = [];
      const steps = 9;
      for (let k = 0; k <= steps; k++) {
        const w = 5 * (1 - Math.abs(k / steps - 0.5) * 1.6);
        const nx = -Math.sin(ang) * w, ny = Math.cos(ang) * w;
        pos.push(x + nx - OX, heightAt(x + nx, y + ny) + 1, y + ny - OZ, x - nx - OX, heightAt(x - nx, y - ny) + 1, y - ny - OZ);
        ang += (rnd() - 0.5) * 1.2;
        x += Math.cos(ang) * 22; y += Math.sin(ang) * 22;
      }
      const idx: number[] = [];
      for (let k = 0; k < steps; k++) { const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      const m = new THREE.Mesh(geo, this.crackMat);
      m.visible = false;
      this.cracks.push(m);
      this.group.add(m);
    }
  }

  /** Lighting mood for the current phase and events (fx = 0..1 strength). */
  mood(phase: PhaseId, alertLevel: number, events: DisasterId[], fx: number) {
    const parts: [Mood, number][] = [[CALM, 1 - alertLevel], [ALERT, alertLevel]];
    for (const e of events) parts.push([MOODS[e], (fx * 2.2) / events.length]);
    void phase;
    return mixMood(parts);
  }

  private spawnMeteor(sectors: SectorId[], distant: boolean) {
    const m = this.meteors.find((x) => !x.alive);
    if (!m) return;
    const tgt = randomPointIn(sectors);
    const end = distant ? new THREE.Vector3((Math.random() - 0.5) * 3000, -200, -2600) : v3(tgt.x, tgt.y);
    const start = end.clone().add(new THREE.Vector3(-700 - Math.random() * 300, 1100, -600 + Math.random() * 200));
    m.pos.copy(start);
    m.vel.subVectors(end, start).normalize().multiplyScalar(distant ? 700 : 950);
    m.alive = true;
    m.g.visible = true;
    m.g.userData.distant = distant;
    m.trail.forEach((s) => { s.visible = true; s.position.copy(start); });
  }

  private impact(p: THREE.Vector3, power: number) {
    const f = this.flashes.find((x) => x.life <= 0) ?? this.flashes[0];
    f.life = f.max = 0.7; f.size = 170 * power;
    f.s.position.copy(p).add(new THREE.Vector3(0, 10, 0));
    const c = this.craters.find((x) => x.life <= 0) ?? this.craters[Math.floor(Math.random() * this.craters.length)];
    c.life = 25;
    c.m.position.set(p.x, p.y + 0.6, p.z);
    c.m.scale.setScalar(0.8 + Math.random() * 0.6);
    c.m.visible = true;
    let n = 0;
    for (const d of this.debrisState) {
      if (d.life > 0) continue;
      d.life = 1.4 + Math.random();
      d.p.copy(p);
      d.v.set((Math.random() - 0.5) * 160, 90 + Math.random() * 140, (Math.random() - 0.5) * 160);
      if (++n > 14) break;
    }
    this.strikeLight.color.set('#ffb070');
    this.strikeLight.position.copy(p).add(new THREE.Vector3(0, 40, 0));
    this.strikeLight.intensity = 9 * power;
    this.shake = Math.min(1.4, this.shake + 0.55 * power);
  }

  private spawnBolt(sectors: SectorId[]) {
    const b = this.bolts.find((x) => x.life <= 0);
    if (!b) return;
    const tall = this.strikeTargets.filter((t) => sectors.includes(t.sector));
    let end: THREE.Vector3;
    if (tall.length && Math.random() < 0.55) {
      const t = tall[Math.floor(Math.random() * tall.length)];
      end = new THREE.Vector3(t.x, t.y, t.z);
    } else {
      const p = randomPointIn(sectors);
      end = v3(p.x, p.y);
    }
    const start = end.clone().add(new THREE.Vector3((Math.random() - 0.5) * 260, 720, (Math.random() - 0.5) * 200));
    const seg: number[] = [];
    const jag = (a: THREE.Vector3, z: THREE.Vector3, steps: number, spread: number) => {
      let prev = a.clone();
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const p = a.clone().lerp(z, t);
        if (i < steps) p.add(new THREE.Vector3((Math.random() - 0.5) * spread, 0, (Math.random() - 0.5) * spread));
        seg.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
        prev = p;
      }
    };
    jag(start, end, 14, 70);
    const mid = start.clone().lerp(end, 0.35 + Math.random() * 0.2);
    jag(mid, mid.clone().add(new THREE.Vector3((Math.random() - 0.5) * 300, -260, (Math.random() - 0.5) * 200)), 6, 50);
    const geo = new LineSegmentsGeometry();
    geo.setPositions(seg);
    b.line.geometry.dispose();
    b.line.geometry = geo;
    b.line.visible = true;
    b.life = 0.32;
    this.skyFlash = 1;
    this.strikeLight.color.set('#c9ccff');
    this.strikeLight.position.copy(end).add(new THREE.Vector3(0, 60, 0));
    this.strikeLight.intensity = 14;
  }

  update(dt: number, time: number, events: DisasterId[], fx: number, foreshadow: DisasterId[]) {
    const has = (e: DisasterId) => events.includes(e);
    const lvl = (e: DisasterId) => (has(e) ? fx : 0);
    const sectorsOf = (e: DisasterId) => DISASTER_DEFS[e].sectors;

    this.rain.update(dt, Math.max(lvl('flood'), lvl('lightning_storm')) * 0.75, time);
    this.snow.update(dt, lvl('blizzard'), time);
    this.embers.update(dt, Math.max(lvl('heatwave'), lvl('meteor_shower') * 0.6), time);
    this.dust.update(dt, lvl('earthquake') * 0.35, time);

    // earthquake cracks + shake
    this.crackMat.opacity = Math.min(0.85, lvl('earthquake') * 1.2);
    for (const c of this.cracks) c.visible = this.crackMat.opacity > 0.02;
    if (has('earthquake') && dt > 0) this.shake = Math.max(this.shake, 0.45 * fx);

    // meteors (and distant ones crossing the sky as a warning)
    if (dt > 0) {
      this.meteorTimer -= dt;
      if (has('meteor_shower') && fx > 0.2 && this.meteorTimer <= 0) {
        this.spawnMeteor(sectorsOf('meteor_shower'), false);
        this.meteorTimer = 0.35 + Math.random() * 0.7;
      } else if (foreshadow.includes('meteor_shower') && this.meteorTimer <= 0) {
        this.spawnMeteor(['north_ridge'], true);
        this.meteorTimer = 2.5 + Math.random() * 3;
      }
    }
    for (const m of this.meteors) {
      if (!m.alive) continue;
      if (dt > 0) {
        m.pos.addScaledVector(m.vel, dt);
        for (let k = m.trail.length - 1; k > 0; k--) m.trail[k].position.lerp(m.trail[k - 1].position, 0.55);
        m.trail[0].position.lerp(m.pos, 0.7);
      }
      m.g.position.copy(m.pos);
      const ground = m.g.userData.distant ? -150 : heightAt(m.pos.x + OX, m.pos.z + OZ);
      if (m.pos.y <= ground) {
        m.alive = false;
        m.g.visible = false;
        m.trail.forEach((s) => (s.visible = false));
        if (!m.g.userData.distant) this.impact(m.pos.clone().setY(ground), 1);
      }
    }
    for (const f of this.flashes) {
      if (f.life <= 0) { f.s.visible = false; continue; }
      f.s.visible = true;
      if (dt > 0) f.life -= dt;
      const t = 1 - f.life / f.max;
      f.s.scale.setScalar(f.size * (0.4 + t));
      (f.s.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - t);
    }
    for (const c of this.craters) {
      if (c.life <= 0) continue;
      if (dt > 0) c.life -= dt;
      (c.m.material as THREE.MeshBasicMaterial).opacity = Math.min(0.75, c.life / 4);
      if (c.life <= 0) c.m.visible = false;
    }
    this.debrisState.forEach((d, i) => {
      if (d.life <= 0) return;
      if (dt > 0) {
        d.life -= dt;
        d.v.y -= 320 * dt;
        d.p.addScaledVector(d.v, dt);
        const gh = heightAt(d.p.x + OX, d.p.z + OZ);
        if (d.p.y < gh) { d.p.y = gh; d.v.multiplyScalar(0.3); d.v.y = Math.abs(d.v.y); }
      }
      this.dummy.position.copy(d.p);
      this.dummy.rotation.set(time * 3 + i, time * 2, 0);
      this.dummy.scale.setScalar(d.life > 0 ? 1 : 0);
      this.dummy.updateMatrix();
      this.debris.setMatrixAt(i, this.dummy.matrix);
    });
    this.debris.instanceMatrix.needsUpdate = true;

    // lightning
    if (dt > 0) {
      this.boltTimer -= dt;
      if (has('lightning_storm') && fx > 0.2 && this.boltTimer <= 0) {
        this.spawnBolt(sectorsOf('lightning_storm'));
        this.boltTimer = 0.45 + Math.random() * 1.2;
      }
    }
    for (const b of this.bolts) {
      if (b.life <= 0) continue;
      if (dt > 0) b.life -= dt;
      const mat = b.line.material as LineMaterial;
      mat.opacity = b.life > 0 ? (Math.random() < 0.3 ? 0.35 : 1) : 0;
      if (b.life <= 0) b.line.visible = false;
    }
    if (dt > 0) {
      this.skyFlash = Math.max(0, this.skyFlash - dt * 4);
      this.strikeLight.intensity = Math.max(0, this.strikeLight.intensity - dt * 30);
      this.shake = Math.max(0, this.shake - dt * 1.6);
    }

    // water level + waves
    const flood = lvl('flood');
    this.water.position.y = RIVER_LEVEL + flood * 17 * (1 - this.floodGuard * 0.8); // sewers keep it lower
    this.waterMat.color.set(flood > 0.1 ? '#5d6d58' : '#3f86ad').lerp(new THREE.Color('#3f86ad'), 1 - flood);
    if (dt > 0) {
      const p = this.water.geometry.getAttribute('position');
      const a = p.array as Float32Array;
      const amp = 0.8 + flood * 2.5;
      for (let i = 0; i < p.count; i++) {
        const x = this.waterBase[i * 3], z = this.waterBase[i * 3 + 2];
        a[i * 3 + 1] = Math.sin(x * 0.03 + time * 1.6) * amp + Math.cos(z * 0.04 + time * 1.2) * amp * 0.6;
      }
      p.needsUpdate = true;
      this.water.geometry.computeVertexNormals();
    }
  }
}

/** True if a game point is in the river channel (used to keep people out of the water). */
export const inRiver = (x: number, y: number) => y > 700 && Math.abs(y - riverY(x)) < 24;
export const hillTop = HILL_H;
