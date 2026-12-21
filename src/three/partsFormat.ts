// Model parts sidecar format: `<model>.parts.json` next to `<model>.glb` (public/models, art/out/…). It is the only
// source of part roles (light, spin, scan beam start) and model values (roof height, scaffold tier, robot hip), for
// Blender and Sculta models alike; glTF extras are ignored. Entries name nodes, so node names in the model must be
// unique and stable. Plain code with no imports: the sim tests check the shipped sidecars with it. Loading and matching
// against a three.js model: modelParts.ts. Format (README "Model parts sidecar"):
//   { "format": 1, "model": "detection", "root": "building_detection",      (root: optional, see ModelParts)
//     "values": { "height": 100 },
//     "parts": [ { "node": "radar_head", "spin": { "axis": "y", "speed": 0.6 } },
//                { "node": "light_1", "light": "#ff4a3d" },
//                { "node": "beam_from", "beam": true } ] }
// A part may have several roles at once (a spinning light: "light" and "spin" in one entry).

export const PARTS_FORMAT = 1;
export type Axis = 'x' | 'y' | 'z';
/** Model values: roof height (buildings, vehicles), height of one scaffold tier, robot hip height and leg offset. */
export const VALUE_KEYS = ['height', 'tier', 'hip', 'leg_x'] as const;
export type ValueKey = typeof VALUE_KEYS[number];
/** Shortest scaffold tier: the game stacks tiers up to a building's height, so zero or a tiny one would never end. */
export const MIN_TIER = 1;

export interface PartEntry {
  node: string;
  /** Glows in this colour ("#rrggbb"); the game swaps its material. */
  light?: string;
  /** Turns about this (three.js) axis at `speed` radians/s while the building is staffed. */
  spin?: { axis: Axis; speed: number };
  /** Where the scan beam starts. */
  beam?: true;
}

export interface ModelParts {
  model: string;
  /** The model's root node (Blender: building_<type>, robot); none = the whole scene (Sculta writes no root node). */
  root?: string;
  values: Partial<Record<ValueKey, number>>;
  parts: PartEntry[];
}

export const ROLE_KEYS = ['light', 'spin', 'beam'] as const;
/** Node names: letters, digits, "_" and "-" only, so three.js keeps them as they are (it drops ".", ":", "/" …). */
export const NODE_NAME = /^[A-Za-z0-9_-]{1,64}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Checks a parsed sidecar on its own (shape, types, duplicates, required values). Returns the sidecar only when there
 * are no errors; each error names the file and the entry.
 */
export function parseModelParts(raw: unknown, model: string, required: readonly ValueKey[] = []): { parts?: ModelParts; errors: string[] } {
  const file = `${model}.parts.json`;
  const errors: string[] = [];
  const err = (msg: string) => errors.push(`${file}: ${msg}`);
  if (!isObj(raw)) return { errors: [`${file}: not a JSON object`] };
  for (const k of Object.keys(raw)) if (!['format', 'model', 'root', 'values', 'parts'].includes(k)) err(`unknown key "${k}"`);
  if (raw.format !== PARTS_FORMAT) err(`format is ${JSON.stringify(raw.format)}, expected ${PARTS_FORMAT}`);
  if (raw.model !== model) err(`model is ${JSON.stringify(raw.model)}, expected "${model}"`);
  if (raw.root !== undefined && raw.root !== null && (typeof raw.root !== 'string' || !NODE_NAME.test(raw.root))) {
    err(`root ${JSON.stringify(raw.root)} is not a plain node name (letters, digits, _ and - only)`);
  }

  const values: ModelParts['values'] = {};
  if (raw.values !== undefined && !isObj(raw.values)) err('values is not an object');
  else for (const [k, v] of Object.entries(raw.values ?? {})) {
    if (!(VALUE_KEYS as readonly string[]).includes(k)) err(`values: unknown key "${k}" (known: ${VALUE_KEYS.join(', ')})`);
    else if (!finite(v)) err(`values.${k} is not a number`);
    else if (k === 'tier' && v < MIN_TIER) err(`values.tier is ${v}, must be at least ${MIN_TIER}`);
    else if (v < 0) err(`values.${k} is ${v}, must not be negative`);
    else values[k as ValueKey] = v;
  }
  // a required value must be above 0; an optional one may be 0 (the scaffold and rubble have height 0)
  for (const k of required) {
    if (values[k] === 0) err(`values.${k} is 0, must be above 0`);
    else if (values[k] === undefined && !(isObj(raw.values) && k in raw.values)) err(`values.${k} is missing`);
  }

  const parts: PartEntry[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(raw.parts)) err('parts is not a list');
  else raw.parts.forEach((p: unknown, i: number) => {
    const at = `parts[${i}]`;
    if (!isObj(p)) return err(`${at} is not an object`);
    if (typeof p.node !== 'string' || !p.node) return err(`${at}: node (the part's name) is missing`);
    const where = `${at} (${p.node})`;
    if (!NODE_NAME.test(p.node)) return err(`${where}: not a plain node name (letters, digits, _ and - only)`);
    if (seen.has(p.node)) return err(`${where}: duplicate entry for this node`);
    seen.add(p.node);
    const e: PartEntry = { node: p.node };
    const bad = errors.length;
    for (const k of Object.keys(p)) if (k !== 'node' && !(ROLE_KEYS as readonly string[]).includes(k)) err(`${where}: unknown key "${k}" (known: ${ROLE_KEYS.join(', ')})`);
    if (!ROLE_KEYS.some((k) => k in p)) err(`${where}: no role (${ROLE_KEYS.join(', ')})`);
    if ('light' in p) {
      if (typeof p.light === 'string' && /^#[0-9a-f]{6}$/i.test(p.light)) e.light = p.light.toLowerCase();
      else err(`${where}: light must be a colour like "#ffd36b"`);
    }
    if ('spin' in p) {
      const s = p.spin;
      if (isObj(s) && (s.axis === 'x' || s.axis === 'y' || s.axis === 'z') && finite(s.speed)) e.spin = { axis: s.axis, speed: s.speed };
      else err(`${where}: spin must be { "axis": "x" | "y" | "z", "speed": radians per second }`);
    }
    if ('beam' in p) {
      if (p.beam === true) e.beam = true;
      else err(`${where}: beam must be true`);
    }
    if (errors.length === bad) parts.push(e);
  });
  if (errors.length) return { errors };
  return { parts: { model, root: (raw.root as string | null | undefined) ?? undefined, values, parts }, errors };
}
