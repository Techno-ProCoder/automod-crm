import React, { useState, useEffect, useMemo } from 'react';
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import {
  Database, Table, HardDrive, Activity, Download, Upload,
  Wifi, Gauge, Layers, TrendingUp, Server, Link2, RefreshCw,
  Users, Briefcase, FileText, Building2, AlertTriangle, CheckCircle2
} from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, Line, ComposedChart
} from 'recharts';
import { tier0API } from '../../services/api';
import { showSuccess, showError } from '../../components/shared/NotificationContainer';
import CrmSkeleton from "../../components/shared/CrmSkeleton";

const CHART = {
  indigo: '#6366f1',
  violet: '#8b5cf6',
  green: '#16a34a',
  amber: '#d97706',
  blue: '#2563eb',
  cyan: '#0891b2',
  rose: '#e11d48',
  slate: '#64748b',
};
const PIE_COLORS = [CHART.indigo, CHART.violet, CHART.green, CHART.amber, CHART.blue, CHART.cyan, CHART.rose, CHART.slate];

const formatNumber = (num) => {
  const n = Number(num) || 0;
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString();
};

const shortDate = (v) => (v ? String(v).slice(5) : '');

const ChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="db-admin-tooltip">
      <p className="db-admin-tooltip__label">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} style={{ color: p.color || '#475569' }}>
          {p.name}: <strong>{formatNumber(p.value)}</strong>
        </p>
      ))}
    </div>
  );
};

