import { useState, useEffect } from "react";

/** Subscribes to window resize; use for responsive inline layout (prefer CSS classes when possible). */
export function useWindowWidth() {
  const [width, setWidth] = useState(
    typeof window !== "undefined" ? window.innerWidth : 1024
  );

  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return width;
}

export function useIsMobile(breakpoint = 768) {
  const width = useWindowWidth();
  return width < breakpoint;
}
