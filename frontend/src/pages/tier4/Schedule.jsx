import React, { useState, useEffect, useMemo } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import { getApiUrl } from "../../utils/apiPrefix";
import {
  FiCalendar,
  FiPlus,
  FiTruck,
  FiClock,
  FiUser,
  FiRefreshCw
} from "react-icons/fi";
import BookingForm from "../../components/forms/BookingForm";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
import { showError } from "../../components/shared/NotificationContainer";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { calendarDayInRange, CRM_FILTER_DATE_ROW } from "../../utils/tableDateRangeFilter";
import {
  TIER1_PAGE_INNER,
  TIER1_STATS_GRID,
  TIER1_PAGE_HEADER,
  TIER1_PAGE_ACTIONS,
  TIER1_TABLE_SCROLL,
} from "../../utils/tier1Responsive";

export default function Tier4Schedule() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [, setError] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [bookingDateFrom, setBookingDateFrom] = useState("");
  const [bookingDateTo, setBookingDateTo] = useState("");

  // Add hover effects for cards
  useEffect(() => {
    const cards = document.querySelectorAll('[style*="border-radius: 10px"], [style*="border-radius: 12px"]');
    const handleMouseEnter = (e) => {
      e.currentTarget.style.boxShadow = "0 4px 12px rgba(255, 122, 0, 0.08)";
      e.currentTarget.style.transform = "translateY(-1px)";
    };

    const handleMouseLeave = (e) => {
      e.currentTarget.style.boxShadow = "none";
      e.currentTarget.style.transform = "translateY(0)";
    };

    cards.forEach(card => {
      card.addEventListener('mouseenter', handleMouseEnter);
      card.addEventListener('mouseleave', handleMouseLeave);
    });

    return () => {
      cards.forEach(card => {
        card.removeEventListener('mouseenter', handleMouseEnter);
        card.removeEventListener('mouseleave', handleMouseLeave);
      });
    };
  }, []);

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
      if (response.data.success) setBookings(response.data.bookings);
    } catch (err) {
      console.error("Error fetching bookings:", err);
      setError(err.response?.data?.message || "Failed to fetch bookings");
    } finally {
      setLoading(false);
    }
  };

  const handleBookingCreated = () => {
    fetchBookings();
  };

  const displayBookings = useMemo(
    () => bookings.filter((b) => calendarDayInRange(b.date, bookingDateFrom, bookingDateTo)),
    [bookings, bookingDateFrom, bookingDateTo]
  );
  useLiveRefresh(fetchBookings);


  if (loading)
    return (
      <CrmSkeleton name="tier4-schedule-page" loading layout="tier4-schedule-page">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );

  return (
    <div className={TIER1_PAGE_INNER} style={styles.container}>
      {/* Header */}
      <div style={styles.headerContainer}>
        <div className={TIER1_PAGE_HEADER} style={styles.headerContent}>
          <div>
            <h1 style={styles.title}>Booking Dashboard</h1>
            <p style={styles.subtitle}>Manage appointments and bookings</p>
          </div>
          <div className={TIER1_PAGE_ACTIONS} style={styles.headerActions}>
            <button
              onClick={() => setShowModal(true)}
              style={styles.newBookingButton}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "#E56B00";
                e.currentTarget.style.transform = "scale(1.02)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "#FF7A00";
                e.currentTarget.style.transform = "scale(1)";
              }}
            >
              <FiPlus size={14} />
              <span>New Booking</span>
            </button>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div style={styles.statsContainer}>
        <div className={TIER1_STATS_GRID} style={styles.statsGrid}>
          <Stat
            label="Total Bookings"
            value={bookings.length}
            icon={<FiTruck />}
          />
          <Stat
            label="Today's Bookings"
            value={
              bookings.filter(
                (b) => b.date === new Date().toISOString().split("T")[0]
              ).length
            }
            icon={<FiClock />}
          />
        </div>
      </div>

      {/* Main Grid */}
      <div className="content-grid" style={styles.mainGrid}>
        {/* All Bookings */}
        <div style={styles.card}>
          <div style={styles.cardHeader}>
            <div style={styles.cardIcon}>
              <FiTruck size={16} />
            </div>
            <h3 style={styles.cardTitle}>All Bookings</h3>
          </div>
          <div className={`schedule-table-container ${TIER1_TABLE_SCROLL} schedule-table-inner-container`} style={{ ...styles.tableContainer, borderBottom: '1px solid #E5E5E5' }}>
            <div style={{ ...CRM_FILTER_DATE_ROW, gap: 8, padding: "10px 12px", borderBottom: "1px solid #E5E5E5", background: "#FAFAFA", overflowX: "auto", maxWidth: "100%" }}>
              <FiCalendar size={16} color="#64748B" style={{ flexShrink: 0 }} />
              <span style={{ fontSize: 12, fontWeight: 600, color: "#64748B", whiteSpace: "nowrap", flexShrink: 0 }}>Appointment date</span>
              <input
                type="date"
                value={bookingDateFrom}
                onChange={(e) => setBookingDateFrom(e.target.value)}
                title="From"
                style={{ width: "auto", minWidth: 124, maxWidth: 152, flexShrink: 0, boxSizing: "border-box", padding: "6px 8px", borderRadius: 6, border: "1px solid #E5E5E5", fontSize: 12 }}
              />
              <input
                type="date"
                value={bookingDateTo}
                onChange={(e) => setBookingDateTo(e.target.value)}
                title="To"
                style={{ width: "auto", minWidth: 124, maxWidth: 152, flexShrink: 0, boxSizing: "border-box", padding: "6px 8px", borderRadius: 6, border: "1px solid #E5E5E5", fontSize: 12 }}
              />
            </div>
            <table style={styles.table}>
              <thead style={styles.tableHeader}>
                <tr>
                  <th style={styles.tableHeaderCell}>Customer</th>
                  <th style={styles.tableHeaderCell}>Service</th>
                  <th style={styles.tableHeaderCell}>Date</th>
                  <th style={styles.tableHeaderCell}>Time</th>
                  <th style={styles.tableHeaderCell}>Status</th>
                </tr>
              </thead>
              <tbody>
                {bookings.length === 0 ? (
                  <tr>
                    <td colSpan="5" style={styles.emptyState}>
                      No bookings found
                    </td>
                  </tr>
                ) : displayBookings.length === 0 ? (
                  <tr>
                    <td colSpan="5" style={styles.emptyState}>
                      No bookings in this date range
                    </td>
                  </tr>
                ) : (
                  displayBookings.map((b, i) => (
                    <tr
                      key={b.id}
                      style={{
                        ...styles.tableRow,
                        borderBottom: i < displayBookings.length - 1 ? "1px solid #F0F0F0" : "none",
                      }}
                    >
                      <td style={styles.tableCell}>
                        <div style={styles.customerInfo}>
                          <div style={styles.customerAvatar}>
                            <FiUser size={12} />
                          </div>
                          {b.customers?.name || "Unknown"}
                        </div>
                      </td>
                      <td style={styles.tableCell}>
                        {(b.service_names || []).join(", ")}
                      </td>
                      <td style={styles.tableCell}>{b.date}</td>
                      <td style={styles.tableCell}>{b.time_slot}</td>
                      <td style={styles.tableCell}>
                        <span style={styles.statusBadge}>
                          {b.status}
                        </span>
                      </td>
                    </tr>
                  )))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {showModal && (
        <BookingForm
          onClose={() => setShowModal(false)}
          onBookingCreated={handleBookingCreated}
        />
      )}
    </div>
  );
}

