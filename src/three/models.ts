// Procedural low-poly building models for the 3D overview.
// Each model is a Group sized to a ~90-unit plot, facing south (+Z, toward the camera).
import * as THREE from 'three';
import { BuildingType } from '../config';
import { toonGradient } from './terrain';
import { ModelParts, resolveParts } from './modelParts';

const matCache = new Map<string, THREE.Material>();
export function toon(color: string): THREE.MeshToonMaterial {
  let m = matCache.get('t' + color) as THREE.MeshToonMaterial | undefined;
  if (!m) { m = new THREE.MeshToonMaterial({ color, gradientMap: toonGradient() }); matCache.set('t' + color, m); }
  return m;
}
/** Toon material that also multiplies in the ambient occlusion stored in a Blender model's vertex colours. */
export function toonShaded(color: string): THREE.MeshToonMaterial {
  let m = matCache.get('s' + color) as THREE.MeshToonMaterial | undefined;
  if (!m) { m = new THREE.MeshToonMaterial({ color, vertexColors: true, gradientMap: toonGradient() }); matCache.set('s' + color, m); }
  return m;
}
/** Self-lit material for windows, lamps and screens; never outlined. */
export function glow(color: string): THREE.MeshBasicMaterial {
  let m = matCache.get('g' + color) as THREE.MeshBasicMaterial | undefined;
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color });
    m.userData.outlineParameters = { visible: false };
    matCache.set('g' + color, m);
  }
  return m;
}
export const LIGHT_OFF = '#2a2f36';

const PAL = {
  concrete: '#9a9da2', concreteDark: '#6f747b', metal: '#5d646e', rust: '#9a5b3a', roofBlue: '#3f6e9e',
  roofRed: '#a5473a', red: '#b8433a', yellow: '#e0b13a', white: '#e8e4dc', wood: '#8a6a44', dark: '#3a3d42',
  tent: '#d8b35a', green: '#5d7a4a', containerBlue: '#3b6a8f', containerRed: '#a64a36',
};
const WARM = '#ffd36b';
const CYAN = '#7ff3ff';

export interface Model {
  group: THREE.Group;
  /** Meshes that glow while the building is staffed. */
  lights: { mesh: THREE.Mesh; color: string }[];
  /** Parts animated while staffed (rotors, dishes, cranes). */
  spin: { obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }[];
  /** Height of the roof, for smoke, scaffolding and badges. */
  height: number;
  /** Anchor for the scan beam (detection) in model space. */
  beamFrom?: THREE.Object3D;
}

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(rt: number, rb: number, h: number, seg: number, mat: THREE.Material, x = 0, y = 0, z = 0, open = false) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
/** Gable roof: a triangular prism along X. */
function roof(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const shape = new THREE.Shape();
  shape.moveTo(-d / 2, 0); shape.lineTo(d / 2, 0); shape.lineTo(0, h); shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
  geo.translate(0, 0, -w / 2);
  geo.rotateY(Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
/** Open lattice tower (4-sided frustum with cross bracing). */
function lattice(h: number, rb: number, rt: number, mat: THREE.Material, y = 0) {
  const g = new THREE.Group();
  const legH = Math.hypot(h, rb - rt);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(2.2, legH, 2.2), mat);
    const mx = Math.cos(a) * (rb + rt) / 2, mz = Math.sin(a) * (rb + rt) / 2;
    leg.position.set(mx, y + h / 2, mz);
    leg.lookAt(Math.cos(a) * rt, y + h, Math.sin(a) * rt);
    leg.rotateX(Math.PI / 2);
    leg.castShadow = true;
    g.add(leg);
  }
  for (let k = 1; k < 4; k++) {
    const yy = (h * k) / 4;
    const r = rb + (rt - rb) * (k / 4);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.05, 0.9, 3, 4), mat);
    ring.rotation.x = Math.PI / 2; ring.rotation.z = Math.PI / 4;
    ring.position.y = y + yy;
    g.add(ring);
  }
  return g;
}

