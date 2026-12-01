import React, { useState, useEffect, useMemo } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import {
  FiTrendingUp,
  FiUsers,
  FiClock,
  FiTarget,
  FiBarChart2,
  FiMapPin,
  FiCalendar
} from "react-icons/fi";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { TIER1_TABLE_SCROLL, TIER1_STATS_GRID } from "../../utils/tier1Responsive";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const EMPTY_UPSELL = {
  upsell_total_lines: 0,
  upsell_total_revenue: 0,
  upsell_by_staff: [],
};

function normalizeUpsellMetrics(raw) {
  if (!raw || typeof raw !== "object") return { ...EMPTY_UPSELL };
  return {
    upsell_total_lines: Number(raw.upsell_total_lines) || 0,
    upsell_total_revenue: Number(raw.upsell_total_revenue) || 0,
    upsell_by_staff: Array.isArray(raw.upsell_by_staff) ? raw.upsell_by_staff : [],
  };
}

const theme = {
  primary: "#FF7A00",
  secondary: "#2E2E2E",
  background: "#FFFFFF",
  border: "#E5E5E5",
  textPrimary: "#1A1A1A",
  textSecondary: "#4B4B4B",
  error: "#FF5757",
  cards: "#F9F9F9",
  success: "#10B981",
  warning: "#f59e0b",
};

function periodToDateRange(period) {
  const end = new Date();
  const start = new Date();
  if (period === 'week') start.setDate(end.getDate() - 7);
  else if (period === 'month') start.setMonth(end.getMonth() - 1);
  else if (period === 'quarter') start.setMonth(end.getMonth() - 3);
  else if (period === 'year') start.setFullYear(end.getFullYear() - 1);
  return { start: start.toISOString(), end: end.toISOString() };
}

