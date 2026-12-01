import React from "react";

/** CRM skeleton tokens — subtle gray blocks, optional orange accent line */
export const sk = {
  bg: "rgba(15, 23, 42, 0.07)",
  bgMuted: "rgba(15, 23, 42, 0.05)",
  border: "1px solid rgba(15, 23, 42, 0.06)",
  accent: "rgba(255, 122, 0, 0.15)",
  radius: 10,
  radiusSm: 8,
};

const pulseKeyframes = `
  @keyframes crm-sk-pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.45; }
  }
`;

export function SkRoot({ children, minHeight = "calc(100vh - 64px)", pad = 12 }) {
  return (
    <div
      style={{
        minHeight,
        width: "100%",
        boxSizing: "border-box",
        padding: pad,
        background: "#fff",
        fontFamily: "Inter, system-ui, sans-serif",
      }}
    >
      <style>{pulseKeyframes}</style>
      {children}
    </div>
  );
}

export function SkBlock({ w = "100%", h = 12, r = sk.radiusSm, style = {} }) {
  return (
    <div
      style={{
        width: w,
        height: h,
        borderRadius: r,
        background: sk.bg,
        animation: "crm-sk-pulse 1.25s ease-in-out infinite",
        ...style,
      }}
    />
  );
}

export function SkCircle({ size = 40 }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "12px",
        background: sk.bg,
        flexShrink: 0,
        animation: "crm-sk-pulse 1.25s ease-in-out infinite",
      }}
    />
  );
}

export function SkRow({ gap = 10, children, style = {} }) {
  return <div style={{ display: "flex", alignItems: "center", gap, ...style }}>{children}</div>;
}

export function SkCol({ gap = 12, children, style = {} }) {
  return <div style={{ display: "flex", flexDirection: "column", gap, ...style }}>{children}</div>;
}

/** Page title + optional right action buttons */
export function SkPageHeader({ subtitle = true, actions = 2 }) {
  return (
    <SkRow style={{ justifyContent: "space-between", marginBottom: 14, flexWrap: "wrap", gap: 12 }}>
      <SkCol gap={8} style={{ flex: 1, minWidth: 160 }}>
        <SkBlock w="42%" h={18} r={6} />
        {subtitle && <SkBlock w="28%" h={11} r={5} />}
      </SkCol>
      <SkRow gap={8}>
        {Array.from({ length: actions }).map((_, i) => (
          <div
            key={i}
            style={{
              width: i === 0 ? 88 : 36,
              height: 34,
              borderRadius: 8,
              background: sk.bgMuted,
              border: sk.border,
              animation: "crm-sk-pulse 1.25s ease-in-out infinite",
            }}
          />
        ))}
      </SkRow>
    </SkRow>
  );
}