function base(): Model { return { group: new THREE.Group(), lights: [], spin: [], height: 30 }; }
function light(m: Model, mesh: THREE.Mesh, color: string) { m.lights.push({ mesh, color }); m.group.add(mesh); }

// ── Building models ─────────────────────────────────────────────────────────

function mainShelter(): Model {
  const m = base();
  const g = m.group;
  g.add(cyl(52, 58, 12, 8, toon(PAL.concreteDark)));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(48, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), toon(PAL.concrete));
  dome.scale.y = 0.72; dome.position.y = 12; dome.castShadow = true; dome.receiveShadow = true;
  g.add(dome);
  // ribs
  for (let i = 0; i < 8; i++) {
    const rib = box(3, 6, 56, toon(PAL.concreteDark), 0, 8, 0);
    rib.rotation.y = (i / 8) * Math.PI * 2 + Math.PI / 8;
    g.add(rib);
  }
  // door frame + glowing door
  g.add(box(30, 30, 14, toon(PAL.concreteDark), 0, 0, 44));
  light(m, box(20, 22, 2, glow(WARM), 0, 0, 51.2), WARM);
  // ramp
  const ramp = box(24, 2, 26, toon(PAL.metal), 0, -4, 62);
  ramp.rotation.x = 0.18;
  g.add(ramp);
  // top hatch
  light(m, cyl(11, 11, 3, 8, glow(WARM), 0, 45, 0), WARM);
  g.add(cyl(14, 14, 2, 8, toon(PAL.concreteDark), 0, 44, 0));
  // antenna mast with dishes
  g.add(cyl(1.6, 2.2, 46, 5, toon(PAL.metal), -22, 30, -8));
  g.add(box(6, 8, 6, toon(PAL.white), -22, 58, -8));
  light(m, box(3, 3, 3, glow('#ff4a3d'), -22, 77, -8), '#ff4a3d');
  // side vents
  g.add(box(10, 10, 10, toon(PAL.metal), 42, 6, -10));
  g.add(box(10, 10, 10, toon(PAL.metal), -44, 6, 14));
  m.height = 48;
  return m;
}

function extractor(): Model {
  const m = base();
  const g = m.group;
  g.add(box(74, 4, 64, toon(PAL.concreteDark)));
  const tower = lattice(62, 16, 5, toon(PAL.rust), 4);
  tower.position.set(-12, 0, -6);
  g.add(tower);
  g.add(box(14, 6, 14, toon(PAL.metal), -12, 64, -6));
  const drill = cyl(4, 4, 40, 6, toon(PAL.metal), -12, 6, -6);
  m.spin.push({ obj: drill, axis: 'y', speed: 6 });
  g.add(drill);
  // ore pile + conveyor + shed
  const ore = new THREE.Mesh(new THREE.ConeGeometry(16, 14, 6), toon('#7a5a3e'));
  ore.position.set(22, 11, 16); ore.castShadow = true;
  g.add(ore);
  const conv = box(34, 3, 6, toon(PAL.dark), 6, 14, 4);
  conv.rotation.z = -0.35;
  g.add(conv);
  g.add(box(22, 16, 18, toon(PAL.concrete), 22, 4, -18));
  g.add(roof(22, 7, 18, toon(PAL.rust), 22, 20, -18));
  light(m, box(8, 4, 1, glow(WARM), 22, 10, -8.6), WARM);
  m.height = 70;
  return m;
}

function turbine(m: Model, x: number, z: number, h: number) {
  const g = m.group;
  g.add(cyl(1.8, 3.2, h, 6, toon(PAL.white), x, 0, z));
  g.add(box(6, 6, 12, toon(PAL.white), x, h - 2, z - 2));
  const rotor = new THREE.Group();
  rotor.position.set(x, h + 1, z + 5);
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(2.4, 30, 1), toon(PAL.white));
    blade.position.y = 15;
    const arm = new THREE.Group();
    arm.rotation.z = (i / 3) * Math.PI * 2;
    arm.add(blade);
    rotor.add(arm);
  }
  rotor.add(cyl(2.4, 2.4, 3, 6, toon(PAL.metal)).rotateX(Math.PI / 2));
  g.add(rotor);
  m.spin.push({ obj: rotor, axis: 'z', speed: 2.2 + Math.random() * 0.6 });
}

