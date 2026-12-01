import { useEffect, useRef, useState } from "react";

// Animates a number from 0 -> target using requestAnimationFrame.
// Starts when `start` becomes true (or immediately if start is undefined).
export function useCountUp(target, { duration = 1400, decimals = 0, start = true } = {}) {
  const [value, setValue] = useState(0);
  const rafRef = useRef(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (!start || startedRef.current) return;
    startedRef.current = true;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      setValue(target);
      return;
    }

    let startTs = null;
    const step = (ts) => {
      if (startTs === null) startTs = ts;
      const progress = Math.min((ts - startTs) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3); // easeOutCubic
      setValue(target * eased);
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        setValue(target);
      }
    };
    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [target, duration, start]);

  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return decimals > 0 ? rounded.toFixed(decimals) : Math.round(rounded).toLocaleString("en-IN");
}
