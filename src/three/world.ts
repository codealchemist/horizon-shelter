// The 3D world: the overview of the whole city, and the map (one area seen straight down).
// It reads the game state every frame and never changes it. The only input it
// handles is a tap on a sector in the overview, which the UI turns into "open the map there";
// on the map, the 2D canvas on top (render.ts) draws the information and takes the taps.
import * as THREE from 'three';
import { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { batteryMarker, ChargingRows, drawLowBattery } from '../batteryMarkers';
import { droneTargets } from '../bots';
import {
  BuildingType,
  DISASTER_DEFS,
  DisasterId,
  HOME,
  inRect,
  PLOT_SIZE,
  SECTOR_RECTS,
  SectorId,
  SECTORS,
  WORLD,
} from '../config';
import { defenseRadius } from '../domes';
import { lakeLevel, REGION_LEVEL, smooth } from '../ground';
import { t } from '../i18n';
import { iconImage, iconize } from '../icons';
import { hasSignal } from '../orders';
import { bootProgress, carrierOf, truckFor } from '../pickup';
import { Region, regionRect } from '../regions';
import { activeEvents, forecast, regionName } from '../sim';
import {
  Building,
  dronePose,
  emergencyRepair,
  flat,
  GameState,
  hpFrac,
  isActive,
  isBuilt,
  LAND,
  landBounds,
  personColor,
  plotOf,
  sectorAt,
  sewerGuard,
  struckSectors,
} from '../state';
import { isParked } from '../trucks';
import { loadBuildingModels, loadPieceModels } from './buildingModels';
import { Crowd } from './crowd';
import { DisasterFX, glowSprite, glowTexture } from './fx';
import {
  DISH_TILT,
  glow,
  LIGHT_OFF,
  makeCargo,
  makeDrone,
  makeModel,
  makeRubble,
  makeScaffold,
  makeTruck,
  Model,
  PieceKind,
  spinnersOf,
} from './models';
import { loadScenery } from './scenery';
import {
  buildClouds,
  buildMountains,
  buildSky,
  buildTerrain,
  heightAt,
  OX,
  OZ,
  padHeight,
  toonGradient,
} from './terrain';

export type Quality = 'high' | 'low';

/** Seconds the overview camera takes to fly to another area (World3D.flyTo). */
const FLIGHT_SEC = 1.1;

interface Entry { b: Building; model: Model; scaffold: THREE.Group | null; root: THREE.Group; smokeT: number; tilt: number }
interface Holo { sector: SectorId; fence: THREE.Mesh; mat: THREE.ShaderMaterial; outline: Line2; hover: Line2; wing: number; region?: string }

const DRONE_COLORS = ['#4ee1c1', '#ffb347', '#ff6b9d'];
const MAX_PEOPLE = 220;
/** Models are drawn a bit larger than their plot so they read from the overview camera. */
const MODEL_SCALE = 1.3;
/** People are exaggerated so you can still tell who is outside from far away. */
const PERSON_SCALE = 1.8;
/** How high a helper holds the damaged robot it carries, and how far a damaged one tips over. */
const CARRY_HEIGHT = 30;
const FALLEN = Math.PI / 2.4;
/** Where a damaged robot lies on a truck: this far behind the truck's middle (its feet), and this high, on the bed. */
const BED = { back: 25, height: 14 };
/** Parked trucks stand on the depot's slab, this far above the ground around it. */
const SLAB = 4;
/** Walk cycle radians per world unit walked: one step about every 12 units. */
const WALK_CYCLE = 0.26;
const PAD_GEO = new THREE.CylinderGeometry(PLOT_SIZE * 0.47, PLOT_SIZE * 0.5, 6, 8);
const PAD_MAT = new THREE.MeshLambertMaterial({ color: '#7d786c' });
/** The corner preview of the overview, shown beside the map: frames per second, and pixels per CSS pixel. */
const PIP_FPS = 8;
const PIP_RES = 0.5;
/** The sun's shadows are drawn again this often (what casts them moves slowly), not on every frame. */
const SHADOW_FPS = 20;

/** The map camera: the map point at the middle of the screen, and CSS pixels per map unit (render.ts `cam`). */
export interface MapView { x: number; y: number; zoom: number }

/** The no-signal icon on a dark disc, seen through buildings. */
function noSignalMaterial() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const img = iconImage('antenna-bars-off', '#ff5d5d');
  const draw = () => {
    const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(8,10,14,0.8)';
    g.beginPath(); g.arc(32, 32, 31, 0, Math.PI * 2); g.fill();
    g.drawImage(img, 10, 10, 44, 44);
    map.needsUpdate = true;
  };
  if (img.complete) draw(); else img.addEventListener('load', draw, { once: true });
  return new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, fog: false });
}