const Meter = ({ label, value, max = 100, unit = '%', tone = 'good' }) => {
  const pct = Math.min(100, Math.max(0, max > 0 ? (Number(value) / max) * 100 : Number(value) || 0));
  return (
    <div className="db-admin-meter">
      <div className="db-admin-meter__head">
        <span>{label}</span>
        <strong>{value}{unit === '%' || unit === 'ms' || unit === '' ? '' : ' '}{unit}</strong>
      </div>
      <div className="db-admin-meter__track">
        <div className={`db-admin-meter__fill db-admin-meter__fill--${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
};

const EmptyChart = ({ icon: Icon, text }) => (
  <div className="db-admin-chart-empty">
    <Icon className="w-8 h-8" />
    <p>{text}</p>
  </div>
);

const ACTION_TONE = {
  CREATE: 'is-create',
  UPDATE: 'is-update',
  DELETE: 'is-delete',
  READ: 'is-read',
  LOGIN: 'is-auth',
  LOGOUT: 'is-auth',
  EXPORT: 'is-export',
  IMPORT: 'is-export',
  RESET: 'is-warn',
  BULK_UPDATE: 'is-update',
};

const DatabaseAdmin = () => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [metrics, setMetrics] = useState(null);
  const [tables, setTables] = useState([]);
  const [recentBackups, setRecentBackups] = useState([]);
  const [recentQueries, setRecentQueries] = useState([]);
  const [activityMeta, setActivityMeta] = useState({ total: 0, activity_types: [], modules: [] });
  const [backupMeta, setBackupMeta] = useState(null);
  const [showAllTables, setShowAllTables] = useState(false);
  const [tableQuery, setTableQuery] = useState('');
  const [activityScope, setActivityScope] = useState('all');
  const [activityType, setActivityType] = useState('all');
  const [activityModule, setActivityModule] = useState('all');

  const fetchActivities = async (opts = {}) => {
    const response = await tier0API.getRecentQueries({
      limit: 200,
      scope: opts.scope ?? activityScope,
      activity_type: opts.activity_type ?? activityType,
      module: opts.module ?? activityModule,
    });
    if (response.success) {
      setRecentQueries(response.data || []);
      setActivityMeta(response.meta || { total: 0, activity_types: [], modules: [] });
    }
  };

  const fetchDatabaseData = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      else setRefreshing(true);

      const [metricsResponse, tablesResponse, backupsResponse] = await Promise.all([
        tier0API.getDatabaseMetrics(),
        tier0API.getTableDetails(),
        tier0API.getRecentBackups({ limit: 5 }),
      ]);

      if (metricsResponse.success && metricsResponse.data) setMetrics(metricsResponse.data);
      if (tablesResponse.success && tablesResponse.data) setTables(tablesResponse.data);
      if (backupsResponse.success) {
        setRecentBackups(backupsResponse.data || []);
        setBackupMeta(backupsResponse.meta || null);
      }
      await fetchActivities();
    } catch (error) {
      console.error('Error fetching database data:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDatabaseData();
  }, []);

  useEffect(() => {
    if (loading) return;
    fetchActivities().catch((error) => console.error('Error fetching activities:', error));
  }, [activityScope, activityType, activityModule]);

  const handleExport = async () => {
    try {
      const response = await tier0API.exportDatabase();
      if (response.success) showSuccess("Success", response.message);
    } catch (error) {
      showError("Error", 'Failed to export database');
    }
  };

  const handleImport = async () => {
    try {
      const response = await tier0API.importDatabase();
      if (response.success) showSuccess("Success", response.message);
    } catch (error) {
      showError("Error", 'Failed to import database');
    }
  };

  useLiveRefresh(fetchDatabaseData);

  const k = metrics?.kpis || {};
  const latencyTone = (metrics?.db_latency_ms ?? 0) < 100 ? 'good' : (metrics?.db_latency_ms ?? 0) < 250 ? 'warn' : 'bad';
  const cacheTone = (metrics?.cache_hit_ratio ?? 0) >= 95 ? 'good' : (metrics?.cache_hit_ratio ?? 0) >= 85 ? 'warn' : 'bad';
  const connTone = (k.connection_utilization || 0) < 60 ? 'good' : (k.connection_utilization || 0) < 85 ? 'warn' : 'bad';

  const primaryKpis = useMemo(() => {
    if (!metrics) return [];
    return [
      { name: 'Database Size', value: metrics.database_size || '0 B', icon: HardDrive, color: 'purple', sub: `Indexes ${metrics.index_size || '—'}` },
      { name: 'Tracked Records', value: formatNumber(metrics.total_records), icon: Database, color: 'green', sub: `${metrics.total_tables || 0} public tables` },
      { name: 'Active Connections', value: `${metrics.active_connections || 0}`, icon: Activity, color: 'indigo', sub: `of ${metrics.max_connections || '—'} max · ${k.connection_utilization || 0}%` },
      { name: 'Cache Hit Ratio', value: `${metrics.cache_hit_ratio ?? 0}%`, icon: Gauge, color: 'teal', sub: 'Buffer cache efficiency' },
    ];
  }, [metrics, k.connection_utilization]);

  const growthKpis = useMemo(() => ([
    { name: 'Jobs (7d)', value: formatNumber(k.jobs_7d), change: k.jobs_7d_change, icon: Briefcase, color: 'indigo' },
    { name: 'Customers (7d)', value: formatNumber(k.customers_7d), change: k.customers_7d_change, icon: Users, color: 'green' },
    { name: 'Invoices (7d)', value: formatNumber(k.invoices_7d), change: k.invoices_7d_change, icon: FileText, color: 'blue' },
    { name: 'Activity (7d)', value: formatNumber(k.activity_7d), change: k.activity_7d_change, icon: Layers, color: 'purple' },
  ]), [k]);

  const tableSizeChart = useMemo(
    () => (metrics?.charts?.table_sizes || []).slice(0, 8).map((t) => ({
      name: t.name.length > 16 ? `${t.name.slice(0, 15)}…` : t.name,
      fullName: t.name,
      mb: Math.round(((t.size_bytes || 0) / (1024 * 1024)) * 100) / 100,
      records: t.records,
    })),
    [metrics]
  );

  const entityChart = useMemo(
    () => (metrics?.charts?.entity_records || []).map((e) => ({
      name: e.name,
      records: e.records,
    })),
    [metrics]
  );

  const moduleChart = metrics?.charts?.activity_by_module || [];
  const typeChart = metrics?.charts?.activity_by_type || [];
  const businessTypeChart = metrics?.charts?.activity_by_type_business || [];
  const growthChart = metrics?.charts?.growth_daily || [];
  const activityChart = metrics?.charts?.activity_daily || [];
  const connectionChart = metrics?.charts?.connections_by_state || [];
  const tupleOps = metrics?.charts?.tuple_ops || [];

  const filteredTables = useMemo(() => {
    const q = tableQuery.trim().toLowerCase();
    const list = q ? tables.filter((t) => t.name.toLowerCase().includes(q)) : tables;
    return showAllTables ? list : list.slice(0, 12);
  }, [tables, showAllTables, tableQuery]);

  if (loading) {
    return (
      <CrmSkeleton name="tier0-database-admin" loading layout="tier0-database-admin">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  return (
    <div className="tier0-page-container db-admin">
      <div className="tier0-page-header">
        <div className="tier0-page-header-content">
          <div className="tier0-page-title">
            <div style={{ background: 'linear-gradient(135deg, #4f46e5, #4338ca)' }}>
              <Database className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1>Database Admin</h1>
              <p>Live operations monitor for {metrics?.database_name || 'Postgres'}</p>
            </div>
          </div>
          <div className="db-admin-header-actions">
            <div className={`db-admin-live-pill ${latencyTone === 'bad' ? 'is-warn' : ''}`}>
              <span className="db-admin-live-dot" />
              Live · {metrics?.db_strategy || 'local'} · {metrics?.db_latency_ms ?? 0} ms
            </div>
            <button
              type="button"
              className="tier0-btn tier0-btn-secondary"
              onClick={() => fetchDatabaseData({ silent: true })}
              disabled={refreshing}
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'db-admin-spin' : ''}`} />
              Refresh
            </button>
            <button type="button" onClick={handleExport} className="tier0-btn tier0-btn-secondary">
              <Download className="w-4 h-4" /> Export
            </button>
            <button type="button" onClick={handleImport} className="tier0-btn tier0-btn-primary">
              <Upload className="w-4 h-4" /> Import
            </button>
          </div>
        </div>
      </div>

      <div className="tier0-page-content">
        <div className="db-admin-meta-strip">
          <div className="db-admin-meta-item">
            <Server className="w-3.5 h-3.5" />
            <span>{metrics?.pg_version || 'PostgreSQL'}</span>
          </div>
          <div className="db-admin-meta-item">
            <Building2 className="w-3.5 h-3.5" />
            <span>{metrics?.database_name || '—'}</span>
          </div>
          <div className="db-admin-meta-item">
            <Wifi className="w-3.5 h-3.5" />
            <span>Latency {metrics?.db_latency_ms ?? 0} ms</span>
          </div>
          <div className="db-admin-meta-item">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Updated {metrics?.generated_at ? new Date(metrics.generated_at).toLocaleTimeString() : '—'}</span>
          </div>
        </div>

        <h2 className="tier0-section-title">Core metrics</h2>
        <div className="db-admin-kpi-grid">
          {primaryKpis.map((metric) => {
            const Icon = metric.icon;
            return (
              <div key={metric.name} className="stat-card">
                <div className="stat-card-header">
                  <div className={`stat-icon ${metric.color}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
                <p className="stat-label">{metric.name}</p>
                <h3 className="stat-value">{metric.value}</h3>
                <p className="stat-subvalue">{metric.sub}</p>
              </div>
            );
          })}
        </div>

        <div className="db-admin-panel health-card db-admin-panel--spaced">
          <div className="health-card-header">
            <h3 className="health-card-title">Health meters</h3>
            <Gauge className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
          </div>
          <div className="db-admin-meters">
            <Meter label="Cache hit ratio" value={metrics?.cache_hit_ratio ?? 0} unit="%" tone={cacheTone} />
            <Meter label="Connection utilization" value={k.connection_utilization || 0} unit="%" tone={connTone} />
            <Meter
              label="DB latency"
              value={metrics?.db_latency_ms ?? 0}
              max={300}
              unit="ms"
              tone={latencyTone}
            />
            <Meter
              label="Rollback rate"
              value={
                (metrics?.transactions?.commits || 0) + (metrics?.transactions?.rollbacks || 0) > 0
                  ? Math.round(
                    ((metrics?.transactions?.rollbacks || 0) /
                      ((metrics?.transactions?.commits || 0) + (metrics?.transactions?.rollbacks || 0))) * 1000
                  ) / 10
                  : 0
              }
              unit="%"
              tone={(metrics?.transactions?.rollbacks || 0) > 0 ? 'warn' : 'good'}
            />
          </div>
        </div>

        <h2 className="tier0-section-title">Growth KPIs (7 days)</h2>
        <div className="db-admin-kpi-grid db-admin-kpi-grid--4">
          {growthKpis.map((metric) => {
            const Icon = metric.icon;
            const up = (Number(metric.change) || 0) >= 0;
            return (
              <div key={metric.name} className="stat-card">
                <div className="stat-card-header">
                  <div className={`stat-icon ${metric.color}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className={`stat-trend ${up ? 'positive' : 'negative'}`}>
                    <TrendingUp className={`w-3 h-3 ${up ? '' : 'db-admin-flip'}`} />
                    <span>{up ? '+' : ''}{metric.change ?? 0}%</span>
                  </div>
                </div>
                <p className="stat-label">{metric.name}</p>
                <h3 className="stat-value">{metric.value}</h3>
                <p className="stat-subvalue">vs prior 7 days</p>
              </div>
            );
          })}
        </div>

        <h2 className="tier0-section-title">Live graphs</h2>
        <div className="db-admin-chart-grid">
          <div className="health-card db-admin-panel db-admin-panel--wide">
            <div className="health-card-header">
              <div>
                <h3 className="health-card-title">Record growth</h3>
                <p className="db-admin-panel-sub">New jobs, customers, users & invoices · last 14 days</p>
              </div>
              <TrendingUp className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div className="db-admin-chart-box db-admin-chart-box--tall">
              {growthChart.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={growthChart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={shortDate} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                    <Tooltip content={<ChartTooltip />} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Area type="monotone" dataKey="jobs" name="Jobs" stroke={CHART.indigo} fill={CHART.indigo} fillOpacity={0.12} strokeWidth={2} />
                    <Line type="monotone" dataKey="customers" name="Customers" stroke={CHART.green} strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="invoices" name="Invoices" stroke={CHART.blue} strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="users" name="Users" stroke={CHART.amber} strokeWidth={2} dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart icon={TrendingUp} text="No growth data available" />
              )}
            </div>
          </div>

          <div className="health-card db-admin-panel">
            <div className="health-card-header">
              <div>
                <h3 className="health-card-title">Activity volume</h3>
                <p className="db-admin-panel-sub">Audit events per day</p>
              </div>
              <Activity className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div className="db-admin-chart-box">
              {activityChart.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={activityChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="dbActivityFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={CHART.violet} stopOpacity={0.35} />
                        <stop offset="95%" stopColor={CHART.violet} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={shortDate} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                    <Tooltip content={<ChartTooltip />} />
                    <Area type="monotone" dataKey="count" name="Events" stroke={CHART.violet} fill="url(#dbActivityFill)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart icon={Activity} text="No activity data" />
              )}
            </div>
          </div>
        </div>

        <div className="db-admin-chart-grid db-admin-chart-grid--3">
          <div className="health-card db-admin-panel">
            <div className="health-card-header">
              <div>
                <h3 className="health-card-title">Largest tables</h3>
                <p className="db-admin-panel-sub">By on-disk size</p>
              </div>
              <HardDrive className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div className="db-admin-chart-box">
              {tableSizeChart.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={tableSizeChart} layout="vertical" margin={{ top: 4, right: 12, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} unit=" MB" />
                    <YAxis type="category" dataKey="name" width={96} tick={{ fontSize: 10, fill: '#64748b' }} />
                    <Tooltip
                      formatter={(value, _n, item) => [`${value} MB · ${formatNumber(item?.payload?.records)} rows`, item?.payload?.fullName]}
                    />
                    <Bar dataKey="mb" name="Size" fill={CHART.indigo} radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart icon={HardDrive} text="No table size data" />
              )}
            </div>
          </div>

          <div className="health-card db-admin-panel">
            <div className="health-card-header">
              <div>
                <h3 className="health-card-title">Entity records</h3>
                <p className="db-admin-panel-sub">Live CRM table counts</p>
              </div>
              <Database className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div className="db-admin-chart-box">
              {entityChart.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={entityChart} margin={{ top: 8, right: 8, left: 0, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} interval={0} angle={-25} textAnchor="end" height={50} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                    <Tooltip content={<ChartTooltip />} />
                    <Bar dataKey="records" name="Records" fill={CHART.cyan} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart icon={Database} text="No entity data" />
              )}
            </div>
          </div>

          <div className="health-card db-admin-panel">
            <div className="health-card-header">
              <div>
                <h3 className="health-card-title">Connections</h3>
                <p className="db-admin-panel-sub">By session state</p>
              </div>
              <Link2 className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div className="db-admin-chart-box">
              {connectionChart.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={connectionChart} dataKey="count" nameKey="state" innerRadius={52} outerRadius={84} paddingAngle={2}>
                      {connectionChart.map((entry, index) => (
                        <Cell key={entry.state} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart icon={Link2} text="No connection data" />
              )}
            </div>
          </div>
        </div>

        <div className="db-admin-chart-grid db-admin-chart-grid--3">
          <div className="health-card db-admin-panel">
            <div className="health-card-header">
              <div>
                <h3 className="health-card-title">Activity by module</h3>
                <p className="db-admin-panel-sub">Last 14 days</p>
              </div>
              <Layers className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div className="db-admin-chart-box">
              {moduleChart.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={moduleChart} layout="vertical" margin={{ top: 4, right: 12, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                    <YAxis type="category" dataKey="module" width={88} tick={{ fontSize: 10, fill: '#64748b' }} />
                    <Tooltip content={<ChartTooltip />} />
                    <Bar dataKey="count" name="Events" fill={CHART.violet} radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart icon={Layers} text="No module activity" />
              )}
            </div>
          </div>

          <div className="health-card db-admin-panel">
            <div className="health-card-header">
              <div>
                <h3 className="health-card-title">All activity types</h3>
                <p className="db-admin-panel-sub">Includes login/logout · last 14 days</p>
              </div>
              <AlertTriangle className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div className="db-admin-chart-box">
              {typeChart.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={typeChart} margin={{ top: 8, right: 8, left: 0, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="type" tick={{ fontSize: 10, fill: '#64748b' }} interval={0} angle={-20} textAnchor="end" height={48} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                    <Tooltip content={<ChartTooltip />} />
                    <Bar dataKey="count" name="Events" fill={CHART.amber} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart icon={AlertTriangle} text="No activity types" />
              )}
            </div>
          </div>

          <div className="health-card db-admin-panel">
            <div className="health-card-header">
              <div>
                <h3 className="health-card-title">Business activity types</h3>
                <p className="db-admin-panel-sub">Excludes login/logout · last 14 days</p>
              </div>
              <Briefcase className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div className="db-admin-chart-box">
              {businessTypeChart.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={businessTypeChart} dataKey="count" nameKey="type" innerRadius={48} outerRadius={80} paddingAngle={2}>
                      {businessTypeChart.map((entry, index) => (
                        <Cell key={entry.type} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart icon={Briefcase} text="No business activity yet" />
              )}
            </div>
          </div>
        </div>

        <div className="db-admin-chart-grid">
          <div className="health-card db-admin-panel">
            <div className="health-card-header">
              <div>
                <h3 className="health-card-title">Tuple operations</h3>
                <p className="db-admin-panel-sub">Since DB stats reset</p>
              </div>
              <Table className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div className="db-admin-chart-box">
              {tupleOps.some((t) => t.value > 0) ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={tupleOps} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                    <Tooltip content={<ChartTooltip />} />
                    <Bar dataKey="value" name="Tuples" fill={CHART.green} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart icon={Table} text="No tuple stats yet" />
              )}
            </div>
          </div>
          <div className="health-card db-admin-panel">
            <div className="health-card-header">
              <h3 className="health-card-title">Recent backups</h3>
              <Download className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            {recentBackups.length > 0 ? (
              <div className="db-admin-feed">
                {recentBackups.map((backup, idx) => (
                  <div key={backup.id || idx} className="db-admin-feed-item">
                    <div>
                      <p className="db-admin-feed-title">{backup.name}</p>
                      <p className="db-admin-feed-meta">{backup.size}</p>
                    </div>
                    <span className={`db-admin-status ${backup.status === 'success' ? 'is-ok' : 'is-bad'}`}>
                      {backup.status}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="tier0-empty-state" style={{ padding: '1.5rem' }}>
                <Download className="w-9 h-9" />
                <p>No backups configured</p>
                <p>{backupMeta?.message || 'Connect a backup catalog to see history here'}</p>
              </div>
            )}
          </div>
        </div>

        <h2 className="tier0-section-title">Postgres runtime</h2>
        <div className="db-admin-runtime-grid">
          {[
            { label: 'Commits', value: metrics?.transactions?.commits },
            { label: 'Rollbacks', value: metrics?.transactions?.rollbacks },
            { label: 'Deadlocks', value: metrics?.transactions?.deadlocks },
            { label: 'Conflicts', value: metrics?.transactions?.conflicts },
            { label: 'Tuples fetched', value: metrics?.tuples?.fetched },
            { label: 'Tuples returned', value: metrics?.tuples?.returned },
            { label: 'Dead tuples', value: metrics?.dead_tuples },
            { label: 'Temp usage', value: metrics?.temp?.size || '0 B' },
          ].map((item) => (
            <div key={item.label} className="db-admin-runtime-card">
              <p>{item.label}</p>
              <strong>{typeof item.value === 'string' ? item.value : formatNumber(item.value)}</strong>
            </div>
          ))}
        </div>

        <h2 className="tier0-section-title">Tables</h2>
        <div className="tier0-table db-admin-table">
          <div className="db-admin-table-toolbar">
            <div>
              <h2>Schema inventory</h2>
              <p>{tables.length} public tables · sorted by size</p>
            </div>
            <div className="db-admin-table-toolbar__actions">
              <input
                type="search"
                className="db-admin-search"
                placeholder="Filter tables…"
                value={tableQuery}
                onChange={(e) => setTableQuery(e.target.value)}
              />
              <button
                type="button"
                className="tier0-btn tier0-btn-secondary"
                onClick={() => setShowAllTables((v) => !v)}
              >
                {showAllTables ? 'Show top 12' : `Show all (${tables.length})`}
              </button>
            </div>
          </div>
          {filteredTables.length === 0 ? (
            <div className="tier0-empty-state">
              <Table className="w-10 h-10" />
              <p>No tables match your filter</p>
            </div>
          ) : (
            <div className="db-admin-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Table</th>
                    <th className="is-center">Records</th>
                    <th className="is-center">Size</th>
                    <th className="is-center">Indexes</th>
                    <th className="is-center">Dead tuples</th>
                    <th className="is-center">Last maintained</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTables.map((table) => (
                    <tr key={table.name}>
                      <td>
                        <div className="db-admin-table-name">
                          <span className="db-admin-table-icon"><Table className="w-3.5 h-3.5" /></span>
                          <span>{table.name}</span>
                        </div>
                      </td>
                      <td className="is-center is-strong">{Number(table.records || 0).toLocaleString()}</td>
                      <td className="is-center"><span className="db-admin-chip">{table.size}</span></td>
                      <td className="is-center">{table.index_size || '—'}</td>
                      <td className="is-center">{formatNumber(table.dead_tuples)}</td>
                      <td className="is-center is-muted">
                        {table.updated ? new Date(table.updated).toLocaleString() : 'N/A'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <h2 className="tier0-section-title">All activities</h2>
        <div className="health-card db-admin-panel db-admin-panel--spaced">
          <div className="health-card-header">
            <div>
              <h3 className="health-card-title">Activity stream</h3>
              <p className="db-admin-panel-sub">
                Showing {recentQueries.length} of {formatNumber(activityMeta.total || recentQueries.length)} events
              </p>
            </div>
            <Activity className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
          </div>

          <div className="db-admin-activity-filters">
            <div className="db-admin-scope-tabs">
              {[
                { id: 'all', label: 'All' },
                { id: 'business', label: 'Operations' },
                { id: 'auth', label: 'Auth only' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`db-admin-scope-tab ${activityScope === tab.id ? 'is-active' : ''}`}
                  onClick={() => setActivityScope(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <select
              className="db-admin-search"
              value={activityType}
              onChange={(e) => setActivityType(e.target.value)}
            >
              <option value="all">All types</option>
              {(activityMeta.activity_types || []).map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
            <select
              className="db-admin-search"
              value={activityModule}
              onChange={(e) => setActivityModule(e.target.value)}
            >
              <option value="all">All modules</option>
              {(activityMeta.modules || []).map((mod) => (
                <option key={mod} value={mod}>{mod}</option>
              ))}
            </select>
          </div>

          {recentQueries.length > 0 ? (
            <div className="db-admin-activity-table-wrap">
              <table className="db-admin-activity-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>User</th>
                    <th>Type</th>
                    <th>Module</th>
                    <th>Action</th>
                    <th>Company</th>
                    <th>Tier</th>
                  </tr>
                </thead>
                <tbody>
                  {recentQueries.map((item) => {
                    const type = (item.activity_type || 'UNKNOWN').toUpperCase();
                    return (
                      <tr key={item.id}>
                        <td className="is-muted">
                          {item.timestamp ? new Date(item.timestamp).toLocaleString() : '—'}
                        </td>
                        <td>
                          <div className="db-admin-user-cell">
                            <strong>{item.user?.name || item.user?.email || 'System'}</strong>
                            {item.user?.email && item.user?.name ? (
                              <span>{item.user.email}</span>
                            ) : null}
                          </div>
                        </td>
                        <td>
                          <span className={`db-admin-action-pill ${ACTION_TONE[type] || ''}`}>
                            {type}
                          </span>
                        </td>
                        <td>{item.module || '—'}</td>
                        <td>{item.action || '—'}</td>
                        <td>{item.company?.name || '—'}</td>
                        <td>{item.tier_level != null ? `T${item.tier_level}` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="tier0-empty-state" style={{ padding: '1.5rem' }}>
              <Activity className="w-9 h-9" />
              <p>No activity for this filter</p>
              <p>Try All, or clear type/module filters</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DatabaseAdmin;
