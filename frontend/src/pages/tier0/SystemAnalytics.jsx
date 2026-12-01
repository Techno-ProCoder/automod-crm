import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import {
  BarChart3, TrendingUp, DollarSign, Users, Building2, Activity, MapPin, Briefcase
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  BarChart,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { tier0API } from '../../services/api';
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";

const STATUS_COLORS = {
  completed: '#22c55e',
  in_progress: '#3b82f6',
  pending: '#f59e0b',
  cancelled: '#ef4444',
  delayed: '#a855f7',
};

const TIER_COLORS = ['#f97316', '#3b82f6', '#8b5cf6', '#22c55e', '#06b6d4', '#64748b'];
const CHART_BLUE = '#3b82f6';
const CHART_GREEN = '#22c55e';
const CHART_PURPLE = '#8b5cf6';

const chartBox = {
  width: '100%',
  height: 280,
  minHeight: 280,
  minWidth: 0,
};

const GrowthBadge = ({ growth }) => {
  if (growth == null) {
    return (
      <span style={{
        display: 'inline-flex', alignItems: 'center', gap: '0.25rem',
        padding: '0.2rem 0.5rem', borderRadius: '6px', fontSize: '0.6875rem', fontWeight: 600,
        background: '#eff6ff', color: '#1d4ed8'
      }}>
        Live
      </span>
    );
  }
  const up = Number(growth) >= 0;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: '0.25rem',
      padding: '0.2rem 0.5rem', borderRadius: '6px', fontSize: '0.6875rem', fontWeight: 600,
      background: up ? '#dcfce7' : '#fee2e2',
      color: up ? '#166534' : '#b91c1c'
    }}>
      <TrendingUp className={`w-3 h-3 ${up ? '' : 'rotate-180'}`} />
      {Math.abs(Number(growth))}%
    </span>
  );
};

const ChartEmpty = ({ icon: Icon = BarChart3, message }) => (
  <div className="tier0-empty-state" style={{ padding: '2rem', height: '100%', minHeight: 240 }}>
    <Icon className="w-10 h-10" />
    <p>{message}</p>
  </div>
);

