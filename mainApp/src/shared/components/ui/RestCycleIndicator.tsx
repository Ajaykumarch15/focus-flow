import { motion } from 'framer-motion';
import { Coffee, Volume2, VolumeX } from 'lucide-react';
import { useFocusRestCycle } from '@shared/hooks/useFocusRestCycle';

interface RestCycleIndicatorProps {
  taskId: string;
  /** True while the task's focus timer is running or paused. */
  active: boolean;
  className?: string;
}

function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Compact status line under the focus timer: counts down to the 45-minute
 * rest break, then counts down the 5-minute rest before the resume chime.
 * Purely informational — the focus timer keeps running through the rest.
 */
export function RestCycleIndicator({ taskId, active, className = '' }: RestCycleIndicatorProps) {
  const { phase, focusRemainingMs, restRemainingMs, muted, toggleMute } = useFocusRestCycle(taskId);

  // Hidden while the timer is idle (unless a rest break is already in flight).
  if (!active && phase !== 'rest') return null;

  const isResting = phase === 'rest';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`mt-3 flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
        isResting
          ? 'border-emerald-400/30 bg-emerald-500/10'
          : 'border-surface-800 bg-surface-850/60'
      } ${className}`}
    >
      <span
        className={`flex min-w-0 items-center gap-1.5 text-[10px] font-semibold ${
          isResting ? 'text-emerald-300' : 'text-surface-400'
        }`}
      >
        <motion.span
          className={isResting ? 'text-emerald-400' : 'text-amber-400/80'}
          animate={isResting ? { rotate: [0, -8, 8, 0] } : { opacity: [1, 0.45, 1] }}
          transition={{ duration: isResting ? 2 : 2.4, repeat: Infinity }}
        >
          <Coffee size={12} />
        </motion.span>
        {isResting ? (
          <span className="truncate">
            Rest break · resume chime in{' '}
            <span className="font-mono tabular-nums">{formatClock(restRemainingMs)}</span>
          </span>
        ) : (
          <span className="truncate">
            Next rest in{' '}
            <span className="font-mono tabular-nums">{formatClock(focusRemainingMs)}</span>
          </span>
        )}
      </span>

      <button
        type="button"
        onClick={toggleMute}
        aria-label={muted ? 'Unmute break chimes' : 'Mute break chimes'}
        title={muted ? 'Break chimes muted' : 'Mute break chimes'}
        className={`flex-shrink-0 rounded p-1 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
          muted
            ? 'text-surface-500 hover:text-surface-300'
            : isResting
            ? 'text-emerald-400 hover:text-emerald-300'
            : 'text-surface-400 hover:text-surface-200'
        }`}
      >
        {muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
      </button>
    </div>
  );
}

export default RestCycleIndicator;
