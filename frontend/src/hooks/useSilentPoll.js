import { useEffect, useRef } from "react";
import { useRefetchOnVisible } from "./useRefetchOnVisible";
import { REFRESH_INTERVALS } from "../constants/refreshIntervals";

/**
 * Runs pollFn on an interval while the tab is visible, and immediately when the
 * user returns to the tab. Uses a ref so pollFn can read latest state without
 * resetting the interval.
 */
export function useSilentPoll(pollFn, pollMs = REFRESH_INTERVALS.STANDARD, options = {}) {
  const { enabled = true } = options;
  const pollRef = useRef(pollFn);
  pollRef.current = pollFn;

  const tick = () => {
    if (typeof document !== "undefined" && document.hidden) return;
    pollRef.current?.();
  };

  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(tick, pollMs);
    return () => clearInterval(id);
  }, [pollMs, enabled]);

  useRefetchOnVisible(enabled ? tick : () => {});
}
