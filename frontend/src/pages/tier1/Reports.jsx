import React, { useState, useEffect } from 'react';
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from 'axios';
import { getApiUrl } from '../../utils/apiPrefix';
import { FiBriefcase, FiDollarSign, FiAlertCircle, FiStar, FiTrendingUp, FiAward } from "react-icons/fi";
import { AlertCircle, RefreshCw, Download } from 'lucide-react';
import ReportsAnalyticsGrid from '../../components/reports/ReportsAnalyticsGrid';
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { TIER1_TABLE_SCROLL, TIER1_STATS_GRID } from "../../utils/tier1Responsive";

// Match Dashboard theme
const COLORS = {
  background: "#FFFFFF",
  title: "#1A1A1A",
  body: "#4B4B4B",
  cards: "#F9F9F9",
  border: "#E5E5E5",
  primaryButton: "#FF7A00",
  primaryButtonText: "#FFFFFF",
  secondaryButton: "#FFFFFF",
  secondaryBorder: "#FF7A00",
  hover: "#E56B00",
  disabled: "#E0E0E0",
  tableHeader: "#2E2E2E",
  tableHeaderText: "#FFFFFF",
  tableRowHover: "#F5F5F5",
  graph1: "#FF7A00",
  graph2: "#8A8A8A",
  graph3: "#10B981",
  graph4: "#FFA94D",
  icon: "#2E2E2E",
  success: "#10B981",
  warning: "#F59E0B",
  danger: "#EF4444",
  info: "#3B82F6"
};

const cardBase = {
  background: COLORS.cards,
  borderRadius: "6px",
  border: `1px solid ${COLORS.border}`,
  boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
  padding: "0.6rem",
  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
};

