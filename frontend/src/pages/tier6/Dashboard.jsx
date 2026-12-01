import React, { useState, useEffect, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import {
  FiPackage,
  FiTruck,
  FiAlertTriangle,
  FiShoppingCart,
  FiCheckCircle,
  FiFileText,
  FiRefreshCw,
  FiArrowUp,
  FiArrowDown,
  FiBox,
  FiExternalLink
} from "react-icons/fi";
import { formatStatusLabel } from "../../utils/formatStatusLabel";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import { useRefetchOnVisible } from "../../hooks/useRefetchOnVisible";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function StoreOwnerDashboard() {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState(null);
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");
  const [period, setPeriod] = useState("30d");
  const periodRef = useRef(period);
  periodRef.current = period;

  const fetchDashboardData = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier6/dashboard`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setDashboardData(response.data.data);
      }
    } catch (err) {
      console.error('Error fetching dashboard data:', err);
      if (!silent) setError('Failed to fetch dashboard data');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const fetchStats = useCallback(async (silent = false) => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier6/dashboard/stats?period=${periodRef.current}`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setStats(response.data.data);
      }
    } catch (err) {
      console.error('Error fetching stats:', err);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData(false);
  }, [fetchDashboardData]);

  useEffect(() => {
    fetchStats(false);
  }, [period, fetchStats]);

  useEffect(() => {
    const POLL_MS = 20000;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchDashboardData(true);
      fetchStats(true);
    }, POLL_MS);
    return () => clearInterval(id);
  }, [fetchDashboardData, fetchStats]);

  const refetchLive = useCallback(() => {
    fetchDashboardData(true);
    fetchStats(true);
  }, [fetchDashboardData, fetchStats]);
  useRefetchOnVisible(refetchLive);

  if (loading) {
    return (
      <CrmSkeleton name="tier6-dashboard" loading layout="tier6-dashboard">
        <div style={{ minHeight: "50vh", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  return (
    <div className="t6-container">
      {/* Header */}
      <div className="t6-header">
        <div className="t6-header-text">
          <h1>
            <FiPackage />
            Warehouse Dashboard
          </h1>
          <p>{dashboardData?.warehouse?.name || 'Your Warehouse'} — Inventory & Supply Management</p>
        </div>
        <div className="t6-header-actions">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="t6-select"
          >
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="90d">Last 90 Days</option>
          </select>
          <button className="t6-btn t6-btn-primary" onClick={() => { fetchDashboardData(false); fetchStats(false); }}>
            <FiRefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="t6-alert t6-alert-error">
          <FiAlertTriangle size={14} />
          <span>{error}</span>
        </div>
      )}

      {/* Stock Metrics */}
      <div className="t6-stats">
        <div className="t6-stat-card">
          <div className="t6-stat-icon info"><FiPackage size={16} /></div>
          <div>
            <div className="t6-stat-value">{dashboardData?.stockMetrics?.totalSkus || 0}</div>
            <div className="t6-stat-label">Total SKUs</div>
          </div>
        </div>
        <div className="t6-stat-card">
          <div className="t6-stat-icon success"><FiCheckCircle size={16} /></div>
          <div>
            <div className="t6-stat-value" style={{ color: '#059669' }}>{dashboardData?.stockMetrics?.availableStock || 0}</div>
            <div className="t6-stat-label">Available Stock</div>
          </div>
        </div>
        <div className="t6-stat-card">
          <div className="t6-stat-icon warning"><FiAlertTriangle size={16} /></div>
          <div>
            <div className="t6-stat-value" style={{ color: '#DC2626' }}>{dashboardData?.stockMetrics?.lowStockItems || 0}</div>
            <div className="t6-stat-label">Low Stock Items</div>
          </div>
        </div>
      </div>

      {/* Stock Movement Stats */}
      {stats && (
        <div className="t6-section" style={{ marginBottom: 12 }}>
          <div className="t6-section-header">
            <h3>Stock Movement ({period === '7d' ? 'Last 7 Days' : period === '30d' ? 'Last 30 Days' : 'Last 90 Days'})</h3>
          </div>
          <div style={{ padding: 12 }}>
            <div className="t6-movement-grid">
              <div className="t6-movement-card inbound">
                <FiArrowDown size={20} />
                <div>
                  <h4>Inbound</h4>
                  <span className="t6-mv-value">{stats.stockMovement?.inbound || 0}</span>
                </div>
              </div>
              <div className="t6-movement-card outbound">
                <FiArrowUp size={20} />
                <div>
                  <h4>Outbound</h4>
                  <span className="t6-mv-value">{stats.stockMovement?.outbound || 0}</span>
                </div>
              </div>
              <div className="t6-movement-card net">
                <FiPackage size={20} />
                <div>
                  <h4>Net Change</h4>
                  <span className={`t6-mv-value ${stats.stockMovement?.netChange >= 0 ? 't6-mv-positive' : 't6-mv-negative'}`}>
                    {stats.stockMovement?.netChange >= 0 ? '+' : ''}{stats.stockMovement?.netChange || 0}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Lists Section */}
      <div className="t6-dashboard-grid">
        {/* Low Stock Levels */}
        <div className="t6-section t6-section--wide">
          <div className="t6-section-header">
            <h3><FiAlertTriangle size={14} /> Low Stock Levels</h3>
            <Link to="/tier6/inventory" className="t6-section-link">
              View inventory <FiExternalLink size={12} />
            </Link>
          </div>
          <div className="t6-section-body">
            {dashboardData?.lowStockList?.length > 0 ? (
              <div className="t6-lowstock">
                <div className="t6-lowstock-head" role="row">
                  <div className="t6-lowstock-cell t6-lowstock-item" role="columnheader">Item</div>
                  <div className="t6-lowstock-cell t6-lowstock-code" role="columnheader">SKU</div>
                  <div className="t6-lowstock-cell t6-lowstock-num" role="columnheader">On hand</div>
                  <div className="t6-lowstock-cell t6-lowstock-num" role="columnheader">Min</div>
                  <div className="t6-lowstock-cell t6-lowstock-num" role="columnheader">Short</div>
                  <div className="t6-lowstock-cell t6-lowstock-status" role="columnheader">Status</div>
                </div>
                <ul className="t6-lowstock-list" role="rowgroup">
                  {dashboardData.lowStockList.map((item) => {
                    const onHand = Number(item.on_hand || 0);
                    const min = Number(item.min_stock_level || 0);
                    const deficit = Number(item.deficit || 0);
                    const skuCode = item.sku_code || item.code || item.sku?.code || "—";
                    const name = item.sku_name || item.name || item.sku?.name || skuCode || "SKU";

                    return (
                      <li key={item.id} className="t6-lowstock-row" role="row">
                        <div className="t6-lowstock-cell t6-lowstock-item" role="cell">
                          <span className="t6-lowstock-item-name">{name}</span>
                        </div>
                        <div className="t6-lowstock-cell t6-lowstock-code" role="cell">
                          <code className="inventory-sku-code">{skuCode}</code>
                        </div>
                        <div className="t6-lowstock-cell t6-lowstock-num" role="cell">{onHand}</div>
                        <div className="t6-lowstock-cell t6-lowstock-num" role="cell">{min}</div>
                        <div className="t6-lowstock-cell t6-lowstock-num" role="cell">
                          {deficit > 0 ? <span className="t6-lowstock-short">{deficit}</span> : "—"}
                        </div>
                        <div className="t6-lowstock-cell t6-lowstock-status" role="cell">
                          <span className="t6-badge t6-badge-warning">Low</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <div className="t6-empty">No low stock items</div>
            )}
          </div>
        </div>

        {/* Most Recent Purchase Orders */}
        <div className="t6-section">
          <div className="t6-section-header">
            <h3><FiShoppingCart size={14} /> Most Recent Purchase Orders</h3>
            <Link to="/tier6/purchase-orders" className="t6-section-link">
              View all <FiExternalLink size={12} />
            </Link>
          </div>
          <div className="t6-section-body">
            {dashboardData?.recentPurchaseOrders?.length > 0 ? (
              <ul className="t6-list">
                {dashboardData.recentPurchaseOrders.map(po => (
                  <li key={po.id}>
                    <div className="t6-list-row">
                      <span className="t6-list-title">{po.order_number || po.id?.slice(0, 8)}</span>
                      <span className={`t6-badge t6-badge-${po.status || 'draft'}`}>
                        {formatStatusLabel(po.status || 'draft')}
                      </span>
                    </div>
                    <div className="t6-list-meta">
                      <span>{po.vendor?.name || 'Vendor'}</span>
                      <span>{formatMoney(Number(po.total || 0))}</span>
                      <span>{new Date(po.created_at).toLocaleDateString()}</span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="t6-empty">No purchase orders yet</div>
            )}
          </div>
        </div>

        {/* Branch Orders (internal orders to this warehouse) */}
        <div className="t6-section">
          <div className="t6-section-header">
            <h3><FiTruck size={14} /> Branch Orders</h3>
            <Link to="/tier6/internal-orders" className="t6-section-link">
              View all <FiExternalLink size={12} />
            </Link>
          </div>
          <div className="t6-section-body">
            {dashboardData?.branchOrders?.length > 0 ? (
              <ul className="t6-list">
                {dashboardData.branchOrders.map(order => (
                  <li key={order.id}>
                    <div className="t6-list-row">
                      <span className="t6-list-title">{order.order_number || order.id?.slice(0, 8)}</span>
                      <span className={`t6-badge t6-badge-${order.status || 'draft'}`}>
                        {formatStatusLabel(order.status || '—')}
                      </span>
                    </div>
                    <div className="t6-list-meta">
                      <span>From: {order.requesting_location?.name || 'Branch'}</span>
                      <span>{formatMoney(Number(order.total_amount || 0))}</span>
                      <span>{new Date(order.created_at).toLocaleDateString()}</span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="t6-empty">No branch orders</div>
            )}
          </div>
        </div>

        {/* Pending Stock Transfers */}
        <div className="t6-section">
          <div className="t6-section-header">
            <h3><FiBox size={14} /> Pending Stock Transfers</h3>
          </div>
          <div className="t6-section-body">
            {dashboardData?.pendingStockTransfers?.length > 0 ? (
              <ul className="t6-list">
                {dashboardData.pendingStockTransfers.map(transfer => (
                  <li key={transfer.id}>
                    <div className="t6-list-row">
                      <span className="t6-list-title">{transfer.sku?.name || transfer.sku?.code || 'SKU'}</span>
                      <span className={`t6-badge t6-badge-${transfer.status || 'pending'}`}>{transfer.status || '—'}</span>
                    </div>
                    <div className="t6-list-meta">
                      <span>Qty: {transfer.qty}</span>
                      <span>To: {transfer.to_location?.name || '—'}</span>
                      <span>{new Date(transfer.created_at).toLocaleDateString()}</span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="t6-empty">No pending stock transfers</div>
            )}
          </div>
        </div>

        {/* Pending Bills */}
        <div className="t6-section">
          <div className="t6-section-header">
            <h3><FiFileText size={14} /> Pending Bills</h3>
          </div>
          <div className="t6-section-body">
            {dashboardData?.pendingBills?.length > 0 ? (
              <ul className="t6-list">
                {dashboardData.pendingBills.map(bill => (
                  <li key={bill.id}>
                    <div className="t6-list-row">
                      <span className="t6-list-title">{bill.bill_number || `Bill #${bill.id?.slice(0, 8)}`}</span>
                      <span className="t6-badge t6-badge-pending">{bill.status}</span>
                    </div>
                    <div className="t6-list-meta">
                      <span>{formatMoney(Number(bill.total_amount || 0))}</span>
                      <span>{new Date(bill.created_at).toLocaleDateString()}</span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="t6-empty">No pending bills</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
