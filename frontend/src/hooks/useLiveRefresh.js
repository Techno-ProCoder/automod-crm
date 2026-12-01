import { useCallback, useEffect, useRef } from "react";
import { useSilentPoll } from "./useSilentPoll";
import { CRM_LIVE_REFRESH_EVENT } from "../constants/liveRefresh";
import { REFRESH_INTERVALS } from "../constants/refreshIntervals";

/**
 * Re-fetches page data on a schedule while the tab is visible.
 *
 * - Default: listens to the layout broadcast (~20s, RELAXED).
 * - Pass `interval` for time-critical pages (local poll via useSilentPoll).
 *
 * Always passes `{ silent: true }` so fetch handlers can skip loading spinners.
 */
export function useLiveRefresh(refreshFn, { enabled = true, interval = null } = {}) {
  const ref = useRef(refreshFn);
  ref.current = refreshFn;
  const useLocalPoll = interval != null;

  const tick = useCallback(() => {
    if (!enabled) return;
    if (typeof document !== "undefined" && document.hidden) return;
    ref.current?.({ silent: true });
  }, [enabled]);

  useEffect(() => {
    if (!enabled || useLocalPoll) return;
    window.addEventListener(CRM_LIVE_REFRESH_EVENT, tick);
    return () => window.removeEventListener(CRM_LIVE_REFRESH_EVENT, tick);
  }, [enabled, useLocalPoll, tick]);

  useSilentPoll(tick, interval ?? REFRESH_INTERVALS.RELAXED, { enabled: enabled && useLocalPoll });
}
