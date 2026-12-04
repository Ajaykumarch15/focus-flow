/**
 * restCycle.ts — Focus/rest cadence for task detail timers.
 *
 * After every FOCUS_INTERVAL_MS of *running* focus time the cycle starts a
 * REST_DURATION_MS rest break (a chime is sounded by the caller; the timer
 * itself keeps running — rest time does not count toward the next break).
 * When the rest elapses a resume chime is sounded and focus counting resumes.
 *
 * The state machine is pure so it can be unit-tested and reused by the hook
 * that mounts it on both task detail pages.
 */

/** Focus time between two rest breaks (45 minutes). */
export const FOCUS_INTERVAL_MS = 45 * 60 * 1000;

/** Length of the rest break between focus intervals (5 minutes). */
export const REST_DURATION_MS = 5 * 60 * 1000;

export type RestCyclePhase = 'focus' | 'rest';

export interface RestCycleState {
  /** Focus time accumulated toward the next break. Never >= FOCUS_INTERVAL_MS. */
  focusMs: number;
  phase: RestCyclePhase;
  /** Wall-clock timestamp the current rest ends at (only while phase === 'rest'). */
  restEndsAt: number | null;
}

/** Emitted when the caller should play a chime. */
export type RestCycleEvent = 'rest-start' | 'rest-end' | null;

export type RestTimerState = 'idle' | 'running' | 'paused';

export function initialRestCycle(): RestCycleState {
  return { focusMs: 0, phase: 'focus', restEndsAt: null };
}

/** Focus time left before the next rest break. */
export function focusRemainingMs(state: RestCycleState): number {
  if (state.phase === 'rest') return 0;
  return Math.max(0, FOCUS_INTERVAL_MS - state.focusMs);
}

/** Milliseconds left in the current rest break (0 while focusing). */
export function restRemainingMs(state: RestCycleState, now: number = Date.now()): number {
  if (state.phase !== 'rest' || state.restEndsAt === null) return 0;
  return Math.max(0, state.restEndsAt - now);
}

/**
 * Advance the cycle by one tick.
 *
 * @param state     current cycle state
 * @param timerState state of the task's focus timer right now
 * @param now       current wall-clock time
 * @param lastTick  wall-clock time of the previous tick
 */
export function advanceRestCycle(
  state: RestCycleState,
  timerState: RestTimerState,
  now: number,
  lastTick: number,
): { state: RestCycleState; event: RestCycleEvent } {
  // Rest is wall-clock based: it ends after REST_DURATION_MS regardless of
  // whether the focus timer is running, paused or stopped meanwhile.
  if (state.phase === 'rest') {
    if (state.restEndsAt !== null && now >= state.restEndsAt) {
      return {
        state: { focusMs: state.focusMs, phase: 'focus', restEndsAt: null },
        event: 'rest-end',
      };
    }
    return { state, event: null };
  }

  // Only running time counts toward the next break.
  if (timerState !== 'running') return { state, event: null };

  const delta = now - lastTick;
  if (delta <= 0) return { state, event: null };

  const focusMs = state.focusMs + delta;
  if (focusMs >= FOCUS_INTERVAL_MS) {
    // Carry the overflow so the next break stays on the same cadence.
    return {
      state: {
        focusMs: focusMs - FOCUS_INTERVAL_MS,
        phase: 'rest',
        restEndsAt: now + REST_DURATION_MS,
      },
      event: 'rest-start',
    };
  }

  return { state: { focusMs, phase: 'focus', restEndsAt: null }, event: null };
}

/** Re-load a persisted cycle, dropping anything that is no longer meaningful. */
export function normalizeRestCycle(raw: unknown): RestCycleState | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<RestCycleState>;
  if (candidate.phase !== 'focus' && candidate.phase !== 'rest') return null;

  const focusMs =
    typeof candidate.focusMs === 'number' && Number.isFinite(candidate.focusMs)
      ? Math.min(Math.max(0, candidate.focusMs), FOCUS_INTERVAL_MS)
      : 0;

  if (candidate.phase === 'rest') {
    const restEndsAt =
      typeof candidate.restEndsAt === 'number' && Number.isFinite(candidate.restEndsAt)
        ? candidate.restEndsAt
        : null;
    if (restEndsAt === null) return null;
    // A rest that expired while the tab was closed resolves silently — no
    // chime should fire just because the page was reopened.
    if (restEndsAt <= Date.now()) return { focusMs, phase: 'focus', restEndsAt: null };
    return { focusMs, phase: 'rest', restEndsAt };
  }

  return { focusMs, phase: 'focus', restEndsAt: null };
}