/** Search + filter chips */
export function SkToolbar({ searchWide = true, chips = 4 }) {
  return (
    <SkRow style={{ marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
      <div style={{ flex: searchWide ? 1 : undefined, minWidth: 160, maxWidth: 360 }}>
        <SkBlock h={36} r={8} />
      </div>
      {Array.from({ length: chips }).map((_, i) => (
        <SkBlock key={i} w={72} h={32} r={8} />
      ))}
    </SkRow>
  );
}

/** Stat cards row */
export function SkStatGrid({ n = 4 }) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${Math.min(n, 4)}, minmax(140px, 1fr))`,
        gap: 10,
        marginBottom: 12,
      }}
    >
      {Array.from({ length: n }).map((_, i) => (
        <div
          key={i}
          style={{
            border: sk.border,
            borderRadius: sk.radius,
            padding: "12px 14px",
            background: "#fafafa",
            minHeight: 76,
            animation: "crm-sk-pulse 1.25s ease-in-out infinite",
            animationDelay: `${i * 0.05}s`,
          }}
        >
          <SkBlock w="50%" h={10} r={4} style={{ marginBottom: 10 }} />
          <SkBlock w="72%" h={20} r={6} />
        </div>
      ))}
    </div>
  );
}

/** Table: header + body rows */
export function SkDataTable({ columns = 6, rows = 8, stickyHeader = true }) {
  return (
    <div
      style={{
        border: sk.border,
        borderRadius: sk.radius,
        overflow: "hidden",
        background: "#fff",
      }}
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${columns}, 1fr)`,
          gap: 0,
          padding: "10px 12px",
          background: "#f3f4f6",
          borderBottom: sk.border,
          ...(stickyHeader ? { position: "sticky", top: 0, zIndex: 1 } : {}),
        }}
      >
        {Array.from({ length: columns }).map((_, i) => (
          <SkBlock key={i} w={i === 0 ? "60%" : "75%"} h={11} r={4} />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, ri) => (
        <div
          key={ri}
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${columns}, 1fr)`,
            gap: 0,
            padding: "12px",
            borderBottom: ri < rows - 1 ? "1px solid rgba(15,23,42,0.05)" : "none",
            background: ri % 2 === 0 ? "#fff" : "#fafafa",
          }}
        >
          {Array.from({ length: columns }).map((_, ci) => (
            <SkBlock key={ci} w={ci === 0 ? "55%" : "80%"} h={12} r={4} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Tabs row */
export function SkTabs({ n = 5 }) {
  return (
    <SkRow style={{ marginBottom: 12, gap: 4, borderBottom: sk.border, paddingBottom: 8 }}>
      {Array.from({ length: n }).map((_, i) => (
        <SkBlock key={i} w={Math.max(56, 72 + i * 8)} h={32} r={6} />
      ))}
    </SkRow>
  );
}

/** Two-column dashboard row */
export function SkTwoColumn({ leftMinH = 200, rightMinH = 220 }) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
        gap: 10,
        marginBottom: 12,
      }}
      className="crm-sk-two-col"
    >
      <style>{`
        @media (max-width: 1024px) {
          .crm-sk-two-col { grid-template-columns: 1fr !important; }
        }
      `}</style>
      <div
        style={{
          minHeight: leftMinH,
          border: sk.border,
          borderRadius: sk.radius,
          padding: 12,
          background: "#fafafa",
          animation: "crm-sk-pulse 1.25s ease-in-out infinite",
        }}
      >
        <SkBlock w="40%" h={13} r={4} style={{ marginBottom: 12 }} />
        <SkBlock w="100%" h={120} r={10} />
      </div>
      <div
        style={{
          minHeight: rightMinH,
          border: sk.border,
          borderRadius: sk.radius,
          padding: 12,
          background: "#fafafa",
          animation: "crm-sk-pulse 1.25s ease-in-out infinite",
        }}
      >
        <SkBlock w="55%" h={13} r={4} style={{ marginBottom: 12 }} />
        <SkBlock w="100%" h={rightMinH - 56} r={10} />
      </div>
    </div>
  );
}

/** Vertical list (notifications, activity) */
export function SkList({ items = 6 }) {
  return (
    <SkCol gap={8}>
      {Array.from({ length: items }).map((_, i) => (
        <SkRow key={i} gap={10} style={{ padding: "10px 12px", border: sk.border, borderRadius: 8 }}>
          <SkCircle size={36} />
          <SkCol gap={6} style={{ flex: 1 }}>
            <SkBlock w="70%" h={12} />
            <SkBlock w="45%" h={10} />
          </SkCol>
        </SkRow>
      ))}
    </SkCol>
  );
}

/** Split chat: sidebar + main */
export function SkChatSplit() {
  return (
    <SkRow style={{ alignItems: "stretch", minHeight: 400, gap: 0, border: sk.border, borderRadius: sk.radius, overflow: "hidden" }}>
      <SkCol style={{ width: "32%", minWidth: 220, borderRight: sk.border, padding: 12, background: "#fafafa" }} gap={10}>
        <SkBlock h={36} />
        {Array.from({ length: 5 }).map((_, i) => (
          <SkRow key={i} gap={8}>
            <SkCircle size={32} />
            <SkCol gap={4} style={{ flex: 1 }}>
              <SkBlock w="80%" h={11} />
              <SkBlock w="50%" h={9} />
            </SkCol>
          </SkRow>
        ))}
      </SkCol>
      <SkCol style={{ flex: 1, padding: 16 }} gap={12}>
        <SkBlock w="100%" h="100%" style={{ minHeight: 280, borderRadius: sk.radius }} />
      </SkCol>
    </SkRow>
  );
}
