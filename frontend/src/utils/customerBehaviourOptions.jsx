import React from "react";

/** Canonical values stored on customers.behaviour (aligned with job-form new customer). */
const CANONICAL = ["Regular", "VIP", "Premium", "Problematic", "New"];

const LOWER_TO_CANONICAL = {
  regular: "Regular",
  vip: "VIP",
  premium: "Premium",
  problematic: "Problematic",
  new: "New",
  "new customer": "New",
};

/**
 * Map legacy / job-form lowercase values to the canonical select value.
 */
export function normalizeBehaviourForForm(raw) {
  if (raw == null || raw === "") return "";
  const s = String(raw).trim();
  const key = s.toLowerCase();
  if (LOWER_TO_CANONICAL[key]) return LOWER_TO_CANONICAL[key];
  if (CANONICAL.includes(s)) return s;
  return s;
}

/** Table / badge label (friendly text for "New"). */
export function formatBehaviourDisplay(stored) {
  const n = normalizeBehaviourForForm(stored);
  if (n === "New") return "New Customer";
  return n || stored || "";
}

export function BehaviourSelectOptions({ placeholder = "Select behaviour" }) {
  return (
    <>
      <option value="">{placeholder}</option>
      <option value="Regular">Regular</option>
      <option value="VIP">VIP</option>
      <option value="Premium">Premium</option>
      <option value="Problematic">Problematic</option>
      <option value="New">New Customer</option>
    </>
  );
}