function generator(): Model {
  const m = base();
  const g = m.group;
  g.add(box(66, 3, 56, toon(PAL.concreteDark)));
  turbine(m, -20, -12, 78);
  turbine(m, 20, -20, 66);
  g.add(box(26, 14, 16, toon(PAL.metal), 14, 3, 16));
  g.add(box(6, 18, 6, toon(PAL.dark), -8, 3, 18));
  g.add(box(6, 18, 6, toon(PAL.dark), 2, 3, 18));
  light(m, box(20, 3, 1, glow(CYAN), 14, 10, 24.2), CYAN);
  m.height = 92;
  return m;
}

function warehouse(): Model {
  const m = base();
  const g = m.group;
  // fortified low wall
  g.add(box(80, 8, 4, toon(PAL.concreteDark), 0, 0, 32));
  g.add(box(80, 8, 4, toon(PAL.concreteDark), 0, 0, -32));
  g.add(box(4, 8, 64, toon(PAL.concreteDark), -40, 0, 0));
  g.add(box(62, 24, 38, toon(PAL.concrete), -4, 0, -6));
  g.add(roof(62, 12, 40, toon(PAL.roofBlue), -4, 24, -6));
  g.add(box(18, 16, 2, toon(PAL.dark), -4, 0, 13.2));
  light(m, box(6, 3, 1, glow(WARM), 18, 17, 13.4), WARM);
  g.add(box(28, 12, 11, toon(PAL.containerRed), 20, 3, 24).rotateY(0.1));
  g.add(box(28, 12, 11, toon(PAL.containerBlue), 26, 3, -26));
  g.add(box(10, 8, 10, toon(PAL.wood), -30, 3, 22));
  m.height = 36;
  return m;
}

function engineering(): Model {
  const m = base();
  const g = m.group;
  g.add(box(72, 3, 60, toon(PAL.concreteDark)));
  g.add(box(46, 20, 32, toon(PAL.white), -10, 3, 6));
  for (let i = 0; i < 3; i++) g.add(roof(14, 8, 32, toon(PAL.roofRed), -26 + i * 15, 23, 6).rotateY(Math.PI / 2));
  light(m, box(34, 4, 1, glow(CYAN), -10, 14, 22.4), CYAN);
  // crane
  const crane = new THREE.Group();
  crane.position.set(24, 0, -16);
  crane.add(lattice(74, 5, 4, toon(PAL.yellow), 3));
  const jib = new THREE.Group();
  jib.position.y = 77;
  jib.add(box(70, 4, 4, toon(PAL.yellow), 18, 0, 0));
  jib.add(box(10, 8, 8, toon(PAL.concreteDark), -14, -2, 0));
  jib.add(box(8, 8, 8, toon(PAL.dark), 0, 2, 0));
  const hook = box(1, 34, 1, toon(PAL.dark), 46, -34, 0);
  jib.add(hook);
  jib.add(box(6, 5, 6, toon(PAL.containerBlue), 46, -40, 0));
  crane.add(jib);
  m.spin.push({ obj: jib, axis: 'y', speed: 0.25 });
  g.add(crane);
  g.add(box(14, 6, 10, toon(PAL.wood), -26, 3, -22));
  m.height = 84;
  return m;
}

function defense(): Model {
  const m = base();
  const g = m.group;
  // wall segments with crenellations
  for (const side of [-1, 1]) {
    g.add(box(34, 22, 10, toon(PAL.concrete), side * 30, 0, 4));
    for (let k = 0; k < 3; k++) g.add(box(6, 5, 10, toon(PAL.concrete), side * (18 + k * 11), 22, 4));
  }
  g.add(box(24, 52, 24, toon(PAL.concrete), 0, 0, 0));
  g.add(box(26, 3, 26, toon(PAL.red), 0, 46, 0));
  g.add(box(30, 14, 30, toon(PAL.concreteDark), 0, 49, 0));
  light(m, box(31, 5, 31, glow(CYAN), 0, 53, 0), CYAN);
  g.add(box(34, 3, 34, toon(PAL.dark), 0, 63, 0));
  light(m, box(3, 4, 3, glow('#ff4a3d'), 0, 66, 0), '#ff4a3d');
  m.height = 70;
  return m;
}

