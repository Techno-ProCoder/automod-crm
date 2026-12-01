import React, { useState, useEffect, useMemo } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import { getApiUrl } from "../../utils/apiPrefix";
import {
  FiCalendar,
  FiPlus,
  FiTruck,
  FiClock,
  FiRefreshCw,
  FiAlertCircle,
  FiCheckCircle,
  FiEye,
} from "react-icons/fi";
import BookingForm from "../../components/forms/BookingForm";
import BookingDetailModal from "../../components/shared/BookingDetailModal";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import TablePagination, { usePagedSlice, STAFF_TABLE_PAGE_SIZE } from "../../components/shared/TablePagination";
import { calendarDayInRange, CRM_FILTER_DATE_ROW } from "../../utils/tableDateRangeFilter";
import { countBookingStats, formatBookingDateDdMmYyyy, sortBookingsNewestFirst } from "../../utils/bookingSort";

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
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [bookingDateFrom, setBookingDateFrom] = useState("");
  const [bookingDateTo, setBookingDateTo] = useState("");
  const [bookingsPage, setBookingsPage] = useState(1);
  const [viewingBooking, setViewingBooking] = useState(null);

  useEffect(() => {
    fetchBookings();
  }, []);

  const fetchBookings = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl('schedule/bookings'), {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.data.success) setBookings(response.data.bookings || []);
    } catch (err) {
      console.error("Error fetching bookings:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleBookingCreated = () => {
    fetchBookings();
  };

  const { todayCount: todayBookings, upcoming: upcomingBookings, completed: completedBookings } =
    countBookingStats(bookings);

  const cardColors = {
    total: "#CA8A04",
    today: "#3B82F6",
    upcoming: "#F59E0B",
    completed: "#10B981",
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

  const getStatusBadge = (status) => {
    const badges = {
      scheduled: { color: theme.info, text: "Scheduled" },
      confirmed: { color: theme.warning, text: "Confirmed" },
      in_progress: { color: theme.warning, text: "In Progress" },
      completed: { color: theme.success, text: "Completed" },
      cancelled: { color: theme.error, text: "Cancelled" },
      done: { color: theme.success, text: "Done" },
      booked: { color: theme.success, text: "Booked" },
    };

    const key = typeof status === "string" ? status.toLowerCase() : "";
    const badge = badges[key] || { color: theme.textSecondary, text: status || "Unknown" };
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

  return (
    <div style={{
      background: theme.background,
      minHeight: "100vh",
    }}>
      <div style={{ padding: "12px" }}>
        {/* Compact Header Section */}
        <div
          style={{
            background: theme.background,
            borderRadius: 8,
            padding: "12px 16px",
            marginBottom: 12,
            border: `1px solid ${theme.border}`,
          }}
        >
          <div style={{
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

            <div style={{
              display: "flex",
              gap: 8,
              flexWrap: "wrap"
            }}>
              <button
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
                onClick={fetchBookings}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "#F9FAFB";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "#FFFFFF";
                }}
              >
                <FiRefreshCw size={12} /> Refresh
              </button>

              <button
                onClick={() => setShowModal(true)}
                disabled={loading}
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
                  cursor: loading ? "not-allowed" : "pointer",
                  fontSize: 12,
                  transition: "all 0.2s ease",
                  opacity: loading ? 0.6 : 1,
                }}
                onMouseEnter={(e) => {
                  if (!loading) e.currentTarget.style.background = theme.buttonHover;
                }}
                onMouseLeave={(e) => {
                  if (!loading) e.currentTarget.style.background = theme.primary;
                }}
              >
                <FiPlus size={12} /> New Booking
              </button>
            </div>
          </div>
        </div>

        {/* Compact Stats Cards */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: 8,
          marginBottom: 12
        }}>
          {[
            {
              label: "Total Bookings",
              value: bookings.length,
              color: cardColors.total,
              icon: FiTruck,
              description: "All bookings"
            },
            {
              label: "Today's Bookings",
              value: todayBookings,
              color: cardColors.today,
              icon: FiClock,
              description: "Scheduled today"
            },
            {
              label: "Upcoming",
              value: upcomingBookings,
              color: cardColors.upcoming,
              icon: FiCalendar,
              description: "Future bookings"
            },
            {
              label: "Completed",
              value: completedBookings,
              color: cardColors.completed,
              icon: FiCheckCircle,
              description: "Finished bookings"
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

        {/* Bookings Table Container */}
        <div
          className="schedule-table-container"
          style={{
            background: theme.background,
            borderRadius: 8,
            border: `1px solid ${theme.border}`,
            overflowX: "auto",
            overflowY: "auto",
            maxHeight: "500px"
          }}
        >
          {loading ? (
            <div style={{ padding: "16px" }}>
              <CrmSkeleton name="tier1-schedule-bookings" loading layout="tier1-schedule">
                <div style={{ minHeight: 280, width: "100%" }} />
              </CrmSkeleton>
            </div>
          ) : bookings.length === 0 ? (
            <div style={{ padding: "40px", textAlign: "center", color: theme.textSecondary }}>
              <FiAlertCircle size={32} color={theme.textSecondary} />
              <p style={{ marginTop: "12px", fontSize: 14, fontWeight: "600" }}>No bookings found</p>
              <p style={{ marginTop: "4px", fontSize: 12 }}>Create a new booking to get started</p>
            </div>
          ) : (
            <>
            <div className="page-header-row" style={{ ...CRM_FILTER_DATE_ROW, gap: 10, padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, background: "#FAFAFA", overflowX: "auto", maxWidth: "100%", flexWrap: "wrap" }}>
              <FiCalendar size={16} color={theme.textSecondary} />
              <span style={{ fontSize: 12, fontWeight: 600, color: theme.textSecondary, whiteSpace: "nowrap", flexShrink: 0 }}>Appointment date</span>
              <input
                type="date"
                value={bookingDateFrom}
                onChange={(e) => setBookingDateFrom(e.target.value)}
                title="From"
                style={{ width: "auto", minWidth: 124, maxWidth: 152, flexShrink: 0, padding: "6px 8px", borderRadius: 6, border: `1px solid ${theme.border}`, fontSize: 12, boxSizing: "border-box" }}
              />
              <input
                type="date"
                value={bookingDateTo}
                onChange={(e) => setBookingDateTo(e.target.value)}
                title="To"
                style={{ width: "auto", minWidth: 124, maxWidth: 152, flexShrink: 0, padding: "6px 8px", borderRadius: 6, border: `1px solid ${theme.border}`, fontSize: 12, boxSizing: "border-box" }}
              />
            </div>
            {displayBookings.length === 0 ? (
              <div style={{ padding: "40px", textAlign: "center", color: theme.textSecondary }}>
                <FiAlertCircle size={32} color={theme.textSecondary} />
                <p style={{ marginTop: "12px", fontSize: 14, fontWeight: "600" }}>No bookings in this date range</p>
                <p style={{ marginTop: "4px", fontSize: 12 }}>Clear or widen the filters above</p>
              </div>
            ) : (
            <>
            <table style={{ width: "100%", minWidth: "1000px", borderCollapse: "collapse" }}>
              <thead>
                <tr
                  style={{
                    backgroundColor: "#FFF7ED",
                    color: theme.textPrimary,
                    borderBottom: `2px solid ${theme.primary}`,
                    position: "sticky",
                    top: 0,
                    zIndex: 1,
                  }}
                >
                  <th style={{ padding: "12px", textAlign: "left", fontSize: "12px", fontWeight: "700" }}>
                    Customer
                  </th>
                  <th style={{ padding: "12px", textAlign: "left", fontSize: "12px", fontWeight: "700" }}>
                    Service
                  </th>
                  <th style={{ padding: "12px", textAlign: "left", fontSize: "12px", fontWeight: "700" }}>
                    Date
                  </th>
                  <th style={{ padding: "12px", textAlign: "left", fontSize: "12px", fontWeight: "700" }}>
                    Time
                  </th>
                  <th style={{ padding: "12px", textAlign: "left", fontSize: "12px", fontWeight: "700" }}>
                    Status
                  </th>
                  <th style={{ padding: "12px", textAlign: "right", fontSize: "12px", fontWeight: "700" }}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {pagedBookings.map((b, i) => (
                  <tr
                    key={b.id}
                    style={{
                      borderBottom: i < pagedBookings.length - 1 ? `1px solid ${theme.border}` : "none",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#F9FAFB")}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                  >
                    <td style={{ padding: "12px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <div
                          style={{
                            width: "28px",
                            height: "28px",
                            borderRadius: "50%",
                            backgroundColor: theme.primary + "20",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: theme.primary,
                            fontWeight: "600",
                            fontSize: "12px",
                          }}
                        >
                          {(b.customers?.name || "U").charAt(0).toUpperCase()}
                        </div>
                        <div style={{ fontSize: "12px", fontWeight: "600", color: theme.textPrimary }}>
                          {b.customers?.name || "Unknown"}
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: "12px" }}>
                      <div style={{ fontSize: "12px", color: theme.textSecondary }}>
                        {(b.service_names || []).join(", ") || "N/A"}
                      </div>
                    </td>
                    <td style={{ padding: "12px" }}>
                      <div style={{ fontSize: "12px", color: theme.textSecondary }}>
                        {formatBookingDateDdMmYyyy(b.date)}
                      </div>
                    </td>
                    <td style={{ padding: "12px" }}>
                      <div style={{ fontSize: "12px", color: theme.textSecondary }}>
                        {b.time_slot || "N/A"}
                      </div>
                    </td>
                    <td style={{ padding: "12px" }}>
                      {getStatusBadge(b.status)}
                    </td>
                    <td style={{ padding: "12px", textAlign: "right" }}>
                      <button
                        type="button"
                        onClick={() => setViewingBooking(b)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "6px 12px",
                          borderRadius: 6,
                          border: `1px solid ${theme.border}`,
                          background: "#fff",
                          color: theme.textPrimary,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        <FiEye size={14} color={theme.primary} />
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <TablePagination
              page={bookingsPage}
              pageSize={STAFF_TABLE_PAGE_SIZE}
              total={bookingsFilteredTotal}
              onPageChange={setBookingsPage}
              itemLabel="bookings"
            />
            </>
            )}
            </>
          )}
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

      <style>
        {`
          @keyframes spin {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
          }

          /* Force BOTH scrollbars to be ALWAYS visible and styled */
          .schedule-table-container {
            scrollbar-width: auto;
            scrollbar-color: ${theme.primary} #F1F1F1;
          }

          /* Vertical and Horizontal Scrollbar */
          .schedule-table-container::-webkit-scrollbar {
            height: 12px;
            width: 12px;
            display: block !important;
          }

          .schedule-table-container::-webkit-scrollbar-track {
            background: #E5E5E5;
            border-radius: 10px;
            border: 1px solid #D1D1D1;
          }

          .schedule-table-container::-webkit-scrollbar-thumb {
            background: ${theme.primary};
            border-radius: 10px;
            border: 2px solid #E5E5E5;
            box-shadow: inset 0 0 6px rgba(0,0,0,0.3);
          }

          .schedule-table-container::-webkit-scrollbar-thumb:hover {
            background: ${theme.buttonHover};
          }

          /* Sticky Header support for scroll container */
          .schedule-table-container thead th {
             position: sticky;
             top: 0;
             z-index: 2;
             background-color: #FFF7ED !important;
          }
        `}
      </style>
    </div>
  );
}