export default function Tier3Performance() {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const [staffPerformance, setStaffPerformance] = useState([]);
  const [upsellMetrics, setUpsellMetrics] = useState(EMPTY_UPSELL);
  const [loading, setLoading] = useState(true);
  const [selectedPeriod, setSelectedPeriod] = useState('week');
  const [userLocation, setUserLocation] = useState(null);

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem('userData') || '{}');
    setUserLocation(user.location_name || 'Location Not Set');
    fetchPerformanceData();
  }, [selectedPeriod]);

  const fetchPerformanceData = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const { start, end } = periodToDateRange(selectedPeriod);

      const performanceResponse = await axios.get(
        `${API_URL}/tier3/performance`,
        {
          params: { start_date: start, end_date: end },
          headers: { Authorization: `Bearer ${token}` }
        }
      );

      if (performanceResponse.data.success) {
        const rows = performanceResponse.data.performance;
        setUpsellMetrics(normalizeUpsellMetrics(performanceResponse.data.upsell_metrics));
        setStaffPerformance(Array.isArray(rows) ? rows : []);
      }
    } catch (err) {
      console.error('Error fetching performance data:', err);
      setUpsellMetrics(EMPTY_UPSELL);
    } finally {
      setLoading(false);
    }
  };

  const overview = useMemo(() => {
    if (!staffPerformance?.length) return null;
    const n = staffPerformance.length;
    const avgPerf =
      staffPerformance.reduce((a, s) => a + (Number(s.performance_score) || 0), 0) / n;
    return {
      revenue_growth: 0,
      goal_achievement: Math.min(100, Math.round(avgPerf)),
      avg_job_time: 0,
      staff_efficiency: Math.round(avgPerf),
    };
  }, [staffPerformance]);

  const getPerformanceColor = (value, type) => {
    if (type === 'percentage') {
      if (value >= 90) return theme.success;
      if (value >= 70) return theme.warning;
      return theme.error;
    }
    return theme.primary;
  };

  useLiveRefresh(fetchPerformanceData);

  return (
    <CrmSkeleton name="tier3-performance" loading={loading} layout="tier3-performance">
    <div style={{ 
      background: theme.background,
      minHeight: "100vh",
      fontFamily: "'Inter', sans-serif",
      padding: "12px"
    }}>
      {/* Header */}
      <div style={{
        background: theme.background,
        borderRadius: 8,
        padding: "12px 16px",
        marginBottom: 12,
        border: `1px solid ${theme.border}`,
      }}>
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "8px"
        }}>
          <div>
            <h1 className="crm-page-header__title">
              Store Performance
            </h1>
            <div style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "4px 10px",
              background: "#FFF5EB",
              color: theme.primary,
              borderRadius: "16px",
              fontSize: "11px",
              fontWeight: 600,
              marginTop: "2px",
              border: `1px solid ${theme.primary}`,
            }}>
              <FiMapPin size={12} />
              <span>{userLocation}</span>
            </div>
          </div>

          <div style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "6px 12px",
            background: theme.cards,
            borderRadius: 6,
            border: `1px solid ${theme.border}`,
          }}>
            <FiCalendar size={14} color={theme.textSecondary} />
            <select
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              style={{
                border: "none",
                background: "transparent",
                fontSize: 12,
                fontWeight: 500,
                color: theme.textPrimary,
                cursor: "pointer",
                outline: "none",
              }}
            >
              <option value="week">This Week</option>
              <option value="month">This Month</option>
              <option value="quarter">This Quarter</option>
              <option value="year">This Year</option>
            </select>
          </div>
        </div>
      </div>

      {/* Performance Overview Cards */}
      {overview && (
        <div className={`stats-grid ${TIER1_STATS_GRID}`} style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: 12,
          marginBottom: 12,
        }}>
          <div style={{
            background: theme.background,
            borderRadius: 8,
            padding: 16,
            border: `1px solid ${theme.border}`,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <div style={{
                width: 36,
                height: 36,
                background: "#FFF5EB",
                borderRadius: 6,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}>
                <FiTrendingUp size={16} color={theme.primary} />
              </div>
              <span style={{ fontSize: 12, fontWeight: 600, color: theme.textSecondary }}>Revenue Growth</span>
            </div>
            <div style={{ fontSize: 24, fontWeight: 800, color: getPerformanceColor(overview.revenue_growth, 'percentage') }}>
              {overview.revenue_growth || 0}%
            </div>
            <p style={{ margin: "4px 0 0 0", fontSize: 11, color: theme.textSecondary }}>vs previous period</p>
          </div>

          <div style={{
            background: theme.background,
            borderRadius: 8,
            padding: 16,
            border: `1px solid ${theme.border}`,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <div style={{
                width: 36,
                height: 36,
                background: "#FFF5EB",
                borderRadius: 6,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}>
                <FiTarget size={16} color={theme.primary} />
              </div>
              <span style={{ fontSize: 12, fontWeight: 600, color: theme.textSecondary }}>Goal Achievement</span>
            </div>
            <div style={{ fontSize: 24, fontWeight: 800, color: getPerformanceColor(overview.goal_achievement, 'percentage') }}>
              {overview.goal_achievement || 0}%
            </div>
            <p style={{ margin: "4px 0 0 0", fontSize: 11, color: theme.textSecondary }}>targets met</p>
          </div>

          <div style={{
            background: theme.background,
            borderRadius: 8,
            padding: 16,
            border: `1px solid ${theme.border}`,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <div style={{
                width: 36,
                height: 36,
                background: "#FFF5EB",
                borderRadius: 6,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}>
                <FiClock size={16} color={theme.primary} />
              </div>
              <span style={{ fontSize: 12, fontWeight: 600, color: theme.textSecondary }}>Avg. Job Time</span>
            </div>
            <div style={{ fontSize: 24, fontWeight: 800, color: theme.textPrimary }}>
              {overview.avg_job_time || 0}h
            </div>
            <p style={{ margin: "4px 0 0 0", fontSize: 11, color: theme.textSecondary }}>per job</p>
          </div>

          <div style={{
            background: theme.background,
            borderRadius: 8,
            padding: 16,
            border: `1px solid ${theme.border}`,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <div style={{
                width: 36,
                height: 36,
                background: "#FFF5EB",
                borderRadius: 6,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}>
                <FiUsers size={16} color={theme.primary} />
              </div>
              <span style={{ fontSize: 12, fontWeight: 600, color: theme.textSecondary }}>Staff Efficiency</span>
            </div>
            <div style={{ fontSize: 24, fontWeight: 800, color: getPerformanceColor(overview.staff_efficiency, 'percentage') }}>
              {overview.staff_efficiency || 0}%
            </div>
            <p style={{ margin: "4px 0 0 0", fontSize: 11, color: theme.textSecondary }}>productivity</p>
          </div>
        </div>
      )}

      {/* Upsell — always shown for this store (period matches selector above) */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
        gap: 12,
        marginBottom: 12,
      }} className={`stats-grid ${TIER1_STATS_GRID}`}>
        <div style={{
          background: theme.background,
          borderRadius: 8,
          padding: 16,
          border: `1px solid ${theme.border}`,
          borderLeft: `4px solid ${theme.success}`,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
            <div style={{
              width: 36,
              height: 36,
              background: "#ecfdf5",
              borderRadius: 6,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}>
              <FiBarChart2 size={16} color={theme.success} />
            </div>
            <span style={{ fontSize: 12, fontWeight: 600, color: theme.textSecondary }}>Upsell (job billing)</span>
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: theme.textPrimary }}>
            {formatMoney(upsellMetrics.upsell_total_revenue)}
          </div>
          <p style={{ margin: "4px 0 0 0", fontSize: 11, color: theme.textSecondary }}>
            {upsellMetrics.upsell_total_lines} upsell line items · this store
          </p>
        </div>
      </div>

      <div style={{
        background: theme.background,
        borderRadius: 8,
        border: `1px solid ${theme.border}`,
        borderLeft: `4px solid ${theme.success}`,
        marginBottom: 12,
        overflow: "hidden",
      }}>
        <div style={{ padding: 16, borderBottom: `1px solid ${theme.border}` }}>
          <h2 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: theme.textPrimary }}>Upsell performance</h2>
          <p style={{ margin: "6px 0 0 0", fontSize: 12, color: theme.textSecondary, lineHeight: 1.5 }}>
            Totals for the selected period. Breakdown by the user who saved job billing with upsell lines.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
            <div style={{
              background: "#f0fdf4",
              border: "1px solid #bbf7d0",
              borderRadius: 8,
              padding: "10px 14px",
              minWidth: 160,
            }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: "#166534", textTransform: "uppercase" }}>Total revenue</div>
              <div style={{ fontSize: 17, fontWeight: 800, color: "#14532d" }}>
                {formatMoney(upsellMetrics.upsell_total_revenue)}
              </div>
            </div>
            <div style={{
              background: "#f0fdf4",
              border: "1px solid #bbf7d0",
              borderRadius: 8,
              padding: "10px 14px",
              minWidth: 160,
            }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: "#166534", textTransform: "uppercase" }}>Line items</div>
              <div style={{ fontSize: 17, fontWeight: 800, color: "#14532d" }}>{upsellMetrics.upsell_total_lines}</div>
            </div>
          </div>
        </div>
        <div className={TIER1_TABLE_SCROLL} style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: "#ecfdf5" }}>
                <th style={{ padding: 12, textAlign: "left", fontSize: 11, fontWeight: 600, color: "#047857", textTransform: "uppercase" }}>Billing user</th>
                <th style={{ padding: 12, textAlign: "left", fontSize: 11, fontWeight: 600, color: "#047857", textTransform: "uppercase" }}>Upsell lines</th>
                <th style={{ padding: 12, textAlign: "left", fontSize: 11, fontWeight: 600, color: "#047857", textTransform: "uppercase" }}>Revenue</th>
              </tr>
            </thead>
            <tbody>
              {upsellMetrics.upsell_by_staff.length === 0 ? (
                <tr>
                  <td colSpan={3} style={{ padding: 20, textAlign: "center", fontSize: 13, color: theme.textSecondary }}>
                    No upsell billing in this period yet. Mark services or additional expenses as upsell when completing job billing.
                  </td>
                </tr>
              ) : (
                upsellMetrics.upsell_by_staff.map((row) => (
                  <tr key={String(row.user_id)} style={{ borderBottom: `1px solid ${theme.border}` }}>
                    <td style={{ padding: 12, fontSize: 13 }}>{row.name || "—"}</td>
                    <td style={{ padding: 12, fontSize: 13 }}>{row.upsell_count ?? 0}</td>
                    <td style={{ padding: 12, fontSize: 13 }}>{formatMoney(row.upsell_revenue || 0)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Staff Performance Table */}
      <div style={{
        background: theme.background,
        borderRadius: 8,
        border: `1px solid ${theme.border}`,
        marginBottom: 12,
        overflow: "hidden",
      }}>
        <div style={{
          padding: 16,
          borderBottom: `1px solid ${theme.border}`,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <FiUsers size={18} color={theme.primary} />
            <h2 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: theme.textPrimary }}>
              Staff Performance
            </h2>
          </div>
          <p style={{ margin: 0, fontSize: 12, color: theme.textSecondary }}>
            Individual performance metrics for your store team
          </p>
        </div>

        {staffPerformance.length === 0 ? (
          <div style={{ padding: 40, textAlign: "center", color: theme.textSecondary }}>
            <FiUsers size={48} style={{ marginBottom: 16, opacity: 0.5 }} />
            <h3 style={{ margin: "0 0 8px 0", fontSize: 16, color: theme.textPrimary }}>No performance data</h3>
            <p style={{ margin: 0, fontSize: 12 }}>Staff performance metrics will appear here once data is available</p>
          </div>
        ) : (
          <div className={TIER1_TABLE_SCROLL} style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: theme.cards }}>
                  <th style={{ padding: 12, textAlign: "left", fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: "uppercase" }}>Staff Member</th>
                  <th style={{ padding: 12, textAlign: "left", fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: "uppercase" }}>Role</th>
                  <th style={{ padding: 12, textAlign: "left", fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: "uppercase" }}>Jobs</th>
                  <th style={{ padding: 12, textAlign: "left", fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: "uppercase" }}>Efficiency</th>
                  <th style={{ padding: 12, textAlign: "left", fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: "uppercase" }}>Rating</th>
                  <th style={{ padding: 12, textAlign: "left", fontSize: 11, fontWeight: 600, color: theme.textSecondary, textTransform: "uppercase" }}>Attendance</th>
                </tr>
              </thead>
              <tbody>
                {staffPerformance.map((staff) => {
                  const eff = Math.min(100, Number(staff.performance_score) || 0);
                  const nameStr = staff.name || "";
                  const initials = nameStr
                    .split(/\s+/)
                    .map((p) => p[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase() || "—";
                  const rating5 = Math.min(5, Math.max(0, eff / 20));
                  return (
                  <tr key={staff.staff_id || staff.id} style={{ borderBottom: `1px solid ${theme.border}` }}>
                    <td style={{ padding: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <div style={{
                          width: 32,
                          height: 32,
                          borderRadius: "50%",
                          background: theme.primary,
                          color: "white",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontWeight: 600,
                          fontSize: 12,
                        }}>
                          {initials}
                        </div>
                        <span style={{ fontWeight: 600, fontSize: 13, color: theme.textPrimary }}>
                          {nameStr}
                        </span>
                      </div>
                    </td>
                    <td style={{ padding: 12 }}>
                      <span style={{
                        padding: "4px 8px",
                        background: "#FFF5EB",
                        color: theme.primary,
                        borderRadius: 4,
                        fontSize: 11,
                        fontWeight: 600,
                      }}>
                        {staff.role}
                      </span>
                    </td>
                    <td style={{ padding: 12, fontSize: 13, fontWeight: 600, color: theme.textPrimary }}>
                      {staff.jobs_completed || 0}
                    </td>
                    <td style={{ padding: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div style={{
                          width: 60,
                          height: 6,
                          background: theme.cards,
                          borderRadius: 3,
                          overflow: "hidden",
                        }}>
                          <div style={{
                            width: `${eff}%`,
                            height: "100%",
                            background: getPerformanceColor(eff, 'percentage'),
                            borderRadius: 3,
                          }} />
                        </div>
                        <span style={{ fontSize: 12, fontWeight: 600, color: getPerformanceColor(eff, 'percentage') }}>
                          {eff}%
                        </span>
                      </div>
                    </td>
                    <td style={{ padding: 12 }}>
                      <span style={{ color: "#f59e0b", fontSize: 12 }}>
                        {'★'.repeat(Math.floor(rating5))}
                        {'☆'.repeat(5 - Math.floor(rating5))}
                      </span>
                      <span style={{ marginLeft: 6, fontSize: 12, color: theme.textSecondary }}>
                        {rating5.toFixed(1)}
                      </span>
                    </td>
                    <td style={{ padding: 12 }}>
                      <span style={{
                        padding: "4px 8px",
                        background: getPerformanceColor(Number(staff.attendance_rate) || 0, 'percentage') === theme.success ? '#d1fae5' :
                                   getPerformanceColor(Number(staff.attendance_rate) || 0, 'percentage') === theme.warning ? '#fef3c7' : '#fee',
                        color: getPerformanceColor(Number(staff.attendance_rate) || 0, 'percentage'),
                        borderRadius: 4,
                        fontSize: 11,
                        fontWeight: 600,
                      }}>
                        {staff.attendance_rate || 0}%
                      </span>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Charts Section */}
      <div style={{
        background: theme.background,
        borderRadius: 8,
        border: `1px solid ${theme.border}`,
        padding: 16,
      }}>
        <div style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <FiBarChart2 size={18} color={theme.primary} />
            <h2 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: theme.textPrimary }}>
              Performance Trends
            </h2>
          </div>
          <p style={{ margin: 0, fontSize: 12, color: theme.textSecondary }}>
            Visual representation of your store's performance over time
          </p>
        </div>

        <div className={`stats-grid ${TIER1_STATS_GRID}`} style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: 12,
        }}>
          {[
            { title: "Revenue Trend", icon: <FiBarChart2 size={32} /> },
            { title: "Job Completion Rate", icon: <FiTarget size={32} /> },
            { title: "Staff Productivity", icon: <FiUsers size={32} /> },
            { title: "Customer Satisfaction", icon: <FiTrendingUp size={32} /> },
          ].map((chart, index) => (
            <div key={index} style={{
              background: theme.cards,
              borderRadius: 6,
              padding: 20,
              textAlign: "center",
              border: `1px solid ${theme.border}`,
            }}>
              <h3 style={{ margin: "0 0 12px 0", fontSize: 13, fontWeight: 600, color: theme.textPrimary }}>
                {chart.title}
              </h3>
              <div style={{ color: theme.textSecondary, opacity: 0.5 }}>
                {chart.icon}
              </div>
              <p style={{ margin: "12px 0 0 0", fontSize: 11, color: theme.textSecondary }}>
                Chart will be displayed here
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
    </CrmSkeleton>
  );
}
