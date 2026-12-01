import React, { useMemo } from "react";
import {
  buildInternalOrderActivityTimeline,
  buildOrderChangesSummary,
} from "../../utils/internalOrderBillDisplay";

/**
 * Read-only panels: lifecycle timeline + per-SKU quantity deltas.
 * Shared by Tier 1 / Tier 3 warehouse order detail modals (and similar).
 */
export default function InternalOrderActivityAndChangeSections({
  order,
  accentColor = "#FF7A00",
  embeddedInSidebar = false,
  compact = false,
  section = "all",
}) {
  const timeline = useMemo(
    () => (order ? buildInternalOrderActivityTimeline(order) : []),
    [order]
  );
  const changesText = useMemo(() => {
    if (!order?.internal_order_items?.length) return null;
    return buildOrderChangesSummary(order);
  }, [order]);

  const showTimeline = section !== "changes";
  const showChanges = section !== "timeline";

  if ((!showTimeline || !timeline.length) && (!showChanges || changesText == null)) return null;

  const titleStyle = {
    fontSize: compact ? "0.78rem" : "0.9rem",
    fontWeight: 700,
    margin: compact ? "0 0 0.45rem 0" : "0 0 0.75rem 0",
    color: "#1A1A1A",
    borderBottom: `2px solid ${accentColor}`,
    paddingBottom: compact ? "0.3rem" : "0.5rem",
    textAlign: compact ? "center" : undefined,
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: compact ? "0.75rem" : "1.25rem",
        marginBottom: embeddedInSidebar ? 0 : "1.25rem",
      }}
    >
      {showTimeline && timeline.length > 0 && (
        <div>
          <h3 style={titleStyle}>Order activity</h3>
          <div
            style={{
              background: "#FAFAFA",
              border: "1px solid #E5E5E5",
              borderRadius: 8,
              padding: compact ? "8px 10px" : "12px 14px",
              textAlign: compact ? "center" : undefined,
            }}
          >
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {timeline.map((row, i) => (
                <li
                  key={`${row.when}-${row.label}-${i}`}
                  style={{
                    borderLeft: `3px solid ${accentColor}`,
                    paddingLeft: compact ? 8 : 12,
                    marginBottom: i === timeline.length - 1 ? 0 : compact ? 6 : 12,
                    ...(compact
                      ? { display: "block", whiteSpace: "normal", borderLeft: 0, paddingLeft: 0 }
                      : {}),
                  }}
                >
                  <div style={{ fontSize: compact ? "0.66rem" : "0.7rem", color: "#6B7280" }}>
                    {row.when}
                  </div>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: compact ? "0.72rem" : "0.8rem",
                      color: "#1A1A1A",
                    }}
                  >
                    {row.label}
                  </div>
                  {row.detail ? (
                    <div
                      style={{
                        fontSize: "0.75rem",
                        color: "#4B4B4B",
                        marginTop: compact ? 0 : 4,
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {row.detail}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {showChanges && changesText != null && (
        <div>
          <h3 style={titleStyle}>Line item quantity changes</h3>
          <div
            style={{
              background: "#FAFAFA",
              border: "1px solid #E5E5E5",
              borderRadius: 8,
              padding: compact ? "8px 10px" : "12px 14px",
              fontSize: compact ? "0.7rem" : "0.8rem",
              color: "#1A1A1A",
              ...(compact ? { textAlign: "center" } : {}),
            }}
          >
            {changesText === "No quantity adjustments" ? (
              <span style={{ color: "#6B7280" }}>
                Requested, approved, packed, shipped, and received quantities
                match for every SKU (no adjustments recorded).
              </span>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {changesText.split("\n").map((line, idx) => (
                  <li key={idx} style={{ marginBottom: 6 }}>
                    {line}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
