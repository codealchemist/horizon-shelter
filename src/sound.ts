/**
 * All the game's sounds, made in code with the Web Audio API: short tones and filtered noise, no audio files.
 * `sound.play(name)` plays one; `waveSounds` plays the ones for the phases of the wave.
 * Loads and does nothing where there is no Web Audio (old browsers, the sim tests in Node).
 */
import { PhaseId } from './config';
import { activeEvents, GameState } from './state';

interface Note {
  /** Seconds after the sound starts (default 0), and how long it lasts. */
  at?: number;
  dur: number;
  /** Pitch in Hz; with several values it glides through them, evenly spaced. For noise, the middle of the band heard. */
  f: number[];
  /** Loudest level, 0..1. Action sounds stay under 0.35 and phase sounds under 0.6 in total, so both together don't distort. */
  gain: number;
  wave?: OscillatorType | 'noise';
  /** Seconds the note takes to fade at its end (default: it fades from the start, like something struck). */
  release?: number;
}

/** The player's actions. */
const ACTIONS = {
  select: [{ dur: 0.07, f: [660], gain: 0.2 }],
  build: [
    { dur: 0.12, f: [420, 160], gain: 0.3, wave: 'noise' }, { dur: 0.13, f: [196], gain: 0.2, wave: 'triangle' },
    { at: 0.11, dur: 0.17, f: [294], gain: 0.24, wave: 'triangle' },
  ],
  repair: [0, 0.08, 0.16].flatMap((at): Note[] => [
    { at, dur: 0.05, f: [2600], gain: 0.22, wave: 'noise' }, { at, dur: 0.06, f: [1180], gain: 0.08, wave: 'triangle' },
  ]),
  order: [{ dur: 0.08, f: [523], gain: 0.2 }, { at: 0.08, dur: 0.14, f: [784, 830], gain: 0.2 }],
  cancel: [{ dur: 0.09, f: [587], gain: 0.2 }, { at: 0.08, dur: 0.16, f: [392, 349], gain: 0.22 }],
  cover: [0, 0.14].map((at): Note => ({ at, dur: 0.13, f: [370, 440], gain: 0.3, wave: 'triangle', release: 0.06 })),
  coverOff: [{ dur: 0.29, f: [440, 330], gain: 0.2, release: 0.2 }],
  milestone: [523, 659, 784].map((f, i): Note => ({ at: i * 0.1, dur: 0.25, f: [f], gain: 0.2, wave: 'triangle' })),
  rejected: [{ dur: 0.08, f: [165], gain: 0.13, wave: 'square' }, { at: 0.09, dur: 0.13, f: [124], gain: 0.13, wave: 'square' }],
} satisfies Record<string, Note[]>;

/** The phases of the wave. */
const PHASE_CHANGES = {
  alert: [0, 0.3].map((at): Note => ({ at, dur: 0.6, f: [587], gain: 0.36, wave: 'triangle' })),
  // three siren cycles, then it fades out
  alarm: [
    { dur: 3.1, f: [440, 760, 440, 760, 440, 760, 440], gain: 0.4, wave: 'triangle', release: 0.6 },
    { dur: 3.1, f: [440, 760, 440, 760, 440, 760, 440], gain: 0.12, wave: 'sawtooth', release: 0.6 },
  ],
  allClear: [392, 494, 587].map((f, i): Note => ({ at: i * 0.28, dur: 1.5, f: [f], gain: 0.3 })),
  newWave: [{ dur: 0.35, f: [392], gain: 0.1 }, { at: 0.18, dur: 0.45, f: [523], gain: 0.1 }],
} satisfies Record<string, Note[]>;

type ActionSound = keyof typeof ACTIONS;
type PhaseSound = keyof typeof PHASE_CHANGES;
export type SoundName = ActionSound | PhaseSound;
type Channel = 'action' | 'phase';

export const SOUNDS: Record<SoundName, Note[]> = { ...ACTIONS, ...PHASE_CHANGES };
export const channelOf = (name: SoundName): Channel => (name in PHASE_CHANGES ? 'phase' : 'action');
/** Length of a sound in seconds. */
export const soundLength = (name: SoundName) => Math.max(...SOUNDS[name].map((n) => (n.at ?? 0) + n.dur));

const ATTACK_SEC = 0.006;
const STOP_SEC = 0.02;
/** A sound the browser held back for longer than this is dropped, not played late. */
const LATE_MS = 500;

let noise: AudioBuffer | undefined;
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  if (noise?.sampleRate === ctx.sampleRate) return noise;
  noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

