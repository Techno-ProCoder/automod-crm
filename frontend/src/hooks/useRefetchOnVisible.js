import { useEffect, useRef } from "react";

/**
 * Runs refetch when the document becomes visible again (e.g. user returns to the tab).
 * Avoids stale warehouse data until the next poll interval.
 */
export function useRefetchOnVisible(refetch) {
  const ref = useRef(refetch);
  ref.current = refetch;
  useEffect(() => {
    const onVis = () => {
      if (typeof document === "undefined") return;
      if (document.visibilityState === "visible") {
        ref.current?.();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
}