const SystemAnalytics = () => {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const [timeRange, setTimeRange] = useState('30d');
  const [companyId, setCompanyId] = useState('');
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [metrics, setMetrics] = useState({
    totalRevenue: 0, revenueGrowth: 0,
    totalJobs: 0, jobsGrowth: 0,
    activeUsers: 0,
    avgJobValue: 0, jobValueGrowth: 0,
    dailyAverage: 0,
  });
  const [companyPerformance, setCompanyPerformance] = useState([]);
  const [revenueTimeline, setRevenueTimeline] = useState([]);
  const [topLocations, setTopLocations] = useState([]);
  const [jobStatus, setJobStatus] = useState([]);
  const [userActivity, setUserActivity] = useState([]);

  useEffect(() => {
    (async () => {
      try {
        const response = await tier0API.getAllCompanies();
        if (response.success) setCompanies(response.data || []);
      } catch (err) {
        console.error('Error loading companies for filter:', err);
      }
    })();
  }, []);

  const selectedCompanyName = useMemo(() => {
    if (!companyId) return null;
    return companies.find((c) => String(c.id) === String(companyId))?.name || 'Selected company';
  }, [companyId, companies]);

  const MoneyTooltip = useCallback(({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    return (
      <div style={{
        background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8,
        padding: '0.5rem 0.75rem', boxShadow: '0 4px 12px rgba(15,23,42,0.08)', zIndex: 20
      }}>
        <p style={{ margin: '0 0 0.35rem', fontSize: '0.75rem', fontWeight: 600, color: '#0f172a' }}>{label}</p>
        {payload.map((entry) => (
          <p key={entry.dataKey} style={{ margin: 0, fontSize: '0.75rem', color: entry.color || '#475569' }}>
            {entry.name}:{' '}
            <strong>
              {entry.dataKey === 'jobs' || entry.dataKey === 'active' || entry.dataKey === 'total'
                ? Number(entry.value).toLocaleString()
                : formatMoney(entry.value)}
            </strong>
          </p>
        ))}
      </div>
    );
  }, [formatMoney]);

  const fetchAnalyticsData = useCallback(async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      setError('');
      const params = { range: timeRange };
      if (companyId) params.company_id = companyId;

      const results = await Promise.allSettled([
        tier0API.getDashboardStats(params),
        tier0API.getRevenueAnalytics(params),
        tier0API.getCompanyPerformance(params),
        tier0API.getLocationRankings({ ...params, metric: 'revenue' }),
        tier0API.getUserActivityMetrics(params),
      ]);

      const [dashboardResult, revenueResult, performanceResult, locationsResult, activityResult] = results;
      const failed = results.filter((r) => r.status === 'rejected').length;
      if (failed === results.length) {
        setError('Could not load analytics. Restart the backend if you recently updated APIs.');
      } else if (failed > 0) {
        setError('Some analytics sections failed to load. Showing available data.');
      }

      if (dashboardResult.status === 'fulfilled' && dashboardResult.value?.success) {
        const data = dashboardResult.value.data || {};
        const revenue = data.revenue || {};
        setMetrics((prev) => ({
          ...prev,
          totalRevenue: revenue.total || 0,
          revenueGrowth: revenue.growth || 0,
          totalJobs: data.jobs?.in_range ?? data.jobs?.total ?? 0,
          jobsGrowth: data.jobs_growth || 0,
          activeUsers: data.active_users ?? data.users ?? 0,
          avgJobValue: revenue.avg_job_value || 0,
          jobValueGrowth: revenue.avg_job_value_growth || 0,
        }));

        const byStatus = data.jobs?.by_status || {};
        setJobStatus(
          Object.entries(byStatus)
            .filter(([, count]) => Number(count) > 0)
            .map(([status, count]) => ({
              status: status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
              key: status,
              count: Number(count) || 0,
              color: STATUS_COLORS[status] || '#94a3b8',
            }))
        );
      }

      if (revenueResult.status === 'fulfilled' && revenueResult.value?.success) {
        const data = revenueResult.value.data || {};
        setRevenueTimeline(Array.isArray(data.timeline) ? data.timeline : []);
        setMetrics((prev) => ({
          ...prev,
          totalRevenue: data.paid_revenue ?? prev.totalRevenue,
          revenueGrowth: data.growth ?? prev.revenueGrowth,
          dailyAverage: data.daily_average || 0,
        }));
      }

      if (performanceResult.status === 'fulfilled' && performanceResult.value?.success) {
        setCompanyPerformance(
          (performanceResult.value.data || []).map((company) => ({
            id: company.company_id,
            name: company.company_name,
            revenue: company.total_revenue || 0,
            jobs: company.jobs_in_range ?? company.jobs ?? 0,
            growth: company.growth || 0,
            locations: company.locations || 0,
          }))
        );
      }

      if (locationsResult.status === 'fulfilled' && locationsResult.value?.success) {
        setTopLocations(
          (locationsResult.value.data || []).slice(0, 8).map((location) => ({
            name: location.location_name?.length > 16
              ? `${location.location_name.slice(0, 15)}…`
              : location.location_name,
            fullName: location.location_name,
            company: location.company_name || '—',
            revenue: location.revenue || 0,
          }))
        );
      }

      if (activityResult.status === 'fulfilled' && activityResult.value?.success) {
        const tiers = activityResult.value.data?.by_tier_users || [];
        setUserActivity(
          tiers
            .filter((t) => Number(t.tier_level) > 0)
            .map((tier, idx) => ({
              tier: `T${tier.tier_level}`,
              fullLabel: tier.label,
              active: tier.recently_active || 0,
              total: tier.active || tier.total || 0,
              color: TIER_COLORS[idx % TIER_COLORS.length],
            }))
        );
      }
    } catch (err) {
      console.error('Error fetching analytics data:', err);
      setError(err?.message || 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  }, [timeRange, companyId]);

  useEffect(() => {
    fetchAnalyticsData();
  }, [fetchAnalyticsData]);

  useLiveRefresh(fetchAnalyticsData);

  const jobStatusTotal = useMemo(
    () => jobStatus.reduce((sum, item) => sum + item.count, 0) || 1,
    [jobStatus]
  );

  const companyChartData = useMemo(
    () =>
      companyPerformance.slice(0, 8).map((company) => ({
        name: company.name.length > 12 ? `${company.name.slice(0, 11)}…` : company.name,
        fullName: company.name,
        revenue: company.revenue,
        jobs: company.jobs,
      })),
    [companyPerformance]
  );

  const hasRevenueChart = revenueTimeline.some((p) => Number(p.revenue) > 0 || Number(p.jobs) > 0);

  if (loading) {
    return (
      <CrmSkeleton name="tier0-system-analytics" loading layout="tier0-system-analytics">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  return (
    <div className="tier0-page-container">
      <div className="tier0-page-header">
        <div className="tier0-page-header-content">
          <div className="tier0-page-title">
            <div style={{ background: 'linear-gradient(135deg, #3b82f6, #6366f1)' }}>
              <BarChart3 className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1>System Analytics</h1>
              <p>
                {selectedCompanyName
                  ? `Live metrics for ${selectedCompanyName}`
                  : 'Live performance metrics across all companies'}
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexWrap: 'wrap' }}>
            <select
              value={companyId}
              onChange={(e) => setCompanyId(e.target.value)}
              className="tier0-filter-select"
              aria-label="Filter by company"
              style={{ minWidth: '12rem' }}
            >
              <option value="">All companies</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
            <select
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value)}
              className="tier0-filter-select"
              aria-label="Filter by time range"
            >
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
              <option value="1y">Last year</option>
            </select>
            {companyId ? (
              <button
                type="button"
                className="tier0-btn tier0-btn-secondary"
                style={{ padding: '0.45rem 0.75rem', fontSize: '0.8125rem' }}
                onClick={() => setCompanyId('')}
              >
                Clear company
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="tier0-page-content">
        {error ? (
          <div style={{
            marginBottom: '1rem', padding: '0.75rem 1rem', borderRadius: 8,
            background: '#fefce8', border: '1px solid #fde68a', color: '#854d0e', fontSize: '0.8125rem'
          }}>
            {error}
          </div>
        ) : null}

        <h2 className="tier0-section-title">Key metrics</h2>
        <div className="stats-grid">
          {[
            { icon: DollarSign, label: 'Paid Revenue', value: formatMoney(metrics.totalRevenue), growth: metrics.revenueGrowth, iconColor: 'blue' },
            { icon: Briefcase, label: 'Jobs Created', value: metrics.totalJobs.toLocaleString(), growth: metrics.jobsGrowth, iconColor: 'green' },
            { icon: Users, label: 'Active Users', value: metrics.activeUsers.toLocaleString(), growth: null, iconColor: 'purple' },
            { icon: BarChart3, label: 'Avg Paid Invoice', value: formatMoney(metrics.avgJobValue), growth: metrics.jobValueGrowth, iconColor: 'indigo' }
          ].map((m) => {
            const Icon = m.icon;
            return (
              <div key={m.label} className="stat-card">
                <div className="stat-card-header">
                  <div className={`stat-icon ${m.iconColor}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <GrowthBadge growth={m.growth} />
                </div>
                <p className="stat-label">{m.label}</p>
                <h3 className="stat-value">{m.value}</h3>
              </div>
            );
          })}
        </div>

        <h2 className="tier0-section-title">Live graphs</h2>

        <div className="health-card">
          <div className="health-card-header">
            <h2 className="health-card-title">Revenue & jobs trend</h2>
            <span style={{ fontSize: '0.8125rem', color: 'var(--t0-text-muted)' }}>
              Daily avg {formatMoney(metrics.dailyAverage)}
            </span>
          </div>
          <div style={chartBox}>
            {!hasRevenueChart ? (
              <ChartEmpty message="No revenue or jobs in this period" />
            ) : (
              <ResponsiveContainer>
                <ComposedChart data={revenueTimeline} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="analyticsRevenueFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={CHART_BLUE} stopOpacity={0.3} />
                      <stop offset="95%" stopColor={CHART_BLUE} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} minTickGap={28} />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickFormatter={(v) => `${getCurrSym()}${Number(v) >= 1000 ? `${(Number(v) / 1000).toFixed(0)}k` : v}`}
                    width={56}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    allowDecimals={false}
                    width={36}
                  />
                  <Tooltip content={<MoneyTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="revenue"
                    name="Paid revenue"
                    stroke={CHART_BLUE}
                    fill="url(#analyticsRevenueFill)"
                    strokeWidth={2}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="jobs"
                    name="Jobs"
                    stroke={CHART_PURPLE}
                    strokeWidth={2}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div
          style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: '1.25rem', marginBottom: '1.25rem' }}
          className="tier0-two-col-grid content-grid"
        >
          <div className="health-card" style={{ marginBottom: 0 }}>
            <div className="health-card-header">
              <h2 className="health-card-title">Company revenue</h2>
              <Building2 className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div style={chartBox}>
              {companyChartData.length === 0 ? (
                <ChartEmpty icon={Building2} message="No company revenue in this period" />
              ) : (
                <ResponsiveContainer>
                  <BarChart data={companyChartData} margin={{ top: 8, right: 12, left: 4, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} interval={0} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickFormatter={(v) => `${getCurrSym()}${Number(v) >= 1000 ? `${(Number(v) / 1000).toFixed(0)}k` : v}`}
                      width={56}
                    />
                    <Tooltip content={<MoneyTooltip />} />
                    <Bar dataKey="revenue" name="Paid revenue" fill={CHART_GREEN} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="health-card" style={{ marginBottom: 0 }}>
            <div className="health-card-header">
              <h2 className="health-card-title">Job status</h2>
              <Activity className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div style={chartBox}>
              {jobStatus.length === 0 ? (
                <ChartEmpty icon={Activity} message="No jobs found" />
              ) : (
                <ResponsiveContainer>
                  <PieChart>
                    <Pie
                      data={jobStatus}
                      dataKey="count"
                      nameKey="status"
                      cx="50%"
                      cy="46%"
                      innerRadius={55}
                      outerRadius={85}
                      paddingAngle={2}
                    >
                      {jobStatus.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value, name) => [`${Number(value).toLocaleString()} jobs`, name]}
                    />
                    <Legend verticalAlign="bottom" height={40} wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>

        <div
          style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: '1.25rem', marginBottom: '1.5rem' }}
          className="tier0-two-col-grid content-grid"
        >
          <div className="health-card" style={{ marginBottom: 0 }}>
            <div className="health-card-header">
              <h2 className="health-card-title">Top locations by revenue</h2>
              <MapPin className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div style={chartBox}>
              {topLocations.length === 0 ? (
                <ChartEmpty icon={MapPin} message="No location revenue in this period" />
              ) : (
                <ResponsiveContainer>
                  <BarChart data={topLocations} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickFormatter={(v) => `${getCurrSym()}${Number(v) >= 1000 ? `${(Number(v) / 1000).toFixed(0)}k` : v}`}
                    />
                    <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      formatter={(value, _name, item) => [formatMoney(value), item?.payload?.fullName || 'Revenue']}
                      labelFormatter={() => 'Location'}
                    />
                    <Bar dataKey="revenue" name="Paid revenue" fill={CHART_BLUE} radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="health-card" style={{ marginBottom: 0 }}>
            <div className="health-card-header">
              <h2 className="health-card-title">Users by tier</h2>
              <Users className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div style={chartBox}>
              {userActivity.length === 0 ? (
                <ChartEmpty icon={Users} message="No user activity data" />
              ) : (
                <ResponsiveContainer>
                  <BarChart data={userActivity} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="tier" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} width={36} />
                    <Tooltip
                      formatter={(value, name) => [Number(value).toLocaleString(), name]}
                      labelFormatter={(_, payload) => payload?.[0]?.payload?.fullLabel || 'Tier'}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="active" name="Logged in (range)" fill={CHART_PURPLE} radius={[6, 6, 0, 0]} />
                    <Bar dataKey="total" name="Active accounts" fill="#cbd5e1" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>

        <div className="tier0-table">
          <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid var(--t0-border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: 'var(--t0-text)' }}>Company performance</h2>
            <Link to="/tier0/companies" className="tier0-btn tier0-btn-secondary" style={{ padding: '0.375rem 0.75rem', fontSize: '0.8125rem' }}>
              Manage companies
            </Link>
          </div>
          {companyPerformance.length === 0 ? (
            <div className="tier0-empty-state">
              <Building2 className="w-10 h-10" />
              <p>No performance data available</p>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Paid Revenue</th>
                  <th>Jobs in Range</th>
                  <th style={{ textAlign: 'center' }}>Locations</th>
                  <th style={{ textAlign: 'center' }}>Growth</th>
                </tr>
              </thead>
              <tbody>
                {companyPerformance.map((company, index) => (
                  <tr key={company.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <div style={{
                          width: '1.75rem', height: '1.75rem', borderRadius: '6px',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: '0.75rem', fontWeight: 700,
                          background: index === 0 ? '#fef9c3' : index === 1 ? '#f1f5f9' : '#fff7ed',
                          color: index === 0 ? '#a16207' : index === 1 ? '#475569' : '#c2410c'
                        }}>
                          {index + 1}
                        </div>
                        <span style={{ fontWeight: 600, fontSize: '0.875rem', color: 'var(--t0-text)' }}>{company.name}</span>
                      </div>
                    </td>
                    <td>
                      <span style={{ fontWeight: 700, color: 'var(--t0-text)' }}>{formatMoney(company.revenue)}</span>
                    </td>
                    <td>
                      <span style={{ fontSize: '0.875rem' }}>{company.jobs.toLocaleString()}</span>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.375rem' }}>
                        <MapPin className="w-3.5 h-3.5" style={{ color: 'var(--t0-text-muted)' }} />
                        <span style={{ fontWeight: 600 }}>{company.locations}</span>
                      </div>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <GrowthBadge growth={company.growth} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem', marginTop: '1.5rem' }}
          className="tier0-two-col-grid content-grid"
        >
          <div className="health-card" style={{ marginBottom: 0 }}>
            <div className="health-card-header">
              <h3 className="health-card-title">Job status breakdown</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {jobStatus.length === 0 ? (
                <ChartEmpty icon={Activity} message="No job status data" />
              ) : jobStatus.map((item) => (
                <div key={item.key}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.375rem' }}>
                    <span style={{ fontSize: '0.8125rem', color: 'var(--t0-text-secondary)' }}>{item.status}</span>
                    <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--t0-text)' }}>{item.count.toLocaleString()}</span>
                  </div>
                  <div style={{ width: '100%', height: '6px', background: '#f1f5f9', borderRadius: '3px' }}>
                    <div style={{
                      height: '6px', borderRadius: '3px', background: item.color,
                      width: `${(item.count / jobStatusTotal) * 100}%`
                    }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="health-card" style={{ marginBottom: 0 }}>
            <div className="health-card-header">
              <h3 className="health-card-title">User activity detail</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {userActivity.length === 0 ? (
                <ChartEmpty icon={Users} message="No user activity data" />
              ) : userActivity.map((item) => (
                <div key={item.tier} style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '0.625rem 0.75rem', background: '#f8fafc', borderRadius: '8px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <div style={{ width: '0.5rem', height: '0.5rem', background: item.color, borderRadius: '50%' }} />
                    <span style={{ fontSize: '0.8125rem', color: 'var(--t0-text-secondary)' }}>{item.fullLabel}</span>
                  </div>
                  <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--t0-text)' }}>
                    {item.active}/{item.total}
                  </span>
                </div>
              ))}
              <p style={{ margin: '0.25rem 0 0', fontSize: '0.6875rem', color: 'var(--t0-text-muted)' }}>
                Logged in during selected range / active accounts
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SystemAnalytics;