// Both dishes open toward local +Z, tilted upward by half a radian.
export const DISH_TILT = 0.5;

function detection(): Model {
  const m = base();
  const g = m.group;
  g.add(box(56, 3, 56, toon(PAL.concreteDark)));
  g.add(lattice(66, 15, 6, toon(PAL.metal), 3));
  g.add(box(18, 4, 18, toon(PAL.dark), 0, 69, 0));
  const head = new THREE.Group();
  head.position.y = 74;
  const dishMat = new THREE.MeshToonMaterial({ color: PAL.white, gradientMap: toonGradient(), side: THREE.DoubleSide });
  const dish = new THREE.Mesh(new THREE.SphereGeometry(18, 10, 5, 0, Math.PI * 2, 0, Math.PI / 3), dishMat);
  dish.rotation.x = -Math.PI / 2 - DISH_TILT;
  dish.position.set(0, 10, 6);
  dish.castShadow = true;
  head.add(dish);
  head.add(cyl(1.2, 1.2, 14, 4, toon(PAL.metal), 0, 4, 6));
  const emitter = new THREE.Object3D();
  emitter.position.set(0, 14, 14);
  head.add(emitter);
  m.beamFrom = emitter;
  g.add(head);
  m.spin.push({ obj: head, axis: 'y', speed: 0.6 });
  light(m, box(3, 3, 3, glow('#ff4a3d'), 0, 70, 9), '#ff4a3d');
  g.add(box(18, 12, 14, toon(PAL.white), 22, 3, 18));
  light(m, box(10, 3, 1, glow(CYAN), 22, 9, 25.2), CYAN);
  m.height = 100;
  return m;
}

/** Charging bay (stand-in until the Blender model loads): a canopy over robot stalls and battery racks. */
function chargingBay(): Model {
  const m = base();
  const g = m.group;
  g.add(box(84, 1.4, 72, toon(PAL.concreteDark)));
  for (const x of [-40, 28]) for (const z of [-24, 10]) g.add(box(2, 19, 2, toon(PAL.metal), x, 1.4, z));
  g.add(box(74, 2, 40, toon(PAL.roofBlue), -6, 20.4, -7));
  for (const x of [-24, 2]) {
    g.add(box(22, 12, 8, toon(PAL.roofBlue), x, 1.4, 24));
    light(m, box(20, 0.8, 0.4, glow('#7cf29b'), x, 6, 28.2), '#7cf29b');
  }
  g.add(box(12, 10, 10, toon(PAL.concrete), 34, 1.4, 22));
  m.height = 24;
  return m;
}

/** Repair facility (stand-in): a workshop hall and an open bay under a yellow gantry. */
function repairShop(): Model {
  const m = base();
  const g = m.group;
  g.add(box(84, 3, 70, toon(PAL.concreteDark)));
  g.add(box(46, 24, 36, toon(PAL.concrete), -16, 3, -10));
  g.add(roof(46, 6, 38, toon(PAL.roofBlue), -16, 27, -10));
  g.add(box(20, 16, 1, toon(PAL.dark), -16, 3, 8.2));
  for (const [x, z] of [[10, -12], [34, -12], [10, 12], [34, 12]]) g.add(box(1.8, 24, 1.8, toon(PAL.yellow), x, 4.2, z));
  for (const z of [-12, 12]) g.add(box(26, 2, 2, toon(PAL.yellow), 22, 28, z));
  g.add(box(8, 12, 5, toon(PAL.metal), 22, 4.2, 0));
  light(m, box(28, 3, 1, glow(WARM), -16, 22, 8.4), WARM);
  m.height = 30;
  return m;
}

