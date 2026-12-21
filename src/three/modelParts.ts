// Model parts sidecar at run time: loads `<model>.parts.json` with its `<model>.glb`, checks one against the other and
// finds the parts in a model or a copy of it. The format and its checks on their own: partsFormat.ts.
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Axis, ModelParts, ValueKey, parseModelParts } from './partsFormat';

export type { ModelParts, ValueKey } from './partsFormat';

/**
 * A light entry's meshes: the node itself when it is a mesh; otherwise its direct child meshes (GLTFLoader turns a
 * node with several materials into a group of one mesh per material).
 */
function meshesOf(o: THREE.Object3D): THREE.Mesh[] {
  if ((o as THREE.Mesh).isMesh) return [o as THREE.Mesh];
  return o.children.filter((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh[];
}

const materialsOf = (m: THREE.Mesh) => (Array.isArray(m.material) ? m.material : [m.material]);

/**
 * Checks a sidecar against a loaded model (the file's whole scene) and finds its root node. The root and every entry
 * must name exactly one node, and a light must have a mesh. Names are compared as the file has them (GLTFLoader keeps
 * them in `userData.name`), because the loader renames a second "radar" to "radar_1", which would hide the duplicate.
 * Warnings: meshes with a `light_…` material that no light entry covers (a light the sidecar forgot).
 */
export function checkModelParts(scene: THREE.Object3D, parts: ModelParts): { root?: THREE.Object3D; errors: string[]; warnings: string[] } {
  const file = `${parts.model}.parts.json`;
  const errors: string[] = [], warnings: string[] = [];
  const byName = new Map<string, THREE.Object3D[]>();
  scene.traverse((o) => {
    const name = o.userData.name;
    if (typeof name === 'string') byName.set(name, [...(byName.get(name) ?? []), o]);
  });
  /** The one node with this name in the file, if the game's lookup by name (`resolveParts`) finds that same node. */
  const find = (name: string, within: THREE.Object3D, what: string) => {
    const nodes = byName.get(name) ?? [];
    if (nodes.length > 1) errors.push(`${file}: ${nodes.length} nodes are named "${name}"; names must be unique`);
    else if (!nodes.length) errors.push(`${file}: no ${what} named "${name}" in the model`);
    else if (scene.getObjectByName(name) !== nodes[0]) errors.push(`${file}: another part of the model also uses the name "${name}"; names must be unique`);
    else if (within.getObjectByName(name) !== nodes[0]) errors.push(`${file}: "${name}" is outside the root node "${parts.root}"`);
    else return nodes[0];
    return undefined;
  };
  const root = parts.root ? find(parts.root, scene, 'root node') : scene;
  if (!root) return { errors, warnings };
  const lit = new Set<THREE.Object3D>();
  for (const e of parts.parts) {
    const node = find(e.node, root, 'node');
    if (node && e.light) {
      const meshes = meshesOf(node);
      if (!meshes.length) errors.push(`${file}: light "${e.node}" has no mesh`);
      meshes.forEach((m) => lit.add(m));
    }
  }
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !lit.has(m) && materialsOf(m).some((mat) => mat.name.startsWith('light_'))) {
      warnings.push(`${file}: "${m.name}" has a light_ material but no light entry`);
    }
  });
  return { root, errors, warnings };
}

export interface ResolvedParts {
  lights: { mesh: THREE.Mesh; color: string }[];
  spin: { obj: THREE.Object3D; axis: Axis; speed: number }[];
  beamFrom?: THREE.Object3D;
}

/** Finds the sidecar's parts in a model or in a copy of it (names survive `clone`). Unmatched entries are skipped. */
export function resolveParts(root: THREE.Object3D, parts: ModelParts): ResolvedParts {
  const r: ResolvedParts = { lights: [], spin: [] };
  for (const e of parts.parts) {
    const o = root.getObjectByName(e.node);
    if (!o) continue;
    if (e.light) for (const mesh of meshesOf(o)) r.lights.push({ mesh, color: e.light });
    if (e.spin) r.spin.push({ obj: o, axis: e.spin.axis, speed: e.spin.speed });
    if (e.beam) r.beamFrom = o;
  }
  return r;
}

/** URLs of a model and its sidecar in `dir` (public/models by default). */
export const modelUrls = (model: string, dir = `${import.meta.env.BASE_URL}models/`) => ({ glb: `${dir}${model}.glb`, parts: `${dir}${model}.parts.json` });

/**
 * Loads `<model>.glb` and `<model>.parts.json` together and checks them. Resolves with the model's root node (taken
 * out of the file's scene) and its sidecar; rejects with every problem listed. Warnings go to the console.
 */
export async function loadModelWithParts(
  loader: { loadAsync(url: string): Promise<GLTF> }, model: string, required: readonly ValueKey[] = [], dir?: string,
): Promise<{ root: THREE.Object3D; parts: ModelParts }> {
  const urls = modelUrls(model, dir);
  const [gltf, raw] = await Promise.all([
    loader.loadAsync(urls.glb),
    fetch(urls.parts).then(async (r) => {
      // the dev server answers a missing file with the page itself, so a reply that isn't JSON counts as missing
      if (!r.ok || !/json/.test(r.headers.get('content-type') ?? '')) throw new Error(`${model}.parts.json: missing (HTTP ${r.status})`);
      try { return await r.json(); } catch { throw new Error(`${model}.parts.json: not valid JSON`); }
    }),
  ]);
  const { parts, errors } = parseModelParts(raw, model, required);
  if (!parts) throw new Error(errors.join('\n'));
  const { root, ...check } = checkModelParts(gltf.scene, parts);
  if (!root || check.errors.length) throw new Error(check.errors.join('\n'));
  if (check.warnings.length) console.warn(check.warnings.join('\n'));
  root.removeFromParent();
  root.position.set(0, 0, 0);
  return { root, parts };
}