/** Schedule a sound's notes into `out`, starting at `start`. Returns what is playing, to stop it early. */
export function schedule(ctx: BaseAudioContext, out: AudioNode, name: SoundName, start: number): AudioScheduledSourceNode[] {
  return SOUNDS[name].map((n) => {
    const from = start + (n.at ?? 0), end = from + n.dur;
    const level = ctx.createGain();
    level.gain.setValueAtTime(0, from);
    level.gain.linearRampToValueAtTime(n.gain, from + ATTACK_SEC);
    if (n.release) level.gain.setValueAtTime(n.gain, end - n.release);
    level.gain.exponentialRampToValueAtTime(n.gain / 1000, end);
    level.connect(out);
    let source: OscillatorNode | AudioBufferSourceNode, pitch: AudioParam;
    if (n.wave === 'noise') {
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.connect(level);
      pitch = band.frequency;
      source = ctx.createBufferSource();
      source.buffer = noiseBuffer(ctx);
      source.connect(band);
    } else {
      source = ctx.createOscillator();
      source.type = n.wave ?? 'sine';
      pitch = source.frequency;
      source.connect(level);
    }
    pitch.setValueAtTime(n.f[0], from);
    n.f.slice(1).forEach((f, i) => pitch.linearRampToValueAtTime(f, from + (n.dur * (i + 1)) / (n.f.length - 1)));
    source.start(from);
    source.stop(end);
    return source;
  });
}

const KEY = 'hs.sound';
const DEFAULTS = { on: true, volume: 0.5 };
const clampVolume = (v: number) => Math.min(1, Math.max(0, v));

/** The saved setting. It has its own key: it is not part of the theme. */
export function loadSoundSettings(): typeof DEFAULTS {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      on: typeof saved?.on === 'boolean' ? saved.on : DEFAULTS.on,
      volume: Number.isFinite(saved?.volume) ? clampVolume(saved.volume) : DEFAULTS.volume,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

class Sound {
  private settings = loadSoundSettings();
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  /** One sound at a time per channel: a new one cuts the previous one short, so fast clicks never pile up. */
  private playing: Partial<Record<Channel, { out: GainNode; sources: AudioScheduledSourceNode[] }>> = {};

  get on() { return this.settings.on; }
  /** 0..1 */
  get volume() { return this.settings.volume; }

  setOn(on: boolean) {
    this.settings.on = on;
    this.save();
    if (on) this.unlock();
    else { this.stop('action'); this.stop('phase'); }
  }

  setVolume(volume: number) {
    this.settings.volume = clampVolume(volume);
    this.save();
    if (this.master) this.master.gain.value = this.volume;
  }

  private save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.settings)); } catch { /* storage full or blocked */ }
  }

  /**
   * Browsers only allow audio once the player interacts with the page, and may suspend it later (a phone, after
   * switching apps). Call on every click, tap and key: it starts or resumes the audio when needed.
   */
  unlock() {
    if (!this.on || typeof AudioContext === 'undefined') return;
    // some input doesn't count for the browser (Esc, a scripted click): starting audio then would log a warning
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    if (!this.ctx) {
      try { this.ctx = new AudioContext(); } catch { return; }
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); // refused: the next tap tries again
  }

  play(name: SoundName) {
    const { ctx } = this;
    if (!ctx || !this.on) return;
    if (ctx.state === 'running') { this.start(name); return; }
    const asked = performance.now();
    ctx.resume().then(() => { if (this.on && performance.now() - asked < LATE_MS) this.start(name); }, () => {});
  }

  private start(name: SoundName) {
    const ctx = this.ctx!, channel = channelOf(name);
    this.stop(channel);
    const out = ctx.createGain();
    out.connect(this.master!);
    this.playing[channel] = { out, sources: schedule(ctx, out, name, ctx.currentTime) };
  }

  /** Fade out what a channel is playing, fast enough to be at once but without a click. */
  stop(channel: Channel) {
    const voice = this.playing[channel];
    if (!voice) return;
    delete this.playing[channel];
    const now = this.ctx!.currentTime;
    voice.out.gain.setValueAtTime(1, now);
    voice.out.gain.linearRampToValueAtTime(0, now + STOP_SEC);
    for (const source of voice.sources) source.stop(now + STOP_SEC);
  }
}

export const sound = new Sound();

// ── Phases of the wave ──────────────────────────────────────────────────────

interface Moment { wave: number; phase: PhaseId; striking: boolean }
const momentOf = (s: GameState): Moment => ({ wave: s.wave.number, phase: s.wave.phase, striking: activeEvents(s).length > 0 });

/** The sound for what changed between two moments; when several phases passed, only the last change counts. */
function phaseSound(was: Moment, now: Moment): PhaseSound | null {
  if (now.striking) return was.striking ? null : 'alarm';
  if (was.wave !== now.wave || was.phase !== now.phase) {
    if (now.phase === 'prep') return 'newWave';
    if (now.phase === 'alert') return 'alert';
    if (now.phase === 'recovery') return 'allClear';
  }
  // an event triggered from the Dev tab ends without a change of phase
  return was.striking ? 'allClear' : null;
}

/** Watches the game frame by frame and plays a sound when an event starts or ends, or the phase changes. */
export const waveSounds = {
  was: null as Moment | null,
  /** A new or loaded game: nothing sounds until its next change. */
  reset(s: GameState) {
    this.was = momentOf(s);
    sound.stop('phase');
  },
  update(s: GameState) {
    const now = momentOf(s);
    const name = this.was && phaseSound(this.was, now);
    this.was = now;
    if (name) sound.play(name);
  },
};
