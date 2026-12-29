import { BUILDINGS, PEOPLE, PhaseId } from "./config";
import { isBuilt, applyRegions, createState, GameState, rollToughness, SAVE_VERSION } from './state';

const FORMAT = 'horizon-shelter-save';
const SLOT_KEY = (slot: string) => `hs.save.${slot}`;
export const SLOTS = ['1', '2', '3'];
export const AUTOSAVE = 'auto';

export function autosaveDue(previous: PhaseId, current: PhaseId): boolean {
  return previous === 'prep' && current === 'alert';
}

export interface SaveFile { format: string; version: number; savedAt: string; state: GameState }
export interface SlotInfo { slot: string; savedAt: string; wave: number; pop: number; players: number }

export function toSaveFile(s: GameState): SaveFile {
  return { format: FORMAT, version: SAVE_VERSION, savedAt: new Date().toISOString(), state: s };
}

/** Validate a parsed save and fill any fields missing from older versions. */
export function fromSaveFile(data: unknown): GameState {
  const f = data as Partial<SaveFile>;
  if (!f || f.format !== FORMAT || typeof f.state !== 'object' || !f.state) throw new Error('Not a Horizon & Shelter save');
  if ((f.version ?? 0) > SAVE_VERSION) throw new Error('Save is from a newer version');
  // v5 replaced people with robots (batteries, wear, new buildings): older saves can't be carried over.
  if ((f.version ?? 0) < 5) throw new Error('Save is from an older, incompatible prototype version');
  const st = f.state as GameState;
  const base = createState(st.playersCount ?? 1, st.botAllies ?? true);
  const merged: GameState = {
    ...base,
    ...st,
    wave: { ...base.wave, ...st.wave },
    resources: { ...base.resources, ...st.resources },
    shelter: { ...base.shelter, ...st.shelter },
    metrics: { ...base.metrics, ...st.metrics },
    drones: { ...base.drones, ...st.drones },
    defects: { ...base.defects, ...(st.defects ?? {}) },
    people: st.people ?? base.people,
    buildings: st.buildings ?? base.buildings,
    trucks: st.trucks ?? [],
    reports: st.reports ?? [],
    log: st.log ?? [],
  };
  for (const b of merged.buildings) b.cargo ??= [];
  for (const p of merged.people) {
    p.cargo ??= null;
    p.damage ??= p.injured ? 1 : 0; // older saves only knew working or damaged
    p.toughness ??= rollToughness();
    p.pickup ??= null;
    p.hauling ??= false;
    p.queuedAt ??= 0;
    p.shortFor ??= p.injuredFor;
    p.noSignal ??= null;
  }
  if ((f.version ?? 0) < 7) {
    const oldPads = new Set(merged.buildings.filter((b) => b.type === 'drone_pad').map((b) => b.uid));
    for (const b of merged.buildings) if (oldPads.has(b.uid)) { b.workers = 0; b.present = 0; b.output = 0; }
    for (const p of merged.people) if (p.job && oldPads.has(p.job)) {
      p.job = null;
      if (p.at && oldPads.has(p.at)) { p.at = null; p.inside = null; }
      p.dest = { kind: 'loiter', uid: null };
      p.enterT = 0;
    }
  }
  // Older saves tracked sensor capacity even before a forecast was revealed.
  if (merged.wave.revealedAt === null) merged.wave.warnLevel = 0;
  // Legacy repairs used regular workers and temporary overflow helpers.
  if ((f.version ?? 0) < 8) for (const b of merged.buildings) {
    if (!b.repairing) continue;
    const crew = merged.people.filter(p => p.job === b.uid);
    crew.slice(0, PEOPLE.buildCrewMax).forEach((p, i) => {
      p.repairReturn = { job: i < BUILDINGS[b.type].maxWorkers ? b.uid : null, dest: p.dest, delay: 0 };
    });
  }
  // Older saves staffed completed stations. Keep construction and repair crews.
  for (const b of merged.buildings) {
    if (b.type !== 'detection' || !isBuilt(b) || b.repairing) continue;
    b.workers = b.present = b.output = 0;
    for (const p of merged.people) {
      if (p.job === b.uid) p.job = null;
      if (p.at === b.uid && p.inside === 'work') { p.at = null; p.inside = null; }
      if (p.dest.uid === b.uid && p.dest.kind === 'job') {
        p.dest = { kind: 'loiter', uid: null };
        p.enterT = 0;
      }
    }
  }
  if (!merged.buildings.some((b) => b.type === 'main_shelter')) throw new Error('Save has no Main Shelter');
  merged.version = SAVE_VERSION;
  applyRegions(merged); // v5 saves have no new land yet: they get the fresh game's offered regions
  return merged;
}

export function saveSlot(slot: string, s: GameState): boolean {
  try {
    localStorage.setItem(SLOT_KEY(slot), JSON.stringify(toSaveFile(s)));
    return true;
  } catch {
    return false; // storage full
  }
}

export function loadSlot(slot: string): GameState | null {
  const raw = localStorage.getItem(SLOT_KEY(slot));
  if (!raw) return null;
  return fromSaveFile(JSON.parse(raw));
}

export function deleteSlot(slot: string) { localStorage.removeItem(SLOT_KEY(slot)); }

export function slotInfo(slot: string): SlotInfo | null {
  const raw = localStorage.getItem(SLOT_KEY(slot));
  if (!raw) return null;
  try {
    const f = JSON.parse(raw) as SaveFile;
    return { slot, savedAt: f.savedAt, wave: f.state.wave.number, pop: f.state.people?.length ?? 0, players: f.state.playersCount };
  } catch { return null; }
}

export function exportGame(s: GameState) {
  const blob = new Blob([JSON.stringify(toSaveFile(s), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `horizon-shelter-wave-${s.wave.number}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function importGame(file: File): Promise<GameState> {
  return fromSaveFile(JSON.parse(await file.text()));
}
