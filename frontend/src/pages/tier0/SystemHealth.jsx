import React, { useState, useEffect } from 'react';
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { Activity, Server, Cpu, HardDrive, Wifi, AlertTriangle, CheckCircle } from 'lucide-react';
import { tier0API } from '../../services/api';
import CrmSkeleton from "../../components/shared/CrmSkeleton";

const SystemHealth = () => {
  const [loading, setLoading] = useState(true);
  const [systemMetrics, setSystemMetrics] = useState([]);
  const [systemStatus, setSystemStatus] = useState([]);
  const [recentAlerts, setRecentAlerts] = useState([]);
  const [overallStatus, setOverallStatus] = useState('operational');
  const [processUptime, setProcessUptime] = useState('');

  useEffect(() => {
    fetchSystemHealth();
  }, []);

  const fetchSystemHealth = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);

      const metricsResponse = await tier0API.getSystemHealthMetrics();
      if (metricsResponse.success && metricsResponse.data) {
        const data = metricsResponse.data;
        setOverallStatus(data.overall_status || 'operational');
        setProcessUptime(data.process_uptime || '');

        setSystemMetrics([
          { name: 'CPU Usage', value: data.cpu_usage ?? 0, unit: '%', status: (data.cpu_usage ?? 0) < 70 ? 'good' : 'warning', icon: Cpu },
          { name: 'Memory Usage', value: data.memory_usage ?? 0, unit: '%', status: (data.memory_usage ?? 0) < 80 ? 'good' : 'warning', icon: Server },
          { name: 'Disk Usage', value: data.disk_usage ?? 0, unit: '%', status: (data.disk_usage ?? 0) < 80 ? 'good' : 'warning', icon: HardDrive },
          { name: 'DB Latency', value: data.database_latency_ms ?? data.network_latency ?? 0, unit: 'ms', status: (data.database_latency_ms ?? data.network_latency ?? 0) < 200 ? 'good' : 'warning', icon: Wifi }
        ]);

        const services = data.services || {};
        setSystemStatus([
          {
            name: 'Database',
            status: services.database?.status || 'unknown',
            detail: services.database?.response_time || '—',
          },
          {
            name: 'API Server',
            status: services.api_server?.status || 'unknown',
            detail: services.api_server?.uptime || data.process_uptime || '—',
          },
          {
            name: 'Disk',
            status: services.storage?.status || 'unknown',
            detail: services.storage?.usage || (data.disk_usage != null ? `${data.disk_usage}%` : '—'),
          },
        ]);

        setRecentAlerts(Array.isArray(data.alerts) ? data.alerts.slice(0, 5) : []);
      }
    } catch (error) {
      console.error('Error fetching system health:', error);
      setOverallStatus('down');
    } finally {
      setLoading(false);
    }
  };

  const getMetricBarColor = (status) => {
    return status === 'good' ? '#22c55e' : status === 'warning' ? '#f59e0b' : '#ef4444';
  };

  const getMetricIconColor = (status) => {
    return status === 'good' ? 'green' : status === 'warning' ? 'amber' : 'red';
  };

  const getMetricBarWidth = (metric) => {
    if (metric.unit === 'ms') return Math.min(100, Number(metric.value) || 0);
    return Math.min(100, Number(metric.value) || 0);
  };

  const overallBadge = (() => {
    if (overallStatus === 'operational') {
      return { bg: '#dcfce7', border: '#86efac', color: '#166534', label: 'All Systems Operational' };
    }
    if (overallStatus === 'degraded') {
      return { bg: '#fefce8', border: '#fde68a', color: '#854d0e', label: 'Systems Degraded' };
    }
    return { bg: '#fee2e2', border: '#fecaca', color: '#b91c1c', label: 'Systems Down' };
  })();

  useLiveRefresh(fetchSystemHealth);

  if (loading) {
    return (
      <CrmSkeleton name="tier0-system-health" loading layout="tier0-system-health">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  return (
    <div className="tier0-page-container">
      {/* Header */}
      <div className="tier0-page-header">
        <div className="tier0-page-header-content">
          <div className="tier0-page-title">
            <div style={{ background: 'linear-gradient(135deg, #22c55e, #16a34a)' }}>
              <Activity className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1>System Health</h1>
              <p>Live server and database metrics{processUptime ? ` · API up ${processUptime}` : ''}</p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 0.875rem', background: overallBadge.bg, border: `1px solid ${overallBadge.border}`, borderRadius: '8px' }}>
            <div style={{
              width: '0.5rem',
              height: '0.5rem',
              background: overallStatus === 'operational' ? '#22c55e' : overallStatus === 'degraded' ? '#f59e0b' : '#ef4444',
              borderRadius: '50%'
            }}></div>
            <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: overallBadge.color }}>{overallBadge.label}</span>
          </div>
        </div>
      </div>

      <div className="tier0-page-content">
        {/* Metrics */}
        <h2 className="tier0-section-title">Metrics</h2>
        <div className="stats-grid">
          {systemMetrics.map((metric) => {
            const MetricIcon = metric.icon;
            return (
              <div key={metric.name} className="stat-card">
                <div className="stat-card-header">
                  <div className={`stat-icon ${getMetricIconColor(metric.status)}`}>
                    <MetricIcon className="w-4 h-4" />
                  </div>
                  {metric.status === 'good' ? (
                    <CheckCircle className="w-4 h-4" style={{ color: '#22c55e' }} />
                  ) : (
                    <AlertTriangle className="w-4 h-4" style={{ color: '#f59e0b' }} />
                  )}
                </div>
                <p className="stat-label">{metric.name}</p>
                <h3 className="stat-value">{metric.value}{metric.unit}</h3>
                <div style={{ width: '100%', height: '6px', background: '#f1f5f9', borderRadius: '3px', marginTop: '0.5rem' }}>
                  <div style={{
                    height: '6px', borderRadius: '3px', transition: 'width 0.3s',
                    width: `${getMetricBarWidth(metric)}%`, background: getMetricBarColor(metric.status)
                  }}></div>
                </div>
              </div>
            );
          })}
        </div>

        {/* System Status & Alerts */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }} className="tier0-two-col-grid content-grid">
          {/* System Status */}
          <div className="health-card" style={{ marginBottom: 0 }}>
            <div className="health-card-header">
              <h2 className="health-card-title">System Status</h2>
              <Activity className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
              {systemStatus.length > 0 ? systemStatus.map((item, index) => (
                <div key={index} style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '0.75rem 1rem', background: '#f8fafc', borderRadius: '8px',
                  border: '1px solid var(--t0-border-light)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{
                      width: '0.5rem', height: '0.5rem', borderRadius: '50%', flexShrink: 0,
                      background: item.status === 'operational' ? '#22c55e' : item.status === 'unknown' ? '#f59e0b' : '#ef4444'
                    }}></div>
                    <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--t0-text)' }}>{item.name}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <span style={{
                      fontSize: '0.6875rem', padding: '0.25rem 0.5rem', borderRadius: '9999px', fontWeight: 600,
                      background: item.status === 'operational' ? '#dcfce7' : item.status === 'unknown' ? '#fefce8' : '#fee2e2',
                      color: item.status === 'operational' ? '#166534' : item.status === 'unknown' ? '#854d0e' : '#b91c1c'
                    }}>
                      {item.status}
                    </span>
                    <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--t0-text)', minWidth: '3.5rem', textAlign: 'right' }}>
                      {item.detail}
                    </span>
                  </div>
                </div>
              )) : (
                <div className="tier0-empty-state" style={{ padding: '2rem' }}>
                  <Activity className="w-10 h-10" />
                  <p>No system status data available</p>
                </div>
              )}
            </div>
          </div>

          {/* Recent Alerts */}
          <div className="health-card" style={{ marginBottom: 0 }}>
            <div className="health-card-header">
              <h2 className="health-card-title">Live Alerts</h2>
              <AlertTriangle className="w-5 h-5" style={{ color: 'var(--t0-text-muted)' }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
              {recentAlerts.length > 0 ? recentAlerts.map((alert, index) => (
                <div key={alert.id || index} style={{
                  display: 'flex', alignItems: 'flex-start', gap: '0.75rem',
                  padding: '0.75rem 1rem', borderRadius: '8px',
                  border: '1px solid',
                  background: alert.type === 'error' ? '#fef2f2' : alert.type === 'warning' ? '#fefce8' : '#eff6ff',
                  borderColor: alert.type === 'error' ? '#fecaca' : alert.type === 'warning' ? '#fde68a' : '#bfdbfe'
                }}>
                  <div style={{
                    width: '0.5rem', height: '0.5rem', borderRadius: '50%', marginTop: '0.375rem', flexShrink: 0,
                    background: alert.type === 'error' ? '#ef4444' : alert.type === 'warning' ? '#f59e0b' : '#3b82f6'
                  }}></div>
                  <div style={{ flex: 1 }}>
                    <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: 600, color: 'var(--t0-text)' }}>{alert.message}</p>
                    <p style={{ margin: '0.25rem 0 0', fontSize: '0.75rem', color: 'var(--t0-text-muted)' }}>
                      {new Date(alert.timestamp).toLocaleString()}
                    </p>
                  </div>
                </div>
              )) : (
                <div className="tier0-empty-state" style={{ padding: '2rem' }}>
                  <CheckCircle className="w-10 h-10" />
                  <p>No active alerts</p>
                  <p>All live thresholds are within range</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SystemHealth;