/** Drone landing area (stand-in): a round pad with a landing ring, and a control cabin. */
function dronePad(): Model {
  const m = base();
  const g = m.group;
  g.add(box(88, 1.2, 80, toon(PAL.concreteDark)));
  g.add(cyl(30, 31, 3, 20, toon(PAL.concrete), 0, 1.2, 6));
  g.add(cyl(27, 27, 0.4, 20, toon(PAL.dark), 0, 4.2, 6));
  light(m, cyl(23, 23, 0.4, 20, glow('#e0b13a'), 0, 4.4, 6, true), '#e0b13a');
  g.add(box(18, 12, 14, toon(PAL.white), -30, 1.2, -28));
  light(m, box(12, 3, 0.6, glow(CYAN), -30, 7.5, -20.8), CYAN);
  m.height = 26;
  return m;
}

/** Robot factory (stand-in): an assembly hall with a stack and finished robots outside. */
function robotFactory(): Model {
  const m = base();
  const g = m.group;
  g.add(box(86, 3, 72, toon(PAL.concreteDark)));
  g.add(box(56, 18, 40, toon(PAL.concrete), -8, 3, -8));
  g.add(roof(56, 7, 42, toon(PAL.metal), -8, 21, -8));
  g.add(cyl(2.6, 3.2, 34, 10, toon(PAL.concreteDark), 26, 3, -22));
  for (const x of [8, 15, 22]) g.add(box(5, 9, 4, toon(PAL.white), x, 3, 26));
  light(m, box(36, 3, 0.6, glow(WARM), -8, 10, 12.4), WARM);
  m.height = 34;
  return m;
}

/** Truck depot (stand-in): a two-bay garage with solar panels on its roof, parking lanes and a radio mast. */
function truckDepot(): Model {
  const m = base();
  const g = m.group;
  g.add(box(88, 3, 74, toon(PAL.concreteDark)));
  g.add(box(58, 19, 30, toon(PAL.concrete), -12, 3, -18));
  for (const x of [-27, 3]) {
    g.add(box(22, 14, 1, toon(PAL.dark), x, 3, -2.8));
    light(m, box(18, 1, 0.6, glow(WARM), x, 18.8, -2.4), WARM);
  }
  for (const x of [-31, -12, 7]) g.add(box(17, 1, 24, toon(PAL.containerBlue), x, 24, -18));
  g.add(box(2, 36, 2, toon(PAL.red), 32, 3, -24));
  m.height = 27;
  return m;
}

/** Other models made in Blender, once loaded: the cargo drone, ally drones and trucks (art/vehicles.py), scaffolding and rubble (art/site.py). */
export type PieceKind = 'cargo' | 'drone' | 'truck' | 'scaffold' | 'rubble';
export const PIECE_KINDS: PieceKind[] = ['cargo', 'drone', 'truck', 'scaffold', 'rubble'];
/** A loaded model with its parts sidecar (modelParts.ts), which says which nodes glow, turn or start the scan beam. */
interface Template { root: THREE.Object3D; parts: ModelParts }
const pieceTemplates = new Map<PieceKind, Template>();
export function setPieceTemplate(kind: PieceKind, root: THREE.Object3D, parts: ModelParts) { pieceTemplates.set(kind, { root, parts }); }

/** Spinning parts of a vehicle (rotors, wheels), kept in the group's userData by makeCargo / makeDrone / makeTruck. */
export type Spinner = Model['spin'][number];
export const spinnersOf = (g: THREE.Object3D): Spinner[] => (g.userData.spinners as Spinner[] | undefined) ?? [];

/**
 * A copy of a Blender vehicle: parts marked `team` (material "team" in Blender) take `color`,
 * lights glow in their own colour, or in `color` when it is given.
 */
function fromVehicle(t: Template, color?: string): THREE.Group {
  const g = new THREE.Group();
  const copy = t.root.clone(true);
  g.add(copy);
  const parts = resolveParts(copy, t.parts);
  const lit = new Map<THREE.Object3D, string>(parts.lights.map((l) => [l.mesh, l.color]));
  copy.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    const light = lit.get(mesh);
    if (light) mesh.material = glow(color ?? light);
    else if (mesh.userData.team && color) mesh.material = toonShaded(color);
  });
  g.userData.spinners = parts.spin;
  return g;
}

