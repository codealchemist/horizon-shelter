// Fewer draw calls: the Blender and Sculta models have one mesh per material and part, and each mesh costs a draw call
// in every pass (shadow, colour, ink outline). Here a model's meshes become one mesh per part that moves on its own,
// with their colours stored per vertex, plus one per light colour. It looks the same.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ModelParts, resolveParts } from './modelParts';
import { toonGradient } from './terrain';

/** Shared by every merged mesh: the colours are in the vertices. */
let mergedMat: THREE.MeshToonMaterial | undefined;
const mergedMaterial = () => (mergedMat ??= new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() }));

/**
 * A mesh's geometry placed by `matrix`, with only position, normal and colour (as plain floats, so any two can be
 * merged): `tint` times the ambient occlusion in the vertex colours.
 */
function baked(mesh: THREE.Mesh, matrix: THREE.Matrix4, tint: THREE.Color): THREE.BufferGeometry {
  const src = mesh.geometry;
  const pos = src.getAttribute('position'), nor = src.getAttribute('normal'), ao = src.getAttribute('color');
  const n = pos.count;
  const p = new Float32Array(n * 3), q = new Float32Array(n * 3), c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    p.set([pos.getX(i), pos.getY(i), pos.getZ(i)], i * 3);
    q.set([nor.getX(i), nor.getY(i), nor.getZ(i)], i * 3);
    c.set(ao ? [tint.r * ao.getX(i), tint.g * ao.getY(i), tint.b * ao.getZ(i)] : [tint.r, tint.g, tint.b], i * 3);
  }
  const index = src.index ? Array.from(src.index.array) : Array.from({ length: n }, (_, i) => i);
  // a mirrored part turns its triangles inside out
  if (matrix.determinant() < 0) for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]];
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(p, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(q, 3));
  out.setAttribute('color', new THREE.BufferAttribute(c, 3));
  out.setIndex(index);
  return out.applyMatrix4(matrix);
}

const WHITE = new THREE.Color('#ffffff');

/** One mesh for all of `meshes`, each placed relative to `within` (left out: its own position is ignored) and coloured by `tint`. */
function mergeAs(meshes: THREE.Mesh[], material: THREE.Material, tint: (m: THREE.Mesh) => THREE.Color, within?: THREE.Object3D) {
  const toLocal = within?.matrixWorld.clone().invert();
  const geos = meshes.map((m) => baked(m, toLocal ? toLocal.clone().multiply(m.matrixWorld) : new THREE.Matrix4(), tint(m)));
  return new THREE.Mesh(mergeGeometries(geos), material);
}

/** Toon meshes as one mesh, keeping their colours (`within`: see mergeAs). */
export function mergeToon(meshes: THREE.Mesh[], within?: THREE.Object3D): THREE.Mesh {
  return mergeAs(meshes, mergedMaterial(), (m) => (m.material as THREE.MeshToonMaterial).color, within);
}

/**
 * Merges a loaded model in place, once its meshes have their toon materials. The parts that turn, the beam start and
 * the nodes in `keep` stay as nodes of their own with the same name; everything else merges into the nearest of them.
 * Meshes marked `userData.team` keep their material, so each copy can take its own colour. Returns the sidecar with
 * its lights renamed to the merged ones. A model whose root is itself a mesh is left as it is.
 */
export function mergeModel(root: THREE.Object3D, parts: ModelParts, keep: THREE.Object3D[] = []): ModelParts {
  if ((root as THREE.Mesh).isMesh) return parts;
  const { lights, spin, beamFrom } = resolveParts(root, parts);
  const lit = new Map<THREE.Object3D, string>(lights.map((l) => [l.mesh, l.color]));
  const anchors = new Set<THREE.Object3D>([root, ...keep, ...spin.map((s) => s.obj), ...(beamFrom ? [beamFrom] : [])]);
  root.updateMatrixWorld(true);

  // meshes to merge, by the node they move with, then by the look they share
  const groups = new Map<THREE.Object3D, Map<string, THREE.Mesh[]>>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    let anchor: THREE.Object3D = mesh;
    while (!anchors.has(anchor)) anchor = anchor.parent!;
    const look = lit.get(mesh) ?? (mesh.userData.team ? 'team' : 'toon');
    const looks = groups.get(anchor) ?? new Map<string, THREE.Mesh[]>();
    looks.set(look, [...(looks.get(look) ?? []), mesh]);
    groups.set(anchor, looks);
  });

  const lightParts: ModelParts['parts'] = [];
  const merged: { anchor: THREE.Object3D; mesh: THREE.Mesh }[] = [];
  for (const [anchor, looks] of groups) for (const [look, meshes] of looks) {
    let mesh: THREE.Mesh;
    if (look === 'toon') mesh = mergeToon(meshes, anchor);
    else {
      mesh = mergeAs(meshes, meshes[0].material as THREE.Material, () => WHITE, anchor);
      if (look === 'team') mesh.userData.team = true;
      else {
        mesh.name = `merged_light_${lightParts.length}`;
        lightParts.push({ node: mesh.name, light: look });
      }
    }
    merged.push({ anchor, mesh });
  }

  // take the old meshes out: a node that must stay (or holds one that does) becomes an empty one
  const holds = (o: THREE.Object3D): boolean => anchors.has(o) || o.children.some(holds);
  const emptied = new Map<THREE.Object3D, THREE.Object3D>();
  const strip = (o: THREE.Object3D) => {
    for (const c of [...o.children]) {
      if (!holds(c)) { o.remove(c); continue; }
      strip(c);
      if (!(c as THREE.Mesh).isMesh) continue;
      const g = new THREE.Group();
      g.name = c.name;
      g.position.copy(c.position); g.quaternion.copy(c.quaternion); g.scale.copy(c.scale);
      if (c.children.length) g.add(...c.children);
      o.remove(c);
      o.add(g);
      emptied.set(c, g);
    }
  };
  strip(root);
  for (const { anchor, mesh } of merged) (emptied.get(anchor) ?? anchor).add(mesh);

  const moving = parts.parts.filter((p) => p.spin || p.beam).map(({ light: _light, ...p }) => p);
  return { ...parts, parts: [...lightParts, ...moving] };
}
