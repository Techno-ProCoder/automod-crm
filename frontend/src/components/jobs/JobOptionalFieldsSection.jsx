import React from "react";
import {
  canEditQualityOfTint,
  canViewQualityOfTint,
  readJobOptionalFields,
} from "../../utils/jobOptionalFields";

const inputBase = {
  width: "100%",
  height: "32px",
  padding: "6px 10px",
  border: "1px solid #E5E5E5",
  borderRadius: "6px",
  fontSize: "12px",
  boxSizing: "border-box",
  fontFamily: "inherit",
  background: "#FFFFFF",
  outline: "none",
};

/**
 * Optional job fields: Tint %, Quality of tint (tier 1–3), Additional notes.
 * @param {'edit'|'read'} mode
 * @param {object} values — tint_percent, quality_of_tint, additional_notes
 * @param {(patch: object) => void} [onChange]
 * @param {string|number} tier — creator/editor tier (edit)
 * @param {string|number} [viewerTier] — read visibility (defaults to tier)
 */
export default function JobOptionalFieldsSection({
  mode = "read",
  values,
  onChange,
  tier,
  viewerTier,
  theme = {},
  title = "Job notes (optional)",
  showTitle = true,
}) {
  const border = theme.border || "#E5E5E5";
  const surface = theme.surface || "#F9F9F9";
  const textPrimary = theme.textPrimary || "#1A1A1A";
  const textSecondary = theme.textSecondary || "#4B4B4B";
  const textMuted = theme.textMuted || "#9CA3AF";
  const primary = theme.primary || "#FF7A00";

  const fields = readJobOptionalFields(values || {}, { trim: mode !== "edit" });
  const showQualityEdit = canEditQualityOfTint(tier);
  const showQualityRead = canViewQualityOfTint(viewerTier ?? tier);

  const patch = (key, val) => {
    if (onChange) onChange({ [key]: val });
  };

  if (mode === "read") {
    const hasTint = !!fields.tint_percent;
    const hasQuality = showQualityRead && !!fields.quality_of_tint;
    const hasNotes = !!fields.additional_notes;
    if (!hasTint && !hasQuality && !hasNotes) {
      return (
        <div style={{ fontSize: "11px", color: textMuted, fontStyle: "italic" }}>
          No optional job notes recorded.
        </div>
      );
    }
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "12px" }}>
        {hasTint && (
          <div>
            <span style={{ fontWeight: 600, color: textSecondary }}>Tint %: </span>
            <span style={{ color: textPrimary }}>{fields.tint_percent}</span>
          </div>
        )}
        {hasQuality && (
          <div>
            <span style={{ fontWeight: 600, color: textSecondary }}>Quality of tint: </span>
            <span style={{ color: textPrimary }}>{fields.quality_of_tint}</span>
          </div>
        )}
        {hasNotes && (
          <div>
            <div style={{ fontWeight: 600, color: textSecondary, marginBottom: "4px" }}>Additional notes</div>
            <p style={{ margin: 0, color: textPrimary, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>
              {fields.additional_notes}
            </p>
          </div>
        )}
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
            margin: "0 0 8px 0",
            fontSize: "12px",
            fontWeight: 700,
            color: textPrimary,
          }}
        >
          {title}
        </h4>
      )}
      <p style={{ margin: "0 0 10px 0", fontSize: "10px", color: textMuted, lineHeight: 1.4 }}>
        Optional fields for this job. Tint % and additional notes are visible to tier 4–5 staff.
        {showQualityEdit ? " Quality of tint is for office tiers only." : ""}
      </p>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: showQualityEdit ? "1fr 1fr" : "1fr",
          gap: "8px",
          marginBottom: "8px",
        }}
      >
        <div>
          <label
            style={{
              display: "block",
              fontSize: "11px",
              fontWeight: 600,
              color: textSecondary,
              marginBottom: "4px",
            }}
          >
            Tint %
          </label>
          <input
            type="text"
            value={fields.tint_percent}
            onChange={(e) => patch("tint_percent", e.target.value)}
            placeholder="e.g. 35"
            maxLength={32}
            style={{ ...inputBase, border: `1px solid ${border}` }}
            onFocus={(e) => { e.target.style.borderColor = primary; }}
            onBlur={(e) => { e.target.style.borderColor = border; }}
          />
        </div>
        {showQualityEdit && (
          <div>
            <label
              style={{
                display: "block",
                fontSize: "11px",
                fontWeight: 600,
                color: textSecondary,
                marginBottom: "4px",
              }}
            >
              Quality of tint
            </label>
            <input
              type="text"
              value={fields.quality_of_tint}
              onChange={(e) => patch("quality_of_tint", e.target.value)}
              placeholder="e.g. Ceramic, Standard"
              maxLength={120}
              style={{ ...inputBase, border: `1px solid ${border}` }}
              onFocus={(e) => { e.target.style.borderColor = primary; }}
              onBlur={(e) => { e.target.style.borderColor = border; }}
            />
          </div>
        )}
      </div>

      <div>
        <label
          style={{
            display: "block",
            fontSize: "11px",
            fontWeight: 600,
            color: textSecondary,
            marginBottom: "4px",
          }}
        >
          Additional notes
        </label>
        <textarea
          value={fields.additional_notes}
          onChange={(e) => patch("additional_notes", e.target.value)}
          placeholder="Notes for floor staff (tier 4–5)…"
          rows={3}
          maxLength={2000}
          style={{
            width: "100%",
            minHeight: "72px",
            padding: "8px 10px",
            border: `1px solid ${border}`,
            borderRadius: "6px",
            fontSize: "12px",
            boxSizing: "border-box",
            fontFamily: "inherit",
            resize: "vertical",
            background: "#FFFFFF",
            outline: "none",
            lineHeight: 1.4,
          }}
          onFocus={(e) => { e.target.style.borderColor = primary; }}
          onBlur={(e) => { e.target.style.borderColor = border; }}
        />
      </div>
    </div>
  );
}
