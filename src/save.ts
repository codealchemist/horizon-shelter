import { BUILDINGS } from './config';
import { createState, GameState, SAVE_VERSION } from './state';

const FORMAT = 'horizon-shelter-save';
const SLOT_KEY = (slot: string) => `hs.save.${slot}`;
export const SLOTS = ['1', '2', '3'];
export const AUTOSAVE = 'auto';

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
  if ((f.version ?? 0) < 2) throw new Error('Save is from an older, incompatible prototype version');
  const st = f.state as GameState;
  const base = createState(st.playersCount ?? 1, st.botAllies ?? true);
  const merged: GameState = {
    ...base,
    ...st,
    wave: { ...base.wave, ...st.wave },
    resources: { ...base.resources, ...st.resources },
    shelter: { ...base.shelter, ...st.shelter },
    metrics: { ...base.metrics, ...st.metrics },
    people: st.people ?? base.people,
    buildings: st.buildings ?? base.buildings,
    reports: st.reports ?? [],
    log: st.log ?? [],
  };
  if (!merged.buildings.some((b) => b.type === 'main_shelter')) throw new Error('Save has no Main Shelter');
  // v3: fatigue, homes, shift rotation, airport
  merged.airport = { ...base.airport, ...(st.airport ?? {}) };
  for (const b of merged.buildings) {
    b.output ??= b.present; b.rotate ??= false; b.shiftT ??= 0; b.defect ??= false; b.emergency ??= false;
  }
  // v4: power plants, defenses and warehouses run without staff: free their old crews.
  merged.defects = { ...base.defects, ...(st.defects ?? {}) };
  const selfRun = new Set(merged.buildings.filter((b) => BUILDINGS[b.type].maxWorkers === 0 && b.progress >= 1 && !b.repairing).map((b) => b.uid));
  for (const p of merged.people) if (p.job && selfRun.has(p.job)) { p.job = null; p.offShift = false; p.resting = false; }
  for (const p of merged.people) {
    p.home ??= null; p.homePinned ??= false; p.fatigue ??= 0; p.resting ??= false; p.offShift ??= false; p.idleH ??= 0; p.leaving ??= false;
  }
  merged.version = SAVE_VERSION;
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
