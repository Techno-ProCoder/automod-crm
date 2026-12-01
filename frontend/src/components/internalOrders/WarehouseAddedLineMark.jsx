import React from "react";

/** True when this line was inserted by warehouse (Tier 6) after the order was submitted. */
export function isWarehouseAddedLine(item) {
  if (!item) return false;
  const v = item.added_by_warehouse;
  return v === true || v === "true" || v === "t" || v === 1;
}

/** Small label shown next to SKU / item name on internal order line tables. */
export function WarehouseAddedLineMark({ compact }) {
  return (
    <span
      className="iod-warehouse-added-badge"
      title="This line was added by the fulfilling warehouse after the order was submitted."
      style={{
        display: "inline-block",
        marginLeft: compact ? 6 : 8,
        marginTop: compact ? 2 : 4,
        padding: compact ? "1px 6px" : "2px 8px",
        fontSize: compact ? "0.62rem" : "0.68rem",
        fontWeight: 700,
        letterSpacing: "0.04em",
        textTransform: "uppercase",
        color: "#1D4ED8",
        background: "#DBEAFE",
        borderRadius: 4,
        border: "1px solid #93C5FD",
        verticalAlign: "middle",
        lineHeight: 1.2,
        whiteSpace: "nowrap",
      }}
    >
      Warehouse added
    </span>
  );
}