const Tier1Reports = () => {
  const { formatMoney } = useCompanyLocale();
  const [storePulse, setStorePulse] = useState(null);
  const [performanceInsights, setPerformanceInsights] = useState(null);
  const [operationalHealth, setOperationalHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [timeRange, setTimeRange] = useState(30);
  const [locationId, setLocationId] = useState("all");
  const [locations, setLocations] = useState([]);

  useEffect(() => {
    const loadLocations = async () => {
      try {
        const token = localStorage.getItem("accessToken");
        const { data } = await axios.get(getApiUrl("locations"), {
          headers: { Authorization: `Bearer ${token}` },
          params: { reports_location_filter: 1 },
        });
        if (data?.success && Array.isArray(data.locations)) {
          setLocations(data.locations);
        }
      } catch (e) {
        console.warn("Could not load locations for reports", e);
      }
    };
    loadLocations();
  }, []);

  useEffect(() => {
    fetchReportsData();
  }, [timeRange, locationId]);

  const handleExport = () => {
    try {
      const reportData = [];

      // Add Store Pulse data
      if (storePulse) {
        reportData.push(["Store Pulse Metrics"]);
        reportData.push(["Metric", "Current Value"]);
        reportData.push(["New jobs today", storePulse.totalJobsToday ?? 0]);
        reportData.push(["Completed today", storePulse.jobsCompletedToday ?? 0]);
        reportData.push(["Revenue today", formatMoney(storePulse.revenueToday || 0)]);
        reportData.push(["On-time rate", `${storePulse.onTimeRate ?? 0}%`]);
        reportData.push(["Store rating", storePulse.storeRating ?? "N/A"]);
        reportData.push(["Delayed jobs (active)", storePulse.delayedJobsCount ?? 0]);
        reportData.push([]);
      }

      // Add Performance Trends
      if (performanceInsights?.dailyTrends) {
        reportData.push(["Daily Performance Trends"]);
        reportData.push(["Date", "Revenue", "Jobs"]);
        performanceInsights.dailyTrends.forEach(trend => {
          reportData.push([trend.date, trend.revenue, trend.jobs]);
        });
        reportData.push([]);
      }

      if (reportData.length === 0) {
        alert("No data available to export");
        return;
      }

      // Convert to CSV
      const csvContent = "data:text/csv;charset=utf-8,"
        + reportData.map(e => e.join(",")).join("\n");

      const encodedUri = encodeURI(csvContent);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", `Tier1_Report_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error("Export error:", err);
      alert("Failed to export report data");
    }
  };

  const fetchReportsData = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      setError(null);
      const token = localStorage.getItem('accessToken');
      const headers = { Authorization: `Bearer ${token}` };

      const locParam =
        locationId && locationId !== "all" ? { location_id: locationId } : { location_id: "all" };

      const [pulseRes, insightsRes, healthRes] = await Promise.all([
        axios.get(getApiUrl("reports/analytics/store-pulse"), { headers, params: { ...locParam } }),
        axios.get(getApiUrl("reports/analytics/performance-insights"), {
          headers,
          params: { days: timeRange, ...locParam },
        }),
        axios.get(getApiUrl("reports/analytics/operational-health"), {
          headers,
          params: { days: timeRange, ...locParam },
        }),
      ]);

      if (pulseRes.data.success) setStorePulse(pulseRes.data.analytics);
      if (insightsRes.data.success) setPerformanceInsights(insightsRes.data.insights);
      if (healthRes.data.success) setOperationalHealth(healthRes.data.health);

      setLoading(false);
    } catch (err) {
      console.error('Error fetching reports:', err);
      if (err.response?.status === 401) {
        setError('Session expired. Please refresh the page and login again.');
      } else {
        setError(err.response?.data?.message || 'Failed to fetch reports data');
      }
      setLoading(false);
    }
  };

  useLiveRefresh(fetchReportsData);

  if (error) {
    return (
      <div style={{
        height: "90vh",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        flexDirection: "column",
        background: COLORS.background
      }}>
        <AlertCircle size={48} color={COLORS.danger} />
        <p style={{ margin: ".6rem 0", color: COLORS.body }}>{error}</p>
        <button
          onClick={fetchReportsData}
          style={{
            background: COLORS.primaryButton,
            color: COLORS.primaryButtonText,
            border: "none",
            padding: ".65rem 1.2rem",
            borderRadius: "6px",
            fontWeight: "600",
            cursor: "pointer",
            transition: "all 0.2s ease",
          }}
        >
          Retry
        </button>
      </div>
    );
  }


  return (
    <CrmSkeleton name="tier1-reports" loading={loading} layout="tier1-reports">
    <div style={{
      padding: "0.5rem clamp(1.25rem, 5vw, 3rem) 1.5rem",
      fontFamily: "Inter, system-ui, sans-serif",
      background: COLORS.background,
      minHeight: "calc(100vh - 64px)",
      display: "flex",
      flexDirection: "column",
      gap: "0.5rem",
      maxWidth: "1600px",
      margin: "0 auto",
      width: "100%",
      boxSizing: "border-box",
    }}>
      {/* Header */}
      {/* Header - Card Style (Slimmer) */}
      <div
        className="page-header-row"
        style={{
        background: "#FFFFFF",
        padding: "0.8rem 1.2rem",
        borderRadius: "12px",
        border: `1px solid ${COLORS.border}`,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "0.75rem",
        marginBottom: "1rem",
        boxShadow: "0 1px 2px rgba(0,0,0,0.03)"
      }}>
        {/* Left Side: Title & Subtext */}
        <div>
          <h1 className="crm-page-header__title">
            Reports & Analytics
          </h1>
          <p className="crm-page-header__subtitle">
            Real-time insights into store performance & operations
          </p>
        </div>

        {/* Right Side: Actions */}
        <div className="tier1-page-header-actions" style={{ display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap" }}>
          {/* Time Range Select */}
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(Number(e.target.value))}
            style={{
              padding: "0.5rem 0.9rem",
              borderRadius: "8px",
              border: `1px solid ${COLORS.border}`,
              background: "#FFFFFF",
              color: COLORS.title,
              fontSize: "0.8rem",
              fontWeight: "500",
              cursor: "pointer",
              outline: "none",
              minWidth: "130px"
            }}
          >
            <option value={7}>Last 7 Days</option>
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
          </select>

          <select
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            style={{
              padding: "0.5rem 0.9rem",
              borderRadius: "8px",
              border: `1px solid ${COLORS.border}`,
              background: "#FFFFFF",
              color: COLORS.title,
              fontSize: "0.8rem",
              fontWeight: "500",
              cursor: "pointer",
              outline: "none",
              minWidth: "150px",
              maxWidth: "220px",
            }}
            title="Filter metrics by location"
          >
            <option value="all">All locations</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name || loc.franchise_name || "Location"}
              </option>
            ))}
          </select>

          {/* Refresh Button */}
          <button
            onClick={fetchReportsData}
            style={{
              background: "#FFFFFF",
              border: `1px solid ${COLORS.border}`,
              padding: "0.5rem 0.9rem",
              borderRadius: "8px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              fontSize: "0.8rem",
              fontWeight: "600",
              color: COLORS.title,
              transition: "all 0.2s"
            }}
          >
            <RefreshCw size={14} />
            Refresh
          </button>

          {/* Export Button */}
          <button
            onClick={handleExport}
            style={{
              background: "#FF7A00",
              border: "none",
              padding: "0.5rem 1rem",
              borderRadius: "8px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              fontSize: "0.8rem",
              fontWeight: "600",
              color: "#FFFFFF",
              boxShadow: "0 2px 4px rgba(255, 122, 0, 0.2)",
              transition: "all 0.2s"
            }}
          >
            <Download size={14} />
            Export
          </button>
        </div>
      </div>

      {/* Store Pulse */}
      {/* Stats Grid - Store Pulse */}
      <h2 style={{ fontSize: "1.1rem", fontWeight: "700", marginBottom: "0.8rem", color: COLORS.title }}>
        Store Pulse
      </h2>

      <div className={`stats-grid ${TIER1_STATS_GRID}`} style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
        gap: "0.75rem",
        marginBottom: "1.5rem"
      }}>
        {(() => {
          const sp = storePulse || {};
          const fmtDelta = (n) => {
            const v = typeof n === "number" ? n : parseFloat(n);
            if (Number.isNaN(v)) return "—";
            const arrow = v >= 0 ? "↑" : "↓";
            return `${arrow} ${Math.abs(v).toFixed(1)}%`;
          };
          return [
            { label: "New jobs today", value: String(sp.totalJobsToday ?? 0), icon: FiBriefcase, color: "#D97706", trend: fmtDelta(sp.jobsDelta), trendUp: (sp.jobsDelta ?? 0) >= 0, sub: "vs yesterday" },
            { label: "Completed today", value: String(sp.jobsCompletedToday ?? 0), icon: FiAward, color: "#22C55E", trend: fmtDelta(sp.completedDelta), trendUp: (sp.completedDelta ?? 0) >= 0, sub: "vs yesterday" },
            { label: "Revenue today", value: formatMoney(sp.revenueToday ?? 0), icon: FiDollarSign, color: "#3B82F6", trend: fmtDelta(sp.revenueDelta), trendUp: (sp.revenueDelta ?? 0) >= 0, sub: "vs yesterday" },
            { label: "Delayed (active)", value: String(sp.delayedJobsCount ?? 0), icon: FiAlertCircle, color: "#EF4444", sub: `${sp.totalDelayMinutes ?? 0} min est.`, isTextRed: (sp.delayedJobsCount ?? 0) > 0, noDelta: true },
            { label: "On-time rate", value: `${sp.onTimeRate ?? 0}%`, icon: FiTrendingUp, color: "#F97316", sub: "last 7 days", hideTrend: true },
            { label: "Store rating", value: sp.storeRating === "N/A" || sp.storeRating == null ? "N/A" : String(sp.storeRating), icon: FiStar, color: "#A855F7", sub: "last 50 reviews", hideTrend: true },
          ];
        })().map((stat, index) => (
          <div key={index} style={{
            background: "#FFFFFF",
            padding: "0.6rem",
            borderRadius: "10px",
            border: `1px solid ${COLORS.border}`,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            minHeight: "90px",
            boxShadow: "0 1px 2px rgba(0,0,0,0.02)"
          }}>
            <div style={{ display: "flex", gap: "0.6rem", alignItems: "flex-start" }}>
              <div style={{
                background: stat.color,
                padding: "0.4rem",
                borderRadius: "6px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#FFFFFF",
                minWidth: "32px",
                height: "32px"
              }}>
                <stat.icon size={16} />
              </div>
              <div>
                <div style={{ fontSize: "1.1rem", fontWeight: "700", color: stat.isTextRed ? "#EF4444" : COLORS.title, lineHeight: "1.1" }}>
                  {stat.value}
                </div>
                <div style={{ fontSize: "0.7rem", color: COLORS.body, fontWeight: "500", marginTop: "0.1rem" }}>
                  {stat.label}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "0.3rem", marginTop: "0.4rem", fontSize: "0.65rem", flexWrap: "wrap" }}>
              {stat.hideTrend ? (
                <span style={{ color: COLORS.body }}>{stat.sub}</span>
              ) : stat.noDelta ? (
                <span style={{ color: stat.isTextRed ? "#EF4444" : COLORS.body }}>{stat.sub}</span>
              ) : (
                <>
                  <span style={{ color: stat.trendUp ? "#16A34A" : "#DC2626", fontWeight: "600" }}>{stat.trend}</span>
                  <span style={{ color: "#9CA3AF" }}>{stat.sub}</span>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <h2 style={{ fontSize: "1rem", fontWeight: "700", margin: "1.25rem 0 0.5rem", color: COLORS.title }}>
        Performance & operations
      </h2>
      <ReportsAnalyticsGrid
        performanceInsights={performanceInsights}
        operationalHealth={operationalHealth}
        timeRange={timeRange}
      />

      {/* Re-Image Jobs Tracker */}
      {operationalHealth?.reimageTracker?.length > 0 && (
        <div style={{ ...cardBase, display: "flex", flexDirection: "column", marginTop: "0.4rem" }}>
          <h3 style={{ fontSize: "0.8rem", fontWeight: "700", color: COLORS.title, margin: "0 0 0.5rem 0" }}>
            Re-Image Jobs Tracker
          </h3>
          <div className={TIER1_TABLE_SCROLL} style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.75rem" }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${COLORS.border}` }}>
                  <th style={{ textAlign: "left", padding: "0.5rem", color: COLORS.body, fontWeight: "600" }}>JOB CODE</th>
                  <th style={{ textAlign: "left", padding: "0.5rem", color: COLORS.body, fontWeight: "600" }}>PARENT</th>
                  <th style={{ textAlign: "left", padding: "0.5rem", color: COLORS.body, fontWeight: "600" }}>STATUS</th>
                  <th style={{ textAlign: "left", padding: "0.5rem", color: COLORS.body, fontWeight: "600" }}>STAFF</th>
                  <th style={{ textAlign: "left", padding: "0.5rem", color: COLORS.body, fontWeight: "600" }}>CREATED</th>
                </tr>
              </thead>
              <tbody>
                {operationalHealth.reimageTracker.map((job, idx) => (
                  <tr key={idx} style={{ borderBottom: `1px solid ${COLORS.border}` }}>
                    <td style={{ padding: "0.5rem", color: COLORS.title, fontWeight: "500" }}>
                      <span style={{ background: "#F3F4F6", padding: "2px 6px", borderRadius: "4px", fontSize: "0.7rem", border: "1px solid #E5E7EB" }}>
                        {job.jobCode}
                      </span>
                    </td>
                    <td style={{ padding: "0.5rem", color: COLORS.info, fontWeight: "500" }}>#{job.parentJobId}</td>
                    <td style={{ padding: "0.5rem" }}>
                      <span style={{
                        padding: "2px 8px",
                        borderRadius: "12px",
                        fontSize: "0.65rem",
                        fontWeight: "600",
                        background: job.status === 'completed' ? '#DCFCE7' : job.status === 'in_progress' ? '#DBEAFE' : '#F3F4F6',
                        color: job.status === 'completed' ? '#166534' : job.status === 'in_progress' ? '#1E40AF' : '#374151',
                        textTransform: "capitalize"
                      }}>
                        {job.status?.replace('_', ' ')}
                      </span>
                    </td>
                    <td style={{ padding: "0.5rem", color: COLORS.graph1, fontWeight: "500" }}>
                      {job.assignedStaff?.join(", ") || "-"}
                    </td>
                    <td style={{ padding: "0.5rem", color: COLORS.body }}>
                      {new Date(job.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
    </CrmSkeleton>
  );
};

export default Tier1Reports;
