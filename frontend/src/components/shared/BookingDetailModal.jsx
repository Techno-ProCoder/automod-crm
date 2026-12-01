import React from "react";
import { FiUser, FiTruck, FiCalendar, FiClock, FiMapPin } from "react-icons/fi";
import { formatBookingDateDdMmYyyy } from "../../utils/bookingSort";
import ModalHeader from "./ModalHeader";

const labelStyle = { fontSize: 11, fontWeight: 600, color: "#6B7280", marginBottom: 4 };
const valueStyle = { fontSize: 13, color: "#111827", fontWeight: 500 };

function DetailRow({ label, value, icon: Icon }) {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ ...labelStyle, display: "flex", alignItems: "center", gap: 6 }}>
        {Icon ? <Icon size={12} /> : null}
        {label}
      </div>
      <div style={valueStyle}>{value}</div>
    </div>
  );
}

/**
 * Shared booking detail modal for Schedule / Booking Dashboard (all tiers).
 */
export default function BookingDetailModal({ booking, onClose, renderStatusBadge, primaryColor = "#FF7A00" }) {
  if (!booking) return null;

  const customer = booking.customers || {};
  const vehicle = booking.vehicles || {};
  const servicesText = (booking.service_names || []).join(", ") || null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.45)",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        zIndex: 1100,
        padding: 16,
      }}
      role="presentation"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="crm-modal-panel"
        style={{
          maxWidth: 480,
          width: "100%",
          boxShadow: "0 24px 48px rgba(0,0,0,0.12)",
          border: "1px solid #E5E5E5",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <ModalHeader onClose={onClose} title="Booking details" />

        <div style={{ padding: "18px 20px", overflowY: "auto", flex: 1, minHeight: 0 }}>
          <div style={{ marginBottom: 18, display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "#6B7280" }}>Status</span>
            {renderStatusBadge ? renderStatusBadge(booking.status) : <span>{booking.status || "—"}</span>}
          </div>

          {booking.outgoing_cross_branch_booking && (
            <div
              style={{
                padding: "10px 12px",
                marginBottom: 16,
                borderRadius: 8,
                background: "#EEF2FF",
                borderLeft: "3px solid #6366F1",
                fontSize: 12,
                fontWeight: 600,
                color: "#3730A3",
              }}
            >
              Other location — booked by you
            </div>
          )}

          <DetailRow label="Customer" value={customer.name} icon={FiUser} />
          <DetailRow label="Email" value={customer.email} />
          <DetailRow label="Phone" value={customer.phone} />
          <DetailRow
            label="Vehicle"
            value={[vehicle.plate, vehicle.model, vehicle.year].filter(Boolean).join(" · ") || null}
            icon={FiTruck}
          />
          <DetailRow label="Services" value={servicesText} />
          <DetailRow label="Appointment date" value={formatBookingDateDdMmYyyy(booking.date)} icon={FiCalendar} />
          <DetailRow label="Time" value={booking.time_slot} icon={FiClock} />
          <DetailRow label="Bay" value={booking.bay_id != null ? String(booking.bay_id) : null} />
          <DetailRow
            label="Location"
            value={
              booking.locations?.name?.trim()
                ? booking.locations.name.trim()
                : booking.location?.name?.trim()
                  ? booking.location.name.trim()
                  : null
            }
            icon={FiMapPin}
          />
          <DetailRow label="Notes" value={booking.notes} />
        </div>

        <div className="crm-modal-footer">
          <button
            type="button"
            onClick={onClose}
            className="crm-modal-btn crm-modal-btn-primary"
            style={{ background: primaryColor }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
