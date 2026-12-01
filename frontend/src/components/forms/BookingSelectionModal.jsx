// BookingSelectionModal.jsx
import React, { useState, useEffect, useMemo } from "react";
import { FiX, FiSearch, FiCalendar, FiClock, FiUser, FiTruck, FiMapPin, FiCheck, FiAlertCircle, FiTool } from "react-icons/fi";
import { tier1BookingsAPI, tier2BookingsAPI, tier3BookingsAPI } from "../../services/api";
import ModalHeader from "../shared/ModalHeader";
import { useIsMobile } from "../../hooks/useWindowWidth";

const theme = {
  primary: "#FF7A00",
  primaryHover: "#E56B00",
  textPrimary: "#1A1A1A",
  textSecondary: "#4B4B4B",
  textMuted: "#9CA3AF",
  background: "#FFFFFF",
  surface: "#F9F9F9",
  border: "#E5E5E5",
  success: "#10B981",
  warning: "#F59E0B",
  danger: "#EF4444",
  selected: "#FFF3E6"
};

export default function BookingSelectionModal({ onClose, onSelectBooking, existingJobs = [], tier = "tier1" }) {
  const isMobile = useIsMobile();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [visibleCount, setVisibleCount] = useState(10);
  const [showUnavailable, setShowUnavailable] = useState(false);

  // Create a Set of booking IDs that already have jobs
  const bookingsWithJobs = useMemo(() => {
    const set = new Set();
    existingJobs.forEach(job => {
      if (job.booking_id) {
        set.add(String(job.booking_id).trim());
      }
    });
    return set;
  }, [existingJobs]);

  const fetchBookings = async () => {
    try {
      setLoading(true);
      let bookingsAPI;
      if (tier === "tier2") {
        bookingsAPI = tier2BookingsAPI;
      } else if (tier === "tier3") {
        bookingsAPI = tier3BookingsAPI;
      } else {
        bookingsAPI = tier1BookingsAPI;
      }
      const response = await bookingsAPI.getAll({ status: "booked" });
      
      // Sort bookings by date and time (most recent first)
      const sortedBookings = (response.bookings || []).sort((a, b) => {
        // Parse dates properly
        const dateA = new Date(a.date);
        const dateB = new Date(b.date);
        
        // If same date, sort by time_slot
        if (dateA.getTime() === dateB.getTime()) {
          const timeA = a.time_slot || '00:00';
          const timeB = b.time_slot || '00:00';
          return timeB.localeCompare(timeA);
        }
        
        return dateB - dateA; // Most recent first
      });
      
      setBookings(sortedBookings);
      setError("");
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to fetch bookings");
      console.error("Error fetching bookings:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBookings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tier]);

  // Check if booking has a job
  const hasExistingJob = (bookingId) => {
    return bookingsWithJobs.has(String(bookingId).trim());
  };

  // Filter and categorize bookings
  const { availableBookings, unavailableBookings } = useMemo(() => {
    const available = [];
    const unavailable = [];
    
    bookings.forEach(booking => {
      const q = search.trim().toLowerCase();
      const matchesSearch = !q || 
        (booking.customers?.name || "").toLowerCase().includes(q) ||
        (booking.vehicles?.plate || "").toLowerCase().includes(q) ||
        (booking.vehicles?.model || "").toLowerCase().includes(q) ||
        (booking.locations?.name || "").toLowerCase().includes(q) ||
        (booking.time_slot || "").toLowerCase().includes(q);
      
      if (matchesSearch) {
        if (hasExistingJob(booking.id)) {
          unavailable.push(booking);
        } else {
          available.push(booking);
        }
      }
    });
    
    return { availableBookings: available, unavailableBookings: unavailable };
  }, [bookings, search, bookingsWithJobs]);

  const visibleBookings = availableBookings.slice(0, visibleCount);

  const handleSelectBooking = () => {
    if (selectedBooking && !hasExistingJob(selectedBooking.id)) {
      onSelectBooking(selectedBooking);
      onClose();
    }
  };

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    
    if (date.toDateString() === today.toDateString()) {
      return "Today";
    } else if (date.toDateString() === tomorrow.toDateString()) {
      return "Tomorrow";
    }
    
    return date.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric"
    });
  };

  const getTimeAgo = (dateString) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffDays = Math.floor((now - date) / (1000 * 60 * 60 * 24));
    
    if (diffDays === 0) return "Today";
    if (diffDays === 1) return "Yesterday";
    if (diffDays < 7) return `${diffDays} days ago`;
    if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`;
    return `${Math.floor(diffDays / 30)} months ago`;
  };

  return (
    <div
      className="crm-modal-overlay-center"
      style={{
      position: "fixed",
      inset: 0,
      background: "rgba(0,0,0,0.5)",
      display: "flex",
      justifyContent: "center",
      alignItems: isMobile ? "flex-start" : "center",
      zIndex: 1000,
      padding: isMobile ? 8 : 16,
      overflowY: "auto",
    }}>
      <div
        className="crm-modal-form-shell"
        style={{
        background: theme.background,
        borderRadius: 8,
        width: "100%",
        maxWidth: 800,
        maxHeight: isMobile ? "min(96vh, 100dvh)" : "90vh",
        display: "flex",
        flexDirection: "column",
        boxShadow: "0 20px 60px rgba(0,0,0,0.2)",
        overflow: "hidden",
        margin: isMobile ? "auto 0" : undefined,
      }}>
        <ModalHeader
          variant="gradient"
          gradient={`linear-gradient(135deg, ${theme.primary}, ${theme.primaryHover})`}
          onBack={onClose}
          title="📅 Select Booking to Start Job"
          subtitle="Choose a confirmed booking to create a new job"
        />

        {/* Search & Stats Bar */}
        <div style={{
          padding: "12px 16px",
          background: theme.surface,
          borderBottom: `1px solid ${theme.border}`,
          display: "flex",
          gap: 12,
          alignItems: "center",
          flexWrap: "wrap"
        }}>
          <div style={{
            flex: 1,
            minWidth: 200,
            position: "relative"
          }}>
            <FiSearch style={{
              position: "absolute",
              left: 10,
              top: "50%",
              transform: "translateY(-50%)",
              color: theme.textMuted,
              fontSize: 14
            }} />
            <input
              placeholder="Search by customer, vehicle, location..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 10px 8px 32px",
                border: `1px solid ${theme.border}`,
                borderRadius: 6,
                fontSize: 13,
                background: theme.background,
                boxSizing: "border-box"
              }}
            />
          </div>
          
          <div style={{
            display: "flex",
            gap: 12,
            alignItems: "center",
            fontSize: 12
          }}>
            <span style={{
              padding: "4px 10px",
              background: "#D1FAE5",
              color: "#065F46",
              borderRadius: 12,
              fontWeight: 600
            }}>
              {availableBookings.length} Available
            </span>
            <span style={{
              padding: "4px 10px",
              background: "#FEE2E2",
              color: "#991B1B",
              borderRadius: 12,
              fontWeight: 600
            }}>
              {unavailableBookings.length} Has Job
            </span>
          </div>
        </div>

        {/* Content */}
        <div style={{ flex: 1, overflow: "auto", padding: 16 }}>
          {/* Error */}
          {error && (
            <div style={{
              background: "#FEF2F2",
              border: "1px solid #FECACA",
              borderRadius: 6,
              padding: 12,
              display: "flex",
              alignItems: "center",
              gap: 10,
              marginBottom: 12
            }}>
              <FiAlertCircle color={theme.danger} size={18} />
              <span style={{ color: theme.danger, fontSize: 13 }}>{error}</span>
            </div>
          )}

          {/* Loading */}
          {loading ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {[...Array(5)].map((_, idx) => (
                <div key={idx} style={{
                  background: theme.surface,
                  borderRadius: 6,
                  padding: 14,
                  border: `1px solid ${theme.border}`
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
                    <div style={{ height: 16, width: 100, background: "#E5E7EB", borderRadius: 4, animation: "pulse 1.5s infinite" }} />
                    <div style={{ height: 14, width: 60, background: "#E5E7EB", borderRadius: 4, animation: "pulse 1.5s infinite" }} />
                  </div>
                  <div className="crm-form-two-col" style={{ gap: 8 }}>
                    <div style={{ height: 12, background: "#E5E7EB", borderRadius: 4, animation: "pulse 1.5s infinite" }} />
                    <div style={{ height: 12, background: "#E5E7EB", borderRadius: 4, animation: "pulse 1.5s infinite" }} />
                  </div>
                </div>
              ))}
              <style>{`@keyframes pulse { 0%, 100% { opacity: 1 } 50% { opacity: 0.5 } }`}</style>
            </div>
          ) : availableBookings.length === 0 && unavailableBookings.length === 0 ? (
            <div style={{
              textAlign: "center",
              padding: "40px 20px",
              color: theme.textMuted
            }}>
              <div style={{ fontSize: 48, marginBottom: 12 }}>📅</div>
              <div style={{ fontSize: 16, fontWeight: 600, color: theme.textPrimary, marginBottom: 6 }}>
                No bookings found
              </div>
              <div style={{ fontSize: 13 }}>
                {search ? "Try adjusting your search criteria" : "No confirmed bookings available"}
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {/* Available Bookings */}
              {visibleBookings.map((booking) => (
                <div
                  key={booking.id}
                  onClick={() => setSelectedBooking(booking)}
                  style={{
                    background: selectedBooking?.id === booking.id ? theme.selected : theme.background,
                    border: selectedBooking?.id === booking.id 
                      ? `2px solid ${theme.primary}` 
                      : `1px solid ${theme.border}`,
                    borderRadius: 6,
                    padding: 12,
                    cursor: "pointer",
                    transition: "all 0.15s",
                    position: "relative"
                  }}
                >
                  {selectedBooking?.id === booking.id && (
                    <div style={{
                      position: "absolute",
                      top: 10,
                      right: 10,
                      background: theme.primary,
                      color: "#fff",
                      borderRadius: "50%",
                      width: 20,
                      height: 20,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center"
                    }}>
                      <FiCheck size={12} />
                    </div>
                  )}

                  {/* Header Row */}
                  <div style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 10
                  }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{
                        padding: "3px 8px",
                        background: theme.primary,
                        color: "#fff",
                        borderRadius: 4,
                        fontSize: 10,
                        fontWeight: 700,
                        textTransform: "uppercase"
                      }}>
                        {booking.status}
                      </span>
                      <span style={{ fontSize: 11, color: theme.textMuted }}>
                        #{booking.id?.toString().slice(-6)}
                      </span>
                    </div>
                    <span style={{
                      fontSize: 11,
                      color: theme.textSecondary,
                      background: theme.surface,
                      padding: "2px 8px",
                      borderRadius: 4
                    }}>
                      {getTimeAgo(booking.date)}
                    </span>
                  </div>

                  {/* Details Grid */}
                  <div className="crm-job-details-stats-3col" style={{ gap: 10, marginBottom: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <FiUser size={13} color={theme.primary} />
                      <div>
                        <div style={{ fontSize: 10, color: theme.textMuted }}>Customer</div>
                        <div style={{ fontSize: 12, fontWeight: 600, color: theme.textPrimary }}>
                          {booking.customers?.name || "N/A"}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <FiTruck size={13} color={theme.primary} />
                      <div>
                        <div style={{ fontSize: 10, color: theme.textMuted }}>Vehicle</div>
                        <div style={{ fontSize: 12, fontWeight: 600, color: theme.textPrimary }}>
                          {booking.vehicles?.plate || "N/A"}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <FiMapPin size={13} color={theme.primary} />
                      <div>
                        <div style={{ fontSize: 10, color: theme.textMuted }}>Location</div>
                        <div style={{ fontSize: 12, fontWeight: 600, color: theme.textPrimary }}>
                          {booking.locations?.name || "N/A"}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <FiCalendar size={13} color={theme.success} />
                      <div>
                        <div style={{ fontSize: 10, color: theme.textMuted }}>Date</div>
                        <div style={{ fontSize: 12, fontWeight: 600, color: theme.success }}>
                          {formatDate(booking.date)}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <FiClock size={13} color={theme.warning} />
                      <div>
                        <div style={{ fontSize: 10, color: theme.textMuted }}>Time</div>
                        <div style={{ fontSize: 12, fontWeight: 600, color: theme.textPrimary }}>
                          {booking.time_slot || "N/A"}
                        </div>
                      </div>
                    </div>

                    {booking.vehicles?.model && (
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <FiTool size={13} color={theme.textMuted} />
                        <div>
                          <div style={{ fontSize: 10, color: theme.textMuted }}>Model</div>
                          <div style={{ fontSize: 12, fontWeight: 500, color: theme.textSecondary }}>
                            {booking.vehicles.model}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Services */}
                  {booking.service_names && booking.service_names.length > 0 && (
                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${theme.border}` }}>
                      <div style={{ fontSize: 10, color: theme.textMuted, marginBottom: 4 }}>Services</div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {booking.service_names.map((service, index) => (
                          <span
                            key={index}
                            style={{
                              padding: "2px 8px",
                              background: theme.selected,
                              color: theme.primary,
                              borderRadius: 4,
                              fontSize: 10,
                              fontWeight: 500
                            }}
                          >
                            {service}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {/* Load More */}
              {visibleCount < availableBookings.length && (
                <button
                  onClick={() => setVisibleCount(c => c + 10)}
                  style={{
                    padding: "10px",
                    background: theme.surface,
                    border: `1px solid ${theme.border}`,
                    borderRadius: 6,
                    color: theme.primary,
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: "pointer",
                    marginTop: 4
                  }}
                >
                  Load more ({availableBookings.length - visibleCount} remaining)
                </button>
              )}

              {/* Unavailable Bookings Section */}
              {unavailableBookings.length > 0 && (
                <div style={{ marginTop: 16 }}>
                  <button
                    onClick={() => setShowUnavailable(!showUnavailable)}
                    style={{
                      width: "100%",
                      padding: "10px",
                      background: "#FEF2F2",
                      border: "1px solid #FECACA",
                      borderRadius: 6,
                      color: "#991B1B",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center"
                    }}
                  >
                    <span>
                      <FiAlertCircle style={{ marginRight: 6, verticalAlign: "middle" }} />
                      {unavailableBookings.length} Booking(s) Already Have Jobs
                    </span>
                    <span>{showUnavailable ? "▲ Hide" : "▼ Show"}</span>
                  </button>

                  {showUnavailable && (
                    <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                      {unavailableBookings.map((booking) => (
                        <div
                          key={booking.id}
                          style={{
                            background: "#FAFAFA",
                            border: "1px solid #E5E7EB",
                            borderRadius: 6,
                            padding: 10,
                            opacity: 0.6,
                            cursor: "not-allowed",
                            position: "relative"
                          }}
                        >
                          <div style={{
                            position: "absolute",
                            top: 8,
                            right: 8,
                            background: "#EF4444",
                            color: "#fff",
                            padding: "2px 6px",
                            borderRadius: 4,
                            fontSize: 9,
                            fontWeight: 700
                          }}>
                            JOB EXISTS
                          </div>

                          <div style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginBottom: 6
                          }}>
                            <span style={{ fontSize: 11, color: theme.textMuted }}>
                              #{booking.id?.toString().slice(-6)}
                            </span>
                          </div>

                          <div className="crm-job-details-stats-3col" style={{ gap: 8, fontSize: 11, marginBottom: 0 }}>
                            <div>
                              <span style={{ color: theme.textMuted }}>Customer: </span>
                              <span style={{ fontWeight: 500 }}>{booking.customers?.name || "N/A"}</span>
                            </div>
                            <div>
                              <span style={{ color: theme.textMuted }}>Vehicle: </span>
                              <span style={{ fontWeight: 500 }}>{booking.vehicles?.plate || "N/A"}</span>
                            </div>
                            <div>
                              <span style={{ color: theme.textMuted }}>Date: </span>
                              <span style={{ fontWeight: 500 }}>{formatDate(booking.date)}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: "12px 16px",
          borderTop: `1px solid ${theme.border}`,
          background: theme.surface,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center"
        }}>
          <div style={{ fontSize: 12, color: theme.textSecondary }}>
            {selectedBooking ? (
              <span>
                Selected: <strong>{selectedBooking.customers?.name}</strong> - {selectedBooking.vehicles?.plate}
              </span>
            ) : (
              <span>{availableBookings.length} booking(s) available</span>
            )}
          </div>
          
          <div style={{ display: "flex", gap: 10 }}>
            <button
              onClick={onClose}
              style={{
                padding: "8px 16px",
                background: theme.background,
                border: `1px solid ${theme.border}`,
                borderRadius: 6,
                color: theme.textSecondary,
                fontSize: 13,
                fontWeight: 500,
                cursor: "pointer"
              }}
            >
              Cancel
            </button>
            <button
              onClick={handleSelectBooking}
              disabled={!selectedBooking}
              style={{
                padding: "8px 20px",
                background: selectedBooking 
                  ? `linear-gradient(135deg, ${theme.success}, #059669)` 
                  : "#D1D5DB",
                border: "none",
                borderRadius: 6,
                color: "#fff",
                fontSize: 13,
                fontWeight: 600,
                cursor: selectedBooking ? "pointer" : "not-allowed",
                display: "flex",
                alignItems: "center",
                gap: 6
              }}
            >
              <FiCheck size={14} />
              Start Job
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
