import React from "react";

export function isAttendanceApprovalPending(record) {
  if (!record || record.isPlaceholder) return false;
  return record.confirmation_status === "pending";
}

export default function AttendanceApprovalPendingLabel() {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        flexShrink: 0,
        fontSize: "0.58rem",
        fontWeight: 700,
        padding: "2px 6px",
        borderRadius: "999px",
        background: "#FEF3C7",
        color: "#B45309",
        border: "1px solid #FCD34D",
        letterSpacing: "0.01em",
        lineHeight: 1.2,
      }}
    >
      Approval Pending
    </span>
  );
}
