import type { Area } from '../src/render';
import { ok } from './setup.ts';
import { createServer } from 'vite';
import { Vector3, PerspectiveCamera, Scene, ShaderMaterial } from 'three';

// Load the UI's raw SVG imports through Vite. Skip the DOM and WebGL constructors.
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  (globalThis as any).matchMedia = () => ({ matches: false });
  const { UI } = await server.ssrLoadModule('/src/ui.ts');
  const { World3D } = await server.ssrLoadModule('/src/three/world.ts');
  const { OX, OZ } = await server.ssrLoadModule('/src/three/terrain.ts');
  const { createState, applyRegions, newBuilding } = await server.ssrLoadModule('/src/state.ts');
  const { generateRegion, regionRect } = await server.ssrLoadModule('/src/regions.ts');
  const state = createState(1);
  const claims = [1, 2].map(n => generateRegion(n, n - 1, -1, n));
  state.regions = claims;
  applyRegions(state);

  const camera = new PerspectiveCamera();
  const canvas = Object.assign(new EventTarget(), {
    style: {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 400 }),
  });
  const areas = [{ sector: 'north_ridge', wing: 0 },
    ...claims.map(r => ({ sector: r.climate, wing: -1, region: r.id }))];
  const holos = areas.map(area => ({ ...area, hover: { visible: false } }));
  const world = Object.assign(Object.create(World3D.prototype), { camera, canvas, holos });
  // Exercise the real beam scene updates without a WebGL renderer.
  const { makeModel, setModelTemplate } = await server.ssrLoadModule('/src/three/models.ts');
  const station = newBuilding('sensor', 'detection', 'north_ridge', 0, 0);
  station.progress = 1;
  Object.assign(world, {
    scene: new Scene(), beams: new Map(), beamMat: new ShaderMaterial({ uniforms: { opacity: { value: 0 } } }),
    entries: new Map([[station.uid, { model: makeModel('detection') }]]),
  });
  const beamVisible = () => {
    world.syncBeams({ buildings: [station] }, false);
    return world.scene.children.length === 1;
  };
  ok('unattended station projects its beam', beamVisible());
  station.defect = true;
  station.present = 1;
  ok('repair crew cannot activate a broken beam', !beamVisible());
  station.defect = false;
  station.present = 0;
  ok('beam returns after repair', beamVisible());

  for (const kind of ['stand-in', 'GLB']) {
    if (kind === 'GLB') {
      const { readFileSync } = await import('node:fs');
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      const bytes = readFileSync(new URL('../public/models/detection.glb', import.meta.url));
      const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '');
      const parts = JSON.parse(readFileSync(new URL('../public/models/detection.parts.json', import.meta.url), 'utf8'));
      setModelTemplate('detection', scene.getObjectByName(parts.root)!, parts);
      world.entries.get(station.uid).model = makeModel('detection');
    }
    const model = world.entries.get(station.uid).model;
    model.group.position.set(50, 10, -30);
    model.group.rotation.y = 0.8;
    const head = model.spin[0];
    for (const dt of [0, 0.1, 0, 4, 12]) {
      head.obj.rotation[head.axis] += head.speed * dt;
      world.syncBeams({ buildings: [station] }, dt > 0);
      const beam = world.beams.get(station.uid);
      const origin = head.obj.localToWorld(new Vector3(0, 14, 14));
      const axis = new Vector3(0, Math.sin(0.5), Math.cos(0.5)).transformDirection(head.obj.matrixWorld);
      ok(kind + ' beam follows dish at ' + head.obj.rotation.y,
        beam.position.distanceTo(origin) < 1e-6 && beam.getWorldDirection(new Vector3()).dot(axis) > 0.999999);
    }
  }

  world.bindInput();
  const outlined = () => holos.filter(h => h.hover.visible);
  for (const [i, claim] of claims.entries()) {
    // Aim the center ray straight down at each claim.
    const rect = regionRect(claim);
    camera.position.set(rect.x + rect.w / 2 - OX, 500, rect.y + rect.h / 2 - OZ);
    camera.rotation.x = -Math.PI / 2;
    camera.updateMatrixWorld();
    canvas.dispatchEvent(Object.assign(new Event('pointermove'), { pointerType: 'mouse', clientX: 400, clientY: 200 }));
    ok(`terrain pick identifies ${claim.id}`, world.hover === claim.id);
    world.updateHover();
    ok(`only ${claim.id} outlined on hover`, outlined().length === 1 && holos[i + 1].hover.visible);
  }
  canvas.dispatchEvent(new Event('pointerleave'));
  world.highlight = areas[1];
  world.updateHover();
  ok('preview isolates the selected claim', outlined().length === 1 && holos[1].hover.visible);

  const opened: Area[] = [];
  const ui = Object.assign(Object.create(UI.prototype), {
    view: 'map', renderer: { area: areas[1] }, getState: () => state,
    openArea: (area: Area) => opened.push(area),
  });
  const html: string = ui.viewbar(state);
  const actions = Array.from(html.matchAll(/data-act="([^"]+)"/g), m => m[1]);
  ok('claimed map shows globe and five starting areas', actions.join(' ') ===
    'view:overview area:north_ridge.0 area:perimeter.0 area:center.0 area:perimeter.1 area:lowlands.0');
  const click = (act: string) => ui.onClick({ target: { closest: () => ({ dataset: { act } }) } });
  for (const arg of ['', ':region.r1', ':unknown.0', ':center.', ':center.1', ':center.0.extra', ':center.0:extra']) {
    click('area' + arg);
  }
  ok('invalid area actions are ignored', opened.length === 0);
  click('area:perimeter.1');
  ok('valid east perimeter action opens its wing', opened.length === 1 && opened[0].sector === 'perimeter' && opened[0].wing === 1);

  const { Renderer, AREAS, areaRect } = await server.ssrLoadModule('/src/render.ts');
  const frame = Object.assign(Object.create(Renderer.prototype), {
    area: AREAS[0], size: { w: 800, h: 400 }, insets: { top: 390, left: 340, bottom: 50 },
  });
  ok('A tall card leaves more room beside it', frame.viewBox().left === 340);
  frame.insets = { top: 80, left: 790, bottom: 50 };
  ok('A short card leaves more room below it', frame.viewBox().top === 80);
  frame.size.h = 40;
  ok('Zoom stays positive even with no room', frame.fitZoom() === 0.01);

  const savedDocument = globalThis.document;
  const savedStyle = globalThis.getComputedStyle;
  try {
    const card = { top: 6, right: 326, bottom: 74, height: 68 };
    const bar = { top: 350, height: 50 };
    (globalThis as any).document = { getElementById: (id: string) => ({
      getBoundingClientRect: () => id === 'forecast' ? card : bar,
    }) };
    (globalThis as any).getComputedStyle = () => ({ getPropertyValue: () => '68px' });
    const style = new Map<string, string>();
    frame.canvas = {
      getBoundingClientRect: () => ({ width: 800, height: 400, top: 0, bottom: 400, left: 0 }),
      parentElement: { style: { getPropertyValue: style.get.bind(style), setProperty: style.set.bind(style) } },
    };
    frame.measureInsets(false);
    const compact = JSON.stringify(frame.insets);
    card.bottom += 120;
    card.height += 120;
    frame.measureInsets(false);
    ok('Compact details leave camera space unchanged', frame.insets.top === 84 && JSON.stringify(frame.insets) === compact);
    frame.userMoved = true;
    bar.top -= 30;
    frame.measureInsets();
    ok('Wrapped bar lifts the log without reframing', style.get('--bar-inset') === '90px' && JSON.stringify(frame.insets) === compact);
  } finally {
    globalThis.document = savedDocument;
    globalThis.getComputedStyle = savedStyle;
  }

  const renderer = Object.assign(Object.create(Renderer.prototype), {
    cam: {}, viewBox: () => ({ W: 800, H: 400, left: 0, right: 800, top: 0, bottom: 400 }),
  });
  (globalThis as any).requestAnimationFrame = (fn: FrameRequestCallback) => fn(0);
  const cameraState = () => JSON.stringify(renderer.cam);
  delete ui.openArea;
  Object.assign(ui, { renderer, last: {}, pickups: true, view: 'overview',
    setView: (view: string) => { ui.view = view; }, drawer: (open: boolean) => { ui.drawerOpen = open; } });
  for (const area of [...AREAS, areas[1]]) {
    const r = areaRect(area);
    state.people = [1, 2].map(id => ({ id, injured: true, x: r.x + r.w * id / 3, y: r.y + r.h / 2 }));
    click('pfocus:1');
    const first = cameraState();
    ok('pickup opens ' + (area.region ?? area.sector + area.wing), ui.view === 'map' &&
      renderer.area.region === area.region && renderer.area.sector === area.sector && renderer.area.wing === area.wing &&
      renderer.selectedPerson === 1 && ui.pickups && ui.drawerOpen === false);
    click('pfocus:2');
    ok('second pickup only moves the ring', renderer.selectedPerson === 2 && cameraState() === first);
    renderer.cam.zoom *= 2;
    renderer.cam.x += 20;
    renderer.userMoved = true;
    click('pfocus:1');
    ok('pickup enables automatic resize fitting', !renderer.userMoved);
    const reset = cameraState();
    ui.openArea(area);
    ok('pickup restores normal framing', first === reset && reset === cameraState());
  }
} finally {
  delete (globalThis as any).requestAnimationFrame;
  delete (globalThis as any).matchMedia;
  await server.close();
}
