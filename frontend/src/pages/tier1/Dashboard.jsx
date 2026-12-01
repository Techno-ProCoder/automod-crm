import React, { useState, useEffect, useCallback } from 'react';
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from 'axios';
import { Link, useLocation } from 'react-router-dom';
import { getApiUrl } from '../../utils/apiPrefix';
import { 
  Users, 
  Briefcase, 
  DollarSign, 
  TrendingUp,
  CheckCircle,
  Clock,
  AlertCircle,
  Package,
  MessageSquare,
  Calendar,
  Eye,
  ArrowUpRight,
  Award,
  PieChart as PieChartIcon,
  BarChart3,
  ListOrdered
} from 'lucide-react';
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import DailyRevenueBarPlotly from "../../components/charts/DailyRevenueBarPlotly";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { sortBookingsNewestFirst } from "../../utils/bookingSort";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

function formatLocalYmd(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** True if instant falls on the same local calendar day as `dayAnchor` (Date at local midnight). */
function isInstantInLocalDay(isoOrDate, dayAnchorMidnight) {
  const t = new Date(isoOrDate);
  const start = new Date(
    dayAnchorMidnight.getFullYear(),
    dayAnchorMidnight.getMonth(),
    dayAnchorMidnight.getDate(),
    0,
    0,
    0,
    0
  );
  const next = new Date(
    dayAnchorMidnight.getFullYear(),
    dayAnchorMidnight.getMonth(),
    dayAnchorMidnight.getDate() + 1,
    0,
    0,
    0,
    0
  );
  return t >= start && t < next;
}

// Updated Color Scheme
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
  graph2: "#8A8A8A", // Darker grey for waiting
  graph3: "#10B981", // Green for completed
  graph4: "#FFA94D",
  icon: "#2E2E2E",
  success: "#C3F8F2",
  cancelled: "#FF5757",
  positive: "#10B981",
  negative: "#EF4444"
};

const cardBase = {
  background: COLORS.cards,
  backdropFilter: "blur(10px)",
  borderRadius: "6px",
  border: `1px solid ${COLORS.border}`,
  boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
  padding: "0.6rem",
  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
  cursor: "default",
  minHeight: "260px",
  display: "flex",
  flexDirection: "column",
  minWidth: 0,
};

