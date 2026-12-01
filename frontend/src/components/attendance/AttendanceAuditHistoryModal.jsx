import React from "react";
import ModalHeader from "../shared/ModalHeader";
import {
  getAttendanceAuditEntries,
  formatAuditActionLabel,
  getAuditChangeItems,
  formatAuditTimestamp,
} from "./attendanceAuditDisplay";

function AuditChangeList({ items }) {
  if (!items.length) return null;

  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#6B7280", marginBottom: 6, letterSpacing: "0.02em" }}>
        Changes
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {items.map((item) => (
          <div
            key={item.label}
            style={{
              background: "rgba(255, 255, 255, 0.72)",
              border: "1px solid rgba(0, 0, 0, 0.05)",
              borderRadius: 6,
              padding: "7px 9px",
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 600, color: "#111827", marginBottom: 4 }}>
              {item.label}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
              <span style={{ color: "#9CA3AF", textDecoration: "line-through" }}>{item.from}</span>
              <span style={{ color: "#D1D5DB", fontWeight: 700 }}>→</span>
              <span style={{ color: "#111827", fontWeight: 600 }}>{item.to}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AttendanceAuditHistoryModal({
  isOpen,
  record,
  onClose,
  displayDate,
}) {
  if (!isOpen || !record) return null;

  const entries = getAttendanceAuditEntries(record);

  return (
    <div
      className="crm-modal-overlay"
      style={{ zIndex: 1050 }}
      onClick={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div
        className="crm-modal-panel"
        style={{ width: "min(96vw, 520px)", maxHeight: "90vh", display: "flex", flexDirection: "column" }}
        onClick={(e) => e.stopPropagation()}
      >
        <ModalHeader
          variant="bordered"
          onBack={onClose}
          title="Attendance activity"
        />

        <div className="crm-modal-body-pad" style={{ flex: 1, overflowY: "auto" }}>
          <div className="attendance-review-info" style={{ marginBottom: 12 }}>
            <p style={{ margin: 0, fontSize: 13 }}>
              <strong>Employee:</strong>{" "}
              {`${record.staff?.first_name || ""} ${record.staff?.last_name || ""}`.trim() || "—"}
            </p>
            <p style={{ margin: 0, fontSize: 13 }}>
              <strong>Date:</strong> {displayDate ? displayDate(record) : "—"}
            </p>
            {record.locations?.name ? (
              <p style={{ margin: 0, fontSize: 13 }}>
                <strong>Location:</strong> {record.locations.name}
              </p>
            ) : null}
          </div>

          {entries.length === 0 ? (
            <div className="attendance-modal-empty">
              No approval, rejection, or edit activity recorded yet.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {entries.map((entry, idx) => {
                const action = entry.action;
                const color =
                  action === "approved"
                    ? { bg: "#ECFDF5", border: "#A7F3D0", text: "#047857" }
                    : action === "rejected"
                      ? { bg: "#FEF2F2", border: "#FECACA", text: "#B91C1C" }
                      : { bg: "#EFF6FF", border: "#BFDBFE", text: "#1D4ED8" };
                const changeItems = getAuditChangeItems(entry.changes);

                return (
                  <div
                    key={`${entry.at || idx}-${action}`}
                    style={{
                      padding: 12,
                      borderRadius: 8,
                      border: `1px solid ${color.border}`,
                      background: color.bg,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      <span style={{ fontWeight: 700, fontSize: 13, color: color.text }}>
                        {formatAuditActionLabel(action)}
                      </span>
                      <span style={{ fontSize: 11, color: "#6B7280" }}>
                        {formatAuditTimestamp(entry.at)}
                      </span>
                    </div>
                    <div style={{ marginTop: 6, fontSize: 12, color: "#374151" }}>
                      <strong>By:</strong> {entry.by_name || "—"}
                    </div>
                    {entry.notes ? (
                      <div
                        style={{
                          marginTop: 6,
                          fontSize: 12,
                          color: "#374151",
                          background: "rgba(255, 255, 255, 0.72)",
                          borderRadius: 6,
                          padding: "6px 8px",
                        }}
                      >
                        <strong>Notes:</strong> {entry.notes}
                      </div>
                    ) : null}
                    <AuditChangeList items={changeItems} />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="attendance-modal-footer">
          <button type="button" className="attendance-modal-btn attendance-modal-btn-neutral" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
