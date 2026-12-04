/**
 * chime.ts — asset-free WebAudio chimes for the focus/rest cycle.
 *
 * Two distinct cues are synthesized at runtime so no audio files ship with
 * the app:
 *   - 'rest'   : descending three-note cue ("time to rest")
 *   - 'resume' : ascending three-note cue ("resume your task")
 *
 * Browsers only allow audio to start after a user gesture, so callers should
 * invoke primeChime() once on mount; the context is then created (and resumed)
 * on the first pointer/keydown.
 */

export type ChimeKind = 'rest' | 'resume';

const MUTED_KEY = 'ff_chime_muted';

interface ChimePreset {
  /** Frequencies in Hz, played in order. */
  notes: number[];
  /** Gap between notes, in seconds. */
  step: number;
  type: OscillatorType;
  /** Peak gain (0..1). */
  volume: number;
}

const CHIME_PRESETS: Record<ChimeKind, ChimePreset> = {
  rest: { notes: [659.25, 523.25, 392.0], step: 0.17, type: 'sine', volume: 0.22 },
  resume: { notes: [523.25, 659.25, 783.99], step: 0.15, type: 'triangle', volume: 0.2 },
};

let audioCtx: AudioContext | null = null;
let primed = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor: typeof AudioContext | undefined =
    window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!audioCtx) audioCtx = new Ctor();
    if (audioCtx.state === 'suspended') void audioCtx.resume().catch(() => undefined);
    return audioCtx;
  } catch {
    return null;
  }
}

/** Create/resume the AudioContext from within a user gesture (autoplay policy). */
export function unlockChime(): void {
  getAudioContext();
}

/**
 * Wire one-time gesture listeners so a chime can play later without a click.
 * Safe to call repeatedly.
 */
export function primeChime(): void {
  if (primed || typeof window === 'undefined') return;
  primed = true;
  const handler = () => {
    unlockChime();
    window.removeEventListener('pointerdown', handler);
    window.removeEventListener('keydown', handler);
  };
  window.addEventListener('pointerdown', handler);
  window.addEventListener('keydown', handler);
}

export function isChimeMuted(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setChimeMuted(muted: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (muted) localStorage.setItem(MUTED_KEY, '1');
    else localStorage.removeItem(MUTED_KEY);
  } catch {
    /* storage unavailable — mute simply won't persist */
  }
}

/**
 * Play a chime. Returns true when a sound was actually scheduled.
 * Never throws: audio failures must not break the timer UI.
 */
export function playChime(kind: ChimeKind): boolean {
  if (isChimeMuted()) return false;
  const ctx = getAudioContext();
  if (!ctx) return false;

  const preset = CHIME_PRESETS[kind];
  try {
    const start = ctx.currentTime + 0.02;
    preset.notes.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const noteStart = start + index * preset.step;
      const noteEnd = noteStart + 0.34;

      osc.type = preset.type;
      osc.frequency.setValueAtTime(freq, noteStart);

      gain.gain.setValueAtTime(0.0001, noteStart);
      gain.gain.exponentialRampToValueAtTime(preset.volume, noteStart + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, noteEnd);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(noteStart);
      osc.stop(noteEnd + 0.05);
    });
    return true;
  } catch {
    return false;
  }
}