const Tier1Dashboard = () => {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const location = useLocation();
  const tierPath = location.pathname.startsWith('/tier1a') ? '/tier1a' : '/tier1';
  const [analytics, setAnalytics] = useState(null);
  const [recentBookings, setRecentBookings] = useState([]);
  const [topServices, setTopServices] = useState([]);
  const [comparisonData, setComparisonData] = useState({
    jobs: { today: 0, yesterday: 0, change: 0 },
    revenue: { today: 0, yesterday: 0, change: 0 },
    leads: { monthly: 0, newThisMonth: 0, change: 0, priorMonthNew: 0 },
    staff: { available: 0, total: 0 }
  });
  const [dailyRevenueData, setDailyRevenueData] = useState([]);
  const [jobStatusPeriod, setJobStatusPeriod] = useState('30');
  const [revenueView, setRevenueView] = useState('week');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const buildRevenueChartRows = useCallback((timeline, revMode, todayStart) => {
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const n = revMode === 'week' ? 7 : 30;
    const rows = [];
    for (let i = 0; i < n; i++) {
      const date = new Date(todayStart);
      date.setDate(todayStart.getDate() - (n - 1 - i));
      const dateStr = formatLocalYmd(date);
      const dayData = timeline.find((item) => item.date === dateStr);
      const label =
        revMode === 'week'
          ? dayNames[date.getDay()]
          : `${date.getMonth() + 1}/${date.getDate()}`;
      rows.push({
        day: label,
        revenue: dayData ? dayData.total_amount || 0 : 0,
      });
    }
    return rows;
  }, []);

  const loadRevenueTimeline = useCallback(
    async (revMode, token, headers) => {
      const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const n = revMode === 'week' ? 7 : 30;
      const rangeStart = new Date(todayStart);
      rangeStart.setDate(rangeStart.getDate() - (n - 1));
      const rangeEndExclusive = new Date(todayStart);
      rangeEndExclusive.setDate(rangeEndExclusive.getDate() + 1);

      const revenueRes = await axios.get(getApiUrl('analytics/revenue'), {
        headers,
        params: {
          start_date: rangeStart.toISOString(),
          end_date: new Date(rangeEndExclusive.getTime() - 1).toISOString(),
          group_by: 'day',
          time_zone: browserTz,
        },
      });

      if (revenueRes.data?.success) {
        const timeline = revenueRes.data.analytics?.timeline || [];
        setDailyRevenueData(buildRevenueChartRows(timeline, revMode, todayStart));
      } else {
        const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        const pad = revMode === 'week' ? 7 : 30;
        setDailyRevenueData(
          Array.from({ length: pad }, (_, i) => ({
            day: revMode === 'week' ? dayNames[i % 7] : `${i + 1}`,
            revenue: 0,
          }))
        );
      }
    },
    [buildRevenueChartRows]
  );

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async (opts = {}) => {
    try {
      const token = localStorage.getItem('accessToken');
      
      if (!token) {
        setError('No authentication token found. Please login again.');
        setLoading(false);
        return;
      }

      const headers = { Authorization: `Bearer ${token}` };
      
      // Calculate date ranges
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      
      const tomorrowStart = new Date(today);
      tomorrowStart.setDate(tomorrowStart.getDate() + 1);
      const todayInvoiceStart = today.toISOString();
      const todayInvoiceEnd = new Date(tomorrowStart.getTime() - 1).toISOString();
      const yesterdayInvoiceStart = yesterday.toISOString();
      const yesterdayInvoiceEnd = new Date(today.getTime() - 1).toISOString();

      const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const revDays = revenueView === 'week' ? 7 : 30;
      const revenueRangeStart = new Date(today);
      revenueRangeStart.setDate(revenueRangeStart.getDate() - (revDays - 1));
      const revenueRangeEndExclusive = new Date(tomorrowStart);

      // Fetch all data in parallel
      const [
        analyticsRes, 
        bookingsRes,
        todayJobsRes,
        yesterdayJobsRes,
        todayInvoicesRes,
        yesterdayInvoicesRes,
        leadsListRes,
        revenueRes,
        performanceInsightsRes,
        staffRes
      ] = await Promise.allSettled([
        axios.get(getApiUrl('analytics/dashboard'), {
          headers,
          params: { period: jobStatusPeriod },
        }),
        axios.get(getApiUrl('schedule/bookings'), {
          headers,
          params: { limit: 8, order: 'desc' },
        }),
        // Fetch today's jobs (shared endpoint, not tier-specific)
        axios.get(`${API_URL}/jobs`, { 
          headers,
          params: {
            start_date: today.toISOString().split('T')[0],
            end_date: new Date(today.getTime() + 24*60*60*1000).toISOString().split('T')[0]
          }
        }),
        // Fetch yesterday's jobs (shared endpoint, not tier-specific)
        axios.get(`${API_URL}/jobs`, {
          headers,
          params: {
            start_date: yesterday.toISOString().split('T')[0],
            end_date: today.toISOString().split('T')[0]
          }
        }),
        // Fetch today's invoices
        axios.get(getApiUrl('invoices'), {
          headers,
          params: {
            start_date: todayInvoiceStart,
            end_date: todayInvoiceEnd,
          },
        }),
        // Fetch yesterday's invoices
        axios.get(getApiUrl('invoices'), {
          headers,
          params: {
            start_date: yesterdayInvoiceStart,
            end_date: yesterdayInvoiceEnd,
          },
        }),
        axios.get(getApiUrl('leads-allotted/leads'), { headers }),
        axios.get(getApiUrl('analytics/revenue'), {
          headers,
          params: {
            start_date: revenueRangeStart.toISOString(),
            end_date: new Date(revenueRangeEndExclusive.getTime() - 1).toISOString(),
            group_by: 'day',
            time_zone: browserTz,
          },
        }),
        // Fetch performance insights for top services
        axios.get(getApiUrl('reports/analytics/performance-insights'), {
          headers,
          params: {
            days: 30
          }
        }),
        axios.get(getApiUrl('staff'), { headers })
      ]);

      if (analyticsRes.status === 'fulfilled' && analyticsRes.value.data.success) {
        const analyticsData = analyticsRes.value.data.analytics;
        setAnalytics(analyticsData);
        
        // Keep total staff fallback from analytics (available count is derived from staff listing below)
        setComparisonData(prev => ({
          ...prev,
          staff: {
            available: prev.staff.available,
            total: analyticsData.staff?.total || 0
          }
        }));

        // Prefer live top_services from dashboard analytics (jobs + bookings)
        const analyticsTop = analyticsData.top_services || [];
        if (analyticsTop.length) {
          setTopServices(analyticsTop.map((service, index) => ({
            id: index + 1,
            name: service.name,
            customers: service.count || 0
          })));
        }
      }

      // Available staff: not on a job that is in_progress or waiting (matches Staff page / API busy_on_active_job)
      if (staffRes.status === 'fulfilled') {
        const staffList = Array.isArray(staffRes.value.data) ? staffRes.value.data : [];
        const availableCount = staffList.filter((employee) => employee?.busy_on_active_job !== true).length;

        setComparisonData(prev => ({
          ...prev,
          staff: {
            available: availableCount,
            total: staffList.length || prev.staff.total
          }
        }));
      }

      if (bookingsRes.status === 'fulfilled' && bookingsRes.value.data.success) {
        const list = bookingsRes.value.data.bookings || [];
        setRecentBookings([...list].sort(sortBookingsNewestFirst).slice(0, 8));
      }

      // Calculate today's jobs vs yesterday
      if (todayJobsRes.status === 'fulfilled' && yesterdayJobsRes.status === 'fulfilled') {
        // Jobs endpoint returns array directly, not wrapped in object
        const todayJobs = Array.isArray(todayJobsRes.value.data) ? todayJobsRes.value.data : [];
        const yesterdayJobs = Array.isArray(yesterdayJobsRes.value.data) ? yesterdayJobsRes.value.data : [];
        
        // Filter by date if needed (since the API might not filter by date properly)
        const todayEnd = new Date(today.getTime() + 24*60*60*1000).toISOString();
        
        const todayFiltered = todayJobs.filter(job => {
          const jobDate = new Date(job.created_at);
          return jobDate >= today && jobDate < new Date(todayEnd);
        });
        
        const yesterdayFiltered = yesterdayJobs.filter(job => {
          const jobDate = new Date(job.created_at);
          return jobDate >= yesterday && jobDate < today;
        });
        
        const todayCount = todayFiltered.length;
        const yesterdayCount = yesterdayFiltered.length;
        const change = yesterdayCount > 0 ? (((todayCount - yesterdayCount) / yesterdayCount) * 100).toFixed(1) : 0;
        
        setComparisonData(prev => ({
          ...prev,
          jobs: {
            today: todayCount,
            yesterday: yesterdayCount,
            change: parseFloat(change)
          }
        }));
      }

      // Calculate today's revenue vs yesterday
      if (todayInvoicesRes.status === 'fulfilled' && yesterdayInvoicesRes.status === 'fulfilled') {
        const todayInvoices = todayInvoicesRes.value.data?.invoices || todayInvoicesRes.value.data || [];
        const yesterdayInvoices = yesterdayInvoicesRes.value.data?.invoices || yesterdayInvoicesRes.value.data || [];
        
        const todayRevenue = Array.isArray(todayInvoices)
          ? todayInvoices.reduce((sum, inv) => {
              if (!isInstantInLocalDay(inv.created_at, today)) return sum;
              return sum + (parseFloat(inv.total) || 0);
            }, 0)
          : 0;
        const yesterdayRevenue = Array.isArray(yesterdayInvoices)
          ? yesterdayInvoices.reduce((sum, inv) => {
              if (!isInstantInLocalDay(inv.created_at, yesterday)) return sum;
              return sum + (parseFloat(inv.total) || 0);
            }, 0)
          : 0;
        const change = yesterdayRevenue > 0 ? (((todayRevenue - yesterdayRevenue) / yesterdayRevenue) * 100).toFixed(1) : 0;
        
        setComparisonData(prev => ({
          ...prev,
          revenue: {
            today: todayRevenue,
            yesterday: yesterdayRevenue,
            change: parseFloat(change)
          }
        }));
      }

      // Total leads = same list as Lead management → Leads tab (GET leads-allotted/leads)
      if (leadsListRes.status === 'fulfilled' && leadsListRes.value.data?.success) {
        const leads = leadsListRes.value.data.leads || [];
        const totalLeads =
          typeof leadsListRes.value.data.count === 'number' ? leadsListRes.value.data.count : leads.length;
        const monthStart = new Date(today.getFullYear(), today.getMonth(), 1, 0, 0, 0, 0);
        const lastMonthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1, 0, 0, 0, 0);
        const newThisMonth = leads.filter((l) => {
          const t = new Date(l.created_at);
          return t >= monthStart && t < tomorrowStart;
        }).length;
        const priorMonthNew = leads.filter((l) => {
          const t = new Date(l.created_at);
          return t >= lastMonthStart && t < monthStart;
        }).length;
        const change =
          priorMonthNew > 0 ? (((newThisMonth - priorMonthNew) / priorMonthNew) * 100).toFixed(1) : 0;
        setComparisonData((prev) => ({
          ...prev,
          leads: {
            monthly: totalLeads,
            newThisMonth,
            priorMonthNew,
            change: parseFloat(change),
          },
        }));
      }

      if (revenueRes.status === 'fulfilled' && revenueRes.value.data.success) {
        const timeline = revenueRes.value.data.analytics?.timeline || [];
        setDailyRevenueData(buildRevenueChartRows(timeline, revenueView, today));
      } else {
        const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        const pad = revenueView === 'week' ? 7 : 30;
        setDailyRevenueData(
          Array.from({ length: pad }, (_, i) => ({
            day: revenueView === 'week' ? dayNames[i % 7] : `${i + 1}`,
            revenue: 0,
          }))
        );
      }

      // Fallback: performance insights only if analytics did not already set top services
      const analyticsTopEmpty =
        !(analyticsRes.status === 'fulfilled' &&
          analyticsRes.value.data.success &&
          (analyticsRes.value.data.analytics?.top_services || []).length);
      if (
        analyticsTopEmpty &&
        performanceInsightsRes.status === 'fulfilled' &&
        performanceInsightsRes.value.data.success
      ) {
        const top3Services = performanceInsightsRes.value.data.insights?.top3Services || [];
        setTopServices(top3Services.map((service, index) => ({
          id: index + 1,
          name: service.name,
          customers: service.count || 0
        })));
      } else if (analyticsTopEmpty) {
        setTopServices([]);
      }

      setLoading(false);
    } catch (err) {
      console.error('Error fetching dashboard data:', err);
      setError(err.response?.data?.message || 'Failed to fetch dashboard data. Please try again.');
      setLoading(false);
    }
  };

  const refreshJobStatusPeriod = async (period) => {
    const token = localStorage.getItem('accessToken');
    if (!token) return;
    try {
      const res = await axios.get(getApiUrl('analytics/dashboard'), {
        headers: { Authorization: `Bearer ${token}` },
        params: { period },
      });
      if (res.data?.success) setAnalytics(res.data.analytics);
    } catch (e) {
      console.error(e);
    }
  };

  const onJobStatusPeriodChange = async (e) => {
    const v = e.target.value;
    setJobStatusPeriod(v);
    await refreshJobStatusPeriod(v);
  };

  const onRevenueViewChange = async (e) => {
    const v = e.target.value;
    setRevenueView(v);
    const token = localStorage.getItem('accessToken');
    if (!token) return;
    try {
      await loadRevenueTimeline(v, token, { Authorization: `Bearer ${token}` });
    } catch (err) {
      console.error(err);
    }
  };

  const jobPeriodLabel =
    jobStatusPeriod === '7' ? 'Last 7 days' : jobStatusPeriod === '90' ? 'Last 90 days' : 'Last 30 days';

  const selectCompactStyle = {
    fontSize: '0.65rem',
    fontWeight: 600,
    color: COLORS.title,
    border: `1px solid ${COLORS.border}`,
    borderRadius: '4px',
    padding: '0.2rem 0.35rem',
    background: COLORS.background,
    cursor: 'pointer',
    maxWidth: '118px',
  };

  useLiveRefresh(fetchDashboardData);

  if (error) {
    return (
      <div
        style={{
          height: "90vh",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          flexDirection: "column",
          background: COLORS.background
        }}
      >
        <AlertCircle size={48} color="#ef4444" />
        <p style={{ margin: ".6rem 0", color: COLORS.body }}>{error}</p>
        <button
          onClick={fetchDashboardData}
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
          onMouseEnter={(e) => {
            e.currentTarget.style.background = COLORS.hover;
            e.currentTarget.style.transform = "translateY(-1px)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = COLORS.primaryButton;
            e.currentTarget.style.transform = "translateY(0)";
          }}
        >
          Retry
        </button>
      </div>
    );
  }

  // Only after fetch completes: initial render has analytics=null while loading=true — do not treat as failure.
  if (!loading && !analytics) {
    return (
      <div
        style={{
          height: "90vh",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          flexDirection: "column",
          background: COLORS.background
        }}
      >
        <AlertCircle size={48} color="#ef4444" />
        <p style={{ margin: ".6rem 0", color: COLORS.body }}>
          No analytics data available. Please try again.
        </p>
        <button
          onClick={fetchDashboardData}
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
          onMouseEnter={(e) => {
            e.currentTarget.style.background = COLORS.hover;
            e.currentTarget.style.transform = "translateY(-1px)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = COLORS.primaryButton;
            e.currentTarget.style.transform = "translateY(0)";
          }}
        >
          Retry
        </button>
      </div>
    );
  }

  // Chart data preparation - strictly use current company's analytics (no hardcoded fallbacks)
  const jobStatusData = [
    { name: 'Not Started', value: analytics?.jobs?.by_status?.not_started || 0, color: COLORS.graph2 },
    { name: 'Waiting', value: analytics?.jobs?.by_status?.waiting || 0, color: '#64748B' },
    { name: 'In Progress', value: analytics?.jobs?.by_status?.in_progress || 0, color: COLORS.graph4 },
    { name: 'Completed', value: analytics?.jobs?.by_status?.completed || 0, color: COLORS.graph3 },
    { name: 'Cancelled', value: analytics?.jobs?.by_status?.cancelled || 0, color: COLORS.cancelled }
  ];

  // dailyRevenueData is now fetched from API and stored in state

  const totalJobs = jobStatusData.reduce((sum, job) => sum + job.value, 0);

  const sectionTitle = {
    fontSize: "0.8rem",
    fontWeight: 700,
    marginBottom: "0.5rem",
    color: COLORS.title,
    letterSpacing: "-0.01em",
    display: "flex",
    alignItems: "center",
    gap: "0.3rem",
  };

  const scrollHide = {
    flex: 1,
    overflowY: "auto",
    scrollbarWidth: "none",
    msOverflowStyle: "none",
    minWidth: 0, // Added to prevent flex issues
  };

  const cardHoverStyle = {
    transform: "translateY(-1px)",
    boxShadow: "0 2px 8px rgba(0, 0, 0, 0.06)",
    borderColor: COLORS.graph1,
  };

  const cardLeaveStyle = {
    transform: "translateY(0)",
    boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
    borderColor: COLORS.border,
  };

  // Chart container - minHeight set via .tier1-dashboard-chart for responsiveness
  const chartContainerStyle = {
    flex: 1,
    width: "100%",
    minWidth: "200px",
  };


  return (
    <CrmSkeleton name="tier1-dashboard" loading={loading} layout="tier1-dashboard">
    <div
      style={{
        padding: "0.4rem",
        fontFamily: "Inter, system-ui, sans-serif",
        background: COLORS.background,
        minHeight: "calc(100vh - 64px)",
        display: "flex",
        flexDirection: "column",
        gap: "0.4rem",
        minWidth: 0, // Added to prevent flex issues
      }}
    >
      <style>
        {`
        *::-webkit-scrollbar{width:0;height:0}
        @keyframes fadeInUp{0%{opacity:0;transform:translateY(6px)}100%{opacity:1;transform:translateY(0)}}
        @keyframes cardFadeUp {
          from { transform: translateY(20px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .tier1-dashboard-stats {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
          gap: 0.4rem;
          min-width: 0;
        }
        @media (max-width: 640px) {
          .tier1-dashboard-stats {
            grid-template-columns: repeat(2, 1fr);
          }
        }
        @media (max-width: 380px) {
          .tier1-dashboard-stats {
            grid-template-columns: 1fr;
          }
        }
        .tier1-dashboard-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 0.4rem;
          flex: 1;
          min-width: 0;
        }
        @media (max-width: 1024px) {
          .tier1-dashboard-grid {
            grid-template-columns: 1fr;
          }
        }
        .tier1-dashboard-chart {
          flex: 1;
          width: 100%;
          min-width: 200px;
          min-height: 200px;
        }
        @media (max-width: 640px) {
          .tier1-dashboard-chart {
            min-height: 250px;
          }
        }
        `}
      </style>

      {/* Compact Dashboard Title */}
      <div style={{ marginBottom: "0.1rem" }}>
        <h1 className="crm-page-header__title">
          Business Overview
        </h1>
      </div>

      {/* Stats Cards - Fluid grid, responsive to any screen size */}
      <div className="tier1-dashboard-stats">
        {[
          {
            icon: Briefcase,
            title: "Today's Jobs",
            val: comparisonData.jobs.today,
            sub: `${Math.abs(comparisonData.jobs.change)}% ${parseFloat(comparisonData.jobs.change) >= 0 ? '>' : '<'} yesterday`,
            change: comparisonData.jobs.change,
            positive: parseFloat(comparisonData.jobs.change) >= 0
          },
          {
            icon: DollarSign,
            title: "Earnings Today",
            val: formatMoney(comparisonData.revenue.today),
            sub: `${Math.abs(comparisonData.revenue.change)}% ${parseFloat(comparisonData.revenue.change) >= 0 ? '>' : '<'} yesterday`,
            change: comparisonData.revenue.change,
            positive: parseFloat(comparisonData.revenue.change) >= 0
          },
          {
            icon: Users,
            title: "Total Leads",
            val: comparisonData.leads.monthly,
            sub:
              comparisonData.leads.priorMonthNew > 0
                ? `${comparisonData.leads.newThisMonth} new this month · ${Math.abs(comparisonData.leads.change)}% ${parseFloat(comparisonData.leads.change) >= 0 ? '>' : '<'} prior month`
                : `${comparisonData.leads.newThisMonth} new this month`,
            change: comparisonData.leads.priorMonthNew > 0 ? comparisonData.leads.change : null,
            positive: parseFloat(comparisonData.leads.change) >= 0,
          },
          {
            icon: Users,
            title: "Available Staff",
            val: comparisonData.staff.available,
            sub: `Total: ${comparisonData.staff.total}`,
            change: null,
            positive: true
          },
        ].map((s, i) => (
          <div
            key={i}
            className="card"
            style={{
              ...cardBase,
              minHeight: 0,
              height: "auto",
              padding: "0.5rem",
              transform: "translateY(20px)",
              opacity: 0,
              animation: `cardFadeUp 0.8s cubic-bezier(0.25, 1, 0.5, 1) forwards ${i * 0.1}s`,
              minWidth: 0,
            }}
            onMouseEnter={(e) => {
              Object.assign(e.currentTarget.style, cardHoverStyle);
            }}
            onMouseLeave={(e) => {
              Object.assign(e.currentTarget.style, cardLeaveStyle);
            }}
          >
            <div style={{ display: "flex", alignItems: "center", marginBottom: "0.4rem" }}>
              <div
                style={{
                  position: "relative",
                  padding: "0.3rem",
                  background: `linear-gradient(135deg, ${COLORS.graph1}, ${COLORS.hover})`,
                  width: "1rem",
                  height: "1rem",
                  borderRadius: "50%",
                  boxShadow: `0 1px 4px rgba(255, 122, 0, 0.3)`,
                }}
              >
                <s.icon
                  size={10}
                  color="white"
                  style={{
                    position: "absolute",
                    top: "50%",
                    left: "50%",
                    transform: "translate(-50%, -50%)",
                  }}
                />
              </div>
              <div
                style={{
                  marginLeft: "0.4rem",
                  color: COLORS.title,
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  letterSpacing: "-0.02em",
                  flex: 1,
                }}
              >
                {s.title}
              </div>
            </div>
            <div>
              <p
                style={{
                  margin: "0.1rem 0",
                  color: COLORS.title,
                  fontSize: "1.1rem",
                  fontWeight: 700,
                  textAlign: "left",
                  letterSpacing: "-0.02em",
                  opacity: 0,
                  animation: "fadeIn 0.8s ease forwards 0.3s",
                }}
              >
                {s.val}
              </p>
              <div
                style={{
                  fontSize: "0.65rem",
                  color: s.change ? (s.positive ? COLORS.positive : COLORS.negative) : COLORS.body,
                  marginBottom: "0.2rem",
                  fontWeight: 600,
                }}
              >
                {s.sub}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Main Grid - Stacks to 1 column on tablet and below via CSS media query */}
      <div className="tier1-dashboard-grid">
        {/* Job Status Distribution - Progress Bars */}
        <div 
          style={{ 
            ...cardBase,
            animation: "fadeInUp 0.6s ease 0.2s both"
          }}
          onMouseEnter={(e) => {
            Object.assign(e.currentTarget.style, cardHoverStyle);
          }}
          onMouseLeave={(e) => {
            Object.assign(e.currentTarget.style, cardLeaveStyle);
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.35rem',
              marginBottom: '0.5rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', minWidth: 0 }}>
              <ListOrdered size={12} color={COLORS.icon} />
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    color: COLORS.title,
                    letterSpacing: '-0.01em',
                  }}
                >
                  Job Status Distribution
                </div>
                <div style={{ fontSize: '0.6rem', color: COLORS.body, fontWeight: 600 }}>
                  {jobPeriodLabel}
                </div>
              </div>
            </div>
            <select
              value={jobStatusPeriod}
              onChange={onJobStatusPeriodChange}
              style={selectCompactStyle}
              aria-label="Job status time range"
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
            </select>
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "0.6rem", justifyContent: "center", minWidth: 0 }}>
            {jobStatusData.map((job, index) => {
              const percentage = totalJobs > 0 ? (job.value / totalJobs) * 100 : 0;
              return (
                <div key={index} style={{ display: "flex", alignItems: "center", gap: "0.5rem", minWidth: 0 }}>
                  <div style={{ fontSize: "0.7rem", fontWeight: 600, color: COLORS.title, minWidth: "70px" }}>
                    {job.name}
                  </div>
                  <div style={{ flex: 1, background: COLORS.border, borderRadius: "4px", height: "8px", overflow: "hidden", minWidth: 0 }}>
                    <div 
                      style={{ 
                        width: `${percentage}%`, 
                        height: "100%", 
                        background: job.color,
                        borderRadius: "4px",
                        transition: "width 0.8s ease"
                      }} 
                    />
                  </div>
                  <div style={{ fontSize: "0.7rem", fontWeight: 600, color: COLORS.body, minWidth: "30px", textAlign: "right" }}>
                    {job.value}
                  </div>
                </div>
              );
            })}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "0.5rem", paddingTop: "0.5rem", borderTop: `1px solid ${COLORS.border}` }}>
              <div style={{ fontSize: "0.75rem", fontWeight: 600, color: COLORS.title }}>Total Jobs</div>
              <div style={{ fontSize: "0.75rem", fontWeight: 700, color: COLORS.graph1 }}>{totalJobs}</div>
            </div>
          </div>
        </div>

        {/* Daily Revenue */}
        <div 
          style={{ 
            ...cardBase,
            animation: "fadeInUp 0.6s ease 0.3s both"
          }}
          onMouseEnter={(e) => {
            Object.assign(e.currentTarget.style, cardHoverStyle);
          }}
          onMouseLeave={(e) => {
            Object.assign(e.currentTarget.style, cardLeaveStyle);
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.35rem',
              marginBottom: '0.5rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ ...sectionTitle, marginBottom: 0, flex: '1 1 auto', minWidth: 0 }}>
              <BarChart3 size={12} color={COLORS.icon} />
              Daily Revenue {revenueView === 'week' ? '(last 7 days)' : '(last 30 days)'}
            </div>
            <select
              value={revenueView}
              onChange={onRevenueViewChange}
              style={selectCompactStyle}
              aria-label="Revenue chart range"
            >
              <option value="week">Weekly</option>
              <option value="month">Monthly</option>
            </select>
          </div>
          <div className="tier1-dashboard-chart" style={chartContainerStyle}>
            {dailyRevenueData.length > 0 ? (
              <DailyRevenueBarPlotly
                data={dailyRevenueData}
                formatMoney={formatMoney}
                getCurrSym={getCurrSym}
                primaryColor={COLORS.graph1}
                accentColor={COLORS.graph4}
                bodyColor={COLORS.body}
                borderColor={COLORS.border}
              />
            ) : (
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                height: '100%',
                color: COLORS.body,
                fontSize: '0.8rem'
              }}>
                No revenue data available
              </div>
            )}
          </div>
        </div>

        {/* Recent Bookings - Expanded */}
        <div 
          style={{ 
            ...cardBase,
            animation: "fadeInUp 0.6s ease 0.4s both"
          }}
          onMouseEnter={(e) => {
            Object.assign(e.currentTarget.style, cardHoverStyle);
          }}
          onMouseLeave={(e) => {
            Object.assign(e.currentTarget.style, cardLeaveStyle);
          }}
        >
          <div
            style={{
              ...sectionTitle,
              marginBottom: '0.5rem',
              width: '100%',
              justifyContent: 'space-between',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              <Calendar size={12} color={COLORS.icon} />
              Recent Bookings
            </span>
            <Link
              to={`${tierPath}/schedule`}
              title="Open schedule"
              aria-label="Explore bookings on schedule"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0.2rem',
                borderRadius: '4px',
                color: COLORS.icon,
                border: `1px solid ${COLORS.border}`,
                background: COLORS.background,
              }}
            >
              <ArrowUpRight size={14} />
            </Link>
          </div>
          <div style={scrollHide}>
            {recentBookings.length ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem", minWidth: 0 }}>
                {recentBookings.map((b, i) => (
                  <div
                    key={i}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "0.4rem",
                      background: i === 0 ? `rgba(255, 122, 0, 0.05)` : "transparent",
                      borderRadius: "4px",
                      transition: "all 0.2s ease",
                      minWidth: 0,
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = `rgba(255, 122, 0, 0.08)`;
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = i === 0 ? `rgba(255, 122, 0, 0.05)` : "transparent";
                    }}
                  >
                    <div style={{ display: "flex", gap: "0.4rem", overflow: "hidden", flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          width: 24,
                          height: 24,
                          background: COLORS.graph1,
                          borderRadius: "50%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <Calendar size={10} color="white" />
                      </div>
                      <div style={{ overflow: "hidden", flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: "0.7rem", fontWeight: 600, color: COLORS.title }}>
                          {b.customers?.name || "Unknown Customer"}
                        </div>
                        <div style={{ fontSize: "0.6rem", color: COLORS.body }}>
                          {String(b.date || "").split("T")[0]} • {b.time_slot}
                        </div>
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: "0.55rem",
                        padding: "0.15rem 0.3rem",
                        borderRadius: "3px",
                        fontWeight: 700,
                        background:
                          b.status === "confirmed"
                            ? "#dcfce7"
                            : b.status === "cancelled"
                            ? "#fee2e2"
                            : "#fef9c3",
                        color:
                          b.status === "confirmed"
                            ? "#15803d"
                            : b.status === "cancelled"
                            ? "#b91c1c"
                            : "#92400e",
                      }}
                    >
                      {b.status}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div
                style={{
                  padding: "0.6rem 0.3rem",
                  fontSize: "0.7rem",
                  color: "#94a3b8",
                  textAlign: "center",
                }}
              >
                No recent bookings
              </div>
            )}
          </div>
        </div>

        {/* Top services from performance insights (already fetched) */}
        <div 
          style={{ 
            ...cardBase,
            animation: "fadeInUp 0.6s ease 0.5s both"
          }}
          onMouseEnter={(e) => {
            Object.assign(e.currentTarget.style, cardHoverStyle);
          }}
          onMouseLeave={(e) => {
            Object.assign(e.currentTarget.style, cardLeaveStyle);
          }}
        >
          <div
            style={{
              ...sectionTitle,
              marginBottom: '0.5rem',
              width: '100%',
              justifyContent: 'space-between',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              <Award size={12} color={COLORS.icon} />
              Top Services (30 days)
            </span>
            <Link
              to={`${tierPath}/services`}
              title="Open services"
              aria-label="Explore services"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0.2rem',
                borderRadius: '4px',
                color: COLORS.icon,
                border: `1px solid ${COLORS.border}`,
                background: COLORS.background,
              }}
            >
              <ArrowUpRight size={14} />
            </Link>
          </div>
          <div style={scrollHide}>
            {topServices.length ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem", minWidth: 0 }}>
                {topServices.map((svc, i) => (
                  <div
                    key={svc.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "0.4rem",
                      background: i === 0 ? `rgba(255, 122, 0, 0.05)` : "transparent",
                      borderRadius: "4px",
                      transition: "all 0.2s ease",
                      minWidth: 0,
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = `rgba(255, 122, 0, 0.08)`;
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = i === 0 ? `rgba(255, 122, 0, 0.05)` : "transparent";
                    }}
                  >
                    <div style={{ display: "flex", gap: "0.4rem", overflow: "hidden", flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          width: 24,
                          height: 24,
                          background: COLORS.graph1,
                          borderRadius: "50%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                          fontSize: "0.65rem",
                          fontWeight: 700,
                          color: "white",
                        }}
                      >
                        {i + 1}
                      </div>
                      <div style={{ overflow: "hidden", flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: "0.7rem", fontWeight: 600, color: COLORS.title }}>
                          {svc.name}
                        </div>
                        <div style={{ fontSize: "0.6rem", color: COLORS.body }}>
                          {svc.customers} time{svc.customers === 1 ? "" : "s"} in period
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div
                style={{
                  padding: "0.6rem 0.3rem",
                  fontSize: "0.7rem",
                  color: "#94a3b8",
                  textAlign: "center",
                }}
              >
                No service performance data for this period
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
    </CrmSkeleton>
  );
};

export default Tier1Dashboard;