/** Shared table look: salary tab / staff listings (sticky header + single-line rows). */

export const staffTableScrollWrap = {
  maxHeight: "min(58vh, 520px)",
  overflowY: "auto",
  overflowX: "auto",
  WebkitOverflowScrolling: "touch",
};

/** Wide modals: shrink on phones instead of forcing desktop min-width */
export const responsiveModalSize = {
  width: "min(95vw, 1200px)",
  minWidth: 0,
  maxWidth: "1200px",
};

/** Use with width:100% — columns sized via % on <th>; avoids horizontal page scroll */
export const staffTableLayout = {
  width: "100%",
  maxWidth: "100%",
  minWidth: 0,
  tableLayout: "fixed",
  borderCollapse: "collapse",
};

/** Content-based column widths (e.g. narrow phone column, wider expertise); pair with overflow-x:auto on wrapper */
export const staffTableLayoutAuto = {
  width: "100%",
  maxWidth: "100%",
  minWidth: 0,
  tableLayout: "auto",
  borderCollapse: "collapse",
};

export const staffTableSurface = {
  background: "#FFF",
  border: "1px solid #E5E5E5",
  borderRadius: "8px",
  overflow: "hidden",
};

export function staffStickyTh(extra = {}) {
  return {
    padding: "8px 6px",
    textAlign: "left",
    fontWeight: 700,
    fontSize: "10px",
    color: "#4B4B4B",
    textTransform: "uppercase",
    letterSpacing: "0.2px",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    borderBottom: "2px solid #E5E5E5",
    position: "sticky",
    top: 0,
    zIndex: 2,
    background: "#F9FAFB",
    boxShadow: "0 1px 0 #E5E5E5",
    ...extra,
  };
}

export function staffTdEllipsis(maxWidth = "200px") {
  return {
    padding: "8px 6px",
    fontSize: "11px",
    color: "#1A1A1A",
    verticalAlign: "middle",
    whiteSpace: "nowrap",
    maxWidth,
    overflow: "hidden",
    textOverflow: "ellipsis",
  };
}

/** Body cell for tableLayout:fixed + % columns (no min-width on table) */
export function staffTdFixed() {
  return {
    padding: "8px 6px",
    fontSize: "11px",
    color: "#1A1A1A",
    verticalAlign: "middle",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  };
}

export function wageTypeBadgeStyle(isMonthly) {
  return {
    display: "inline-block",
    padding: "3px 8px",
    borderRadius: "4px",
    fontSize: "11px",
    fontWeight: 600,
    background: isMonthly ? "#EFF6FF" : "#FFF7ED",
    color: isMonthly ? "#2563EB" : "#C2410C",
    border: isMonthly ? "1px solid #BFDBFE" : "1px solid #FED7AA",
  };
}

export function daysOffPillStyle() {
  return {
    display: "inline-block",
    padding: "3px 8px",
    borderRadius: "4px",
    fontSize: "11px",
    fontWeight: 600,
    background: "#F3E8FF",
    color: "#7C3AED",
    border: "1px solid #DDD6FE",
  };
}

export function expertisePillStyle() {
  return {
    display: "inline-block",
    padding: "3px 8px",
    borderRadius: "4px",
    fontSize: "11px",
    fontWeight: 600,
    background: "#F0FDF4",
    color: "#15803D",
    border: "1px solid #BBF7D0",
  };
}
