/**
 * Timers are derived from timestamps, never from interval counters, because
 * iOS suspends backgrounded web apps. A setInterval only triggers re-renders.
 */
export function elapsedSeconds(
  startedAt: string,
  opts: { now?: number; pausedSeconds?: number; pausedAt?: string | null; endedAt?: string | null } = {},
): number {
  const start = Date.parse(startedAt);
  if (Number.isNaN(start)) return 0;
  const end = opts.endedAt
    ? Date.parse(opts.endedAt)
    : opts.pausedAt
      ? Date.parse(opts.pausedAt)
      : (opts.now ?? Date.now());
  const raw = (end - start) / 1000 - (opts.pausedSeconds ?? 0);
  return Math.max(0, Math.floor(raw));
}

export function restRemaining(rest: { startedAt: string; durationS: number } | null, now = Date.now()): number | null {
  if (!rest) return null;
  const end = Date.parse(rest.startedAt) + rest.durationS * 1000;
  return Math.ceil((end - now) / 1000);
}
