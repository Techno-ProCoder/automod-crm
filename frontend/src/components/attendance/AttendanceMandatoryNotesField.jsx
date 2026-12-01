import React from "react";

const VARIANTS = {
  reject: {
    boxBg: "#FEF2F2",
    boxBorder: "#FECACA",
    labelColor: "#991B1B",
    inputBorder: "#FCA5A5",
    hintColor: "#B91C1C",
    defaultPlaceholder: "Reason for rejection (required)",
    defaultHint: "Rejection cannot be submitted without notes.",
  },
  edit: {
    boxBg: "#FFF7ED",
    boxBorder: "#FDBA74",
    labelColor: "#9A3412",
    inputBorder: "#FB923C",
    hintColor: "#C2410C",
    defaultPlaceholder: "Reason for edit (required)",
    defaultHint: "Save and approve cannot be submitted without a reason.",
  },
};

export default function AttendanceMandatoryNotesField({
  value,
  onChange,
  variant = "reject",
  placeholder,
  hint,
  rows = 4,
  disabled = false,
}) {
  const theme = VARIANTS[variant] || VARIANTS.reject;

  return (
    <div
      style={{
        padding: 12,
        borderRadius: 8,
        border: `1px solid ${theme.boxBorder}`,
        background: theme.boxBg,
      }}
    >
      <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: theme.labelColor, marginBottom: 6 }}>
        Reason for {variant === "edit" ? "edit" : "rejection"}{" "}
        <span style={{ color: "#DC2626" }}>*</span>
      </label>
      <textarea
        value={value}
        onChange={onChange}
        placeholder={placeholder || theme.defaultPlaceholder}
        rows={rows}
        disabled={disabled}
        style={{
          width: "100%",
          boxSizing: "border-box",
          padding: "8px 10px",
          borderRadius: 6,
          border: `1px solid ${theme.inputBorder}`,
          fontSize: 12,
          resize: "vertical",
          background: "#fff",
        }}
      />
      <p style={{ margin: "6px 0 0", fontSize: 11, color: theme.hintColor }}>
        {hint || theme.defaultHint}
      </p>
    </div>
  );
}
