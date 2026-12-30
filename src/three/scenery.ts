// Scenery props for the 3D overview: loads the Blender-made kit (public/models/scenery.glb) and draws every
// prop that src/scatter.ts places, one instanced batch per kind of prop, in the same toon style as the buildings.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PropKind, scatterProps } from '../scatter';
import { mergeToon } from './mergeModel';
import { OX, OZ, toonGradient } from './terrain';

export const SCENERY_URL = `${import.meta.env.BASE_URL}models/scenery.glb`;

/**
 * The toon material for a mesh loaded from a Blender file: the exported colour, times the ambient occlusion
 * stored in its vertex colours. Shared through `cache` by colour.
 */
export function toonCopy(mesh: THREE.Mesh, cache: Map<string, THREE.MeshToonMaterial>) {
  const src = mesh.material as THREE.MeshStandardMaterial;
  const ao = !!mesh.geometry.getAttribute('color');
  const key = src.color.getHexString() + (ao ? 'ao' : '');
  let mat = cache.get(key);
  if (!mat) {
    mat = new THREE.MeshToonMaterial({ color: src.color.clone(), vertexColors: ao, gradientMap: toonGradient() });
    cache.set(key, mat);
  }
  return mat;
}

/** Small props cast no shadow: too small to read, and they would crowd the shadow map. */
const NO_SHADOW = new Set<PropKind>(['grass', 'rocks_small', 'shrub']);

/**
 * Loads the kit and returns a group with every prop placed. Rejects if the file is missing or broken:
 * the overview then simply has no scenery.
 */
export async function loadScenery(url = SCENERY_URL): Promise<THREE.Group> {
  const gltf = await new GLTFLoader().loadAsync(url);
  const spots = scatterProps();
  const byKind = new Map<string, typeof spots>();
  for (const s of spots) {
    const list = byKind.get(s.kind) ?? [];
    list.push(s);
    byKind.set(s.kind, list);
  }

  const out = new THREE.Group();
  out.name = 'scenery';
  const mats = new Map<string, THREE.MeshToonMaterial>();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  for (const node of gltf.scene.children) {
    if (!node.name.startsWith('prop_')) continue;
    const kind = node.name.slice(5) as PropKind;
    const list = byKind.get(kind);
    if (!list?.length) continue;
    // The prop's own offset in the kit file is only for viewing it in Blender: use the geometry as is.
    const meshes: THREE.Mesh[] = [];
    node.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    if (!meshes.length) continue;
    for (const mesh of meshes) mesh.material = toonCopy(mesh, mats);
    const prop = mergeToon(meshes);
    const inst = new THREE.InstancedMesh(prop.geometry, prop.material, list.length);
    inst.name = `prop_${kind}`;
    list.forEach((s, i) => {
      pos.set(s.x - OX, s.h, s.y - OZ);
      q.setFromAxisAngle(up, s.rot);
      scl.setScalar(s.scale);
      inst.setMatrixAt(i, m4.compose(pos, q, scl));
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.castShadow = !NO_SHADOW.has(kind);
    inst.receiveShadow = true;
    out.add(inst);
  }
  return out;
}
