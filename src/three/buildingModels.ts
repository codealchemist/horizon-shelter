// Building models made in Blender (art/*.py → public/models/<type>.glb). Until one loads, or if it fails,
// the building keeps its code-built model from models.ts.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BUILDING_TYPES, BuildingType } from '../config';
import { setModelTemplate } from './models';
import { toonCopy } from './scenery';

/** Buildings that have a Blender model: all of them (art/main_shelter.py, art/buildings.py). */
export const BLENDER_MODELS: BuildingType[] = BUILDING_TYPES;

/** Loads every Blender model; `onLoaded` runs for each one that is ready, so shown buildings can swap theirs. */
export function loadBuildingModels(onLoaded: (type: BuildingType) => void) {
  const loader = new GLTFLoader();
  const mats = new Map<string, THREE.MeshToonMaterial>();
  for (const type of BLENDER_MODELS) {
    loader.loadAsync(`${import.meta.env.BASE_URL}models/${type}.glb`)
      .then((gltf) => {
        const root = gltf.scene.getObjectByName(`building_${type}`);
        if (!root) throw new Error(`no building_${type} node in the file`);
        root.removeFromParent();
        root.position.set(0, 0, 0);
        // lights get their glow material from the world each frame; everything else turns toon
        root.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh && mesh.userData.role !== 'light') mesh.material = toonCopy(mesh, mats);
        });
        setModelTemplate(type, root);
        onLoaded(type);
      })
      .catch((e) => console.warn(`Blender model for ${type} not loaded; using the built-in one.`, e));
  }
}