// Stat card
const Stat = ({ label, value, icon }) => (
  <div style={styles.statCard}>
    <div style={styles.statIcon}>
      {icon}
    </div>
    <div style={styles.statContent}>
      <div style={styles.statValue}>{value}</div>
      <div style={styles.statLabel}>{label}</div>
    </div>
  </div>
);

const styles = {
  container: {
    background: "#FFFFFF",
    minHeight: "100vh",
    padding: "12px",
  },
  headerContainer: {
    background: "#FFFFFF",
    border: "1px solid #E5E5E5",
    borderRadius: "10px",
    padding: "14px 16px",
    marginBottom: "14px",
  },
  headerContent: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "12px",
  },
  headerActions: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
  },
  title: {
    color: "#1A1A1A",
    fontSize: 18,
    fontWeight: 700,
    margin: "0 0 2px 0",
    lineHeight: 1.2,
  },
  subtitle: {
    color: "#4B4B4B",
    fontSize: 11,
    fontWeight: 500,
    margin: 0,
    lineHeight: 1.3,
  },
  newBookingButton: {
    background: "#FF7A00",
    color: "#FFFFFF",
    border: "none",
    borderRadius: "8px",
    padding: "8px 14px",
    fontWeight: "600",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    gap: "6px",
    transition: "all 0.2s ease",
    fontSize: "13px",
  },
  statsContainer: {
    background: "#FFFFFF",
    border: "1px solid #E5E5E5",
    borderRadius: "10px",
    padding: "14px",
    marginBottom: "14px",
  },
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
    gap: "12px",
  },
  statCard: {
    background: "#FFFFFF",
    border: "1px solid #E5E5E5",
    borderRadius: "12px",
    padding: "14px",
    display: "flex",
    alignItems: "center",
    gap: "12px",
    transition: "all 0.2s ease",
    cursor: "pointer",
    minHeight: "72px",
  },
  statIcon: {
    width: "40px",
    height: "40px",
    borderRadius: "10px",
    background: "#FFF3E6",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#FF7A00",
    flexShrink: 0,
  },
  statContent: {
    flex: 1,
  },
  statValue: {
    fontSize: "20px",
    fontWeight: "700",
    color: "#1A1A1A",
    lineHeight: "1.2",
    marginBottom: "2px",
  },
  statLabel: {
    fontSize: "12px",
    color: "#4B4B4B",
    lineHeight: "1.3",
  },
  mainGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
    gap: "14px",
  },
  card: {
    background: "#FFFFFF",
    border: "1px solid #E5E5E5",
    borderRadius: "10px",
    padding: "14px",
    transition: "all 0.2s ease",
  },
  cardHeader: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    marginBottom: "12px",
    paddingBottom: "8px",
    borderBottom: "1px solid #F0F0F0",
  },
  cardIcon: {
    width: "32px",
    height: "32px",
    borderRadius: "8px",
    background: "#FFF3E6",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#FF7A00",
  },
  cardTitle: {
    margin: 0,
    fontWeight: "600",
    color: "#1A1A1A",
    fontSize: "16px",
  },
  tableContainer: {
    maxHeight: "350px",
    overflowY: "scroll",
    msOverflowStyle: "auto",
    scrollbarWidth: "thin",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: "13px",
  },
  tableHeader: {
    background: "#F9F9F9",
  },
  tableHeaderCell: {
    padding: "10px 8px",
    textAlign: "left",
    color: "#4B4B4B",
    fontWeight: "600",
    fontSize: "12px",
    borderBottom: "1px solid #E5E5E5",
  },
  tableRow: {
    transition: "background-color 0.2s ease",
  },
  tableCell: {
    padding: "10px 8px",
    fontSize: "13px",
    color: "#2E2E2E",
    verticalAlign: "middle",
  },
  customerInfo: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
  },
  customerAvatar: {
    background: "#F9F9F9",
    borderRadius: "6px",
    padding: "4px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#2E2E2E",
    width: "24px",
    height: "24px",
  },
  statusBadge: {
    background: "#D5F5DD",
    color: "#1F8A46",
    padding: "4px 10px",
    borderRadius: "40px",
    fontSize: "11px",
    fontWeight: "600",
    textTransform: "lowercase",
    display: "inline-block",
  },
  emptyState: {
    textAlign: "center",
    padding: "40px 16px",
    color: "#9B9B9B",
    fontSize: "13px",
  },
  loadingContainer: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: "12px",
    height: "200px",
  },
  spinner: {
    width: "32px",
    height: "32px",
    border: "3px solid #E5E5E5",
    borderTop: "3px solid #FF7A00",
    borderRadius: "50%",
    animation: "spin 1s linear infinite",
  },
  loadingText: {
    fontSize: "14px",
    color: "#4B4B4B",
  },
};

