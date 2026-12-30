// Building models made in Blender or Sculta (art/ → public/models/<type>.glb), each with its parts sidecar
// (<type>.parts.json, see modelParts.ts). Until both load, or if either fails or they don't match, the building keeps
// its code-built model from models.ts.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BUILDING_TYPES, BuildingType } from '../config';
import { PIECE_KINDS, PieceKind, setModelTemplate, setPieceTemplate } from './models';
import { loadModelWithParts, resolveParts, ModelParts, ValueKey } from './modelParts';
import { mergeModel } from './mergeModel';
import { toonCopy } from './scenery';

/** Buildings that have a made model: all of them (art/main_shelter.py, art/buildings.py). */
export const BLENDER_MODELS: BuildingType[] = BUILDING_TYPES;

/** Sidecar values each piece needs: the scaffold is stacked by tier height. */
const PIECE_VALUES: Record<PieceKind, ValueKey[]> = { cargo: [], drone: [], truck: [], scaffold: ['tier'], rubble: [] };

/**
 * Lights get their glow material from the world (buildings) or the vehicle copy (drones), so they keep theirs;
 * every other mesh turns toon. `each` runs on the meshes that turned toon.
 */
function toonAllButLights(root: THREE.Object3D, parts: ModelParts, mats: Map<string, THREE.MeshToonMaterial>, each?: (m: THREE.Mesh) => void) {
  const lights = new Set<THREE.Object3D>(resolveParts(root, parts).lights.map((l) => l.mesh));
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || lights.has(mesh)) return;
    each?.(mesh);
    mesh.material = toonCopy(mesh, mats);
  });
}

/** Loads every building model; `onLoaded` runs for each one that is ready, so shown buildings can swap theirs. */
export function loadBuildingModels(onLoaded: (type: BuildingType) => void) {
  const loader = new GLTFLoader();
  const mats = new Map<string, THREE.MeshToonMaterial>();
  for (const type of BLENDER_MODELS) {
    loadModelWithParts(loader, type, ['height'])
      .then(({ root, parts }) => {
        toonAllButLights(root, parts, mats);
        setModelTemplate(type, root, mergeModel(root, parts));
        onLoaded(type);
      })
      .catch((e) => console.warn(`Model for ${type} not loaded; using the built-in one.\n${e instanceof Error ? e.message : e}`));
  }
}

/**
 * Loads the other models (cargo drone, ally drone, truck, scaffolding, rubble); `onLoaded` runs for each one that is ready.
 * Meshes made with the material named "team" are marked so each drone can take its own colour.
 */
export function loadPieceModels(onLoaded: (kind: PieceKind) => void) {
  const loader = new GLTFLoader();
  const mats = new Map<string, THREE.MeshToonMaterial>();
  for (const kind of PIECE_KINDS) {
    loadModelWithParts(loader, kind, PIECE_VALUES[kind])
      .then(({ root, parts }) => {
        toonAllButLights(root, parts, mats, (mesh) => { mesh.userData.team = (mesh.material as THREE.Material).name === 'team'; });
        // scaffold tiers and rubble variants are copied one by one (models.ts): each merges on its own
        const pieces = kind === 'scaffold' || kind === 'rubble' ? [...root.children] : [];
        setPieceTemplate(kind, root, mergeModel(root, parts, pieces));
        onLoaded(kind);
      })
      .catch((e) => console.warn(`Model for the ${kind} not loaded; using the built-in one.\n${e instanceof Error ? e.message : e}`));
  }
}
