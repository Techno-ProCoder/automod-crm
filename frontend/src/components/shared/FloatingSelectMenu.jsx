import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export function useFloatingSelectCoords(open, anchorRef, maxHeight = 220, align = "start", minWidth = 160) {
  const [coords, setCoords] = useState(null);

  useLayoutEffect(() => {
    if (!open || !anchorRef?.current) {
      setCoords(null);
      return undefined;
    }

    const update = () => {
      const el = anchorRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const gap = 2;
      const spaceBelow = window.innerHeight - rect.bottom - gap;
      const spaceAbove = rect.top - gap;
      const openUpward = spaceBelow < Math.min(maxHeight, 120) && spaceAbove > spaceBelow;
      const menuWidth = Math.max(rect.width, minWidth);
      let left = align === "end" ? rect.right - menuWidth : rect.left;
      left = Math.max(8, Math.min(left, window.innerWidth - menuWidth - 8));

      setCoords({
        left,
        width: menuWidth,
        top: openUpward ? undefined : rect.bottom + gap,
        bottom: openUpward ? window.innerHeight - rect.top + gap : undefined,
        maxHeight: Math.max(80, Math.min(maxHeight, openUpward ? spaceAbove : spaceBelow)),
      });
    };

    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [open, anchorRef, maxHeight, align, minWidth]);

  return coords;
}

export function useDismissFloatingMenu(open, setOpen, anchorRef, menuRef) {
  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (e) => {
      if (anchorRef.current?.contains(e.target)) return;
      if (menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open, setOpen, anchorRef, menuRef]);
}

export default function FloatingSelectMenu({
  open,
  anchorRef,
  menuRef,
  children,
  zIndex = 9999,
  minWidth = 160,
  maxHeight = 220,
  align = "start",
}) {
  const coords = useFloatingSelectCoords(open, anchorRef, maxHeight, align, minWidth);

  if (!open || !coords) return null;

  return createPortal(
    <div
      ref={menuRef}
      role="listbox"
      style={{
        position: "fixed",
        left: coords.left,
        width: coords.width,
        top: coords.top,
        bottom: coords.bottom,
        maxHeight: coords.maxHeight,
        overflowY: "auto",
        zIndex,
        background: "#FFFFFF",
        border: "1px solid #E5E5E5",
        borderRadius: 4,
        boxShadow: "0 8px 24px rgba(0, 0, 0, 0.12)",
      }}
    >
      {children}
    </div>,
    document.body
  );
}
