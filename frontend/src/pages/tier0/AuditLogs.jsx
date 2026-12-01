import React, { useState, useEffect, useMemo } from 'react';
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { FileText, Search, Filter, Download, Eye, Calendar, Activity } from 'lucide-react';
import { tier0API } from '../../services/api';
import { showError, showInfo } from '../../components/shared/NotificationContainer';

const ACTION_COLORS = {
  create: { bg: '#dcfce7', text: '#166534' },
  read: { bg: '#dbeafe', text: '#1e40af' },
  update: { bg: '#fef9c3', text: '#854d0e' },
  delete: { bg: '#fee2e2', text: '#b91c1c' },
  login: { bg: '#e0e7ff', text: '#3730a3' },
  logout: { bg: '#e0e7ff', text: '#3730a3' },
  export: { bg: '#ede9fe', text: '#5b21b6' },
  import: { bg: '#ede9fe', text: '#5b21b6' },
  reset: { bg: '#ffedd5', text: '#c2410c' },
  bulk_update: { bg: '#fef9c3', text: '#854d0e' },
  clone: { bg: '#dbeafe', text: '#1e40af' },
};

const TIER_COLORS = {
  0: { bg: '#fee2e2', text: '#b91c1c' },
  1: { bg: '#fff7ed', text: '#c2410c' },
  2: { bg: '#dbeafe', text: '#1e40af' },
  3: { bg: '#f3e8ff', text: '#7c3aed' },
  4: { bg: '#dcfce7', text: '#166534' },
  5: { bg: '#f1f5f9', text: '#475569' },
  6: { bg: '#ecfeff', text: '#0e7490' },
  7: { bg: '#fdf2f8', text: '#9d174d' },
  8: { bg: '#f8fafc', text: '#334155' },
};