export class World3D {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private outline: OutlineEffect;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(24, 1, 10, 16000);
  /**
   * The map: straight down with no perspective, so a map point lands on the same screen spot as on the 2D canvas
   * whatever its height, and the canvas overlays line up without projecting anything.
   */
  private mapCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 10, 8000);
  /** Set while the map is open (see setMapView). */
  private map: MapView | null = null;
  /** The corner preview, drawn a few times a second while the map is open. Hidden on phones (no size: not drawn). */
  private pip: {
    canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; last: number;
    /** Off-screen image it is drawn into, read back without waiting on the GPU (busy until it arrives). */
    target: THREE.WebGLRenderTarget | null; busy: boolean;
    /** The pixels read back, and the picture shown: made once per size. */
    px: Uint8Array; img: ImageData;
  } | null = null;
  /** Canvas size in CSS pixels. */
  private size = { w: 1, h: 1 };
  /**
   * Overview framing. `pitch`: degrees the camera looks down; `yaw`: degrees turned off the front; `fov`: vertical lens angle.
   * `sky`: share of the screen height above the horizon. The horizon lands at that height when tan(pitch) / tan(fov / 2) = 1 - 2 * sky,
   * so `fov` is derived from `pitch` and `sky`; the distance is then the closest that fits the whole city below the horizon.
   * `front`: map y (0 = back edge, WORLD.h = front edge) that must stay on screen; land in front of it may crop at the bottom.
   * `look`: degrees the camera is turned up (+) or down (-) after framing, from the same spot: more sky or more ground.
   */
  camCfg = { pitch: 16, yaw: -8.8, sky: 0.2, front: WORLD.h, look: 0 };
  /** Moves from the framed spot (see Theme.view): zoom toward the middle of the city, then sideways, forward, up. */
  camMove = { zoom: 1, side: 0, forward: 0, height: 0 };
  /** Where fitCamera put the camera, before camMove. */
  private camFit = new THREE.Vector3();
  private camBase = new THREE.Vector3();
  private camTarget = new THREE.Vector3(0, 20, -40);
  private sun = new THREE.DirectionalLight('#fff0d4', 2.3);
  private hemi = new THREE.HemisphereLight('#c9d6e3', '#6b5a45', 1.15);
  private sky = buildSky();
  private clouds = buildClouds();
  private fx: DisasterFX;
  private resolution = new THREE.Vector2(1, 1);
  private entries = new Map<string, Entry>();
  private ruins = new Map<string, { g: THREE.Group; wave: number }>();
  private people: Crowd;
  private padCrates: THREE.InstancedMesh;
  /** Per person: facing (radians) and walk cycle phase, for turning and swinging the legs. */
  private gait = new Map<number, { heading: number; phase: number }>();
  private rings: THREE.InstancedMesh;
  private disp = new Map<number, THREE.Vector3>();
  private drones: THREE.Group[] = [];
  /** Trucks by id: the model, and its heading (radians, 0 = nose toward +X). */
  private trucks = new Map<number, { g: THREE.Group; heading: number }>();
  private domes = new Map<string, THREE.Mesh>();
  private domeMat: THREE.ShaderMaterial;
  private beams = new Map<string, THREE.Mesh>();
  private beamMat: THREE.ShaderMaterial;
  private holos: Holo[] = [];
  private labels = new Map<string, HTMLElement>();
  private smoke: THREE.Points;
  private smokeState: { p: THREE.Vector3; v: THREE.Vector3; life: number }[] = [];
  private fire: THREE.Sprite[] = [];
  private dummy = new THREE.Object3D();
  private fxLevel = 0;
  private alertLevel = 0;
  private hover: string | null = null;
  private quality: Quality = 'high';
  private ready = false;
  /** When the shadows were last drawn (ms); 0: draw them on the next frame. */
  private shadowsAt = 0;

  onSectorTap: (sector: SectorId, x: number, y: number) => void = () => {};
  /** The land that exists (starting map and claimed regions): the ground covers it. Offered land is not drawn. */
  private land = HOME;
  /** What the overview frames: the starting land ('home') or one claimed region (by id). See flyTo. */
  focusId = 'home';
  /** A camera move between two framings, eased over FLIGHT_SEC. */
  private flight: { from: THREE.Vector3; to: THREE.Vector3; t: number } | null = null;
  private landKey = '';
  private terrain: THREE.Mesh;
  private scenery: THREE.Group | null = null;
  private horizon: THREE.Group;
  /** Lakes, acid pools and steam vents of the regions shown. */
  private landDecor = new THREE.Group();
  private vents: { x: number; y: number; h: number; t: number }[] = [];
  private steam: THREE.Points;
  private steamState: { p: THREE.Vector3; v: THREE.Vector3; life: number; acid: boolean }[] = [];
  private seenHazards = 0;
  /** Area shown on the map, outlined in the overview (e.g. in the corner preview). */
  highlight: { sector: SectorId; wing: number; region?: string } | null = null;

  constructor(canvas: HTMLCanvasElement, private labelLayer: HTMLElement, private getPreviewFx: () => DisasterId[]) {
    this.canvas = canvas;
    this.batteries.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none';
    this.labelLayer.appendChild(this.batteries);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // see refreshShadows
    this.outline = new OutlineEffect(this.renderer, { defaultThickness: 0.0042, defaultColor: [0.09, 0.07, 0.06], defaultAlpha: 0.9 });

    const sc = this.scene;
    sc.fog = new THREE.FogExp2('#aeb8b6', 0.00011);
    this.horizon = buildMountains();
    sc.add(this.sky.mesh, this.horizon, this.clouds, this.hemi, this.landDecor);
    this.terrain = buildTerrain();
    sc.add(this.terrain);
    this.loadScenery();
    loadBuildingModels((type) => this.swapModels(type));
    loadPieceModels((kind) => this.swapPieces(kind));

    this.sun.position.set(-1000, 950, -250);
    this.sun.target.position.set(0, 0, 0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sh = this.sun.shadow.camera;
    sh.left = -1050; sh.right = 1050; sh.top = 900; sh.bottom = -900; sh.near = 100; sh.far = 3200;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 1.2;
    sc.add(this.sun, this.sun.target);

    this.fx = new DisasterFX(this.resolution);
    sc.add(this.fx.group);

    // people: the Blender survivor once loaded, capsules until then
    this.people = new Crowd(MAX_PEOPLE);
    this.people.load(() => this.requestRedraw?.());
    sc.add(this.people.group, this.noSignal);
    this.padCrates = new THREE.InstancedMesh(new THREE.BoxGeometry(14, 12, 14), new THREE.MeshLambertMaterial({ color: '#ad713d' }), 3);
    this.padCrates.castShadow = true;
    this.padCrates.count = 0;
    sc.add(this.padCrates);
    const rm = new THREE.MeshBasicMaterial({ color: '#ff4646', transparent: true, opacity: 0.8, depthWrite: false });
    rm.userData.outlineParameters = { visible: false };
    this.rings = new THREE.InstancedMesh(new THREE.TorusGeometry(9, 1.4, 4, 16).rotateX(Math.PI / 2), rm, MAX_PEOPLE);
    this.rings.frustumCulled = false;
    sc.add(this.rings);

    this.domeMat = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color('#5ff0ff') }, opacity: { value: 0.55 }, time: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `varying vec3 vN; varying vec3 vV; varying float vY;
        void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vY = position.y;
          vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `uniform vec3 color; uniform float opacity; uniform float time; varying vec3 vN; varying vec3 vV; varying float vY;
        void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.5);
          float hex = step(0.92, fract(vY * 6.0 - time * 0.4));
          gl_FragColor = vec4(color, (f * 0.6 + hex * 0.08) * opacity); }`,
    });
    this.domeMat.userData.outlineParameters = { visible: false };
    this.beamMat = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color('#6ff5ff') }, opacity: { value: 0.3 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `varying float vT; void main(){ vT = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 color; uniform float opacity; varying float vT; void main(){ gl_FragColor = vec4(color, pow(vT, 1.6) * opacity); }`,
    });
    this.beamMat.userData.outlineParameters = { visible: false };

    // smoke from damaged buildings
    const n = 360;
    const sp = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { this.smokeState.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0 }); sp[i * 3 + 1] = -999; }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.smoke = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#3b3733', size: 30, map: glowTexture(), transparent: true, opacity: 0.55, depthWrite: false }));
    this.smoke.frustumCulled = false;
    sc.add(this.smoke);
    // steam from acid geysers (and their eruptions), pale green
    const sn = 240;
    const stp = new Float32Array(sn * 3);
    for (let i = 0; i < sn; i++) { this.steamState.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, acid: true }); stp[i * 3 + 1] = -999; }
    const stg = new THREE.BufferGeometry();
    stg.setAttribute('position', new THREE.BufferAttribute(stp, 3));
    this.steam = new THREE.Points(stg, new THREE.PointsMaterial({ color: '#cfe9a0', size: 34, map: glowTexture(), transparent: true, opacity: 0.5, depthWrite: false }));
    this.steam.frustumCulled = false;
    sc.add(this.steam);
    for (let i = 0; i < 12; i++) { const f = glowSprite('#ff7a2e', 50, 0.85); f.visible = false; sc.add(f); this.fire.push(f); }

    this.buildHolograms();
    this.buildSectorUi();
    this.bindInput();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    this.setQuality('high');
    this.ready = true;
  }

  // ── Setup ─────────────────────────────────────────────────────────────────

  /**
   * Perspective: how steeply the framed camera looks down (degrees). The lens widens with it so the sky stays
   * at the top fifth, and the camera moves in to fit the city: low = narrow lens from far away, high = wide lens up close.
   */
  setPerspective(deg: number) {
    this.requestRedraw?.();
    this.camCfg.pitch = Math.min(30, Math.max(8, deg));
    this.fitCamera();
  }

  /** Turn the camera up (+) or down (-) by this many degrees from where it stands; nothing else moves. */
  setLook(deg: number) {
    this.requestRedraw?.();
    this.camCfg.look = Math.min(20, Math.max(-20, deg));
    this.aimCamera();
  }

  /** Point the camera along its framing direction, turned up or down by `look`. */
  /** Move the camera from its framed spot (no re-framing). */
  setCameraMove(m: Partial<World3D['camMove']>) {
    this.requestRedraw?.();
    Object.assign(this.camMove, m);
    this.camMove.zoom = Math.min(4, Math.max(1, this.camMove.zoom));
    this.moveCamera();
  }

  private moveCamera() {
    const { zoom, side, forward, height } = this.camMove;
    const y = THREE.MathUtils.degToRad(this.camCfg.yaw);
    // `flatBack` points from the city towards the camera, along the ground
    const flatBack = new THREE.Vector3(Math.sin(y), 0, Math.cos(y));
    const right = new THREE.Vector3(flatBack.z, 0, -flatBack.x);
    // zoom: move straight towards the middle of the city (zoom 2 = halfway there), keeping the view direction
    const L = this.frame();
    const mid = new THREE.Vector3((L.x0 + L.x1) / 2, 0, (L.z0 + L.z1) / 2);
    this.camBase.copy(mid).addScaledVector(this.camFit.clone().sub(mid), 1 / zoom)
      .addScaledVector(right, side)
      .addScaledVector(flatBack, -forward);
    this.camBase.y = Math.max(8, this.camBase.y + height);
    this.aimCamera();
  }

  private aimCamera() {
    const { pitch, yaw, look } = this.camCfg;
    const p = THREE.MathUtils.degToRad(pitch - look), y = THREE.MathUtils.degToRad(yaw);
    const dir = new THREE.Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p));
    // look a little further out than the camera's own position so the sway in draw() keeps the same aim
    this.camTarget.copy(this.camBase).addScaledVector(dir, -1000);
  }

  /** Camera angle in degrees around the city (0 = straight from the front); re-frames at once. */
  setAngle(deg: number) {
    this.requestRedraw?.();
    this.camCfg.yaw = Math.min(45, Math.max(-45, deg));
    this.fitCamera();
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.renderer.shadowMap.enabled = q === 'high';
    this.sun.castShadow = q === 'high';
    this.shadowsAt = 0;
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
    this.resize();
  }

  /**
   * Show the map, centred on a map point, instead of the overview (null: back to the overview).
   * Called every frame while the map is open, so it follows the map's pan and zoom.
   */
  setMapView(v: MapView | null) {
    const changed = !!v !== !!this.map;
    this.map = v && { x: v.x, y: v.y, zoom: v.zoom };
    if (changed) { this.fitCamera(); if (this.pip) this.pip.last = 0; } // the overview is framed for the preview while the map is open
  }

  /** The canvas for the corner preview: the overview at a low frame rate and resolution, while the map is open. */
  setPreview(canvas: HTMLCanvasElement) {
    this.pip = { canvas, ctx: canvas.getContext('2d')!, last: 0, target: null, busy: false, px: new Uint8Array(), img: new ImageData(1, 1) };
    new ResizeObserver(() => {
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(r.width * PIP_RES));
      canvas.height = Math.max(1, Math.round(r.height * PIP_RES));
      if (this.map) { this.fitCamera(); this.requestRedraw?.(); }
    }).observe(canvas);
  }

  /** True while the preview is on screen (it has no size when hidden, e.g. on phones). */
  private get pipShown() { return !!this.pip && this.pip.canvas.clientWidth > 1; }

  requestRedraw?: () => void;

  resize() {
    const r = this.canvas.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 2 : 1);
    this.requestRedraw?.();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(r.width, r.height, false);
    this.resolution.set(r.width * dpr, r.height * dpr);
    this.size = { w: r.width, h: r.height };
    this.fitCamera();
  }

  /** Frame the city: the closest camera that fits it below the band of sky, with its front edge near the bottom of the screen. */
  fitCamera() {
    this.flight = null;
    const { pitch, yaw, sky } = this.camCfg;
    // While the map is open the overview only shows in the corner preview, so it is framed for the preview's shape.
    const pip = this.pip?.canvas;
    this.camera.aspect = this.map && pip && pip.clientWidth > 1 ? pip.clientWidth / pip.clientHeight : this.size.w / this.size.h;
    const rad = THREE.MathUtils.degToRad;
    const horizonY = 1 - 2 * sky; // where the horizon lands, in screen units (-1 bottom … 1 top)
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(rad(pitch)) / horizonY));
    const dir = new THREE.Vector3(Math.sin(rad(yaw)) * Math.cos(rad(pitch)), Math.sin(rad(pitch)), Math.cos(rad(yaw)) * Math.cos(rad(pitch)));
    const top = horizonY - 0.05; // keep the city just under the horizon
    const corners: THREE.Vector3[] = [];
    const L = this.frame();
    for (const x of [L.x0, L.x1]) for (const z of [L.z0, L.z1]) for (const y of [0, 120]) corners.push(new THREE.Vector3(x, y, z));
    // On tall (portrait) screens let the outer edges crop so the city isn't tiny; the map has the detail.
    const sideCrop = this.camera.aspect < 1 ? 1 + (1 - this.camera.aspect) * 1.1 : 1;
    const bottom = -0.95;
    // For each horizontal distance d: centre the city sideways, then pick the height that puts the lowest
    // front point (the nearer corner when the camera is turned) on `bottom`. Then move in as close as the city allows.
    const halfTan = Math.tan(rad(this.camera.fov / 2));
    const front = new THREE.Vector3((L.x0 + L.x1) / 2, 0, L.z1);
    const back = new THREE.Vector3(Math.sin(rad(yaw)), 0, Math.cos(rad(yaw)));
    const right = new THREE.Vector3(back.z, 0, -back.x);
    const look = () => {
      this.camTarget.copy(this.camera.position).sub(dir);
      this.camera.lookAt(this.camTarget);
      this.camera.updateMatrixWorld();
      this.camera.updateProjectionMatrix();
    };
    const fl = new THREE.Vector3(L.x0, 0, front.z), fr = new THREE.Vector3(L.x1, 0, front.z);
    const lowest = () => Math.min(fl.clone().project(this.camera).y, fr.clone().project(this.camera).y, front.clone().project(this.camera).y);
    const place = (d: number) => {
      this.camera.position.copy(front).addScaledVector(back, d).setY(d * Math.tan(rad(pitch) + Math.atan(-bottom * halfTan)));
      look();
      for (let round = 0; round < 2; round++) {
        // slide sideways until the two front corners sit symmetrically
        for (let i = 0; i < 4; i++) {
          const m = (fl.clone().project(this.camera).x + fr.clone().project(this.camera).x) / 2;
          this.camera.position.addScaledVector(right, m * d * halfTan * this.camera.aspect);
          look();
        }
        // a higher camera sees the ground lower on screen: search the height that puts the lowest front point on `bottom`
        let hLo = 5, hHi = d * 4 + 400;
        for (let i = 0; i < 24; i++) {
          const mid = (hLo + hHi) / 2;
          this.camera.position.y = mid; look();
          if (lowest() < bottom) hHi = mid; else hLo = mid;
        }
        this.camera.position.y = hLo; look();
      }
    };
    const fits = (d: number) => {
      place(d);
      // p.z < 1: in front of the camera. The front corners are bare Lowlands edge: they may crop a little at the sides.
      return corners.every((c) => { const p = c.clone().project(this.camera); return p.z < 1 && Math.abs(p.x) < (c.z > 0 ? 1.1 : 0.98) * sideCrop && p.y > -0.98 && p.y < top; });
    };
    let lo = 50, hi = 50;
    while (!fits(hi) && hi < 20000) hi *= 1.5;
    while (hi - lo > 5) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    place(hi);
    this.camFit.copy(this.camera.position);
    this.moveCamera();
  }

  /** The land to frame, in scene coordinates; `front` (Graphics) trims the near edge as it does on the starting map. */
  private frame() {
    const reg = this.focusId === 'home' ? undefined : LAND.regions.find((r) => r.id === this.focusId);
    const L = reg ? regionRect(reg) : HOME;
    const trim = this.focusId === 'home' ? WORLD.h - this.camCfg.front : 0;
    return { x0: L.x - OX, x1: L.x + L.w - OX, z0: L.y - OZ, z1: L.y + L.h - OZ - trim };
  }

  /**
   * Frame the starting land ('home') or a claimed region in the overview, flying the camera there. The ground,
   * buildings and props everywhere else stay as they are; only the camera moves.
   */
  flyTo(id: string) {
    const from = this.camBase.clone();
    this.focusId = id;
    this.fitCamera();
    this.flight = { from, to: this.camBase.clone(), t: 0 };
    this.camBase.copy(from);
    this.aimCamera();
  }

  private rectLoop(r: { x: number; y: number; w: number; h: number }, inset: number, lift: number) {
    const pts: number[] = [];
    const path: [number, number][] = [];
    const x0 = r.x + inset, x1 = r.x + r.w - inset, y0 = r.y + inset, y1 = r.y + r.h - inset;
    const step = 20;
    for (let x = x0; x < x1; x += step) path.push([x, y0]);
    for (let y = y0; y < y1; y += step) path.push([x1, y]);
    for (let x = x1; x > x0; x -= step) path.push([x, y1]);
    for (let y = y1; y > y0; y -= step) path.push([x0, y]);
    path.push([x0, y0]);
    for (const [x, y] of path) pts.push(x - OX, heightAt(x, y) + lift, y - OZ);
    return { pts, path };
  }

  private buildHolograms() {
    for (const sector of SECTORS) SECTOR_RECTS[sector].forEach((r, wing) => this.addHolo(sector, r, wing));
  }

  /** The red fence that rises round an area under threat (and its hover outline). */
  private addHolo(sector: SectorId, r: { x: number; y: number; w: number; h: number }, wing: number, region?: string) {
    {
      {
        const { pts, path } = this.rectLoop(r, 14, 2);
        // fence: vertical ribbon along the outline, fading upward
        const pos: number[] = [], uv: number[] = [], idx: number[] = [];
        let along = 0;
        path.forEach(([x, y], i) => {
          if (i > 0) along += Math.hypot(x - path[i - 1][0], y - path[i - 1][1]);
          const h = heightAt(x, y);
          pos.push(x - OX, h + 1, y - OZ, x - OX, h + 46, y - OZ);
          uv.push(along / 40, 0, along / 40, 1);
          if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
        });
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx);
        const mat = new THREE.ShaderMaterial({
          uniforms: { color: { value: new THREE.Color('#ff4b3e') }, opacity: { value: 0 }, time: { value: 0 } },
          transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
          vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
          fragmentShader: `uniform vec3 color; uniform float opacity; uniform float time; varying vec2 vUv;
            void main(){ float fade = pow(1.0 - vUv.y, 1.4);
              float scan = 0.55 + 0.45 * step(0.5, fract(vUv.y * 7.0 - time * 1.5));
              float edge = step(0.93, 1.0 - vUv.y) * 0.8;
              gl_FragColor = vec4(color, (fade * scan + edge) * opacity); }`,
        });
        mat.userData.outlineParameters = { visible: false };
        const fence = new THREE.Mesh(geo, mat);
        fence.visible = false;
        this.scene.add(fence);
        const outline = this.line(pts, '#ff5a4a', 3);
        outline.visible = false;
        this.scene.add(outline);
        // hover outline
        const hover = this.line(this.rectLoop(r, 6, 3).pts, '#7ff3ff', 2.5);
        hover.visible = false;
        this.scene.add(hover);
        this.holos.push({ sector, wing, fence, mat, outline, hover, region });
      }
    }
  }

  private line(pts: number[], color: string, width: number) {
    const geo = new LineGeometry();
    geo.setPositions(pts);
    const mat = new LineMaterial({ color: new THREE.Color(color).getHex(), linewidth: width, transparent: true, depthWrite: false });
    mat.resolution = this.resolution;
    const l = new Line2(geo, mat);
    l.computeLineDistances();
    l.frustumCulled = false;
    return l;
  }

  /** HTML labels (one per sector wing) that float over the scene and open the map. */
  private buildSectorUi() {
    for (const sector of SECTORS) {
      SECTOR_RECTS[sector].forEach((_r, i) => {
        const el = document.createElement('button');
        el.className = 'sector-label';
        el.dataset.sector = sector;
        el.dataset.wing = String(i);
        el.addEventListener('click', () => {
          const r = SECTOR_RECTS[sector][i];
          this.onSectorTap(sector, r.x + r.w / 2, r.y + r.h / 2);
        });
        el.addEventListener('pointerenter', () => (this.hover = sector));
        el.addEventListener('pointerleave', () => (this.hover = null));
        this.labelLayer.appendChild(el);
        this.labels.set(`${sector}:${i}`, el);
      });
    }
  }

  private updateHover() {
    const selected = this.highlight;
    for (const h of this.holos) {
      h.hover.visible = this.hover === (h.region ?? h.sector) ||
        (selected?.sector === h.sector && selected.wing === h.wing && selected.region === h.region);
    }
  }

  private bindInput() {
    const pick = (e: PointerEvent) => {
      const r = this.canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, this.camera);
      // Intersect the height field by refining a horizontal plane a few times.
      let h = 0;
      const p = new THREE.Vector3();
      for (let k = 0; k < 4; k++) {
        if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -h), p)) return null;
        h = heightAt(p.x + OX, p.z + OZ);
      }
      const x = p.x + OX, y = p.z + OZ;
      const region = LAND.regions.find((r) => inRect(regionRect(r), x, y));
      if (region) return { x, y, sector: region.climate, region: region.id };
      if (!inRect(HOME, x, y)) return null;
      return { x, y, sector: sectorAt(x, y) };
    };
    let down: { x: number; y: number } | null = null;
    this.canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const hit = pick(e);
      this.hover = hit?.region ?? hit?.sector ?? null;
      this.canvas.style.cursor = hit ? 'pointer' : 'default';
    });
    this.canvas.addEventListener('pointerleave', () => (this.hover = null));
    this.canvas.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) { down = null; return; }
      down = null;
      const hit = pick(e);
      if (hit) this.onSectorTap(hit.sector, hit.x, hit.y);
    });
  }

  // ── Per-frame sync ────────────────────────────────────────────────────────

  draw(s: GameState, dt: number, time: number) {
    if (!this.ready || this.canvas.clientWidth < 2) return; // hidden (e.g. no preview on phones)
    this.syncLand(s);
    const events = [...new Set([...activeEvents(s), ...this.getPreviewFx()])];
    this.fxLevel += ((events.length ? 1 : 0) - this.fxLevel) * Math.min(1, dt * 1.2);
    const fc = forecast(s);
    const alert = s.wave.phase === 'alert' || (fc.revealed && !s.wave.impactTriggered && s.wave.phase !== 'prep') ? 1 : 0;
    this.alertLevel += (alert - this.alertLevel) * Math.min(1, dt * 0.8);

    this.syncBuildings(s, dt, time);
    this.syncTrucks(s, dt); // before the robots: some lie on a truck
    this.syncPeople(s, dt, time, events);
    this.syncNoSignal(s);
    this.syncPadCrates(s);
    this.syncDrones(s, dt, time);
    this.syncCargo(s, dt, time);
    this.syncCoverage(s, time);
    this.syncBeams(s, fc.revealed && !s.wave.impactEnded);
    this.syncHolograms(s, time, fc.revealed && !s.wave.impactEnded ? fc.riskSectors : [], events);
    this.updateSmoke(dt);
    this.updateSteam(s, dt);

    const foreshadow = fc.revealed && !s.wave.impactTriggered ? s.wave.events : [];
    this.fx.floodGuard = sewerGuard(s).average;
    this.fx.update(dt, time, events, this.fxLevel, foreshadow);
    this.applyMood(s, events);

    for (const c of this.clouds.children) {
      if (dt > 0) c.position.x += (c.userData.speed as number) * dt * (1 + this.fxLevel * 2);
      if (c.position.x > 2100) c.position.x = -2100;
    }
    this.updateHover();

    // camera: a flight between framings, then gentle idle drift + shake
    if (this.flight && dt > 0) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / FLIGHT_SEC);
      const e = smooth(0, 1, f.t);
      // arc up a little on the way, so the camera rises over the land between
      this.camBase.lerpVectors(f.from, f.to, e).setY(this.camBase.y + Math.sin(Math.PI * e) * f.from.distanceTo(f.to) * 0.15);
      this.aimCamera();
      if (f.t >= 1) { this.camBase.copy(f.to); this.aimCamera(); this.flight = null; }
    }
    const sh = this.fx.shake;
    const shake = sh > 0 && dt > 0 ? new THREE.Vector3((Math.random() - 0.5) * 16 * sh, (Math.random() - 0.5) * 10 * sh, 0) : new THREE.Vector3();
    this.camera.position.copy(this.camBase).add(shake);
    this.camera.position.x += Math.sin(time * 0.05) * 18;
    this.camera.lookAt(this.camTarget);

    this.refreshShadows(dt);
    if (!this.map) {
      this.render(this.camera);
      this.placeLabels(s, this.drawBatteries(s));
      return;
    }
    const now = performance.now();
    const pip = this.pip;
    if (pip && this.pipShown) {
      // A paused redraw may be the last frame. Retry after any outstanding pixel read.
      if (dt === 0) pip.last = 0;
      if (!pip.busy && (!pip.last || now - pip.last >= 1000 / PIP_FPS)) {
        pip.last = now;
        this.drawPreview();
      }
    }
    this.drawMap(shake);
  }

  private syncPadCrates(s: GameState) {
    const pad = s.buildings.find((b) => b.type === 'drone_pad' && isBuilt(b) && b.hp > 0);
    const n = Math.min(3, pad?.cargo.length ?? 0);
    this.padCrates.count = n;
    if (pad && n) {
      const p = plotOf(pad), h = heightAt(p.x - OX, p.y - OZ) + 8;
      for (let i = 0; i < n; i++) {
        const x = p.x - OX + ((i % 2) - 0.5) * 17;
        const z = p.y - OZ + (Math.floor(i / 2) - 0.5) * 17;
        this.dummy.position.set(x, h + Math.floor(i / 2) * 12, z);
        this.dummy.rotation.set(0, i % 2 ? 0.25 : -0.25, 0);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        this.padCrates.setMatrixAt(i, this.dummy.matrix);
      }
    }
    this.padCrates.instanceMatrix.needsUpdate = true;
  }

  /**
   * The shadows don't depend on the camera, so the overview, the map and the preview share them. A paused redraw (dt 0)
   * may be the last frame, so it always draws them.
   */
  private refreshShadows(dt: number) {
    const now = performance.now();
    if (dt > 0 && this.shadowsAt && now - this.shadowsAt < 1000 / SHADOW_FPS - 4) return; // 4 ms: frames never land exactly on time
    this.shadowsAt = now;
    this.renderer.shadowMap.needsUpdate = true;
  }

  private render(cam: THREE.Camera) {
    if (this.quality === 'high') this.outline.render(this.scene, cam);
    else this.renderer.render(this.scene, cam);
  }

  /**
   * The overview, small, into the corner preview. It is drawn off-screen and read back asynchronously: copying the
   * 3D canvas straight into the preview's 2D canvas would make the browser wait for the GPU every time.
   */
  private drawPreview() {
    const pip = this.pip!;
    const w = pip.canvas.width, h = pip.canvas.height;
    if (!pip.target || pip.target.width !== w || pip.target.height !== h) {
      pip.target?.dispose();
      pip.target = new THREE.WebGLRenderTarget(w, h);
      pip.target.texture.colorSpace = THREE.SRGBColorSpace; // stored like the screen, so the bytes read back are ready to show
      pip.px = new Uint8Array(w * h * 4);
      pip.img = new ImageData(w, h);
    }
    const { target, px, img } = pip;
    const res = this.resolution.clone();
    this.resolution.set(w, h); // line widths are in pixels of the image they are drawn into
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera); // no ink outlines: too fine to see at this size, and they double the work
    this.renderer.setRenderTarget(null);
    this.resolution.copy(res);
    pip.busy = true;
    this.renderer.readRenderTargetPixelsAsync(target, 0, 0, w, h, px)
      .then(() => {
        const row = w * 4;
        for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * row, (h - y) * row), y * row); // rows come bottom-up
        pip.ctx.putImageData(img, 0, 0);
      })
      .catch(() => { /* lost context or resized mid-read: the next frame tries again */ })
      .finally(() => {
        pip.busy = false;
        if (!pip.last) this.requestRedraw?.();
      });
  }

  /**
   * The map: straight down over the map camera's point. No sky, clouds or haze, no scan beams (from above they are
   * cones across the whole area) and no coverage domes (the map's Coverage layer draws them); people and drones follow
   * the Workers layer.
   */
  private drawMap(shake: THREE.Vector3) {
    const { x, y, zoom } = this.map!;
    const c = this.mapCam;
    const hw = this.size.w / 2 / zoom, hh = this.size.h / 2 / zoom;
    c.left = -hw; c.right = hw; c.top = hh; c.bottom = -hh;
    c.updateProjectionMatrix();
    const cx = x - OX + shake.x, cz = y - OZ + shake.y;
    c.position.set(cx, 4000, cz);
    c.up.set(0, 0, -1); // screen up = map up (smaller y)
    c.lookAt(cx, 0, cz);
    const fog = this.scene.fog as THREE.FogExp2;
    const density = fog.density;
    fog.density = 0; // haze is for looking across the city; from straight above it only greys the ground
    const hide = [this.sky.mesh, this.clouds, this.noSignal, ...this.beams.values(), ...this.domes.values()];
    for (const o of hide) o.visible = false;
    this.render(c);
    for (const o of hide) o.visible = true;
    fog.density = density;
  }

  /** Where each person outside is drawn (map x and y, as x and z), for the map's markers and taps. */
  get peopleSpots(): ReadonlyMap<number, { x: number; z: number }> { return this.disp; }

  private applyMood(s: GameState, events: DisasterId[]) {
    const m = this.fx.mood(s.wave.phase, this.alertLevel, events, this.fxLevel);
    this.sky.uniforms.top.value.copy(m.top);
    this.sky.uniforms.horizon.value.copy(m.hor);
    this.sky.uniforms.flash.value = this.fx.skyFlash;
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(m.fog);
    fog.density = m.density;
    this.sun.color.copy(m.sun);
    this.sun.intensity = m.sunI + this.fx.skyFlash * 2;
    this.hemi.intensity = m.hemiI + this.fx.skyFlash * 1.5;
    this.hemi.color.copy(m.hor).lerp(new THREE.Color('#ffffff'), 0.5);
    const cloudDark = 0.35 + 0.4 * (1 - Math.min(1, this.alertLevel + this.fxLevel));
    const cm = (this.clouds.children[0]?.children[0] as THREE.Mesh | undefined)?.material as THREE.MeshToonMaterial | undefined;
    cm?.color.setScalar(cloudDark);
  }

  /** A Blender model just loaded: buildings of that type already shown trade their code-built model for it. */
  private swapModels(type: BuildingType) {
    for (const e of this.entries.values()) {
      if (e.b.type !== type) continue;
      e.root.remove(e.model.group);
      e.model = makeModel(type);
      e.root.add(e.model.group);
      this.requestRedraw?.();
    }
  }

  /**
   * A Blender cargo drone, ally drone, truck, scaffold or rubble model just loaded: replace the ones already in the
   * scene (the cargo drone and trucks are made again when next drawn).
   */
  private swapPieces(kind: PieceKind) {
    this.requestRedraw?.();
    if (kind === 'scaffold') {
      for (const e of this.entries.values()) {
        if (!e.scaffold) continue;
        e.root.remove(e.scaffold);
        e.scaffold = makeScaffold(Math.min(80, e.model.height + 8));
        e.root.add(e.scaffold);
      }
    }
    if (kind === 'rubble') {
      for (const r of this.ruins.values()) {
        const g = makeRubble();
        g.position.copy(r.g.position);
        this.scene.remove(r.g);
        this.scene.add(g);
        r.g = g;
      }
    }
    if (kind === 'cargo' && this.cargo) { this.scene.remove(this.cargo); this.cargo = null; }
    if (kind === 'truck') this.clearTrucks();
    if (kind === 'drone') {
      this.drones = this.drones.map((d, i) => {
        const n = makeDrone(DRONE_COLORS[i % DRONE_COLORS.length]);
        n.position.copy(d.position);
        this.scene.remove(d);
        this.scene.add(n);
        return n;
      });
    }
  }

  private syncBuildings(s: GameState, dt: number, time: number) {
    const seen = new Set<string>();
    const strike: DisasterFX['strikeTargets'] = [];
    for (const b of s.buildings) {
      seen.add(b.uid);
      let e = this.entries.get(b.uid);
      const plot = plotOf(b);
      if (!e) {
        const model = makeModel(b.type);
        const root = new THREE.Group();
        root.position.set(plot.x - OX, padHeight(plot.x, plot.y), plot.y - OZ);
        root.scale.setScalar(MODEL_SCALE);
        const pad = new THREE.Mesh(PAD_GEO, PAD_MAT);
        pad.position.y = -2.5;
        pad.receiveShadow = true;
        root.add(pad, model.group);
        this.scene.add(root);
        e = { b, model, scaffold: null, root, smokeT: 0, tilt: (hash(b.uid) - 0.5) * 2 };
        this.entries.set(b.uid, e);
        const ruinKey = `${b.sector}:${b.slotIndex}`;
        const ruin = this.ruins.get(ruinKey);
        if (ruin) { this.scene.remove(ruin.g); this.ruins.delete(ruinKey); }
      }
      e.b = b;
      const built = isBuilt(b);
      const hp = hpFrac(b);
      const staffed = isActive(b);
      // construction: rises out of its scaffolding
      e.model.group.scale.y = built ? 1 : 0.12 + 0.88 * b.progress;
      const needScaffold = !built || b.repairing;
      if (needScaffold && !e.scaffold) { e.scaffold = makeScaffold(Math.min(80, e.model.height + 8)); e.root.add(e.scaffold); }
      if (!needScaffold && e.scaffold) { e.root.remove(e.scaffold); e.scaffold = null; }
      // lights only on while someone is working there
      for (const l of e.model.lights) l.mesh.material = glow(staffed || b.type === 'main_shelter' ? l.color : LIGHT_OFF);
      if (dt > 0 && staffed) for (const sp of e.model.spin) sp.obj.rotation[sp.axis] += sp.speed * dt;
      // damage: lean + smoke
      e.model.group.rotation.z = built ? (1 - hp) * 0.07 * e.tilt : 0;
      if (built && hp < 0.6 && dt > 0) {
        e.smokeT -= dt;
        if (e.smokeT <= 0) {
          e.smokeT = 0.08 + hp * 0.5;
          this.emitSmoke(e.root.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 30, e.model.height * MODEL_SCALE * 0.7, (Math.random() - 0.5) * 20)));
        }
      }
      if (built && (b.type === 'generator' || b.type === 'detection' || b.type === 'defense' || b.type === 'engineering')) {
        strike.push({ x: e.root.position.x, y: e.root.position.y + e.model.height * MODEL_SCALE, z: e.root.position.z, sector: b.sector });
      }
    }
    this.fx.strikeTargets = strike;
    // removed buildings: leave rubble if they were destroyed by a disaster
    for (const [uid, e] of this.entries) {
      if (seen.has(uid)) continue;
      this.scene.remove(e.root);
      this.entries.delete(uid);
      if (activeEvents(s).length || s.wave.phase === 'impact') {
        const g = makeRubble();
        g.position.copy(e.root.position);
        this.scene.add(g);
        this.ruins.set(`${e.b.sector}:${e.b.slotIndex}`, { g, wave: s.wave.number });
      }
    }
    for (const [k, r] of this.ruins) if (r.wave !== s.wave.number) { this.scene.remove(r.g); this.ruins.delete(k); }
    // fire on badly damaged buildings
    let fi = 0;
    for (const e of this.entries.values()) {
      if (fi >= this.fire.length) break;
      if (isBuilt(e.b) && hpFrac(e.b) < 0.3) {
        const f = this.fire[fi++];
        f.visible = true;
        f.position.copy(e.root.position).add(new THREE.Vector3(0, e.model.height * 0.4, 12));
        f.scale.setScalar(40 + Math.sin(time * 13 + fi) * 8);
      }
    }
    for (; fi < this.fire.length; fi++) this.fire[fi].visible = false;
  }

  private emitSmoke(p: THREE.Vector3) {
    const d = this.smokeState.find((x) => x.life <= 0);
    if (!d) return;
    d.life = 3 + Math.random() * 2;
    d.p.copy(p);
    d.v.set(8 + Math.random() * 10, 26 + Math.random() * 14, (Math.random() - 0.5) * 8);
  }

  private updateSmoke(dt: number) {
    const a = this.smoke.geometry.getAttribute('position');
    const arr = a.array as Float32Array;
    this.smokeState.forEach((d, i) => {
      if (d.life > 0 && dt > 0) { d.life -= dt; d.p.addScaledVector(d.v, dt); }
      arr[i * 3] = d.p.x; arr[i * 3 + 1] = d.life > 0 ? d.p.y : -999; arr[i * 3 + 2] = d.p.z;
    });
    a.needsUpdate = true;
  }

  // Project onto the overview label layer so markers stay legible through buildings
  // at any distance. The map hides this layer and draws its own markers.
  private batteries = document.createElement('canvas');
  private drawBatteries(s: GameState) {
    const { w, h } = this.size;
    const canvas = this.batteries;
    const scale = Math.min(window.devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
    }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const charging = new ChargingRows();
    for (const p of s.people) {
      const marker = batteryMarker(p);
      const d = this.disp.get(p.id);
      if (!marker || !d) continue;
      const pos = new THREE.Vector3(d.x - OX, heightAt(d.x, d.z) + 45, d.z - OZ).project(this.camera);
      if (pos.z > 1) continue;
      const x = (pos.x + 1) * w / 2, y = (1 - pos.y) * h / 2;
      if (marker === 'charging') charging.add(p, x, y);
      else drawLowBattery(ctx, x - 15, y - (hasSignal(s, p) ? 15 : 40), 30);
    }
    return charging.draw(ctx, 30, 26);
  }

  /** No-signal icons over robots in the overview, one sprite each, reused (on the map the canvas draws them). */
  private noSignal = new THREE.Group();
  private noSignalMat: THREE.SpriteMaterial | null = null;
  private syncNoSignal(s: GameState) {
    const lost = s.people.filter((p) => !hasSignal(s, p));
    if (lost.length) this.noSignalMat ??= noSignalMaterial();
    while (this.noSignal.children.length < lost.length) {
      const sprite = new THREE.Sprite(this.noSignalMat!);
      sprite.scale.setScalar(30);
      this.noSignal.add(sprite);
    }
    this.noSignal.children.forEach((sprite, i) => {
      const p = lost[i];
      sprite.visible = !!p;
      if (!p) return;
      const d = this.disp.get(p.id); // none while it is inside a building and not drawn
      const x = d?.x ?? p.x, y = d?.z ?? p.y;
      sprite.position.set(x - OX, heightAt(x, y) + 45, y - OZ);
    });
  }

  private syncPeople(s: GameState, dt: number, time: number, events: DisasterId[]) {
    const danger = struckSectors(events);
    const col = new THREE.Color();
    const seen = new Set<number>();
    let i = 0, r = 0;
    this.people.begin();
    for (const p of s.people) {
      if (i >= MAX_PEOPLE) break;
      seen.add(p.id);
      if (p.inside === 'shelter' || p.inside === 'repair') { this.disp.delete(p.id); continue; }
      let tx = p.x, ty = p.y;
      if (p.inside === 'work' && p.at) {
        const b = s.buildings.find((x) => x.uid === p.at);
        if (b) {
          const pl = plotOf(b);
          const a = time * 0.9 + p.id * 2.1;
          tx = pl.x + Math.cos(a) * PLOT_SIZE * 0.5;
          ty = pl.y + Math.sin(a) * PLOT_SIZE * 0.3 + PLOT_SIZE * 0.32;
        }
      }
      let d = this.disp.get(p.id);
      if (!d) { d = new THREE.Vector3(tx, 0, ty); this.disp.set(p.id, d); }
      const k = Math.min(1, dt * 6);
      // carried: held over the robot carrying it, or lying on a truck's bed
      const carrier = p.injured && p.dest.kind === 'carried' ? carrierOf(s, p) : undefined;
      const truck = p.dest.kind === 'carried' && !carrier ? this.trucks.get(truckFor(s, p)?.id ?? 0) : undefined;
      const at = carrier && this.disp.get(carrier.id);
      if (at) d.copy(at);
      if (truck) d.set(truck.g.position.x + OX - Math.cos(truck.heading) * BED.back, 0, truck.g.position.z + OZ + Math.sin(truck.heading) * BED.back);
      const mx = (tx - d.x) * k, mz = (ty - d.z) * k;
      if (!at && !truck) { d.x += mx; d.z += mz; }
      const h = truck ? truck.g.position.y + BED.height : heightAt(d.x, d.z) + (at ? CARRY_HEIGHT : 0);
      // face the way they walk; the legs swing with the distance covered
      let g = this.gait.get(p.id);
      if (!g) { g = { heading: (p.id * 2.4) % (Math.PI * 2), phase: p.id }; this.gait.set(p.id, g); }
      const moved = Math.hypot(mx, mz);
      const walking = !p.injured && dt > 0 && moved / dt > 4;
      if (walking) {
        const turn = Math.atan2(mx, mz) - g.heading;
        g.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 10);
        g.phase += moved * WALK_CYCLE;
      }
      if (carrier) g.heading = this.gait.get(carrier.id)?.heading ?? g.heading;
      if (truck) g.heading = truck.heading + Math.PI / 2;
      const stride = walking ? Math.sin(g.phase) : 0;
      const bob = walking ? Math.abs(Math.cos(g.phase)) * 0.9 : 0;
      this.dummy.position.set(d.x - OX, h + bob, d.z - OZ);
      // damaged: tipped over (it shakes itself upright while restarting); flat battery: slumped forward where it stopped
      const boot = bootProgress(p);
      const tilt = carrier || truck ? Math.PI / 2 : boot === null ? FALLEN : FALLEN * (1 - smooth(0.2, 1, boot)) + Math.sin(time * 22) * 0.06 * (1 - boot);
      this.dummy.rotation.set(p.injured ? tilt : flat(p) ? 0.45 : walking ? 0.08 : 0, g.heading, 0);
      this.dummy.scale.setScalar(PERSON_SCALE);
      this.dummy.updateMatrix();
      col.set(personColor(p));
      this.people.add(this.dummy.matrix, col, p.id, stride, boot !== null ? Math.sin(time * 14) > 0 : !flat(p) && !p.injured, !!p.cargo);
      i++;
      const work = p.inside === 'work' && p.at ? s.buildings.find((x) => x.uid === p.at) : undefined;
      if ((!p.inside || emergencyRepair(work)) && danger.has(sectorAt(d.x, d.z))) {
        this.dummy.position.y = h + 1;
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(PERSON_SCALE * (1 + 0.25 * Math.sin(time * 10)));
        this.dummy.updateMatrix();
        this.rings.setMatrixAt(r++, this.dummy.matrix);
      }
    }
    for (const id of this.disp.keys()) if (!seen.has(id)) this.disp.delete(id);
    for (const id of this.gait.keys()) if (!seen.has(id)) this.gait.delete(id);
    this.people.end();
    this.rings.count = r;
    this.rings.instanceMatrix.needsUpdate = true;
  }

  private clearTrucks() {
    for (const tr of this.trucks.values()) this.scene.remove(tr.g);
    this.trucks.clear();
  }

  /** The depots' trucks: they turn into the way they drive, their wheels roll, and parked ones face the front. */
  private syncTrucks(s: GameState, dt: number) {
    if (this.trucks.size > s.trucks.length) this.clearTrucks(); // another game was loaded
    for (const tr of s.trucks) {
      let e = this.trucks.get(tr.id);
      if (!e) {
        e = { g: makeTruck(), heading: -Math.PI / 2 };
        e.g.scale.setScalar(MODEL_SCALE);
        e.g.position.set(tr.x - OX, heightAt(tr.x, tr.y), tr.y - OZ);
        this.scene.add(e.g);
        this.trucks.set(tr.id, e);
      }
      const pos = e.g.position, k = Math.min(1, dt * 6);
      const mx = (tr.x - OX - pos.x) * k, mz = (tr.y - OZ - pos.z) * k;
      const parked = isParked(s, tr);
      pos.x += mx; pos.z += mz;
      pos.y += (heightAt(pos.x + OX, pos.z + OZ) + (parked ? SLAB : 0) - pos.y) * k;
      const rolling = dt > 0 && Math.hypot(mx, mz) / dt > 4;
      if (rolling || parked) {
        const turn = (rolling ? Math.atan2(-mz, mx) : -Math.PI / 2) - e.heading;
        e.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
      }
      if (rolling) for (const sp of spinnersOf(e.g)) sp.obj.rotation[sp.axis] += sp.speed * dt;
      e.g.rotation.y = e.heading;
    }
  }

  private cargo: THREE.Group | null = null;
  /** The cargo drone over the drone pad (see dronePose). Its rotors idle slower while it sits on the pad. */
  private syncCargo(s: GameState, dt: number, time: number) {
    const pose = dronePose(s);
    if (!pose) { if (this.cargo) this.cargo.visible = false; return; }
    if (!this.cargo) {
      this.cargo = makeCargo();
      this.cargo.scale.setScalar(MODEL_SCALE);
      this.scene.add(this.cargo);
    }
    const ground = padHeight(pose.x, pose.y) + 4;
    this.cargo.visible = true;
    this.cargo.position.set(pose.x - OX, ground + pose.alt + (pose.alt > 0 ? Math.sin(time * 2) * 2 : 0), pose.y - OZ);
    this.cargo.rotation.set(0, -pose.heading, pose.alt > 0 ? 0.05 : 0);
    const k = pose.alt > 0 ? 1 : 0.35;
    if (dt > 0) for (const sp of spinnersOf(this.cargo)) sp.obj.rotation[sp.axis] += sp.speed * dt * k;
  }

  private syncDrones(s: GameState, dt: number, time: number) {
    const bots = s.botAllies ? s.playersCount - 1 : 0;
    while (this.drones.length < bots) {
      const d = makeDrone(DRONE_COLORS[this.drones.length % 3]);
      d.position.set(0, 160, 0);
      this.scene.add(d);
      this.drones.push(d);
    }
    while (this.drones.length > bots) this.scene.remove(this.drones.pop()!);
    this.drones.forEach((d, i) => {
      const tg = droneTargets[i];
      if (tg && dt > 0) {
        const k = Math.min(1, dt * 1.5);
        const tx = tg.x - OX + Math.cos(time + i * 2) * 50, tz = tg.y - OZ + Math.sin(time * 1.3 + i) * 30;
        const ty = heightAt(tg.x, tg.y) + 95 + Math.sin(time * 2 + i) * 6;
        d.position.x += (tx - d.position.x) * k; d.position.y += (ty - d.position.y) * k; d.position.z += (tz - d.position.z) * k;
      }
      if (dt > 0) for (const sp of spinnersOf(d)) sp.obj.rotation[sp.axis] += sp.speed * dt;
    });
  }

  private syncCoverage(s: GameState, time: number) {
    this.domeMat.uniforms.time.value = time;
    const seen = new Set<string>();
    for (const b of s.buildings) {
      if (b.type !== 'defense' || !isActive(b)) continue; // defenses need no crew
      seen.add(b.uid);
      let m = this.domes.get(b.uid);
      if (!m) {
        m = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), this.domeMat);
        const p = plotOf(b);
        m.position.set(p.x - OX, padHeight(p.x, p.y) - 10, p.y - OZ);
        this.scene.add(m);
        this.domes.set(b.uid, m);
      }
      const r = defenseRadius(b);
      m.scale.set(r, r * 0.42, r);
    }
    for (const [uid, m] of this.domes) if (!seen.has(uid)) { this.scene.remove(m); this.domes.delete(uid); }
  }

  private syncBeams(s: GameState, alerting: boolean) {
    this.beamMat.uniforms.opacity.value = alerting ? 0.55 : 0.22;
    const seen = new Set<string>();
    for (const b of s.buildings) {
      if (b.type !== 'detection' || !isActive(b)) continue;
      const e = this.entries.get(b.uid);
      if (!e?.model.beamFrom) continue;
      seen.add(b.uid);
      let m = this.beams.get(b.uid);
      if (!m) {
        const geo = new THREE.ConeGeometry(110, 900, 18, 1, true).translate(0, -450, 0).rotateX(-Math.PI / 2);
        m = new THREE.Mesh(geo, this.beamMat);
        this.scene.add(m);
        this.beams.set(b.uid, m);
      }
      e.model.beamFrom.getWorldPosition(m.position);
      e.model.beamFrom.getWorldQuaternion(m.quaternion);
      m.rotateX(-DISH_TILT);
    }
    for (const [uid, m] of this.beams) if (!seen.has(uid)) { this.scene.remove(m); this.beams.delete(uid); }
  }

  private syncHolograms(s: GameState, time: number, risk: SectorId[], events: DisasterId[]) {
    const striking = new Set(events.flatMap((e) => DISASTER_DEFS[e].sectors));
    for (const h of this.holos) {
      const on = risk.includes(h.sector) || striking.has(h.sector);
      h.fence.visible = on;
      h.outline.visible = on;
      if (!on) continue;
      h.mat.uniforms.time.value = time;
      h.mat.uniforms.opacity.value = 0.55 + 0.25 * Math.sin(time * 4);
      (h.outline.material as LineMaterial).opacity = 0.6 + 0.4 * Math.sin(time * 4);
    }
    void s;
  }

  private placeLabels(s: GameState, rows: ReturnType<ChargingRows['draw']>) {
    const r = this.canvas.getBoundingClientRect();
    const position = (p: THREE.Vector3) => {
      const x = (p.x + 1) * r.width / 2;
      let y = (1 - p.y) * r.height / 2;
      // Leave a label-height gap around the charging row without measuring DOM text every frame.
      for (const row of rows) {
        if (Math.abs(x - row.x) < row.halfWidth + 100 && Math.abs(y - row.y) < 30) {
          y = row.y + (y > row.y + 10 ? 32 : -32);
        }
      }
      return `translate(-50%, -50%) translate(${x}px, ${y}px)`;
    };
    const fc = forecast(s);
    const events = activeEvents(s);
    const striking = new Set(events.flatMap((e) => DISASTER_DEFS[e].sectors));
    const threatened = (sector: SectorId) => striking.has(sector) || (fc.revealed && fc.riskSectors.includes(sector) && !s.wave.impactEnded);
    for (const [key, el] of this.labels) {
      if (key.startsWith('r:')) { this.placeRegionLabel(s, key.slice(2), el, position, threatened); continue; }
      const [sector, wing] = key.split(':') as [SectorId, string];
      const rect = SECTOR_RECTS[sector][Number(wing)];
      // anchor near the front edge of the sector, toward the camera
      const x = rect.x + rect.w / 2, y = rect.y + rect.h * 0.86;
      const p = new THREE.Vector3(x - OX, heightAt(x, y) + 8, y - OZ).project(this.camera);
      const visible = p.z < 1 && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.05;
      el.style.display = visible ? '' : 'none';
      el.style.transform = position(p);
      const danger = threatened(sector);
      const n = s.buildings.filter((b) => b.sector === sector && !plotOf(b).region).length;
      const text = `${danger ? '⚠ ' : ''}${t('s.' + sector)} · ${n}`;
      if (el.dataset.text !== text) { el.dataset.text = text; el.innerHTML = iconize(text); }
      el.classList.toggle('danger', danger);
      el.classList.toggle('hover', this.hover === sector);
    }
  }

  // ── New land ──────────────────────────────────────────────────────────────

  private placeRegionLabel(s: GameState, id: string, el: HTMLElement, position: (p: THREE.Vector3) => string, threatened: (sector: SectorId) => boolean) {
    const reg = s.regions.find((x) => x.id === id);
    if (!reg) { el.style.display = 'none'; return; }
    const q = regionRect(reg);
    const x = q.x + q.w / 2, y = q.y + q.h * 0.8;
    const p = new THREE.Vector3(x - OX, heightAt(x, y) + 8, y - OZ).project(this.camera);
    el.style.display = p.z < 1 && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.05 ? '' : 'none';
    el.style.transform = position(p);
    const n = s.buildings.filter((b) => plotOf(b).region === id).length;
    const danger = threatened(reg.climate);
    el.classList.toggle('danger', danger);
    el.classList.toggle('hover', this.hover === id);
    const text = `${danger ? '⚠ ' : ''}${regionName(reg)} · ${n}`;
    if (el.dataset.text !== text) { el.dataset.text = text; el.innerHTML = iconize(text); }
  }

  /** Scenery props for the land shown (the kit loads once; the props are placed again when the land changes). */
  private loadScenery() {
    loadScenery()
      .then((g) => {
        if (this.scenery) { this.scene.remove(this.scenery); this.scenery.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
        this.scenery = g;
        this.scene.add(g);
        this.requestRedraw?.();
      })
      .catch((e) => console.warn('Scenery not loaded; the overview shows bare ground.', e));
  }

  /**
   * A new or loaded game (main calls this): frame the starting land and build this game's land on the next draw.
   * Region ids restart at r1 in every game, so the land is rebuilt even when the ids match the last game's.
   */
  reset() {
    this.focusId = 'home';
    this.landKey = 'stale';
  }

  /**
   * When regions are claimed: grow the ground, place the props again, add lakes, acid pools and steam
   * vents, red threat fences and labels for the regions, and frame the camera on the new land.
   */
  private syncLand(s: GameState) {
    const key = s.regions.map((r) => r.id).join(',') || '-';
    if (key === this.landKey) return;
    const first = this.landKey === '';
    this.landKey = key;
    this.shadowsAt = 0;
    this.land = landBounds(s);
    if (!s.regions.some((r) => r.id === this.focusId)) this.focusId = 'home';
    this.hover = null; // region ids restart at r1 in each game, so an old id could match a new region
    if (!first || s.regions.length) {
      this.scene.remove(this.terrain);
      this.terrain.geometry.dispose();
      this.terrain = buildTerrain(this.land);
      this.scene.add(this.terrain);
      this.loadScenery();
    }
    // shadows cover the whole land
    const sh = this.sun.shadow.camera;
    const L = this.frame();
    const half = Math.max(1050, (L.x1 - L.x0) / 2 + 150, (L.z1 - L.z0) / 2 + 150);
    sh.left = -half; sh.right = half; sh.top = half * 0.86; sh.bottom = -half * 0.86;
    sh.updateProjectionMatrix();
    this.horizon.scale.setScalar(Math.max(1, Math.hypot(this.land.w, this.land.h) / 1700));

    // water, acid pools and vents
    for (const c of [...this.landDecor.children]) { this.landDecor.remove(c); (c as THREE.Mesh).geometry?.dispose(); }
    this.vents = [];
    const water = new THREE.MeshToonMaterial({ color: '#3f6f86', gradientMap: toonGradient(), transparent: true, opacity: 0.86 });
    const acid = new THREE.MeshBasicMaterial({ color: '#b8f04a', transparent: true, opacity: 0.85 });
    for (const r of s.regions) {
      for (const f of r.features) {
        if (f.kind === 'lake') {
          const m = new THREE.Mesh(new THREE.CircleGeometry(f.r * 1.12, 40).rotateX(-Math.PI / 2), water);
          m.position.set(f.x - OX, lakeLevel(r), f.y - OZ);
          m.receiveShadow = true;
          this.landDecor.add(m);
        } else if (f.kind === 'geyser') {
          const floor = REGION_LEVEL[r.climate] - 13;
          const m = new THREE.Mesh(new THREE.CircleGeometry(f.r * 0.62, 24).rotateX(-Math.PI / 2), acid);
          m.position.set(f.x - OX, floor + 4, f.y - OZ);
          this.landDecor.add(m);
          const g = glowSprite('#c6ff4a', f.r * 3, 0.35);
          g.position.set(f.x - OX, floor + 12, f.y - OZ);
          this.landDecor.add(g);
          this.vents.push({ x: f.x, y: f.y, h: floor + 6, t: Math.random() });
        }
      }
    }

    // threat fences and labels for regions
    for (const h of this.holos.filter((x) => x.region)) {
      this.scene.remove(h.fence, h.outline, h.hover);
      for (const mesh of [h.fence, h.outline, h.hover]) mesh.geometry.dispose();
      h.mat.dispose();
      h.outline.material.dispose();
      h.hover.material.dispose();
    }
    this.holos = this.holos.filter((x) => !x.region);
    for (const r of s.regions) this.addHolo(r.climate, regionRect(r), -1, r.id);
    for (const [k, el] of this.labels) if (k.startsWith('r:')) { el.remove(); this.labels.delete(k); }
    for (const r of s.regions) this.addRegionLabel(r);
    this.seenHazards = s.hazards.length ? s.hazards[s.hazards.length - 1].at : 0;
    this.fitCamera();
  }

  private addRegionLabel(r: Region) {
    const el = document.createElement('button');
    el.className = 'sector-label';
    el.addEventListener('pointerenter', () => (this.hover = r.id));
    el.addEventListener('pointerleave', () => (this.hover = null));
    el.addEventListener('click', () => { const q = regionRect(r); this.onSectorTap(r.climate, q.x + q.w / 2, q.y + q.h / 2); });
    this.labelLayer.appendChild(el);
    this.labels.set(`r:${r.id}`, el);
  }

  /** Steam over acid geysers, a burst when one erupts; dust where a rockfall comes down. */
  private updateSteam(s: GameState, dt: number) {
    if (dt > 0) {
      for (const v of this.vents) {
        v.t -= dt;
        if (v.t <= 0) { v.t = 0.25 + Math.random() * 0.4; this.emitSteam(v.x, v.y, v.h, 1); }
      }
      for (const hz of s.hazards) {
        if (hz.at <= this.seenHazards) continue;
        this.seenHazards = hz.at;
        if (hz.kind === 'eruption') for (let i = 0; i < 40; i++) this.emitSteam(hz.x, hz.y, heightAt(hz.x, hz.y), 4);
        else for (let i = 0; i < 30; i++) this.emitSmoke(new THREE.Vector3(hz.x - OX + (Math.random() - 0.5) * 160, heightAt(hz.x, hz.y) * 0.5, hz.y - OZ + 60 + Math.random() * 60));
      }
    }
    const a = this.steam.geometry.getAttribute('position');
    const arr = a.array as Float32Array;
    this.steamState.forEach((d, i) => {
      if (d.life > 0 && dt > 0) { d.life -= dt; d.p.addScaledVector(d.v, dt); }
      arr[i * 3] = d.p.x; arr[i * 3 + 1] = d.life > 0 ? d.p.y : -999; arr[i * 3 + 2] = d.p.z;
    });
    a.needsUpdate = true;
  }

  private emitSteam(x: number, y: number, h: number, power: number) {
    const d = this.steamState.find((q) => q.life <= 0);
    if (!d) return;
    d.life = 2 + Math.random() * 1.5;
    d.p.set(x - OX + (Math.random() - 0.5) * 14, h, y - OZ + (Math.random() - 0.5) * 14);
    d.v.set((Math.random() - 0.5) * 10 * power, (22 + Math.random() * 16) * power, (Math.random() - 0.5) * 10 * power);
  }

  /** Snapshot of the current frame (for report cards). */
  snapshot(): string {
    return this.canvas.toDataURL('image/png');
  }

  /**
   * The overview at a fixed size (for the share image): resize the drawing buffer, frame the land, draw one frame with
   * the outlines, read it back, then put the canvas back as it was. Lights, sky and labels are not touched.
   */
  capture(w: number, h: number): HTMLCanvasElement {
    const map = this.map;
    this.map = null;
    const before = this.renderer.getPixelRatio();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.resolution.set(w, h);
    this.size = { w, h };
    this.fitCamera();
    this.camera.position.copy(this.camBase);
    this.camera.lookAt(this.camTarget);
    this.renderer.shadowMap.needsUpdate = true;
    this.outline.render(this.scene, this.camera);
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    out.getContext('2d')!.drawImage(this.canvas, 0, 0, w, h);
    this.map = map;
    this.renderer.setPixelRatio(before);
    this.resize();
    return out;
  }
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return ((h >>> 0) % 1000) / 1000;
}

