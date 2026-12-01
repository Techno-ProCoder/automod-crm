import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import axios from "axios";
import {
  FiShoppingCart,
  FiPlus,
  FiX,
  FiAlertTriangle,
  FiCheckCircle,
  FiEye,
  FiRefreshCw,
  FiSave,
  FiTruck,
  FiPackage,
  FiClock,
  FiFilter,
  FiSearch,
  FiDownload
} from "react-icons/fi";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import InternalOrderBillModalContent from "../../components/internalOrders/InternalOrderBillModalContent";
import "../../components/internalOrders/InternalOrderDetailsModalLayout.css";
import { isWarehouseAddedLine, WarehouseAddedLineMark } from "../../components/internalOrders/WarehouseAddedLineMark";
import { formatStatusLabel } from "../../utils/formatStatusLabel";
import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";
import { moneyNumericProps } from "../../utils/numberInput";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const theme = {
  primary: "#FF7A00",
  textSecondary: "#4B4B4B",
  textPrimary: "#1A1A1A",
  error: "#DC2626",
  success: "#10B981",
};

export default function BranchInternalOrders() {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const [orders, setOrders] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [skus, setSkus] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Modal states
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [showReceiveModal, setShowReceiveModal] = useState(false);
  const [showBillModal, setShowBillModal] = useState(false);
  const [billData, setBillData] = useState(null);
  const [billLoading, setBillLoading] = useState(false);
  const [billError, setBillError] = useState(null);
  const [billInternalOrder, setBillInternalOrder] = useState(null);
  const [billDownloading, setBillDownloading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [receivedItems, setReceivedItems] = useState([]);
  const [createOrderSkuSearchTerm, setCreateOrderSkuSearchTerm] = useState("");
  const [noDeliveryCharges, setNoDeliveryCharges] = useState(false);
  const [userLocationIsFranchise, setUserLocationIsFranchise] = useState(false);

  const [formData, setFormData] = useState({
    fulfilling_location_id: "",
    priority: "normal",
    requested_delivery_date: "",
    notes: "",
    items: [{ sku_id: "", requested_qty: 1, unit_cost: 0, tax_rate: 0 }]
  });

  const fetchUserLocationFranchise = useCallback(async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier3/locations`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.data.success) {
        const locs = response.data.locations || [];
        const user = JSON.parse(localStorage.getItem('userData') || '{}');
        const locId = user.location_id || user.locationId || null;
        const mine = locs.find(l => String(l.id) === String(locId)) || locs[0];
        setUserLocationIsFranchise(!!mine?.is_franchise);
      }
    } catch (err) {
      console.error('Error fetching location:', err);
    }
  }, []);

  const skusFilteredForCreateOrder = useMemo(() => {
    const t = (createOrderSkuSearchTerm || '').toLowerCase().trim();
    let base = t
      ? skus.filter(sku =>
          `${sku.code || ''} ${sku.name || ''}`.toLowerCase().includes(t)
        )
      : skus;
    const ids = new Set(base.map(s => String(s.id)));
    formData.items.forEach(it => {
      if (!it.sku_id || ids.has(String(it.sku_id))) return;
      const full = skus.find(s => String(s.id) === String(it.sku_id));
      if (full) {
        base = [...base, full];
        ids.add(String(full.id));
      }
    });
    return base;
  }, [skus, createOrderSkuSearchTerm, formData.items]);

  const createOrderNeedsManagerApprovalNotice = useMemo(() => {
    const items = formData.items.filter(it => it.sku_id);
    return items.some(it => {
      const sku = skus.find(s => String(s.id) === String(it.sku_id));
      const min = sku?.min_quantity_ordered;
      if (min == null || min === '') return false;
      return Number(it.requested_qty) > Number(min);
    });
  }, [formData.items, skus]);

  const fetchOrders = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const params = new URLSearchParams();
      if (statusFilter) params.append('status', statusFilter);

      const response = await axios.get(`${API_URL}/tier3/internal-orders?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setOrders(response.data.internal_orders || []);
      }
    } catch (err) {
      console.error('Error fetching orders:', err);
      if (!silent) setError('Failed to fetch orders');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [statusFilter]);

  const fetchWarehouses = useCallback(async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier3/locations?is_warehouse=true`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setWarehouses(response.data.locations?.filter(l => l.is_warehouse) || []);
      }
    } catch (err) {
      console.error('Error fetching warehouses:', err);
    }
  }, []);

  const fetchSKUs = useCallback(async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier3/skus`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setSkus(response.data.skus || []);
      }
    } catch (err) {
      console.error('Error fetching SKUs:', err);
    }
  }, []);

  const fetchStats = useCallback(async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier3/internal-orders/stats`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setStats(response.data.stats);
      }
    } catch (err) {
      console.error('Error fetching stats:', err);
    }
  }, []);

  useEffect(() => {
    fetchWarehouses();
    fetchSKUs();
    fetchStats();
    fetchUserLocationFranchise();
  }, [fetchWarehouses, fetchSKUs, fetchStats, fetchUserLocationFranchise]);

  useEffect(() => {
    fetchOrders(false);
  }, [fetchOrders]);

  const fetchOrdersRef = useRef(fetchOrders);
  fetchOrdersRef.current = fetchOrders;
  const fetchStatsRef = useRef(fetchStats);
  fetchStatsRef.current = fetchStats;

  useEffect(() => {
    const POLL_MS = 20000;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchOrdersRef.current(true);
      fetchStatsRef.current();
    }, POLL_MS);
    return () => clearInterval(id);
  }, []);

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    if (formData.items.length === 0 || !formData.items[0].sku_id) {
      setError('Please add at least one item');
      return;
    }

    const subtotalCost = formData.items.reduce((sum, it) => sum + ((it.requested_qty || 0) * (Number(it.unit_cost) || 0)), 0);
    const taxTotal = formData.items.reduce((sum, it) => {
      const cost = (it.requested_qty || 0) * (Number(it.unit_cost) || 0);
      return sum + (cost * (parseFloat(it.tax_rate) || 0) / 100);
    }, 0);
    const total_amount = subtotalCost + taxTotal;

    try {
      const token = localStorage.getItem('accessToken');
      const payload = {
        ...formData,
        total_amount,
        no_delivery_charges: noDeliveryCharges && !userLocationIsFranchise
      };
      const response = await axios.post(
        `${API_URL}/tier3/internal-orders`,
        payload,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.success) {
        setSuccess('Stock request submitted for approval');
        setShowCreateModal(false);
        resetForm();
        fetchOrders(false);
        fetchStats();
        setTimeout(() => setSuccess(""), 3000);
      }
    } catch (err) {
      console.error('Error creating order:', err);
      setError(err.response?.data?.message || 'Failed to create stock request');
      setTimeout(() => setError(""), 3000);
    }
  };

  const resetForm = () => {
    setFormData({
      fulfilling_location_id: warehouses[0]?.id || "",
      priority: "normal",
      requested_delivery_date: "",
      notes: "",
      items: [{ sku_id: "", requested_qty: 1, unit_cost: 0, tax_rate: 0 }]
    });
    setCreateOrderSkuSearchTerm("");
    setNoDeliveryCharges(false);
  };

  const addItem = () => {
    setFormData({
      ...formData,
      items: [...formData.items, { sku_id: "", requested_qty: 1, unit_cost: 0, tax_rate: 0 }]
    });
  };

  const removeItem = (index) => {
    if (formData.items.length > 1) {
      setFormData({
        ...formData,
        items: formData.items.filter((_, i) => i !== index)
      });
    }
  };

  const updateItem = (index, field, value) => {
    const newItems = [...formData.items];
    newItems[index][field] = value;

    if (field === 'sku_id') {
      const sku = skus.find(s => String(s.id) === String(value));
      if (sku) {
        newItems[index].unit_cost = sku.cost ?? 0;
        newItems[index].tax_rate = parseFloat(sku.tax_rate) || 0;
      }
    }

    setFormData({ ...formData, items: newItems });
  };

  const handleViewOrder = (order) => {
    setSelectedOrder(order);
    setShowViewModal(true);
  };

  const handleViewBill = async () => {
    if (!selectedOrder) return;
    setShowBillModal(true);
    setBillData(null);
    setBillInternalOrder(null);
    setBillError(null);
    setBillLoading(true);
    try {
      const token = localStorage.getItem('accessToken');
      const [receiptRes, orderRes] = await Promise.all([
        axios.get(`${API_URL}/tier3/internal-orders/${selectedOrder.id}/receipt`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        axios.get(`${API_URL}/tier3/internal-orders/${selectedOrder.id}`, {
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => ({ data: {} }))
      ]);
      const data = receiptRes.data;
      if (data.success) setBillData(data.receipt);
      else setBillError(data.message || 'Failed to load bill');
      const io = data.internal_order || (orderRes.data?.success ? orderRes.data.internal_order : null);
      setBillInternalOrder(io || null);
    } catch (err) {
      setBillError(err.response?.data?.message || 'No bill yet. Bill is sent after the warehouse ships the order.');
    } finally {
      setBillLoading(false);
    }
  };

  const handleDownloadBillPdf = async () => {
    if (!selectedOrder?.id) return;
    setBillDownloading(true);
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier3/internal-orders/${selectedOrder.id}/receipt/pdf`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob'
      });
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', (billData?.receipt_number || `bill-${selectedOrder.id}`).replace(/\s/g, '-') + '.pdf');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to download PDF');
      setTimeout(() => setError(''), 3000);
    } finally {
      setBillDownloading(false);
    }
  };

  const closeBillModal = () => {
    setShowBillModal(false);
    setBillInternalOrder(null);
  };

  const handleStartReceive = (order) => {
    setSelectedOrder(order);
    const items = (order.internal_order_items || []).map(item => ({
      id: item.id,
      sku_id: item.sku_id,
      sku_code: item.skus?.code,
      sku_name: item.skus?.name,
      shipped_qty: item.shipped_qty || item.approved_qty || item.requested_qty,
      received_qty: item.shipped_qty || item.approved_qty || item.requested_qty
    }));
    setReceivedItems(items);
    setShowReceiveModal(true);
  };

  const handleReceiveOrder = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.post(
        `${API_URL}/tier3/internal-orders/${selectedOrder.id}/receive`,
        { received_items: receivedItems },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.success) {
        setSuccess('Order received and stock updated');
        setShowReceiveModal(false);
        fetchOrders(false);
        fetchStats();
        setTimeout(() => setSuccess(""), 3000);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to receive order');
      setTimeout(() => setError(""), 3000);
    }
  };

  const getStatusBadgeClass = (status) => {
    switch (status) {
      case 'draft': return 'status-draft';
      case 'submitted': return 'status-submitted';
      case 'pending_tier2': case 'pending_tier1': case 'pending_tier1a': return 'status-pending';
      case 'approved': return 'status-approved';
      case 'processing': case 'packed': return 'status-processing';
      case 'shipped': return 'status-shipped';
      case 'delivered': return 'status-delivered';
      case 'received': case 'completed': return 'status-received';
      case 'rejected': return 'status-rejected';
      default: return '';
    }
  };

  const getStatusLabel = (status) => formatStatusLabel(status);

  return (
    <div className="internal-orders-page">
      {/* Header */}
      <div className="page-header">
        <div className="header-content">
          <h1>
            <FiShoppingCart className="header-icon" />
            Stock Requests
          </h1>
          <p>Request stock from warehouse for your branch</p>
        </div>
        <div className="header-actions">
          <button className="btn btn-primary" onClick={() => setShowCreateModal(true)}>
            <FiPlus /> New Request
          </button>
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div className="alert alert-error">
          <FiAlertTriangle />
          <span>{error}</span>
          <button onClick={() => setError("")}><FiX /></button>
        </div>
      )}
      {success && (
        <div className="alert alert-success">
          <FiCheckCircle />
          <span>{success}</span>
          <button onClick={() => setSuccess("")}><FiX /></button>
        </div>
      )}

      {/* Stats */}
      {stats && (
        <div className="stats-grid">
          <div className="stat-card">
            <FiClock className="stat-icon" />
            <div className="stat-content">
              <h3>{stats.pending_approval || 0}</h3>
              <p>Pending Approval</p>
            </div>
          </div>
          <div className="stat-card success">
            <FiCheckCircle className="stat-icon" />
            <div className="stat-content">
              <h3>{stats.approved || 0}</h3>
              <p>Approved</p>
            </div>
          </div>
          <div className="stat-card info">
            <FiTruck className="stat-icon" />
            <div className="stat-content">
              <h3>{stats.shipped || 0}</h3>
              <p>In Transit</p>
            </div>
          </div>
          <div className="stat-card primary">
            <FiPackage className="stat-icon" />
            <div className="stat-content">
              <h3>{stats.received || 0}</h3>
              <p>Received</p>
            </div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="filters-section">
        <div className="filter-group">
          <FiFilter />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="filter-select"
          >
            <option value="">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="pending_tier2,pending_tier1,pending_tier1a">Pending Approval</option>
            <option value="approved">Approved</option>
            <option value="processing,packed">Processing</option>
            <option value="shipped">Shipped</option>
            <option value="received">Received</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
        <button className="btn btn-secondary" onClick={() => fetchOrders(false)}>
          <FiRefreshCw /> Refresh
        </button>
      </div>

      {/* Orders Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Order #</th>
              <th>Warehouse</th>
              <th>Items</th>
              <th>Total</th>
              <th>Status</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="7" className="text-center" style={{ padding: 0 }}>
                  <CrmSkeleton name="tier3-internal-orders-table" loading layout="tier3-internal-orders-table">
                    <div style={{ minHeight: 240, width: "100%" }} />
                  </CrmSkeleton>
                </td>
              </tr>
            ) : orders.length === 0 ? (
              <tr>
                <td colSpan="7" className="text-center">No stock requests found</td>
              </tr>
            ) : (
              orders.map(order => (
                <tr key={order.id}>
                  <td data-label="Order #">
                    <strong>{order.order_number}</strong>
                  </td>
                  <td data-label="Warehouse">
                    {order.fulfilling_location?.name || '-'}
                  </td>
                  <td data-label="Items">
                    {order.internal_order_items?.length || 0} items
                  </td>
                  <td data-label="Total">
                    {formatMoney(Number(order.total_amount || 0))}
                  </td>
                  <td data-label="Status">
                    <span className={`status-badge ${getStatusBadgeClass(order.status)}`}>
                      {getStatusLabel(order.status)}
                    </span>
                  </td>
                  <td data-label="Created">
                    {new Date(order.created_at).toLocaleDateString()}
                  </td>
                  <td data-label="Actions">
                    <div className="action-buttons">
                      <button
                        className="btn-icon"
                        onClick={() => handleViewOrder(order)}
                        title="View Details"
                      >
                        <FiEye />
                      </button>
                      
                      {(order.status === 'shipped' || order.status === 'delivered') && (
                        <button
                          className="btn-icon btn-receive"
                          onClick={() => handleStartReceive(order)}
                          title="Receive Order"
                        >
                          <FiPackage />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create Order Modal */}
      {showCreateModal && (
        <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="modal-content large" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Request Stock from Warehouse</h2>
              <button className="modal-close" onClick={() => setShowCreateModal(false)}>
                <FiX />
              </button>
            </div>
            <form onSubmit={handleCreateOrder}>
              <div className="modal-body">
                <div className="form-row">
                  <div className="form-group">
                    <label>Warehouse</label>
                    <select
                      value={formData.fulfilling_location_id}
                      onChange={(e) => setFormData({ ...formData, fulfilling_location_id: e.target.value })}
                    >
                      <option value="">Auto-select Warehouse</option>
                      {warehouses.map(wh => (
                        <option key={wh.id} value={wh.id}>{wh.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Priority</label>
                    <select
                      value={formData.priority}
                      onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                    >
                      <option value="low">Low</option>
                      <option value="normal">Normal</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label>Requested Delivery Date</label>
                  <input
                    type="date"
                    value={formData.requested_delivery_date}
                    onChange={(e) => setFormData({ ...formData, requested_delivery_date: e.target.value })}
                  />
                </div>

                <div className="items-section">
                  <div className="items-header">
                    <h3>Items</h3>
                    <button type="button" className="btn btn-sm" onClick={addItem}>
                      <FiPlus /> Add Item
                    </button>
                  </div>
                  <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                    <label style={{ fontSize: '0.8rem' }}>Search SKUs</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                      <FiSearch size={16} color="#6B7280" />
                      <input
                        type="text"
                        value={createOrderSkuSearchTerm}
                        onChange={(e) => setCreateOrderSkuSearchTerm(e.target.value)}
                        placeholder="Filter by code or name…"
                        style={{ flex: 1, padding: '8px 10px', borderRadius: '6px', border: '1px solid #E5E5E5', fontSize: '0.85rem' }}
                      />
                      {createOrderSkuSearchTerm && (
                        <button type="button" className="btn-remove" onClick={() => setCreateOrderSkuSearchTerm('')} aria-label="Clear SKU search">
                          <FiX />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className={`items-table-wrap ${TIER1_TABLE_SCROLL}`} style={{ overflowX: 'auto', marginBottom: '1rem' }}>
                    <table className="items-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid #E5E5E5' }}>
                          <th style={{ textAlign: 'left', padding: '8px' }}>SKU</th>
                          <th style={{ padding: '8px', width: '80px' }}>Qty</th>
                          <th style={{ padding: '8px', width: '100px' }}>{`Unit cost (${getCurrSym()})`}</th>
                          <th style={{ padding: '8px', width: '70px' }}>Tax %</th>
                          <th style={{ padding: '8px', width: '40px' }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {formData.items.map((item, index) => {
                          const cost = (item.requested_qty || 0) * (Number(item.unit_cost) || 0);
                          const taxRate = parseFloat(item.tax_rate) || 0;
                          const lineTax = cost * taxRate / 100;
                          const lineTotal = cost + lineTax;
                          return (
                            <tr key={index} style={{ borderBottom: '1px solid #F3F4F6' }}>
                              <td style={{ padding: '8px' }}>
                                <select
                                  value={item.sku_id}
                                  onChange={(e) => updateItem(index, 'sku_id', e.target.value)}
                                  required
                                  style={{ width: '100%', padding: '6px 8px', borderRadius: '4px', border: '1px solid #E5E5E5' }}
                                >
                                  <option value="">Select SKU</option>
                                  {skusFilteredForCreateOrder.map(sku => (
                                    <option key={sku.id} value={sku.id}>{sku.code} - {sku.name}</option>
                                  ))}
                                </select>
                              </td>
                              <td style={{ padding: '8px' }}>
                                <input type="number" value={item.requested_qty} onChange={(e) => updateItem(index, 'requested_qty', parseFloat(e.target.value) || 0)} min="0.01" step="0.01" required style={{ width: '100%', maxWidth: '70px', padding: '6px', borderRadius: '4px', border: '1px solid #E5E5E5', textAlign: 'center' }} />
                              </td>
                              <td style={{ padding: '8px' }}>
                                <input type="number" {...moneyNumericProps} value={item.unit_cost || ''} onChange={(e) => updateItem(index, 'unit_cost', parseFloat(e.target.value) || 0)} min="0" step="0.01" style={{ width: '100%', maxWidth: '90px', padding: '6px', borderRadius: '4px', border: '1px solid #E5E5E5', textAlign: 'center' }} />
                              </td>
                              <td style={{ padding: '8px' }}>
                                <input type="number" {...moneyNumericProps} value={item.tax_rate || ''} onChange={(e) => updateItem(index, 'tax_rate', parseFloat(e.target.value) || 0)} min="0" step="0.01" placeholder="0" style={{ width: '100%', maxWidth: '55px', padding: '6px', borderRadius: '4px', border: '1px solid #E5E5E5', textAlign: 'center' }} />
                              </td>
                              <td style={{ padding: '8px' }}>
                                {formData.items.length > 1 && (
                                  <button type="button" className="btn-remove" onClick={() => removeItem(index)}><FiX /></button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {formData.items.some(it => it.sku_id) && (() => {
                    const subtotalCost = formData.items.reduce((sum, it) => sum + ((it.requested_qty || 0) * (Number(it.unit_cost) || 0)), 0);
                    const taxTotal = formData.items.reduce((sum, it) => {
                      const cost = (it.requested_qty || 0) * (Number(it.unit_cost) || 0);
                      return sum + (cost * (parseFloat(it.tax_rate) || 0) / 100);
                    }, 0);
                    const grandTotal = subtotalCost + taxTotal;
                    return (
                      <div style={{ background: '#F9F9F9', borderRadius: '8px', padding: '12px', marginTop: '12px', border: '1px solid #E5E5E5' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '6px' }}><span>Subtotal (cost):</span><span>{formatMoney(subtotalCost)}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '6px' }}><span>Tax:</span><span>{formatMoney(taxTotal)}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '14px', paddingTop: '8px', borderTop: '1px solid #E5E5E5' }}><span>Grand Total:</span><span style={{ color: '#FF7A00' }}>{formatMoney(grandTotal)}</span></div>
                      </div>
                    );
                  })()}
                </div>

                <div className="form-group">
                  <label>Notes</label>
                  <textarea
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="Additional notes..."
                    rows="2"
                  />
                </div>

                {!userLocationIsFranchise && (
                  <div className="form-group" style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '10px 12px', background: '#F9FAFB', borderRadius: '8px', border: '1px solid #E5E5E5' }}>
                    <input
                      type="checkbox"
                      id="t3-io-no-delivery"
                      checked={noDeliveryCharges}
                      onChange={(e) => setNoDeliveryCharges(e.target.checked)}
                      style={{ marginTop: '3px' }}
                    />
                    <label htmlFor="t3-io-no-delivery" style={{ cursor: 'pointer', fontSize: '0.85rem', lineHeight: 1.4 }}>
                      No delivery charges (request $0 shipping for this order)
                    </label>
                  </div>
                )}

                {createOrderNeedsManagerApprovalNotice && (
                  <div className="approval-notice">
                    <FiAlertTriangle />
                    <span>This request will be submitted for manager approval.</span>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowCreateModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  <FiSave /> Submit Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Order Modal */}
      {showViewModal && selectedOrder && (
        <div className="modal-overlay" onClick={() => setShowViewModal(false)}>
          <div className="modal-content large" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Order Details - {selectedOrder.order_number}</h2>
              <button className="modal-close" onClick={() => setShowViewModal(false)}>
                <FiX />
              </button>
            </div>
            <div className="modal-body">
              <div className="order-details">
                <div className="detail-row">
                  <label>Status:</label>
                  <span className={`status-badge ${getStatusBadgeClass(selectedOrder.status)}`}>
                    {getStatusLabel(selectedOrder.status)}
                  </span>
                </div>
                <div className="detail-row">
                  <label>Warehouse:</label>
                  <span>{selectedOrder.fulfilling_location?.name || '-'}</span>
                </div>
                <div className="detail-row">
                  <label>Priority:</label>
                  <span className="priority-badge">{selectedOrder.priority}</span>
                </div>
                <div className="detail-row">
                  <label>Total:</label>
                  <span>{formatMoney(Number(selectedOrder.total_amount || 0))}</span>
                </div>
              </div>

              <h3>Items</h3>
              <table className="items-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Item</th>
                    <th>Requested</th>
                    <th>Approved</th>
                    <th>Shipped</th>
                    <th>Received</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedOrder.internal_order_items?.map((item, idx) => (
                    <tr key={idx} className={isWarehouseAddedLine(item) ? "iod-line--warehouse-added" : undefined}>
                      <td>{item.skus?.code || '-'}</td>
                      <td>
                        <span style={{ display: "block" }}>{item.skus?.name || '-'}</span>
                        {isWarehouseAddedLine(item) ? <WarehouseAddedLineMark compact /> : null}
                      </td>
                      <td>{item.requested_qty}</td>
                      <td>{item.approved_qty || '-'}</td>
                      <td>{item.shipped_qty || '-'}</td>
                      <td>{item.received_qty || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowViewModal(false)}>
                Close
              </button>
              <button className="btn btn-primary" onClick={handleViewBill} style={{ marginLeft: 8 }}>
                View Bill
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bill / Receipt Modal */}
      {showBillModal && (
        <div className="modal-overlay" onClick={closeBillModal}>
          <div className="modal-content iod-bill-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Bill / Receipt</h2>
              <button className="modal-close" onClick={closeBillModal}><FiX /></button>
            </div>
            <div className="modal-body iod-bill-modal-body">
              {billLoading && (
                <CrmSkeleton name="tier3-internal-orders-bill" loading layout="tier3-internal-orders-bill">
                  <div style={{ minHeight: 160, width: "100%" }} />
                </CrmSkeleton>
              )}
              {billError && <div style={{ padding: 16, color: theme.error, textAlign: 'center' }}>{billError}</div>}
              {billData && !billLoading && (
                <InternalOrderBillModalContent
                  billData={billData}
                  internalOrder={billInternalOrder}
                  formatMoney={(n) => formatMoney(Number(n || 0))}
                  palette={{
                    primary: theme.primary,
                    textSecondary: theme.textSecondary,
                    textPrimary: theme.textPrimary,
                    success: theme.success,
                  }}
                />
              )}
            </div>
            <div className="modal-footer">
              {billData && !billLoading && (
                <button type="button" className="btn btn-primary" onClick={handleDownloadBillPdf} disabled={billDownloading} style={{ marginRight: 8 }}>
                  {billDownloading ? '...' : <><FiDownload size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} /> PDF</>}
                </button>
              )}
              <button className="btn btn-secondary" onClick={closeBillModal}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Receive Order Modal */}
      {showReceiveModal && selectedOrder && (
        <div className="modal-overlay" onClick={() => setShowReceiveModal(false)}>
          <div className="modal-content large" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Receive Order - {selectedOrder.order_number}</h2>
              <button className="modal-close" onClick={() => setShowReceiveModal(false)}>
                <FiX />
              </button>
            </div>
            <div className="modal-body">
              <div className="receive-notice">
                <FiAlertTriangle />
                <span>Verify received quantities. Stock will be added to your inventory upon confirmation.</span>
              </div>

              <table className="items-table editable">
                <thead>
                  <tr>
                    <th>SKU Code</th>
                    <th>Item Name</th>
                    <th>Shipped</th>
                    <th>Received Qty</th>
                  </tr>
                </thead>
                <tbody>
                  {receivedItems.map((item, idx) => (
                    <tr key={idx}>
                      <td>{item.sku_code}</td>
                      <td>{item.sku_name}</td>
                      <td>{item.shipped_qty}</td>
                      <td>
                        <input
                          type="number"
                          value={item.received_qty}
                          onChange={(e) => {
                            const newItems = [...receivedItems];
                            newItems[idx].received_qty = Number(e.target.value);
                            setReceivedItems(newItems);
                          }}
                          min="0"
                          max={item.shipped_qty}
                          className="qty-input"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowReceiveModal(false)}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={handleReceiveOrder}>
                <FiCheckCircle /> Confirm Receipt
              </button>
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        .internal-orders-page {
          padding: 1rem;
          max-width: 1400px;
          margin: 0 auto;
          background: #FFFFFF;
        }

        .page-header {
          background: #FFFFFF;
          border: 1px solid #E5E5E5;
          border-radius: 10px;
          padding: 1rem 1.5rem;
          margin-bottom: 1rem;
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 1rem;
        }

        .header-content h1 {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          font-size: 18px;
          font-weight: 700;
          color: #1A1A1A;
          margin: 0;
        }

        .header-icon { color: #FF7A00; }

        .header-content p {
          color: #4B4B4B;
          margin: 2px 0 0 0;
          font-size: 11px;
          font-weight: 500;
        }

        .alert {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          padding: 0.75rem 1rem;
          border-radius: 6px;
          margin-bottom: 1rem;
        }

        .alert button {
          margin-left: auto;
          background: none;
          border: none;
          cursor: pointer;
          color: inherit;
        }

        .alert-error { background: #FEF2F2; color: #DC2626; border: 1px solid #FECACA; }
        .alert-success { background: #F0FDF4; color: #16A34A; border: 1px solid #BBF7D0; }

        .stats-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 1rem;
          margin-bottom: 1rem;
        }

        .stat-card {
          background: #FFFFFF;
          border: 1px solid #E5E5E5;
          border-radius: 10px;
          padding: 1rem;
          display: flex;
          align-items: center;
          gap: 1rem;
        }

        .stat-icon {
          width: 40px;
          height: 40px;
          padding: 8px;
          border-radius: 8px;
          background: #FFF3E6;
          color: #FF7A00;
        }

        .stat-card.success .stat-icon { background: #D1FAE5; color: #059669; }
        .stat-card.info .stat-icon { background: #FFF5EB; color: #FF7A00; }
        .stat-card.primary .stat-icon { background: #FFF3E6; color: #FF7A00; }

        .stat-content h3 { font-size: 1.5rem; font-weight: 700; margin: 0; }
        .stat-content p { font-size: 0.75rem; color: #4B4B4B; margin: 0; }

        .filters-section {
          background: #FFFFFF;
          border: 1px solid #E5E5E5;
          border-radius: 10px;
          padding: 1rem;
          margin-bottom: 1rem;
          display: flex;
          gap: 1rem;
          flex-wrap: wrap;
          align-items: center;
        }

        .filter-group {
          display: flex;
          align-items: center;
          gap: 0.5rem;
        }

        .filter-select {
          padding: 0.5rem 1rem;
          border: 1px solid #E5E5E5;
          border-radius: 6px;
          font-size: 0.875rem;
        }

        .btn {
          display: inline-flex;
          align-items: center;
          gap: 0.375rem;
          padding: 0.5rem 1rem;
          border: none;
          border-radius: 6px;
          font-weight: 500;
          cursor: pointer;
          font-size: 0.875rem;
        }

        .btn-sm { padding: 0.375rem 0.75rem; font-size: 0.75rem; }
        .btn-primary { background: #FF7A00; color: white; }
        .btn-primary:hover { background: #E56B00; }
        .btn-secondary { background: #F9F9F9; color: #4B4B4B; border: 1px solid #E5E5E5; }

        .table-container {
          background: #FFFFFF;
          border: 1px solid #E5E5E5;
          border-radius: 10px;
          overflow: hidden;
        }

        .data-table { width: 100%; border-collapse: collapse; }
        .data-table thead { background: #F9F9F9; }
        .data-table th { padding: 0.75rem 1rem; text-align: left; font-weight: 600; color: #4B4B4B; font-size: 0.875rem; }
        .data-table td { padding: 0.75rem 1rem; border-bottom: 1px solid #F0F0F0; font-size: 0.875rem; }

        .status-badge {
          padding: 0.25rem 0.75rem;
          border-radius: 9999px;
          font-size: 0.75rem;
          font-weight: 500;
          text-transform: capitalize;
        }

        .status-draft { background: #F0F0F0; color: #4B4B4B; }
        .status-submitted, .status-pending { background: #FEF3C7; color: #92400E; }
        .status-approved { background: #D1FAE5; color: #065F46; }
        .status-processing { background: #DBEAFE; color: #1E40AF; }
        .status-shipped { background: #FEF3C7; color: #92400E; }
        .status-delivered, .status-received { background: #D1FAE5; color: #065F46; }
        .status-rejected { background: #FEE2E2; color: #991B1B; }

        .action-buttons {
          display: flex;
          gap: 0.5rem;
        }

        .btn-icon {
          padding: 0.375rem;
          background: #FFF3E6;
          border: 1px solid #FF7A00;
          border-radius: 6px;
          color: #FF7A00;
          cursor: pointer;
        }

        .btn-receive { background: #D1FAE5; border-color: #10B981; color: #10B981; }

        .modal-overlay {
          position: fixed;
          inset: 0;
          background: rgba(0, 0, 0, 0.5);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
          padding: 1rem;
        }

        .modal-content {
          background: white;
          border-radius: 10px;
          max-width: 500px;
          width: 100%;
          max-height: 90vh;
          overflow-y: auto;
        }

        .modal-content.large { max-width: 800px; }

        .modal-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 1rem 1.5rem;
          border-bottom: 1px solid #E5E5E5;
        }

        .modal-header h2 { font-size: 1.125rem; font-weight: 600; margin: 0; }
        .modal-close { background: none; border: none; font-size: 1.25rem; cursor: pointer; color: #4B4B4B; }
        .modal-body { padding: 1.5rem; }
        .modal-footer { display: flex; justify-content: flex-end; gap: 0.75rem; padding: 1rem 1.5rem; border-top: 1px solid #E5E5E5; }

        .form-group { margin-bottom: 1rem; }
        .form-group label { display: block; font-weight: 500; color: #4B4B4B; margin-bottom: 0.375rem; font-size: 0.875rem; }
        .form-group input, .form-group select, .form-group textarea { width: 100%; padding: 0.5rem 0.75rem; border: 1px solid #E5E5E5; border-radius: 6px; font-size: 0.875rem; }
        .form-row { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1rem; }

        .items-section { margin-top: 1rem; padding: 1rem; background: #F9F9F9; border-radius: 8px; }
        .items-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; }
        .items-header h3 { margin: 0; font-size: 1rem; }

        .item-row {
          display: grid;
          grid-template-columns: 2fr 1fr auto;
          gap: 0.5rem;
          margin-bottom: 0.5rem;
          align-items: center;
        }

        .item-row select, .item-row input { padding: 0.5rem; border: 1px solid #E5E5E5; border-radius: 4px; font-size: 0.875rem; }
        .btn-remove { padding: 0.25rem; background: #FEE2E2; border: none; border-radius: 4px; color: #DC2626; cursor: pointer; }

        .approval-notice, .receive-notice {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          padding: 0.75rem;
          background: #FEF3C7;
          border: 1px solid #F59E0B;
          border-radius: 6px;
          margin-top: 1rem;
          font-size: 0.875rem;
          color: #92400E;
        }

        .order-details { margin-bottom: 1.5rem; }
        .detail-row { display: flex; gap: 1rem; margin-bottom: 0.5rem; align-items: center; }
        .detail-row label { font-weight: 500; color: #4B4B4B; min-width: 100px; }

        .items-table { width: 100%; border-collapse: collapse; }
        .items-table th, .items-table td { padding: 0.5rem; text-align: left; border-bottom: 1px solid #E5E5E5; font-size: 0.875rem; }
        .items-table th { background: #F9F9F9; font-weight: 600; }

        .items-table.editable td { padding: 0.5rem; }

        .qty-input {
          width: 80px;
          padding: 0.375rem;
          border: 1px solid #E5E5E5;
          border-radius: 4px;
          text-align: center;
        }

        .text-center { text-align: center; padding: 2rem; color: #4B4B4B; }

        @media (max-width: 768px) {
          .stats-grid { grid-template-columns: repeat(2, 1fr); }
          .form-row { grid-template-columns: 1fr; }
          .item-row { grid-template-columns: 1fr; }
        }
      `}</style>
    </div>
  );
}
