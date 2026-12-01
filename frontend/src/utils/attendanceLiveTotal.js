import { useState, useEffect } from "react";

/**
 * Elapsed seconds from check-in to `nowMs` (for display while session is still open).
 * Server still records final duration on check-out.
 */
export function openSessionElapsedSeconds(inTimeIso, nowMs = Date.now()) {
  if (inTimeIso == null || inTimeIso === "") return 0;
  const t = new Date(inTimeIso).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.floor((nowMs - t) / 1000));
}

/** API total (completed sessions only) + live elapsed for current open session. */
export function liveTotalWorkingSeconds(storedSeconds, openSession, nowMs = Date.now()) {
  const base = Number(storedSeconds) || 0;
  if (!openSession?.in_time) return base;
  return base + openSessionElapsedSeconds(openSession.in_time, nowMs);
}

/** Re-render once per second while there is an open session so "Total today" ticks. */
export function useNowTickWhileOpen(openSession) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!openSession?.in_time) return undefined;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [openSession?.in_time]);
  return nowMs;
}
