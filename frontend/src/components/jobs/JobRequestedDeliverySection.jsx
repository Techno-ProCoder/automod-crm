import React from "react";
import {
  formatRequestedDeliveryDisplay,
  readRequestedDeliveryAt,
  requestedDeliveryToDatetimeLocal,
} from "../../utils/jobDeliveryFields";

/**
 * Requested delivery date & time (optional on job create/edit).
 */
export default function JobRequestedDeliverySection({
  mode = "read",
  values,
  onChange,
  theme = {},
  title = "Requested delivery date & time",
  showTitle = true,
}) {
  const border = theme.border || "#E5E5E5";
  const surface = theme.surface || "#F9F9F9";
  const textPrimary = theme.textPrimary || "#1A1A1A";
  const textSecondary = theme.textSecondary || "#4B4B4B";
  const textMuted = theme.textMuted || "#9CA3AF";
  const primary = theme.primary || "#FF7A00";

  const iso = readRequestedDeliveryAt(values);
  const localValue =
    values?.requested_delivery_local ??
    values?.requestedDeliveryLocal ??
    requestedDeliveryToDatetimeLocal(iso);

  if (mode === "read") {
    if (!iso) {
      return (
        <div style={{ fontSize: "11px", color: textMuted, fontStyle: "italic" }}>
          No requested delivery date set.
        </div>
      );
    }
    return (
      <div style={{ fontSize: "12px", color: textPrimary }}>
        <span style={{ fontWeight: 600, color: textSecondary }}>Delivery: </span>
        {formatRequestedDeliveryDisplay(iso)}
      </div>
    );
  }

  return (
    <div
      style={{
        background: surface,
        borderRadius: "8px",
        padding: "12px",
        border: `1px solid ${border}`,
      }}
    >
      {showTitle && (
        <h4
          style={{
            margin: "0 0 6px 0",
            fontSize: "12px",
            fontWeight: 700,
            color: textPrimary,
          }}
        >
          {title}
        </h4>
      )}
      <p style={{ margin: "0 0 8px 0", fontSize: "10px", color: textMuted, lineHeight: 1.4 }}>
        Optional. Reminders go to tier 1–5 at 3 hours, 2 hours, and 1 hour before this time.
      </p>
      <input
        type="datetime-local"
        value={localValue}
        onChange={(e) =>
          onChange?.({
            requested_delivery_local: e.target.value,
            requested_delivery_at: null,
          })
        }
        style={{
          width: "100%",
          height: "36px",
          padding: "6px 10px",
          border: `1px solid ${border}`,
          borderRadius: "6px",
          fontSize: "12px",
          boxSizing: "border-box",
          fontFamily: "inherit",
          background: "#FFFFFF",
          outline: "none",
        }}
        onFocus={(e) => { e.target.style.borderColor = primary; }}
        onBlur={(e) => { e.target.style.borderColor = border; }}
      />
    </div>
  );
}