const AuditLogs = () => {
  const [logs, setLogs] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterAction, setFilterAction] = useState('all');
  const [filterModule, setFilterModule] = useState('all');
  const [filterScope, setFilterScope] = useState('all');
  const [dateRange, setDateRange] = useState('7d');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, pages: 1, limit: 100 });
  const [availableTypes, setAvailableTypes] = useState([]);
  const [availableModules, setAvailableModules] = useState([]);

  useEffect(() => {
    setPage(1);
  }, [filterAction, filterModule, filterScope, dateRange]);

  useEffect(() => {
    fetchLogs();
  }, [filterAction, filterModule, filterScope, dateRange, page]);

  const fetchLogs = async (opts = {}) => {
    try {
      const params = { page, limit: 100, scope: filterScope };
      if (filterAction !== 'all') params.activity_type = filterAction.toUpperCase();
      if (filterModule !== 'all') params.module = filterModule;

      if (dateRange !== 'all') {
        const now = new Date();
        let startDate;
        switch (dateRange) {
          case '7d': startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000); break;
          case '30d': startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000); break;
          case '90d': startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000); break;
          default: startDate = null;
        }
        if (startDate) params.start_date = startDate.toISOString();
      }

      const response = await tier0API.getAuditLogs(params);
      if (response.success && response.data) {
        const formattedLogs = response.data.map((log) => ({
          id: log.id,
          user: log.user?.email || log.user?.name || 'Unknown',
          tier: log.tier_level,
          action: (log.activity_type || 'unknown').toLowerCase(),
          activityType: (log.activity_type || 'UNKNOWN').toUpperCase(),
          module: log.module || 'N/A',
          details: log.action || 'No details',
          ip: log.ip_address || 'N/A',
          timestamp: log.created_at,
          company: log.company?.name || '—',
        }));

        setLogs(formattedLogs);
        setPagination(response.pagination || { total: formattedLogs.length, pages: 1, limit: 100 });

        setAvailableTypes((prev) => {
          const next = new Set(prev);
          formattedLogs.forEach((l) => next.add(l.activityType));
          return [...next].sort();
        });
        setAvailableModules((prev) => {
          const next = new Set(prev);
          formattedLogs.forEach((l) => {
            if (l.module && l.module !== 'N/A') next.add(l.module);
          });
          return [...next].sort();
        });
      }
    } catch (error) {
      console.error('Error fetching logs:', error);
    }
  };

  const filteredLogs = logs.filter((log) => {
    const q = searchTerm.toLowerCase();
    return (
      log.user.toLowerCase().includes(q) ||
      log.details.toLowerCase().includes(q) ||
      log.module.toLowerCase().includes(q) ||
      log.activityType.toLowerCase().includes(q) ||
      log.company.toLowerCase().includes(q)
    );
  });

  const summary = useMemo(() => {
    const counts = {};
    logs.forEach((l) => {
      counts[l.activityType] = (counts[l.activityType] || 0) + 1;
    });
    return counts;
  }, [logs]);

  const exportLogs = async () => {
    try {
      const params = { format: 'csv' };
      if (filterAction !== 'all') params.activity_type = filterAction.toUpperCase();
      if (filterModule !== 'all') params.module = filterModule;
      await tier0API.exportAuditLogs(params);
      showInfo("Info", 'Export functionality coming soon!');
    } catch (error) {
      console.error('Error exporting logs:', error);
      showError("Error", 'Failed to export logs');
    }
  };

  useLiveRefresh(fetchLogs);

  const typeOptions = useMemo(() => {
    const base = ['CREATE', 'UPDATE', 'DELETE', 'READ', 'LOGIN', 'LOGOUT', 'EXPORT', 'IMPORT', 'RESET', 'BULK_UPDATE', 'CLONE'];
    return [...new Set([...base, ...availableTypes])].sort();
  }, [availableTypes]);

  return (
    <div className="tier0-page-container">
      <div className="tier0-page-header">
        <div className="tier0-page-header-content">
          <div className="tier0-page-title">
            <div style={{ background: 'linear-gradient(135deg, #3b82f6, #6366f1)' }}>
              <FileText className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1>Audit Logs</h1>
              <p>Track all system activity and user actions</p>
            </div>
          </div>
          <button onClick={exportLogs} className="tier0-btn tier0-btn-secondary">
            <Download className="w-4 h-4" />
            Export
          </button>
        </div>
      </div>

      <div className="tier0-page-content">
        <h2 className="tier0-section-title">Summary</h2>
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-card-header">
              <div className="stat-icon blue"><FileText className="w-4 h-4" /></div>
            </div>
            <p className="stat-label">Loaded Logs</p>
            <h3 className="stat-value">{logs.length}</h3>
            <p className="stat-subvalue">{pagination.total || 0} total matching</p>
          </div>
          <div className="stat-card">
            <div className="stat-card-header">
              <div className="stat-icon green"><Eye className="w-4 h-4" /></div>
            </div>
            <p className="stat-label">Create</p>
            <h3 className="stat-value">{summary.CREATE || 0}</h3>
          </div>
          <div className="stat-card">
            <div className="stat-card-header">
              <div className="stat-icon purple"><Filter className="w-4 h-4" /></div>
            </div>
            <p className="stat-label">Update</p>
            <h3 className="stat-value">{summary.UPDATE || 0}</h3>
          </div>
          <div className="stat-card">
            <div className="stat-card-header">
              <div className="stat-icon indigo"><Activity className="w-4 h-4" /></div>
            </div>
            <p className="stat-label">Login / Logout</p>
            <h3 className="stat-value">{(summary.LOGIN || 0) + (summary.LOGOUT || 0)}</h3>
          </div>
          <div className="stat-card">
            <div className="stat-card-header">
              <div className="stat-icon red"><Calendar className="w-4 h-4" /></div>
            </div>
            <p className="stat-label">Delete</p>
            <h3 className="stat-value">{summary.DELETE || 0}</h3>
          </div>
          <div className="stat-card">
            <div className="stat-card-header">
              <div className="stat-icon amber"><Download className="w-4 h-4" /></div>
            </div>
            <p className="stat-label">Other types</p>
            <h3 className="stat-value">
              {Object.entries(summary).reduce((sum, [k, v]) => (
                ['CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT'].includes(k) ? sum : sum + v
              ), 0)}
            </h3>
          </div>
        </div>

        <h2 className="tier0-section-title">Activity log</h2>
        <div className="tier0-filters">
          <div className="tier0-search-container" style={{ flex: 1 }}>
            <Search className="tier0-search-icon" />
            <input
              type="text"
              placeholder="Search user, module, action, company..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="tier0-search-input"
            />
          </div>
          <select value={filterScope} onChange={(e) => setFilterScope(e.target.value)} className="tier0-filter-select">
            <option value="all">All activities</option>
            <option value="business">Operations only</option>
            <option value="auth">Auth only</option>
          </select>
          <select value={filterAction} onChange={(e) => setFilterAction(e.target.value)} className="tier0-filter-select">
            <option value="all">All types</option>
            {typeOptions.map((type) => (
              <option key={type} value={type.toLowerCase()}>{type}</option>
            ))}
          </select>
          <select value={filterModule} onChange={(e) => setFilterModule(e.target.value)} className="tier0-filter-select">
            <option value="all">All modules</option>
            {[
              'authentication', 'users', 'staff', 'companies', 'locations', 'jobs',
              'refunds', 'tier_permissions', 'database', 'audit_logs', 'settings', 'reports',
              ...availableModules,
            ].filter((v, i, arr) => arr.indexOf(v) === i).sort().map((mod) => (
              <option key={mod} value={mod}>{mod}</option>
            ))}
          </select>
          <select value={dateRange} onChange={(e) => setDateRange(e.target.value)} className="tier0-filter-select">
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
            <option value="all">All time</option>
          </select>
        </div>

        <div className="tier0-table">
          {filteredLogs.length === 0 ? (
            <div className="tier0-empty-state">
              <FileText className="w-10 h-10" />
              <p>No audit logs found</p>
              <p>{searchTerm || filterAction !== 'all' || filterModule !== 'all' ? 'Try adjusting your search or filters.' : 'No activity has been logged yet.'}</p>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>User</th>
                  <th style={{ textAlign: 'center' }}>Tier</th>
                  <th style={{ textAlign: 'center' }}>Type</th>
                  <th>Module</th>
                  <th>Details</th>
                  <th>Company</th>
                  <th>IP Address</th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map((log) => {
                  const actionColor = ACTION_COLORS[log.action] || { bg: '#f1f5f9', text: '#475569' };
                  const tierColor = TIER_COLORS[log.tier] || { bg: '#f1f5f9', text: '#475569' };
                  return (
                    <tr key={log.id}>
                      <td>
                        <div>
                          <p style={{ margin: 0, fontSize: '0.8125rem', fontWeight: 600, color: 'var(--t0-text)' }}>
                            {new Date(log.timestamp).toLocaleDateString()}
                          </p>
                          <p style={{ margin: 0, fontSize: '0.6875rem', color: 'var(--t0-text-muted)' }}>
                            {new Date(log.timestamp).toLocaleTimeString()}
                          </p>
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <div style={{
                            width: '1.75rem', height: '1.75rem', borderRadius: '6px',
                            background: 'linear-gradient(135deg, #3b82f6, #6366f1)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            color: '#fff', fontWeight: 700, fontSize: '0.6875rem', flexShrink: 0
                          }}>
                            {log.user.charAt(0).toUpperCase()}
                          </div>
                          <span style={{ fontSize: '0.8125rem', fontWeight: 500 }}>{log.user}</span>
                        </div>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span style={{
                          display: 'inline-block', padding: '0.2rem 0.5rem', borderRadius: '9999px',
                          fontSize: '0.6875rem', fontWeight: 700,
                          background: tierColor.bg, color: tierColor.text
                        }}>
                          T{log.tier}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span style={{
                          display: 'inline-block', padding: '0.2rem 0.5rem', borderRadius: '9999px',
                          fontSize: '0.6875rem', fontWeight: 700, textTransform: 'uppercase',
                          background: actionColor.bg, color: actionColor.text
                        }}>
                          {log.activityType}
                        </span>
                      </td>
                      <td>
                        <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--t0-text)' }}>{log.module}</span>
                      </td>
                      <td>
                        <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--t0-text-secondary)', maxWidth: '16rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={log.details}>
                          {log.details}
                        </p>
                      </td>
                      <td>
                        <span style={{ fontSize: '0.8125rem', color: 'var(--t0-text-secondary)' }}>{log.company}</span>
                      </td>
                      <td>
                        <span style={{
                          fontSize: '0.75rem', fontFamily: 'monospace',
                          color: 'var(--t0-text-muted)', background: '#f1f5f9',
                          padding: '0.2rem 0.5rem', borderRadius: '4px'
                        }}>
                          {log.ip}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div style={{ marginTop: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: '0.8125rem', color: 'var(--t0-text-muted)' }}>
            Showing <strong>{filteredLogs.length}</strong> on page <strong>{page}</strong> of <strong>{pagination.pages || 1}</strong>
          </span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              className="tier0-btn tier0-btn-secondary"
              style={{ padding: '0.4rem 0.75rem', fontSize: '0.8125rem' }}
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <button
              className="tier0-btn tier0-btn-secondary"
              style={{ padding: '0.4rem 0.75rem', fontSize: '0.8125rem' }}
              disabled={page >= (pagination.pages || 1)}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AuditLogs;
