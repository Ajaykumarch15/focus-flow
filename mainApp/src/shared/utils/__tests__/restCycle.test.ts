import { describe, expect, it } from 'vitest';
import {
  advanceRestCycle,
  focusRemainingMs,
  FOCUS_INTERVAL_MS,
  initialRestCycle,
  normalizeRestCycle,
  REST_DURATION_MS,
  restRemainingMs,
} from '../restCycle';

const MIN = 60_000;

describe('restCycle — 45-min focus / 5-min rest cadence', () => {
  it('accumulates focus time only while the timer is running', () => {
    const start = initialRestCycle();
    const running = advanceRestCycle(start, 'running', 1_000, 0);
    expect(running.state.focusMs).toBe(1_000);
    expect(running.event).toBeNull();

    const paused = advanceRestCycle(start, 'paused', 1_000, 0);
    expect(paused.state.focusMs).toBe(0);
    expect(paused.event).toBeNull();

    const idle = advanceRestCycle(start, 'idle', 1_000, 0);
    expect(idle.state.focusMs).toBe(0);
  });

  it('sounds the rest cue at exactly 45 minutes of running focus', () => {
    const before = { focusMs: 45 * MIN - 2_000, phase: 'focus' as const, restEndsAt: null };
    const at44 = advanceRestCycle(before, 'running', 44 * MIN, 44 * MIN - 1_000);
    expect(at44.event).toBeNull();
    expect(at44.state.phase).toBe('focus');
    expect(at44.state.focusMs).toBe(45 * MIN - 1_000);

    const at45 = advanceRestCycle(at44.state, 'running', 45 * MIN, 44 * MIN);
    expect(at45.event).toBe('rest-start');
    expect(at45.state.phase).toBe('rest');
    expect(at45.state.restEndsAt).toBe(45 * MIN + REST_DURATION_MS);
  });

  it('keeps counting focus time (never pauses the timer) during rest', () => {
    const resting = {
      focusMs: 0,
      phase: 'rest' as const,
      restEndsAt: 10 * MIN,
    };
    const midRest = advanceRestCycle(resting, 'running', 2 * MIN, MIN);
    expect(midRest.event).toBeNull();
    expect(midRest.state.phase).toBe('rest');
    expect(midRest.state.focusMs).toBe(0);
  });

  it('sounds the resume cue after the 5-minute rest elapses', () => {
    const resting = { focusMs: 1_500, phase: 'rest' as const, restEndsAt: 10 * MIN };
    const almost = advanceRestCycle(resting, 'running', 10 * MIN - 1, 9 * MIN);
    expect(almost.event).toBeNull();
    expect(almost.state.phase).toBe('rest');

    const done = advanceRestCycle(resting, 'running', 10 * MIN, 9 * MIN);
    expect(done.event).toBe('rest-end');
    expect(done.state.phase).toBe('focus');
    expect(done.state.restEndsAt).toBeNull();
    expect(done.state.focusMs).toBe(1_500); // banked focus survives the break
  });

  it('ends the rest on wall-clock time even when the timer is paused or stopped', () => {
    const resting = { focusMs: 0, phase: 'rest' as const, restEndsAt: 5 * MIN };
    expect(advanceRestCycle(resting, 'paused', 6 * MIN, 5 * MIN).event).toBe('rest-end');
    expect(advanceRestCycle(resting, 'idle', 9 * MIN, 5 * MIN).event).toBe('rest-end');
  });

  it('carries the overflow so the next break stays on cadence', () => {
    const over = {
      focusMs: FOCUS_INTERVAL_MS - 500,
      phase: 'focus' as const,
      restEndsAt: null,
    };
    const { state, event } = advanceRestCycle(over, 'running', 45 * MIN, 45 * MIN - 1_000);
    expect(event).toBe('rest-start');
    expect(state.focusMs).toBe(500);
    expect(state.focusMs).toBeLessThan(FOCUS_INTERVAL_MS);
  });

  it('reports remaining focus and rest time', () => {
    const focus = { focusMs: 10 * MIN, phase: 'focus' as const, restEndsAt: null };
    expect(focusRemainingMs(focus)).toBe(35 * MIN);
    expect(restRemainingMs(focus)).toBe(0);

    const resting = { focusMs: 0, phase: 'rest' as const, restEndsAt: 10 * MIN };
    expect(focusRemainingMs(resting)).toBe(0);
    expect(restRemainingMs(resting, 8 * MIN)).toBe(2 * MIN);
    expect(restRemainingMs(resting, 11 * MIN)).toBe(0);
  });
});

describe('restCycle — persisted state normalization', () => {
  it('accepts a valid focus cycle', () => {
    expect(normalizeRestCycle({ focusMs: 5 * MIN, phase: 'focus', restEndsAt: null })).toEqual({
      focusMs: 5 * MIN,
      phase: 'focus',
      restEndsAt: null,
    });
  });

  it('keeps a rest break that has not expired yet', () => {
    const restEndsAt = Date.now() + 60_000;
    expect(
      normalizeRestCycle({ focusMs: 0, phase: 'rest', restEndsAt }),
    ).toEqual({ focusMs: 0, phase: 'rest', restEndsAt });
  });

  it('resolves an expired rest silently instead of chiming on load', () => {
    const result = normalizeRestCycle({
      focusMs: 1_000,
      phase: 'rest',
      restEndsAt: Date.now() - 1_000,
    });
    expect(result).toEqual({ focusMs: 1_000, phase: 'focus', restEndsAt: null });
  });

  it('rejects malformed payloads', () => {
    expect(normalizeRestCycle(null)).toBeNull();
    expect(normalizeRestCycle('nope')).toBeNull();
    expect(normalizeRestCycle({ focusMs: 1, phase: 'break' })).toBeNull();
    expect(normalizeRestCycle({ focusMs: Number.NaN, phase: 'focus' })).toEqual({
      focusMs: 0,
      phase: 'focus',
      restEndsAt: null,
    });
  });
});
