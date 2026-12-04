import { useCallback, useEffect, useRef, useState } from 'react';
import { parallelTimerEngine } from '@worklog/services/parallelTimerEngine';
import { isChimeMuted, playChime, primeChime, setChimeMuted } from '@shared/utils/chime';
import {
  advanceRestCycle,
  focusRemainingMs,
  initialRestCycle,
  normalizeRestCycle,
  restRemainingMs,
  type RestCyclePhase,
  type RestCycleState,
} from '@shared/utils/restCycle';

const STORAGE_PREFIX = 'ff_rest_cycle_';
const TICK_MS = 1000;
const PERSIST_EVERY_MS = 10_000;

function storageKey(taskId: string): string {
  return `${STORAGE_PREFIX}${taskId}`;
}

function loadCycle(taskId: string): RestCycleState | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(storageKey(taskId));
    if (!raw) return null;
    return normalizeRestCycle(JSON.parse(raw));
  } catch {
    return null;
  }
}

function saveCycle(taskId: string, state: RestCycleState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(storageKey(taskId), JSON.stringify(state));
  } catch {
    /* storage unavailable — the cycle simply won't survive a reload */
  }
}

export interface FocusRestCycle {
  phase: RestCyclePhase;
  /** Focus time banked toward the next break. */
  focusMs: number;
  /** Milliseconds until the next rest break (0 while resting). */
  focusRemainingMs: number;
  /** Milliseconds left in the current rest break (0 while focusing). */
  restRemainingMs: number;
  muted: boolean;
  toggleMute: () => void;
}

/**
 * Drives the 45-minute focus → 5-minute rest cycle for one task.
 *
 * Focus time only accumulates while the task's parallel timer is running;
 * rest breaks are wall-clock based. Both transitions are announced with a
 * chime (rest cue at 45 min, resume cue 5 min later). Progress is persisted
 * per task so a reload does not restart the cadence, and the timer itself is
 * never paused — the cycle is sound + reminder only.
 */
export function useFocusRestCycle(taskId: string): FocusRestCycle {
  const [cycle, setCycle] = useState<RestCycleState>(() => loadCycle(taskId) ?? initialRestCycle());
  const [muted, setMuted] = useState<boolean>(() => isChimeMuted());

  const cycleRef = useRef<RestCycleState>(cycle);
  const lastTickRef = useRef<number>(Date.now());
  const lastPersistRef = useRef<number>(Date.now());

  useEffect(() => {
    if (!taskId) return;

    primeChime();

    const loaded = loadCycle(taskId) ?? initialRestCycle();
    cycleRef.current = loaded;
    lastTickRef.current = Date.now();
    lastPersistRef.current = Date.now();
    setCycle(loaded);

    const persist = () => {
      saveCycle(taskId, cycleRef.current);
      lastPersistRef.current = Date.now();
    };

    const intervalId = window.setInterval(() => {
      const now = Date.now();
      const lastTick = lastTickRef.current;
      lastTickRef.current = now;

      const previous = cycleRef.current;
      const timerState = parallelTimerEngine.getState(taskId);
      const { state, event } = advanceRestCycle(previous, timerState, now, lastTick);
      cycleRef.current = state;

      if (event === 'rest-start') {
        playChime('rest');
        persist();
        setCycle({ ...state });
        return;
      }
      if (event === 'rest-end') {
        playChime('resume');
        persist();
        setCycle({ ...state });
        return;
      }

      const changed =
        state.phase !== previous.phase ||
        state.focusMs !== previous.focusMs ||
        state.restEndsAt !== previous.restEndsAt;
      // Re-render on every focus tick (running) and every rest tick (countdown
      // is wall-clock, so it needs a tick even when the state object is equal);
      // an idle cycle never changes, so nothing re-renders.
      if (changed || state.phase === 'rest') setCycle({ ...state });
      if (state.focusMs !== previous.focusMs && now - lastPersistRef.current >= PERSIST_EVERY_MS) {
        persist();
      }
    }, TICK_MS);

    return () => {
      window.clearInterval(intervalId);
      saveCycle(taskId, cycleRef.current);
    };
  }, [taskId]);

  const toggleMute = useCallback(() => {
    setMuted((current) => {
      const next = !current;
      setChimeMuted(next);
      return next;
    });
  }, []);

  return {
    phase: cycle.phase,
    focusMs: cycle.focusMs,
    focusRemainingMs: focusRemainingMs(cycle),
    restRemainingMs: restRemainingMs(cycle),
    muted,
    toggleMute,
  };
}
