import React, { useState, useEffect } from 'react';
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { Link } from 'react-router-dom';
import {
  Building2, MapPin, Users, Activity, AlertCircle, TrendingUp,
  Database, Server, Shield, Clock, Crown, BarChart3, Briefcase,
  ArrowRight, CheckCircle, Zap
} from 'lucide-react';
import { tier0API } from '../../services/api';
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";

const Dashboard = () => {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const [stats, setStats] = useState({
    totalCompanies: 0,
    activeCompanies: 0,
    totalLocations: 0,
    totalUsers: 0,
    systemHealth: 0,
    dbStatus: 'unknown',
    apiStatus: 'unknown',
    diskStatus: 'unknown',
    activeJobs: 0,
    todayRevenue: 0,
    alerts: []
  });

  const [recentActivity, setRecentActivity] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);

      const [dashboardStatsResponse, healthResponse] = await Promise.all([
        tier0API.getDashboardStats(),
        tier0API.getSystemHealthMetrics().catch(() => null),
      ]);

      if (dashboardStatsResponse.success && dashboardStatsResponse.data) {
        const data = dashboardStatsResponse.data;
        const health = healthResponse?.success ? healthResponse.data : null;

        setStats({
          totalCompanies: data.companies?.total || 0,
          activeCompanies: data.companies?.active || 0,
          totalLocations: data.locations || 0,
          totalUsers: data.users || 0,
          systemHealth: health?.overall_score ?? 0,
          dbStatus: health?.services?.database?.status || 'unknown',
          apiStatus: health?.services?.api_server?.status || 'unknown',
          diskStatus: health?.services?.storage?.status || 'unknown',
          activeJobs: data.jobs?.active || 0,
          todayRevenue: 0,
          alerts: Array.isArray(health?.alerts) ? health.alerts : []
        });
      }

      const activitiesResponse = await tier0API.getRecentActivities({ limit: 5 });

      if (activitiesResponse.success && activitiesResponse.data) {
        const activities = activitiesResponse.data.map((activity, index) => {
          const timeAgo = getTimeAgo(activity.created_at);
          return {
            id: activity.id || index,
            action: `${activity.activity_type} ${activity.module}`,
            user: activity.user?.email || activity.user?.name || 'Unknown',
            details: activity.action || '',
            company: activity.company?.name || '',
            tier: activity.tier_level,
            time: timeAgo
          };
        });
        setRecentActivity(activities);
      }
    } catch (error) {
      console.error('Error fetching dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  const getTimeAgo = (dateString) => {
    if (!dateString) return 'recently';
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);

    if (diffMins < 1) return 'just now';
    if (diffMins < 60) return `${diffMins} min${diffMins > 1 ? 's' : ''} ago`;

    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;

    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
  };
  useLiveRefresh(fetchDashboardData);


  if (loading) {
    return (
      <CrmSkeleton name="tier0-dashboard" loading layout="tier0-dashboard">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  return (
    <div className="tier0-page-container tier0-dashboard">
      {/* Header */}
      <div className="tier0-page-header">
        <div className="tier0-page-header-content">
          <div className="tier0-page-title">
            <div style={{ background: 'linear-gradient(135deg, #7c3aed, #5b21b6)' }}>
              <Crown className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1>Superadmin Dashboard</h1>
              <p>System-wide overview and management</p>
            </div>
          </div>
          <div className="dashboard-status">
            <div className="status-indicator">
              <div className="status-dot"></div>
              <span>All Systems Operational</span>
            </div>
            <span className="dashboard-date">
              {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </span>
          </div>
        </div>
      </div>

      <div className="tier0-page-content">
        {/* Key Metrics */}
        <h2 className="tier0-section-title">Key metrics</h2>
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-card-header">
              <div className="stat-icon blue">
                <Building2 className="w-5 h-5" />
              </div>
              <div className="stat-trend positive">
                <TrendingUp className="w-3 h-3" />
                <span>5.2%</span>
              </div>
            </div>
            <p className="stat-label">Total Companies</p>
            <h3 className="stat-value">{stats.totalCompanies}</h3>
            <p className="stat-subvalue">{stats.activeCompanies} active</p>
          </div>

          <div className="stat-card">
            <div className="stat-card-header">
              <div className="stat-icon purple">
                <MapPin className="w-5 h-5" />
              </div>
              <div className="stat-trend positive">
                <TrendingUp className="w-3 h-3" />
                <span>3.8%</span>
              </div>
            </div>
            <p className="stat-label">Locations</p>
            <h3 className="stat-value">{stats.totalLocations}</h3>
            <p className="stat-subvalue">Across all companies</p>
          </div>

          <div className="stat-card">
            <div className="stat-card-header">
              <div className="stat-icon indigo">
                <Users className="w-5 h-5" />
              </div>
              <div className="stat-trend positive">
                <TrendingUp className="w-3 h-3" />
                <span>2.1%</span>
              </div>
            </div>
            <p className="stat-label">Total Users</p>
            <h3 className="stat-value">{stats.totalUsers}</h3>
            <p className="stat-subvalue">All tiers combined</p>
          </div>

          <div className="stat-card">
            <div className="stat-card-header">
              <div className="stat-icon green">
                <Briefcase className="w-5 h-5" />
              </div>
            </div>
            <p className="stat-label">Active Jobs</p>
            <h3 className="stat-value">{stats.activeJobs}</h3>
            <p className="stat-subvalue">Currently in progress</p>
          </div>
        </div>

        {/* System overview */}
        <h2 className="tier0-section-title">System overview</h2>
        <div className="content-grid">
          <div className="health-card">
            <div className="health-card-header">
              <h2 className="health-card-title">System Health</h2>
              <Shield className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div className="health-progress">
              <div className="health-progress-header">
                <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--t0-text-secondary)' }}>Overall Performance</span>
                <span style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--t0-text)' }}>{stats.systemHealth}%</span>
              </div>
              <div className="health-progress-bar">
                <div className="health-progress-fill" style={{ width: `${stats.systemHealth}%` }}></div>
              </div>
            </div>
            <div className="health-components">
              <div className="health-component">
                <Database className="health-component-icon" />
                <p style={{ margin: '0 0 0.125rem', fontSize: '0.75rem', fontWeight: 600, color: 'var(--t0-text-secondary)' }}>Database</p>
                <p style={{ margin: 0, fontSize: '0.6875rem', color: stats.dbStatus === 'operational' ? '#16a34a' : '#b91c1c', fontWeight: 600, textTransform: 'capitalize' }}>{stats.dbStatus}</p>
              </div>
              <div className="health-component">
                <Server className="health-component-icon" />
                <p style={{ margin: '0 0 0.125rem', fontSize: '0.75rem', fontWeight: 600, color: 'var(--t0-text-secondary)' }}>API Server</p>
                <p style={{ margin: 0, fontSize: '0.6875rem', color: stats.apiStatus === 'operational' ? '#16a34a' : '#b91c1c', fontWeight: 600, textTransform: 'capitalize' }}>{stats.apiStatus}</p>
              </div>
              <div className="health-component">
                <Shield className="health-component-icon" />
                <p style={{ margin: '0 0 0.125rem', fontSize: '0.75rem', fontWeight: 600, color: 'var(--t0-text-secondary)' }}>Disk</p>
                <p style={{ margin: 0, fontSize: '0.6875rem', color: stats.diskStatus === 'operational' ? '#16a34a' : '#b91c1c', fontWeight: 600, textTransform: 'capitalize' }}>{stats.diskStatus}</p>
              </div>
            </div>
          </div>

          <div className="revenue-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', opacity: 0.9 }}>
              <Zap className="w-4 h-4" />
              <span style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Today's Revenue</span>
            </div>
            <p className="revenue-value">{formatMoney(stats.todayRevenue)}</p>
            <p className="revenue-subtitle">All companies combined</p>
            <Link to="/tier0/analytics" className="revenue-button">
              <BarChart3 className="w-4 h-4" />
              View Full Analytics
            </Link>
          </div>
        </div>

        {/* Activity & alerts */}
        <h2 className="tier0-section-title">Activity & alerts</h2>
        <div className="bottom-grid">
          <div className="alerts-card">
            <div className="alerts-header">
              <h2 className="alerts-title">System Alerts</h2>
              <AlertCircle className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div>
              {stats.alerts.length > 0 ? (
                stats.alerts.map((alert) => (
                  <div key={alert.id} style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.75rem',
                    padding: '0.75rem',
                    marginBottom: '0.5rem',
                    borderRadius: 'var(--t0-radius-sm)',
                    background: alert.type === 'warning' ? '#fefce8' : alert.type === 'error' ? '#fef2f2' : '#f0fdf4',
                    border: `1px solid ${alert.type === 'warning' ? '#fde68a' : alert.type === 'error' ? '#fecaca' : '#bbf7d0'}`
                  }}>
                    <AlertCircle className="w-4 h-4" style={{ color: alert.type === 'warning' ? '#d97706' : alert.type === 'error' ? '#dc2626' : '#16a34a', flexShrink: 0, marginTop: '0.125rem' }} />
                    <div>
                      <p style={{ margin: 0, fontSize: '0.8125rem', fontWeight: 600, color: 'var(--t0-text)' }}>{alert.message}</p>
                      <p style={{ margin: '0.25rem 0 0', fontSize: '0.75rem', color: 'var(--t0-text-muted)' }}>{alert.time}</p>
                    </div>
                  </div>
                ))
              ) : (
                <div style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
                  <CheckCircle className="w-10 h-10" style={{ color: '#86efac', margin: '0 auto 0.75rem', display: 'block' }} />
                  <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: 600, color: 'var(--t0-text-secondary)' }}>No active alerts</p>
                  <p style={{ margin: '0.25rem 0 0', fontSize: '0.8125rem', color: 'var(--t0-text-muted)' }}>All systems running smoothly</p>
                </div>
              )}
            </div>
          </div>

          <div className="activity-card">
            <div className="activity-header">
              <h2 className="activity-title">Recent Activity</h2>
              <Clock className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div style={{ flex: 1, overflowY: 'auto' }}>
              {recentActivity.length > 0 ? (
                recentActivity.map((activity) => (
                  <div key={activity.id} className="activity-item">
                    <div className="activity-dot"></div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p className="activity-action">{activity.action}</p>
                      <p className="activity-details">
                        {activity.user || activity.details}
                        {activity.company && ` \u2022 ${activity.company}`}
                      </p>
                      <p className="activity-time">{activity.time}</p>
                    </div>
                  </div>
                ))
              ) : (
                <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--t0-text-muted)' }}>
                  <Clock className="w-10 h-10" style={{ opacity: 0.3, margin: '0 auto 0.75rem', display: 'block' }} />
                  <p style={{ margin: 0, fontSize: '0.875rem' }}>No recent activities</p>
                </div>
              )}
            </div>
            <div style={{ paddingTop: '1rem', borderTop: '1px solid var(--t0-border-light)', marginTop: '0.75rem' }}>
              <Link to="/tier0/audit-logs" className="activity-link">
                View All Activity <ArrowRight className="w-3.5 h-3.5" style={{ display: 'inline', verticalAlign: 'middle' }} />
              </Link>
            </div>
          </div>
        </div>

        {/* Quick actions */}
        <h2 className="tier0-section-title">Quick actions</h2>
        <div className="quick-actions">
          <Link to="/tier0/companies" className="quick-action-card">
            <div className="quick-action-icon" style={{ background: 'linear-gradient(135deg, #3b82f6, #2563eb)' }}>
              <Building2 className="w-5 h-5" />
            </div>
            <h3 className="quick-action-title">Manage Companies</h3>
            <p className="quick-action-description">Add, edit, or view companies</p>
          </Link>
          <Link to="/tier0/locations" className="quick-action-card">
            <div className="quick-action-icon" style={{ background: 'linear-gradient(135deg, #8b5cf6, #7c3aed)' }}>
              <MapPin className="w-5 h-5" />
            </div>
            <h3 className="quick-action-title">Manage Locations</h3>
            <p className="quick-action-description">Configure store locations</p>
          </Link>
          <Link to="/tier0/users" className="quick-action-card">
            <div className="quick-action-icon" style={{ background: 'linear-gradient(135deg, #6366f1, #4f46e5)' }}>
              <Users className="w-5 h-5" />
            </div>
            <h3 className="quick-action-title">User Management</h3>
            <p className="quick-action-description">Manage users and tiers</p>
          </Link>
          <Link to="/tier0/onboarding" className="quick-action-card">
            <div className="quick-action-icon" style={{ background: 'linear-gradient(135deg, #22c55e, #16a34a)' }}>
              <Zap className="w-5 h-5" />
            </div>
            <h3 className="quick-action-title">Onboard Company</h3>
            <p className="quick-action-description">Set up a new company via Excel</p>
          </Link>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