/** The cargo drone that lands on the drone pad, nose along +X (code-built stand-in: a big ally drone). */
export function makeCargo(): THREE.Group {
  const t = pieceTemplates.get('cargo');
  if (t) return fromVehicle(t);
  const g = makeDrone('#e8e4dc');
  g.scale.setScalar(1.8);
  return g;
}

/** A depot's solar truck, nose along +X (code-built stand-in: a cab, an open bed and a panel on the roof). */
export function makeTruck(): THREE.Group {
  const t = pieceTemplates.get('truck');
  if (t) return fromVehicle(t);
  const g = new THREE.Group();
  g.add(box(26, 3, 15, toon(PAL.metal), -7.6, 4, 0), box(15, 9, 15, toon(PAL.yellow), 13, 4, 0));
  g.add(box(11, 1, 15, toon(PAL.containerBlue), 12, 13.4, 0));
  for (const [x, z] of [[-13, -7], [13, -7], [-13, 7], [13, 7]]) g.add(box(6, 6, 3, toon(PAL.dark), x, 0, z));
  return g;
}

/** Sewer system: a pump house, a grated culvert and big pipes running into the ground. */
function sewer(): Model {
  const m = base();
  const g = m.group;
  g.add(box(80, 2, 60, toon(PAL.concreteDark)));
  g.add(box(30, 18, 22, toon(PAL.concrete), -18, 2, -12));
  g.add(roof(32, 7, 24, toon(PAL.metal), -18, 20, -12));
  light(m, box(10, 4, 1, glow(CYAN), -18, 10, -0.8), CYAN);
  for (const z of [-14, 2]) {
    const pipe = cyl(5, 5, 44, 10, toon(PAL.rust), 18, 8, z);
    pipe.rotation.z = Math.PI / 2; pipe.position.set(14, 8, z);
    g.add(pipe);
    g.add(cyl(6.5, 6.5, 3, 10, toon(PAL.metal), 36, 1, z).rotateZ(Math.PI / 2));
  }
  // culvert grate and manholes
  g.add(box(36, 1, 10, toon(PAL.dark), 0, 2, 22));
  for (let x = -16; x <= 16; x += 4) g.add(box(1, 1.4, 10, toon(PAL.metal), x, 2.2, 22));
  for (const x of [-30, 30]) g.add(cyl(5, 5, 1, 10, toon(PAL.metal), x, 2, 24));
  const fan = new THREE.Group();
  fan.position.set(-18, 27, -12);
  fan.add(box(14, 1, 2, toon(PAL.metal), 0, 0, 0));
  g.add(fan);
  m.spin.push({ obj: fan, axis: 'y', speed: 3 });
  m.height = 28;
  return m;
}

const FACTORY: Record<BuildingType, () => Model> = {
  main_shelter: mainShelter, extractor, generator, warehouse, engineering, defense, detection, charging_bay: chargingBay, repair_shop: repairShop, drone_pad: dronePad, sewer, robot_factory: robotFactory, truck_depot: truckDepot,
};

/**
 * Models made in Blender or Sculta (public/models/<type>.glb, see art/), once loaded: they replace the code-built ones.
 * Their parts sidecar (<type>.parts.json) names the parts: `light` glows, `spin` turns, `beam` is where a scan beam
 * starts, and `values.height` is the roof height.
 */
const templates = new Map<BuildingType, Template>();
export function setModelTemplate(type: BuildingType, root: THREE.Object3D, parts: ModelParts) { templates.set(type, { root, parts }); }
export const hasModelTemplate = (type: BuildingType) => templates.has(type);

function fromTemplate(t: Template): Model {
  const m = base();
  const copy = t.root.clone(true);
  m.group.add(copy);
  m.height = t.parts.values.height ?? m.height;
  const parts = resolveParts(copy, t.parts);
  m.lights.push(...parts.lights);
  m.spin.push(...parts.spin);
  m.beamFrom = parts.beamFrom;
  return m;
}

