import React, { useState, useEffect, useMemo } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import {
  FiCalendar,
  FiPlus,
  FiTruck,
  FiClock,
  FiUser,
  FiAlertTriangle,
  FiRefreshCw,
  FiCheckCircle,
  FiEye,
} from "react-icons/fi";
import { FaExclamationTriangle } from "react-icons/fa";
import BookingForm from "../../components/forms/BookingForm";
import BookingDetailModal from "../../components/shared/BookingDetailModal";
import { showError, showSuccess } from "../../components/shared/NotificationContainer";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import TablePagination, { usePagedSlice, STAFF_TABLE_PAGE_SIZE } from "../../components/shared/TablePagination";
import { calendarDayInRange, CRM_FILTER_DATE_ROW } from "../../utils/tableDateRangeFilter";
import { countBookingStats, formatBookingDateDdMmYyyy, sortBookingsNewestFirst } from "../../utils/bookingSort";
import {
  TIER1_PAGE_INNER,
  TIER1_STATS_GRID,
  TIER1_PAGE_HEADER,
  TIER1_PAGE_ACTIONS,
  TIER1_TABLE_SCROLL,
} from "../../utils/tier1Responsive";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

// Theme Colors (Matched to Tier 1)
const theme = {
  primary: "#FF7A00",
  secondary: "#2E2E2E",
  accent: "#C3F8F2",
  background: "#FFFFFF",
  border: "#E5E5E5",
  textPrimary: "#1A1A1A",
  textSecondary: "#4B4B4B",
  error: "#EF4444",
  buttonHover: "#E56B00",
  scrollbarThumb: "#FF7A00",
  scrollbarTrack: "#F2F2F2",
  success: "#10B981",
  warning: "#F59E0B",
  info: "#3B82F6",
};

