import React from "react";
import { FiEdit, FiCheck } from "react-icons/fi";
import ModalHeader from "../shared/ModalHeader";
import AttendanceMandatoryNotesField from "./AttendanceMandatoryNotesField";

export default function AttendanceEditModal({
  isOpen,
  record,
  formData,
  onChange,
  onClose,
  onSubmit,
  requireEditReason = false,
  displayDate,
  busy = false,
  zIndex,
}) {
  if (!isOpen || !record) return null;

  const notesReady = !requireEditReason || String(formData.notes || "").trim().length > 0;
  const submitLabel = requireEditReason ? "Save and approve" : "Save changes";

  return (
    <div
      className="crm-modal-overlay"
      style={{ zIndex: zIndex || 1000 }}
      onClick={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div
        className="crm-modal-panel"
        style={{ width: "min(96vw, 480px)", maxHeight: "90vh", display: "flex", flexDirection: "column" }}
        onClick={(e) => e.stopPropagation()}
      >
        <ModalHeader
          variant="bordered"
          onBack={onClose}
          title="Edit Attendance Record"
          icon={<FiEdit size={18} />}
          disabled={busy}
        />

        <div className="crm-modal-body-pad" style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
          <div className="attendance-review-info" style={{ marginBottom: 12 }}>
            <p style={{ margin: 0, fontSize: 13 }}>
              <strong>Employee:</strong> {record.staff?.first_name} {record.staff?.last_name}
            </p>
            <p style={{ margin: 0, fontSize: 13 }}>
              <strong>Date:</strong> {displayDate ? displayDate(record) : "—"}
            </p>
            {record.checkout_rating != null ? (
              <p style={{ margin: 0, fontSize: 13 }}>
                <strong>Checkout day rating:</strong> {"★".repeat(record.checkout_rating)}
                {"☆".repeat(5 - record.checkout_rating)} ({record.checkout_rating}/5)
              </p>
            ) : null}
            {record.rating_feedback ? (
              <p style={{ margin: 0, fontSize: 12, color: "#6B7280" }}>
                <strong>Session review:</strong> {record.rating_feedback}
              </p>
            ) : null}
          </div>

          <form id="attendance-edit-form" onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: "#1A1A1A" }}>Status *</label>
              <select
                required
                value={formData.status}
                onChange={(e) => onChange({ ...formData, status: e.target.value })}
                style={{
                  padding: "8px 10px",
                  border: "1px solid #E5E5E5",
                  borderRadius: 6,
                  fontSize: 13,
                  background: "#fff",
                }}
                disabled={busy}
              >
                <option value="present">Present</option>
                <option value="absent">Absent</option>
                <option value="late">Late</option>
                <option value="on_leave">On Leave</option>
                <option value="half_day">Half Day</option>
              </select>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: "#1A1A1A" }}>Check In Time</label>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    type="time"
                    value={formData.check_in_time}
                    onChange={(e) => onChange({ ...formData, check_in_time: e.target.value })}
                    style={{
                      flex: 1,
                      padding: "8px 10px",
                      border: "1px solid #E5E5E5",
                      borderRadius: 6,
                      fontSize: 13,
                    }}
                    disabled={busy}
                  />
                  <button
                    type="button"
                    className="attendance-modal-btn attendance-modal-btn-neutral"
                    onClick={() => onChange({ ...formData, check_in_time: new Date().toTimeString().slice(0, 5) })}
                    disabled={busy}
                  >
                    Now
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: "#1A1A1A" }}>Check Out Time</label>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    type="time"
                    value={formData.check_out_time}
                    onChange={(e) => onChange({ ...formData, check_out_time: e.target.value })}
                    style={{
                      flex: 1,
                      padding: "8px 10px",
                      border: "1px solid #E5E5E5",
                      borderRadius: 6,
                      fontSize: 13,
                    }}
                    disabled={busy}
                  />
                  <button
                    type="button"
                    className="attendance-modal-btn attendance-modal-btn-neutral"
                    onClick={() => onChange({ ...formData, check_out_time: new Date().toTimeString().slice(0, 5) })}
                    disabled={busy}
                  >
                    Now
                  </button>
                </div>
              </div>
            </div>

            {requireEditReason ? (
              <AttendanceMandatoryNotesField
                variant="edit"
                value={formData.notes}
                onChange={(e) => onChange({ ...formData, notes: e.target.value })}
                disabled={busy}
              />
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: "#1A1A1A" }}>Notes</label>
                <textarea
                  value={formData.notes}
                  onChange={(e) => onChange({ ...formData, notes: e.target.value })}
                  rows={3}
                  placeholder="Add remarks..."
                  disabled={busy}
                  style={{
                    padding: "8px 10px",
                    border: "1px solid #E5E5E5",
                    borderRadius: 6,
                    fontSize: 13,
                    resize: "vertical",
                  }}
                />
              </div>
            )}
          </form>
        </div>

        <div className="attendance-modal-footer">
          <button
            type="button"
            className="attendance-modal-btn attendance-modal-btn-neutral"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="attendance-edit-form"
            className={`attendance-modal-btn ${requireEditReason ? "attendance-modal-btn-success" : "attendance-modal-btn-primary"}`}
            disabled={busy || !notesReady}
          >
            {requireEditReason ? <FiCheck size={13} /> : null}
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