export function makeModel(type: BuildingType): Model {
  const t = templates.get(type);
  const m = t ? fromTemplate(t) : FACTORY[type]();
  m.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return m;
}

/** Most scaffold tiers ever stacked, whatever the model says (the sidecar's own limit is MIN_TIER, partsFormat.ts). */
const MAX_TIERS = 100;

/** Wooden scaffolding shown around buildings under construction or repair. */
export function makeScaffold(h: number): THREE.Group {
  const t = pieceTemplates.get('scaffold');
  const tier = t?.root.getObjectByName('scaffold_tier'), top = t?.root.getObjectByName('scaffold_top');
  if (t && tier && top) {
    // stack whole tiers, stretched a little so the top lands at h
    const tierH = t.parts.values.tier!;  // required when the scaffold loads (buildingModels.ts)
    const n = Math.min(MAX_TIERS, Math.max(1, Math.round(h / tierH)));
    const k = h / (n * tierH);
    const g = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const c = tier.clone(true);
      c.position.set(0, i * tierH * k, 0);
      c.scale.set(1, k, 1);
      g.add(c);
    }
    const c = top.clone(true);
    c.position.set(0, h, 0);
    g.add(c);
    g.traverse((o) => { o.castShadow = (o as THREE.Mesh).isMesh; });
    return g;
  }
  const g = new THREE.Group();
  const mat = toon(PAL.wood);
  const w = 74, d = 62;
  for (const [x, z] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, d / 2], [0, -d / 2]]) {
    g.add(box(2, h, 2, mat, x, 0, z));
  }
  for (let y = 12; y < h; y += 14) {
    g.add(box(w, 1.6, 2, mat, 0, y, d / 2));
    g.add(box(w, 1.6, 2, mat, 0, y, -d / 2));
    g.add(box(2, 1.6, d, mat, -w / 2, y, 0));
    g.add(box(2, 1.6, d, mat, w / 2, y, 0));
  }
  const brace = box(1.4, Math.hypot(w / 2, h), 1.4, mat, -w / 4, 0, d / 2 + 1);
  brace.rotation.z = Math.atan2(w / 2, h);
  g.add(brace);
  return g;
}

/** A pile of broken concrete left where a building was destroyed. */
export function makeRubble(): THREE.Group {
  const variants = pieceTemplates.get('rubble')?.root.children.filter((o) => o.name.startsWith('rubble_')) ?? [];
  if (variants.length) {
    const g = new THREE.Group();
    const c = variants[Math.floor(Math.random() * variants.length)].clone(true);
    c.position.set(0, 0, 0);
    c.rotation.y = Math.random() * Math.PI * 2;
    c.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.add(c);
    return g;
  }
  const g = new THREE.Group();
  const mats = [toon(PAL.concreteDark), toon(PAL.concrete), toon(PAL.rust), toon(PAL.dark)];
  for (let i = 0; i < 14; i++) {
    const s = 6 + Math.random() * 14;
    const b = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.6, s * 0.8), mats[i % mats.length]);
    b.position.set((Math.random() - 0.5) * 60, s * 0.25, (Math.random() - 0.5) * 50);
    b.rotation.set(Math.random(), Math.random() * 3, Math.random());
    b.castShadow = true;
    g.add(b);
  }
  return g;
}

/** Small drone with a coloured body for bot allies. */
export function makeDrone(color: string): THREE.Group {
  const t = pieceTemplates.get('drone');
  if (t) return fromVehicle(t, color);
  const g = new THREE.Group();
  g.add(box(10, 4, 10, toon(color)));
  for (const [x, z] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) {
    g.add(box(10, 1, 2, toon(PAL.dark), x / 2, 2, z / 2).rotateY(Math.PI / 4));
    const rotor = cyl(5, 5, 0.6, 8, toon('#cfd6de'), x, 3, z);
    g.add(rotor);
  }
  const lamp = box(3, 2, 3, glow(color), 0, -2, 0);
  g.add(lamp);
  return g;
}
