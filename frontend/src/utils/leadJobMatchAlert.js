import React from "react";

/**
 * Plain note below Reimage when customer phone matches an active CRM lead.
 * `lead`: match-phone API `lead` (assigned_to_name, assigned_to_location).
 * Uses createElement so this file can stay .js (Vite only parses JSX in .jsx/.tsx).
 */
export function CrmLeadMatchBanner({ lead, loading, theme }) {
  const t = theme || {
    text: "#4B5563",
    textSecondary: "#6B7280",
  };

  if (loading) return null;
  if (!lead) return null;

  const staff = lead.assigned_to_name || "assigned staff";
  const loc =
    lead.assigned_to_location && String(lead.assigned_to_location).trim()
      ? lead.assigned_to_location
      : "location not on file";

  return React.createElement(
    "p",
    {
      style: {
        margin: "8px 0 0",
        padding: 0,
        fontSize: 12,
        color: t.text,
        lineHeight: 1.5,
      },
    },
    "This customer is a lead of ",
    React.createElement("strong", null, staff),
    " from ",
    React.createElement("strong", null, loc),
    "."
  );
}
