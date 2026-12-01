import React from "react";
import { Skeleton } from "boneyard-js/react";
import { getTier1LayoutFallback } from "../skeletons/tier1LayoutRegistry";

const DEFAULT_SNAPSHOT_CONFIG = {
  excludeSelectors: [
    "[data-no-skeleton]",
    "svg",
    ".lucide",
    ".no-skeleton",
  ],
  excludeTags: ["nav", "aside", "footer"],
};

function DefaultFallback({ minHeight = 240 }) {
  const line = (w) => ({
    height: 12,
    width: w,
    borderRadius: 8,
    background: "rgba(0,0,0,0.08)",
  });
  return (
    <div style={{ minHeight, padding: 16, width: "100%", boxSizing: "border-box" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, animation: "pulse 1.2s ease-in-out infinite" }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <div style={{ width: 40, height: 40, borderRadius: 12, background: "rgba(0,0,0,0.08)" }} />
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={line("38%")} />
            <div style={line("64%")} />
          </div>
        </div>
        <div style={{ height: 120, borderRadius: 14, background: "rgba(0,0,0,0.06)" }} />
        <div style={{ height: 120, borderRadius: 14, background: "rgba(0,0,0,0.06)" }} />
      </div>
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.55; }
        }
      `}</style>
    </div>
  );
}

export default function CrmSkeleton({
  name,
  loading,
  /** Structured section fallback when boneyard `.bones.json` is not built yet (`tier1-*`, `tier2-*`, …). */
  layout,
  children,
  className,
  color,
  darkColor,
  animate = "pulse",
  snapshotConfig,
  fallback,
  fixture,
}) {
  const layoutFallback = getTier1LayoutFallback(layout);
  const resolvedFallback = fallback ?? layoutFallback ?? <DefaultFallback />;

  return (
    <Skeleton
      name={name}
      loading={Boolean(loading)}
      className={className}
      color={color}
      darkColor={darkColor}
      animate={animate}
      fixture={fixture}
      fallback={resolvedFallback}
      snapshotConfig={snapshotConfig ?? DEFAULT_SNAPSHOT_CONFIG}
    >
      {children}
    </Skeleton>
  );
}

