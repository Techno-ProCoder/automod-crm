import React, { useState } from "react";
import { FiEye, FiCheck, FiX, FiEdit, FiUser, FiCalendar, FiClock, FiMapPin } from "react-icons/fi";
import ModalHeader from "../shared/ModalHeader";
import AttendanceMandatoryNotesField from "./AttendanceMandatoryNotesField";

export default function AttendancePendingReviewModal({
  isOpen,
  record,
  onClose,
  onApprove,
  onReject,
  onEdit,
  busy = false,
  displayDate,
  isOwnRecord = false,
}) {
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectNotes, setRejectNotes] = useState("");

  if (!isOpen || !record) return null;

  const resetReject = () => {
    setRejectMode(false);
    setRejectNotes("");
  };

  const handleClose = () => {
    resetReject();
    onClose?.();
  };

  const handleReject = () => {
    const notes = rejectNotes.trim();
    if (!notes) return;
    onReject?.(record.id, notes);
    resetReject();
  };

  const checkIn =
    record.local_in_time ||
    (record.in_time
      ? new Date(record.in_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
      : "—");
  const checkOut =
    record.local_out_time ||
    (record.out_time
      ? new Date(record.out_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
      : "—");

  return (
    <div
      className="crm-modal-overlay"
      style={{ zIndex: 1050 }}
      onClick={(e) => e.target === e.currentTarget && handleClose()}
    >
      <div
        className="crm-modal-panel"
        style={{ width: "min(96vw, 480px)", maxHeight: "90vh", display: "flex", flexDirection: "column" }}
        onClick={(e) => e.stopPropagation()}
      >
        <ModalHeader variant="bordered" onBack={handleClose} title="Review attendance" />

        <div className="crm-modal-body-pad" style={{ flex: 1, overflowY: "auto" }}>
          <div className="attendance-review-info">
            <div className="attendance-review-info-row">
              <FiUser size={14} color="#FF7A00" />
              <span>
                <strong>Employee:</strong> {record.staff?.first_name} {record.staff?.last_name}
              </span>
            </div>
            <div className="attendance-review-info-row">
              <FiCalendar size={14} color="#FF7A00" />
              <span>
                <strong>Date:</strong> {displayDate ? displayDate(record) : "—"}
              </span>
            </div>
            <div className="attendance-review-info-row">
              <FiClock size={14} color="#FF7A00" />
              <span>
                <strong>Status:</strong> {(record.status || "").replace(/_/g, " ")}
              </span>
            </div>
            <div className="attendance-review-info-row">
              <FiClock size={14} color="#FF7A00" />
              <span>
                <strong>Check in:</strong> {checkIn} · <strong>Check out:</strong> {checkOut}
              </span>
            </div>
            {record.locations?.name ? (
              <div className="attendance-review-info-row">
                <FiMapPin size={14} color="#FF7A00" />
                <span>
                  <strong>Location:</strong> {record.locations.name}
                </span>
              </div>
            ) : null}
          </div>

          {isOwnRecord ? (
            <div
              style={{
                marginTop: 12,
                padding: "10px 12px",
                borderRadius: 8,
                background: "#FEF3C7",
                border: "1px solid #F59E0B",
                color: "#92400E",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              You cannot approve or reject your own attendance. Ask another manager to review it.
            </div>
          ) : null}

          {rejectMode && !isOwnRecord ? (
            <div style={{ marginTop: 12 }}>
              <AttendanceMandatoryNotesField
                variant="reject"
                value={rejectNotes}
                onChange={(e) => setRejectNotes(e.target.value)}
                disabled={busy}
              />
            </div>
          ) : null}
        </div>

        <div className="attendance-modal-footer">
          {rejectMode && !isOwnRecord ? (
            <>
              <button
                type="button"
                className="attendance-modal-btn attendance-modal-btn-neutral"
                onClick={resetReject}
                disabled={busy}
              >
                Back
              </button>
              <button
                type="button"
                className="attendance-modal-btn attendance-modal-btn-danger"
                disabled={busy || !rejectNotes.trim()}
                onClick={handleReject}
              >
                <FiX size={13} />
                Confirm reject
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="attendance-modal-btn attendance-modal-btn-neutral"
                onClick={handleClose}
                disabled={busy}
              >
                Close
              </button>
              {!isOwnRecord ? (
                <button
                  type="button"
                  className="attendance-modal-btn attendance-modal-btn-neutral"
                  disabled={busy}
                  onClick={() => onEdit?.(record)}
                >
                  <FiEdit size={13} />
                  Edit
                </button>
              ) : null}
              {!isOwnRecord ? (
                <button
                  type="button"
                  className="attendance-modal-btn attendance-modal-btn-danger-outline"
                  disabled={busy}
                  onClick={() => setRejectMode(true)}
                >
                  <FiX size={13} />
                  Reject
                </button>
              ) : null}
              {!isOwnRecord ? (
                <button
                  type="button"
                  className="attendance-modal-btn attendance-modal-btn-success"
                  disabled={busy}
                  onClick={() => onApprove?.(record.id)}
                >
                  <FiCheck size={13} />
                  Approve
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const ATTENDANCE_ROW_ACTION_STYLES = {
  view: {
    background: "#EFF6FF",
    color: "#1D4ED8",
    border: "1px solid #BFDBFE",
    Icon: FiEye,
  },
  review: {
    background: "#ECFDF5",
    color: "#059669",
    border: "1px solid #A7F3D0",
    Icon: FiCheck,
  },
};

export function AttendanceViewEyeButton({ onClick, title = "View", variant = "view" }) {
  const style = ATTENDANCE_ROW_ACTION_STYLES[variant] || ATTENDANCE_ROW_ACTION_STYLES.view;
  const Icon = style.Icon;

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      style={{
        background: style.background,
        color: style.color,
        border: style.border,
        width: 28,
        height: 28,
        borderRadius: 6,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
        fontSize: 14,
      }}
    >
      <Icon />
    </button>
  );
}