// Add global styles for invisible scrollbar and animations
const style = document.createElement("style");
style.textContent = `
  .schedule-table-inner-container::-webkit-scrollbar { 
    width: 10px !important;
    display: block !important;
  }
  .schedule-table-inner-container::-webkit-scrollbar-track { 
    background: #F1F1F1 !important; 
    border-radius: 5px;
  }
  .schedule-table-inner-container::-webkit-scrollbar-thumb { 
    background: #FF7A00 !important; 
    border-radius: 5px;
    border: 2px solid #F1F1F1;
  }
  .schedule-table-inner-container::-webkit-scrollbar-thumb:hover { 
    background: #E56B00 !important; 
  }
  @keyframes spin { 
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
  }
  
  /* Responsive styles */
  @media (max-width: 768px) {
    .header-content {
      flex-direction: column;
      align-items: flex-start;
    }
    
    .header-actions {
      width: 100%;
      justify-content: flex-end;
    }
    
    .stats-grid {
      grid-template-columns: 1fr;
    }
    
    .main-grid {
      grid-template-columns: 1fr;
    }
  }
  
  @media (max-width: 480px) {
    .new-booking-button span {
      display: none;
    }
    
    .new-booking-button {
      padding: 8px;
    }
  }
`;
document.head.appendChild(style);