export default function Schedule() {
  const [bookings, setBookings] = useState([]);
  const [waitlist, setWaitlist] = useState([]);
  const [loading, setLoading] = useState(true);
  const [, setError] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [bookingDateFrom, setBookingDateFrom] = useState("");
  const [bookingDateTo, setBookingDateTo] = useState("");
  const [bookingsPage, setBookingsPage] = useState(1);
  const [viewingBooking, setViewingBooking] = useState(null);

  useEffect(() => {
    fetchBookings();
    fetchWaitlist();
  }, []);

  const fetchBookings = async (opts = {}) => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier2/schedule/bookings`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setBookings(response.data.bookings || []);
      }
    } catch (err) {
      console.error('Error fetching bookings:', err);
      setError(err.response?.data?.message || 'Failed to fetch bookings');
    }
  };

  const fetchWaitlist = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier2/schedule/waitlist`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setWaitlist(response.data.waitlist || []);
      }
    } catch (err) {
      console.error('Error fetching waitlist:', err);
      setError(err.response?.data?.message || 'Failed to fetch waitlist');
    } finally {
      setLoading(false);
    }
  };

  const handleBookingCreated = () => {
    fetchBookings();
    fetchWaitlist();
  };

  const displayBookings = useMemo(
    () =>
      [...bookings.filter((b) => calendarDayInRange(b.date, bookingDateFrom, bookingDateTo))].sort(
        sortBookingsNewestFirst
      ),
    [bookings, bookingDateFrom, bookingDateTo]
  );

  useEffect(() => {
    setBookingsPage(1);
  }, [bookingDateFrom, bookingDateTo]);

  const { slice: pagedBookings, total: bookingsFilteredTotal } = usePagedSlice(
    displayBookings,
    bookingsPage,
    STAFF_TABLE_PAGE_SIZE
  );

  const promoteFromWaitlist = async (waitlistItem) => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.post(`${API_URL}/tier2/schedule/move-from-waitlist`, {
        waitlist_id: waitlistItem.id
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        showSuccess("Success", "Customer promoted from waitlist");
        fetchBookings();
        fetchWaitlist();
      }
    } catch (err) {
      console.error('Error promoting from waitlist:', err);
      showError("Error", 'Failed to promote from waitlist');
    }
  };

  // Helper for status badges
  const getStatusBadge = (status) => {
    const badges = {
      scheduled: { color: theme.info, text: "Scheduled" },
      booked: { color: theme.success, text: "Booked" }, // Tier 2 often uses "booked"
      confirmed: { color: theme.warning, text: "Confirmed" },
      in_progress: { color: theme.warning, text: "In Progress" },
      completed: { color: theme.success, text: "Completed" },
      cancelled: { color: theme.error, text: "Cancelled" },
      done: { color: theme.success, text: "Done" },
      waitlisted: { color: theme.warning, text: "Waitlisted" }
    };

    const normalizeStatus = (status || "").toLowerCase();
    // Default fallback
    const badge = badges[normalizeStatus] || (
      normalizeStatus === 'booked' ? badges.booked :
        normalizeStatus === 'waitlisted' ? badges.waitlisted :
          { color: theme.textSecondary, text: status || "Unknown" }
    );

    return (
      <span
        style={{
          padding: "3px 8px",
          borderRadius: "4px",
          fontSize: "10px",
          fontWeight: "600",
          backgroundColor: badge.color + "20",
          color: badge.color,
        }}
      >
        {badge.text}
      </span>
    );
  };
  useLiveRefresh(fetchBookings);


  if (loading) {
    return (
      <CrmSkeleton name="tier2-schedule" loading layout="tier2-schedule">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  const { todayCount: todayBookingsCount } = countBookingStats(bookings);

  return (
    <div style={{
      fontFamily: "'Inter', 'SF Pro Display', -apple-system, sans-serif",
      backgroundColor: theme.background, // Tier 1 uses white bg for page container usually, or the textSecondary sometimes for contrast. Tier 1 Schedule.jsx uses theme.background (white) but inside a wrapper? Let's stick to theme.background.
      // Wait, Tier 1 Schedule.jsx root div has background: theme.background. Let's do that.
      minHeight: "100vh",
    }}>
      <div className={TIER1_PAGE_INNER} style={{ padding: "12px" }}>

        {/* Header - Matches Tier 1 Compact Header */}
        <div style={{
          background: theme.background,
          borderRadius: 8,
          padding: "12px 16px",
          marginBottom: 12,
          border: `1px solid ${theme.border}`,
        }}>
          <div className={TIER1_PAGE_HEADER} style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "8px"
          }}>
            <div>
              <h1 style={{
                color: theme.textPrimary,
                margin: 0,
                fontSize: 18,
                fontWeight: 700,
                marginBottom: 2,
              }}>
                Booking Dashboard
              </h1>
              <p style={{
                margin: 0,
                color: theme.textSecondary,
                fontSize: 11,
                fontWeight: 500
              }}>
                Manage appointments and bookings
              </p>
            </div>

            <div className={TIER1_PAGE_ACTIONS} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                onClick={() => { fetchBookings(); fetchWaitlist(); }}
                style={{
                  background: "#FFFFFF",
                  color: "#344054",
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: "1px solid #D0D5DD",
                  fontWeight: 500,
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  cursor: "pointer",
                  fontSize: 12,
                  transition: "all 0.2s ease"
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = "#F9FAFB"}
                onMouseLeave={(e) => e.currentTarget.style.background = "#FFFFFF"}
              >
                <FiRefreshCw size={12} /> Refresh
              </button>

              <button
                onClick={() => setShowModal(true)}
                style={{
                  background: theme.primary,
                  color: "#fff",
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: "none",
                  fontWeight: 500,
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  cursor: "pointer",
                  fontSize: 12,
                  transition: "all 0.2s ease"
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = theme.buttonHover}
                onMouseLeave={(e) => e.currentTarget.style.background = theme.primary}
              >
                <FiPlus size={12} /> New Booking
              </button>
            </div>
          </div>
        </div>

        {/* Stats Cards - Matches Tier 1 Style */}
        <div className={TIER1_STATS_GRID} style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: 8,
          marginBottom: 12
        }}>
          {[
            {
              label: "Total Bookings",
              value: bookings.length,
              color: "#CA8A04",
              icon: FiTruck,
              description: "All time bookings"
            },
            {
              label: "Waitlist",
              value: waitlist.length,
              color: "#F59E0B", // Warning color for waitlist
              icon: FaExclamationTriangle,
              description: "Pending assignments"
            },
            {
              label: "Today's Bookings",
              value: todayBookingsCount,
              color: "#3B82F6",
              icon: FiClock,
              description: "Scheduled for today"
            }
          ].map((stat, index) => (
            <div
              key={index}
              style={{
                background: theme.background,
                padding: "12px",
                borderRadius: 8,
                border: `1px solid ${theme.border}`,
                transition: "all 0.2s ease",
                cursor: "pointer",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "translateY(-2px)";
                e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.1)";
                e.currentTarget.style.borderColor = stat.color;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "translateY(0)";
                e.currentTarget.style.boxShadow = "none";
                e.currentTarget.style.borderColor = theme.border;
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{
                  width: 32,
                  height: 32,
                  background: stat.color,
                  borderRadius: 6,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}>
                  <stat.icon size={14} color="white" />
                </div>

                <div>
                  <div style={{
                    fontSize: 16,
                    fontWeight: 800,
                    color: stat.color,
                    lineHeight: 1,
                    marginBottom: 2
                  }}>
                    {stat.value}
                  </div>
                  <div style={{
                    fontSize: 11,
                    color: theme.textSecondary,
                    fontWeight: 600,
                    marginBottom: 2
                  }}>
                    {stat.label}
                  </div>
                  <div style={{
                    fontSize: 10,
                    color: theme.textSecondary,
                    fontWeight: 500
                  }}>
                    {stat.description}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Content Section - Split View Preserved but Styled */}
        <div className="content-grid" style={{
          display: "grid",
          gridTemplateColumns: "2fr 1fr", // Give bookings more space
          gap: "12px",
        }}>

          {/* All Bookings - Styled like Tier 1 Table */}
          <div style={{
            background: theme.background,
            borderRadius: 8,
            border: `1px solid ${theme.border}`,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column"
          }}>
            <div style={{
              padding: "10px 12px",
              borderBottom: `1px solid ${theme.border}`,
              fontWeight: 700,
              fontSize: "13px",
              color: theme.textPrimary,
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}>
              <FiTruck size={14} color={theme.info} />
              All Bookings
            </div>

            <div style={{ ...CRM_FILTER_DATE_ROW, gap: 8, padding: "8px 12px", borderBottom: `1px solid ${theme.border}`, background: "#FAFAFA", overflowX: "auto", maxWidth: "100%" }}>
              <FiCalendar size={14} color={theme.textSecondary} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: 11, fontWeight: 600, color: theme.textSecondary, whiteSpace: "nowrap", flexShrink: 0 }}>Appointment date</span>
              <input
                type="date"
                value={bookingDateFrom}
                onChange={(e) => setBookingDateFrom(e.target.value)}
                title="From"
                style={{ width: "auto", minWidth: 124, maxWidth: 152, flexShrink: 0, boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, border: `1px solid ${theme.border}`, fontSize: 11 }}
              />
              <input
                type="date"
                value={bookingDateTo}
                onChange={(e) => setBookingDateTo(e.target.value)}
                title="To"
                style={{ width: "auto", minWidth: 124, maxWidth: 152, flexShrink: 0, boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, border: `1px solid ${theme.border}`, fontSize: 11 }}
              />
            </div>

            <div className={`schedule-table-container ${TIER1_TABLE_SCROLL}`} style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr
                    style={{
                      backgroundColor: "#FFF7ED",
                      color: theme.textPrimary,
                      borderBottom: `2px solid ${theme.primary}`,
                    }}
                  >
                    <th style={{ padding: "8px 10px", textAlign: "left", fontSize: "11px", fontWeight: "700" }}>Customer</th>
                    <th style={{ padding: "8px 10px", textAlign: "left", fontSize: "11px", fontWeight: "700" }}>Service</th>
                    <th style={{ padding: "8px 10px", textAlign: "left", fontSize: "11px", fontWeight: "700" }}>Date</th>
                    <th style={{ padding: "8px 10px", textAlign: "left", fontSize: "11px", fontWeight: "700" }}>Time</th>
                    <th style={{ padding: "8px 10px", textAlign: "left", fontSize: "11px", fontWeight: "700" }}>Status</th>
                    <th style={{ padding: "8px 10px", textAlign: "right", fontSize: "11px", fontWeight: "700" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.length === 0 ? (
                    <tr>
                      <td colSpan="6" style={{ padding: "24px", textAlign: "center", color: theme.textSecondary, fontSize: "12px" }}>
                        No bookings found
                      </td>
                    </tr>
                  ) : displayBookings.length === 0 ? (
                    <tr>
                      <td colSpan="6" style={{ padding: "24px", textAlign: "center", color: theme.textSecondary, fontSize: "12px" }}>
                        No bookings in this date range
                      </td>
                    </tr>
                  ) : (
                    pagedBookings.map((b) => (
                      <tr
                        key={b.id}
                        style={{
                          borderBottom: `1px solid ${theme.border}`,
                          cursor: "default",
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#F9FAFB")}
                        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                      >
                        <td style={{ padding: "8px 10px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            <div
                              style={{
                                width: "24px",
                                height: "24px",
                                borderRadius: "50%",
                                backgroundColor: theme.primary + "20",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                color: theme.primary,
                                fontWeight: "600",
                                fontSize: "10px",
                              }}
                            >
                              <FiUser size={10} />
                            </div>
                            <div style={{ fontSize: "11px", fontWeight: "600", color: theme.textPrimary }}>
                              {b.customers?.name || "Unknown"}
                            </div>
                          </div>
                        </td>
                        <td style={{ padding: "8px 10px" }}>
                          <div style={{ fontSize: "11px", color: theme.textSecondary }}>
                            {(b.service_names || []).join(", ") || "N/A"}
                          </div>
                        </td>
                        <td style={{ padding: "8px 10px" }}>
                          <div style={{ fontSize: "11px", color: theme.textSecondary }}>
                            {formatBookingDateDdMmYyyy(b.date)}
                          </div>
                        </td>
                        <td style={{ padding: "8px 10px" }}>
                          <div style={{ fontSize: "11px", color: theme.textSecondary }}>
                            {b.time_slot || "N/A"}
                          </div>
                        </td>
                        <td style={{ padding: "8px 10px" }}>
                          {getStatusBadge(b.status)}
                        </td>
                        <td style={{ padding: "8px 10px", textAlign: "right" }}>
                          <button
                            type="button"
                            onClick={() => setViewingBooking(b)}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                              padding: "5px 10px",
                              borderRadius: 6,
                              border: `1px solid ${theme.border}`,
                              background: "#fff",
                              color: theme.textPrimary,
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            <FiEye size={13} color={theme.primary} />
                            View
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {displayBookings.length > 0 && (
              <TablePagination
                page={bookingsPage}
                pageSize={STAFF_TABLE_PAGE_SIZE}
                total={bookingsFilteredTotal}
                onPageChange={setBookingsPage}
                itemLabel="bookings"
              />
            )}
          </div>

          {/* Waitlist Section - Styled to match */}
          <div style={{
            background: theme.background,
            borderRadius: 8,
            border: `1px solid ${theme.border}`,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            height: "fit-content"
          }}>
            <div style={{
              padding: "10px 12px",
              borderBottom: `1px solid ${theme.border}`,
              fontWeight: 700,
              fontSize: "13px",
              color: theme.textPrimary,
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}>
              <FaExclamationTriangle size={14} color={theme.warning} />
              Waitlist
            </div>

            <div style={{ padding: "12px", display: "flex", flexDirection: "column", gap: "8px" }}>
              {waitlist.length === 0 ? (
                <div style={{ padding: "16px", textAlign: "center", color: theme.textSecondary, fontSize: "12px" }}>
                  No waitlist entries
                </div>
              ) : (
                waitlist.map((item) => (
                  <div key={item.id} style={{
                    background: "#FEF3C7", // faint warning bg
                    border: "1px solid #FCD34D",
                    borderRadius: "6px",
                    padding: "10px",
                  }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", marginBottom: "4px" }}>
                      <div>
                        <div style={{ fontWeight: "700", fontSize: "12px", color: "#92400E" }}>
                          {item.customers?.name || "Unknown"}
                        </div>
                        <div style={{ fontSize: "11px", color: "#B45309" }}>
                          {formatBookingDateDdMmYyyy(item.date)} • {item.time_slot}
                        </div>
                      </div>
                      <button
                        onClick={() => promoteFromWaitlist(item)}
                        style={{
                          background: theme.warning,
                          color: "white",
                          border: "none",
                          borderRadius: "4px",
                          padding: "4px 8px",
                          fontSize: "10px",
                          fontWeight: "600",
                          cursor: "pointer"
                        }}
                      >
                        Promote
                      </button>
                    </div>
                    <div style={{ fontSize: "10px", color: "#B45309", marginTop: "4px" }}>
                      Type: {(item.service_names || []).join(", ") || "-"}
                    </div>
                    <div style={{ fontSize: "10px", color: "#B45309" }}>
                      {item.vehicles?.plate} {item.vehicles?.model ? `• ${item.vehicles.model}` : ''}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

        </div>
      </div>

      {showModal && (
        <BookingForm
          onClose={() => setShowModal(false)}
          onBookingCreated={handleBookingCreated}
        />
      )}

      {viewingBooking && (
        <BookingDetailModal
          booking={viewingBooking}
          onClose={() => setViewingBooking(null)}
          renderStatusBadge={getStatusBadge}
          primaryColor={theme.primary}
        />
      )}
    </div>
  );
}