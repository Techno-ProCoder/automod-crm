import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useTabFromUrl } from "../../hooks/useTabFromUrl";
import axios from "axios";
import {
  FiPackage,
  FiSearch,
  FiAlertTriangle,
  FiCheckCircle,
  FiX,
  FiEdit,
  FiRotateCcw,
  FiRefreshCw,
  FiLayers,
  FiFilter,
  FiPlus,
  FiEye
} from "react-icons/fi";
import "./Tier6Theme.css";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { useRefetchOnVisible } from "../../hooks/useRefetchOnVisible";
import { useSkuFormModal } from "../../hooks/useSkuFormModal";
import SkuFormModal from "../../components/inventory/SkuFormModal";
import SkuViewModal from "../../components/inventory/SkuViewModal";
import SkuImageThumbnail from "../../components/inventory/SkuImageThumbnail";
import { getStockHistoryDetailTarget } from "../../components/inventory/StockHistoryModal";
import TablePagination, { usePagedSlice, STAFF_TABLE_PAGE_SIZE } from "../../components/shared/TablePagination";
import { formatUnitLabel } from "../../utils/skuUom";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

/** 0 = in stock, 1 = low, 2 = out (matches row badges; uses on_hand vs min). */
function stockTier(item) {
  const onHand = Number(item.on_hand || 0);
  const minL = Number(item.min_stock_level || 0);
  if (onHand <= 0) return 2;
  if (onHand <= minL) return 1;
  return 0;
}

export default function StoreOwnerInventory() {
  const navigate = useNavigate();
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const [activeTab, setActiveTab] = useState("stock"); // 'skus' | 'stock'
  useTabFromUrl(setActiveTab, ["skus", "stock"]);

  // Company SKUs (read-only list; sync adds missing to warehouse)
  const [skus, setSkus] = useState([]);
  const [skusLoading, setSkusLoading] = useState(false);
  const [skuSearch, setSkuSearch] = useState("");
  const [skuCategoryFilter, setSkuCategoryFilter] = useState("");
  const [skuPage, setSkuPage] = useState(1);

  // Stock (warehouse inventory)
  const [inventory, setInventory] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  /** Client-side filters / sort on warehouse stock (after API search/category/lowStock). */
  const [stockStatusFilter, setStockStatusFilter] = useState("all"); // all | in_stock | low_stock | out_of_stock
  const [brandFilter, setBrandFilter] = useState("");
  const [sortBy, setSortBy] = useState("in_stock_first"); // in_stock_first | name_asc | available_desc | available_asc
  const [stockPage, setStockPage] = useState(1);

  /** Same pattern as Tier 1 stock: explicit warehouse so levels match DB / PO receive target. */
  const [warehouses, setWarehouses] = useState([]);
  const [warehousesLoading, setWarehousesLoading] = useState(true);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState(null);
  const [warehousesError, setWarehousesError] = useState("");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const invReqIdRef = useRef(0);

  const [showEditModal, setShowEditModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [editFormData, setEditFormData] = useState({
    on_hand: 0,
    min_stock_level: 0,
    reason: ""
  });
  const [history, setHistory] = useState([]);

  const [syncing, setSyncing] = useState(false);

  const fetchWarehouses = useCallback(async () => {
    setWarehousesError("");
    setWarehousesLoading(true);
    try {
      const token = localStorage.getItem("accessToken");
      const response = await axios.get(`${API_URL}/tier6/inventory/warehouses?_t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.data.success) {
        const locs = response.data.locations || [];
        setWarehouses(locs);
        const def = response.data.defaultLocationId;
        if (def) setSelectedWarehouseId(String(def));
        else if (locs.length) setSelectedWarehouseId(String(locs[0].id));
        else setSelectedWarehouseId(null);
      } else {
        setWarehouses([]);
        setSelectedWarehouseId(null);
        setWarehousesError("Could not load warehouses for your account.");
      }
    } catch (err) {
      console.error("Error fetching Tier 6 warehouses:", err);
      setWarehouses([]);
      setSelectedWarehouseId(null);
      setWarehousesError(err.response?.data?.message || "Could not load warehouses.");
    } finally {
      setWarehousesLoading(false);
    }
  }, []);

  const fetchSkus = useCallback(async (silent = false) => {
    try {
      if (!silent) setSkusLoading(true);
      const token = localStorage.getItem("accessToken");
      const params = new URLSearchParams();
      if (skuSearch) params.append("search", skuSearch);
      if (skuCategoryFilter) params.append("category", skuCategoryFilter);
      const response = await axios.get(`${API_URL}/tier6/skus?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.data.success) setSkus(response.data.skus || []);
      else setSkus([]);
    } catch (err) {
      console.error("Error fetching SKUs:", err);
      setSkus([]);
    } finally {
      if (!silent) setSkusLoading(false);
    }
  }, [skuSearch, skuCategoryFilter]);

  const fetchInventory = useCallback(async (silent = false) => {
    if (!selectedWarehouseId) {
      if (!silent) setLoading(false);
      setInventory([]);
      return;
    }
    const myId = ++invReqIdRef.current;
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem("accessToken");
      const params = new URLSearchParams();
      params.append("location_id", selectedWarehouseId);
      params.append("_t", String(Date.now()));
      if (search) params.append("search", search);
      if (categoryFilter) params.append("category", categoryFilter);
      if (lowStockOnly) params.append("lowStock", "true");
      const response = await axios.get(`${API_URL}/tier6/inventory?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (myId !== invReqIdRef.current) return;
      if (response.data.success) setInventory(response.data.inventory || []);
      else setInventory([]);
    } catch (err) {
      console.error("Error fetching inventory:", err);
      if (myId !== invReqIdRef.current) return;
      if (!silent) setError("Failed to fetch inventory");
      setInventory([]);
    } finally {
      if (myId === invReqIdRef.current && !silent) setLoading(false);
    }
  }, [search, categoryFilter, lowStockOnly, selectedWarehouseId]);

  const fetchStats = useCallback(async () => {
    if (!selectedWarehouseId) {
      setStats(null);
      return;
    }
    try {
      const token = localStorage.getItem("accessToken");
      const params = new URLSearchParams({
        location_id: selectedWarehouseId,
        _t: String(Date.now())
      });
      const response = await axios.get(`${API_URL}/tier6/inventory/stats?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.data.success) setStats(response.data.stats);
    } catch (err) {
      console.error("Error fetching stats:", err);
    }
  }, [selectedWarehouseId]);

  const skuModal = useSkuFormModal({
    onSaved: () => {
      fetchSkus(true);
      if (selectedWarehouseId) {
        fetchInventory(true);
        fetchStats();
      }
    }
  });

  const activeTabTier6Ref = useRef(activeTab);
  activeTabTier6Ref.current = activeTab;

  const tier6InventoryPollRef = useRef(async () => {});
  tier6InventoryPollRef.current = async () => {
    if (typeof document !== "undefined" && document.hidden) return;
    const tab = activeTabTier6Ref.current;
    if (tab === "skus") await fetchSkus(true);
    else if (tab === "stock") {
      await fetchInventory(true);
      await fetchStats();
    }
  };

  useEffect(() => {
    fetchWarehouses();
  }, [fetchWarehouses]);

  useEffect(() => {
    const POLL_MS = 20000;
    const id = setInterval(() => tier6InventoryPollRef.current(), POLL_MS);
    return () => clearInterval(id);
  }, [fetchSkus, fetchInventory, fetchStats]);

  useRefetchOnVisible(() => {
    tier6InventoryPollRef.current();
  });

  useEffect(() => {
    if (activeTab === "skus") fetchSkus();
  }, [activeTab, fetchSkus]);

  useEffect(() => {
    if (activeTab === "stock") {
      if (warehousesLoading) return;
      if (!selectedWarehouseId) {
        setLoading(false);
        return;
      }
      fetchInventory();
      fetchStats();
    }
  }, [activeTab, fetchInventory, fetchStats, selectedWarehouseId, warehousesLoading]);

  useEffect(() => {
    const onStockRefresh = () => {
      if (activeTab === "stock") {
        fetchInventory(true);
        fetchStats();
      }
    };
    window.addEventListener("tier6-stock-refresh", onStockRefresh);
    return () => window.removeEventListener("tier6-stock-refresh", onStockRefresh);
  }, [activeTab, fetchInventory, fetchStats]);

  const handleRefresh = async () => {
    setError("");
    setSuccess("");
    if (!selectedWarehouseId) {
      setError("Select a warehouse first.");
      setTimeout(() => setError(""), 4000);
      return;
    }
    setSyncing(true);
    try {
      const token = localStorage.getItem("accessToken");
      const syncRes = await axios.post(
        `${API_URL}/tier6/inventory/sync`,
        { location_id: selectedWarehouseId },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (syncRes.data.success) {
        const msg = syncRes.data.synced > 0
          ? syncRes.data.message
          : "Inventory is up to date.";
        setSuccess(msg);
        setTimeout(() => setSuccess(""), 4000);
      }
      await fetchInventory();
      await fetchStats();
      if (activeTab === "skus") await fetchSkus();
    } catch (err) {
      console.error("Error syncing:", err);
      setError(err.response?.data?.message || "Sync failed. Refreshing local data.");
      setTimeout(() => setError(""), 4000);
      await fetchInventory();
      await fetchStats();
      if (activeTab === "skus") await fetchSkus();
    } finally {
      setSyncing(false);
    }
  };

  const handleEditClick = (item) => {
    setSelectedItem(item);
    setEditFormData({
      on_hand: item.on_hand || 0,
      min_stock_level: item.min_stock_level || 0,
      reason: ""
    });
    setShowEditModal(true);
  };

  const handleUpdateStock = async (e) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem("accessToken");
      const response = await axios.patch(
        `${API_URL}/tier6/inventory/${selectedItem.id}`,
        editFormData,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (response.data.success) {
        setSuccess("Stock updated successfully");
        setShowEditModal(false);
        fetchInventory();
        fetchStats();
        setTimeout(() => setSuccess(""), 3000);
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update stock");
      setTimeout(() => setError(""), 3000);
    }
  };

  const handleHistoryClick = async (item) => {
    setSelectedItem(item);
    setShowHistoryModal(true);
    try {
      const token = localStorage.getItem("accessToken");
      const response = await axios.get(`${API_URL}/tier6/inventory/${item.id}/history`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.data.success) setHistory(response.data.history || []);
      else setHistory([]);
    } catch (err) {
      console.error("Error fetching history:", err);
      setHistory([]);
    }
  };

  const handleHistoryViewDetails = (item) => {
    const target = getStockHistoryDetailTarget(item);
    if (!target) return;
    setShowHistoryModal(false);
    if (target.kind === "po") {
      navigate(`/tier6/purchase-orders?poId=${encodeURIComponent(target.id)}`);
      return;
    }
    if (target.kind === "internal_order") {
      navigate(`/tier6/internal-orders?orderId=${encodeURIComponent(target.id)}`);
    }
  };

  const categoriesFromInventory = [...new Set(inventory.map((item) => item.sku?.category).filter(Boolean))];
  const brandsFromInventory = [...new Set(inventory.map((item) => item.sku?.brand).filter(Boolean))].sort((a, b) =>
    String(a).localeCompare(String(b))
  );
  const categoriesFromSkus = [...new Set(skus.map((s) => s.category).filter(Boolean))].sort();

  const processedInventory = useMemo(() => {
    let rows = [...inventory];
    if (brandFilter) {
      rows = rows.filter((it) => String(it.sku?.brand || "") === brandFilter);
    }
    if (stockStatusFilter === "in_stock") rows = rows.filter((it) => stockTier(it) === 0);
    else if (stockStatusFilter === "low_stock") rows = rows.filter((it) => stockTier(it) === 1);
    else if (stockStatusFilter === "out_of_stock") rows = rows.filter((it) => stockTier(it) === 2);

    const nameKey = (it) => String(it.sku?.name || it.sku?.code || "").toLowerCase();
    const avail = (it) => Number(it.on_hand || 0) - Number(it.reserved || 0);

    rows.sort((a, b) => {
      if (sortBy === "name_asc") return nameKey(a).localeCompare(nameKey(b));
      if (sortBy === "available_desc") return avail(b) - avail(a);
      if (sortBy === "available_asc") return avail(a) - avail(b);
      const ta = stockTier(a);
      const tb = stockTier(b);
      if (ta !== tb) return ta - tb;
      return avail(b) - avail(a);
    });
    return rows;
  }, [inventory, brandFilter, stockStatusFilter, sortBy]);

  const stockFiltersActive =
    stockStatusFilter !== "all" || Boolean(brandFilter) || sortBy !== "in_stock_first";

  const { slice: pagedSkus, total: skuTotal, safePage: skuSafePage } = usePagedSlice(skus, skuPage, STAFF_TABLE_PAGE_SIZE);
  const { slice: pagedStock, total: stockTotal, safePage: stockSafePage } = usePagedSlice(processedInventory, stockPage, STAFF_TABLE_PAGE_SIZE);

  useEffect(() => { setSkuPage(1); }, [skuSearch, skuCategoryFilter]);
  useEffect(() => {
    setStockPage(1);
  }, [search, categoryFilter, lowStockOnly, stockStatusFilter, brandFilter, sortBy, selectedWarehouseId]);
  useEffect(() => { if (skuPage !== skuSafePage) setSkuPage(skuSafePage); }, [skuPage, skuSafePage]);
  useEffect(() => { if (stockPage !== stockSafePage) setStockPage(stockSafePage); }, [stockPage, stockSafePage]);

  const tabStyle = (isActive) => ({
    padding: "8px 16px",
    fontSize: "13px",
    fontWeight: isActive ? 600 : 500,
    color: isActive ? "#FF7A00" : "#4B4B4B",
    background: isActive ? "#FFF3E6" : "transparent",
    border: "none",
    borderBottom: isActive ? "2px solid #FF7A00" : "2px solid transparent",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    gap: "6px",
    borderRadius: "6px 6px 0 0"
  });

  return (
    <div className="t6-container">
      <div className="t6-header">
        <div className="t6-header-text">
          <h1><FiPackage /> Warehouse Inventory</h1>
          <p>
            {activeTab === "skus"
              ? "Manage company SKUs. Use Sync & Refresh to add new SKUs to this warehouse."
              : "Warehouse data only. Min/max levels are set here. Sync adds missing company SKUs to this warehouse."}
          </p>
        </div>
        <button
          className="t6-btn t6-btn-primary"
          onClick={handleRefresh}
          disabled={syncing}
          title="Check warehouse SKUs, add any missing company SKUs, then refresh"
        >
          {syncing ? (
            <><FiRefreshCw size={14} className="t6-spin" /> Syncing...</>
          ) : (
            <><FiRefreshCw size={14} /> Sync &amp; Refresh</>
          )}
        </button>
      </div>

      {error && (
        <div className="t6-alert t6-alert-error">
          <FiAlertTriangle size={14} /><span>{error}</span>
          <button onClick={() => setError("")}><FiX size={14} /></button>
        </div>
      )}
      {success && (
        <div className="t6-alert t6-alert-success">
          <FiCheckCircle size={14} /><span>{success}</span>
          <button onClick={() => setSuccess("")}><FiX size={14} /></button>
        </div>
      )}

      {/* Tabs */}
      <div className="tier1-tabs-scroll" style={{ display: "flex", borderBottom: "1px solid #E5E5E5", marginBottom: 12, gap: 4 }}>
        <button style={tabStyle(activeTab === "skus")} onClick={() => setActiveTab("skus")}>
          <FiLayers size={14} /> Company SKUs
        </button>
        <button style={tabStyle(activeTab === "stock")} onClick={() => setActiveTab("stock")}>
          <FiPackage size={14} /> Warehouse Stock
        </button>
      </div>

      {activeTab === "skus" && (
        <>
          <div className="t6-toolbar t6-toolbar-orders">
            <FiFilter size={14} style={{ color: '#4B4B4B', flexShrink: 0 }} />
            <div className="t6-search t6-search--toolbar">
              <FiSearch size={14} />
              <input
                type="search"
                placeholder="Search by code, name, or brand…"
                value={skuSearch}
                onChange={(e) => setSkuSearch(e.target.value)}
                aria-label="Search SKUs"
              />
              {skuSearch && (
                <button type="button" className="t6-clear" onClick={() => setSkuSearch("")} aria-label="Clear search">
                  <FiX size={12} />
                </button>
              )}
            </div>
            <select
              className="t6-select"
              value={skuCategoryFilter}
              onChange={(e) => setSkuCategoryFilter(e.target.value)}
              aria-label="Filter by category"
            >
              <option value="">All categories</option>
              {categoriesFromSkus.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            {(!!skuSearch.trim() || !!skuCategoryFilter) && (
              <button
                type="button"
                className="t6-btn t6-btn-secondary t6-btn-sm"
                onClick={() => {
                  setSkuSearch("");
                  setSkuCategoryFilter("");
                }}
              >
                Clear filters
              </button>
            )}
            <button type="button" className="t6-btn t6-btn-primary" onClick={skuModal.openAddSkuModal}>
              <FiPlus size={14} /> Add SKU
            </button>
          </div>
          <div className="t6-table-wrap">
            <table className="t6-table">
              <thead>
                <tr>
                  <th style={{ width: 52 }}>Image</th>
                  <th>SKU Code</th>
                  <th>Name</th>
                  <th>Category</th>
                  <th>Brand</th>
                  <th>Cost</th>
                  <th>Discount %</th>
                  <th>Reorder Point</th>
                  <th>UoP</th>
                  <th>Tax Rate</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {skusLoading ? (
                  <tr>
                    <td colSpan="11" className="t6-empty" style={{ padding: 0 }}>
                      <CrmSkeleton name="tier6-inventory-skus" loading layout="tier6-inventory-skus">
                        <div style={{ minHeight: 220, width: "100%" }} />
                      </CrmSkeleton>
                    </td>
                  </tr>
                ) : skus.length === 0 ? (
                  <tr><td colSpan="11" className="t6-empty"><FiPackage size={24} /><br />No company SKUs found. Add a SKU or use Sync &amp; Refresh to add them to this warehouse.</td></tr>
                ) : (
                  pagedSkus.map((sku) => (
                    <tr key={sku.id}>
                      <td data-label="Image">
                        <SkuImageThumbnail skuId={sku.id} imageFileName={sku.image_file_name} size={32} alt={sku.name || sku.code} />
                      </td>
                      <td data-label="SKU Code"><code className="inventory-sku-code">{sku.code || "-"}</code></td>
                      <td data-label="Name">{sku.name || "-"}</td>
                      <td data-label="Category">{sku.category || "-"}</td>
                      <td data-label="Brand">{sku.brand || "-"}</td>
                      <td data-label="Cost">{formatMoney(Number(sku.cost || 0))}</td>
                      <td data-label="Discount %">{sku.discount_percent != null ? `${Number(sku.discount_percent)}%` : "0%"}</td>
                      <td data-label="Reorder Point">{sku.reorder_point ?? "-"}</td>
                      <td data-label="UoP">{formatUnitLabel(sku.unit_of_procurement || 'pieces')}</td>
                      <td data-label="Tax Rate">{sku.tax_rate > 0 ? `${sku.tax_rate}%` : "-"}</td>
                      <td data-label="Actions">
                        <div className="t6-actions">
                          <button type="button" className="t6-btn-icon" onClick={() => skuModal.handleSKUView(sku)} title="View SKU">
                            <FiEye size={14} />
                          </button>
                          <button type="button" className="t6-btn-icon" onClick={() => skuModal.handleSKUEdit(sku)} title="Edit SKU">
                            <FiEdit size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            {!skusLoading && skuTotal > 0 && (
              <TablePagination
                page={skuPage}
                pageSize={STAFF_TABLE_PAGE_SIZE}
                total={skuTotal}
                onPageChange={setSkuPage}
                itemLabel="SKUs"
              />
            )}
          </div>
        </>
      )}

      {activeTab === "stock" && (
        <>
          {warehousesLoading && (
            <div className="t6-empty" style={{ padding: 28 }}>
              <FiRefreshCw size={20} className="t6-spin" style={{ verticalAlign: "middle", marginRight: 8 }} />
              Loading warehouses…
            </div>
          )}
          {!warehousesLoading && warehousesError && (
            <div className="t6-alert t6-alert-error">
              <FiAlertTriangle size={14} /><span>{warehousesError}</span>
            </div>
          )}
          {!warehousesLoading && !warehousesError && (!warehouses.length || !selectedWarehouseId) && (
            <div className="t6-empty">
              <FiPackage size={24} /><br />
              No warehouse is linked to your staff profile. Ask an admin to set your primary location or assigned warehouses, then refresh this page.
            </div>
          )}
          {!warehousesLoading && selectedWarehouseId && (
            <>
              <div className="t6-toolbar t6-toolbar-warehouse">
                <label className="t6-warehouse-label">
                  <span className="t6-warehouse-label-text">Warehouse</span>
                  <select
                    className="t6-select t6-select--full"
                    value={selectedWarehouseId}
                    onChange={(e) => setSelectedWarehouseId(e.target.value || null)}
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {(w.name || "Location") + (w.branch_code ? ` (${w.branch_code})` : "")}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {stats && (
            <div className="t6-stats">
              <div className="t6-stat-card">
                <div className="t6-stat-icon"><FiPackage size={16} /></div>
                <div>
                  <div className="t6-stat-value">{stats.totalItems}</div>
                  <div className="t6-stat-label">Total Items</div>
                </div>
              </div>
              <div className="t6-stat-card">
                <div className="t6-stat-icon warning"><FiAlertTriangle size={16} /></div>
                <div>
                  <div className="t6-stat-value" style={{ color: "#DC2626" }}>{stats.lowStockItems}</div>
                  <div className="t6-stat-label">Low Stock</div>
                </div>
              </div>
              <div className="t6-stat-card">
                <div className="t6-stat-icon" style={{ background: "#FEE2E2", color: "#991B1B" }}><FiX size={16} /></div>
                <div>
                  <div className="t6-stat-value" style={{ color: "#991B1B" }}>{stats.outOfStock}</div>
                  <div className="t6-stat-label">Out of Stock</div>
                </div>
              </div>
              <div className="t6-stat-card">
                <div className="t6-stat-icon success"><FiCheckCircle size={16} /></div>
                <div>
                  <div className="t6-stat-value" style={{ color: "#059669" }}>{formatMoney(Number(stats.totalValue || 0))}</div>
                  <div className="t6-stat-label">Total Value</div>
                </div>
              </div>
            </div>
              )}

          <div className="t6-toolbar t6-toolbar-stock">
            <div className="t6-search t6-search--full">
              <FiSearch size={14} aria-hidden="true" />
              <input
                type="text"
                placeholder="Search by name, code, or brand..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && <button type="button" className="t6-clear" onClick={() => setSearch("")} aria-label="Clear search"><FiX size={12} /></button>}
            </div>
            <select className="t6-select t6-select--full" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="">All Categories</option>
              {categoriesFromInventory.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            <label className="t6-toolbar-check t6-toolbar-check--compact">
              <input type="checkbox" checked={lowStockOnly} onChange={(e) => setLowStockOnly(e.target.checked)} />
              Low Stock Only
            </label>
          </div>

          <div className="t6-stock-filters">
            <span className="t6-stock-filters-title">
              <FiFilter size={14} aria-hidden="true" /> Filters &amp; sort
            </span>
            <select
              className="t6-select t6-select--compact"
              value={stockStatusFilter}
              onChange={(e) => setStockStatusFilter(e.target.value)}
              title="Filter rows after load"
            >
              <option value="all">All statuses</option>
              <option value="in_stock">In stock only</option>
              <option value="low_stock">Low stock only</option>
              <option value="out_of_stock">Out of stock only</option>
            </select>
            <select
              className="t6-select t6-select--compact"
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
            >
              <option value="">All brands</option>
              {brandsFromInventory.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
            <select
              className="t6-select t6-select--compact t6-stock-filters-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="in_stock_first">Sort: In stock first</option>
              <option value="name_asc">Sort: Name A–Z</option>
              <option value="available_desc">Sort: Most available</option>
              <option value="available_asc">Sort: Least available</option>
            </select>
            {stockFiltersActive && (
              <button
                type="button"
                className="t6-btn t6-btn-secondary"
                style={{ fontSize: 12, padding: "6px 12px" }}
                onClick={() => {
                  setStockStatusFilter("all");
                  setBrandFilter("");
                  setSortBy("in_stock_first");
                }}
              >
                Reset filters
              </button>
            )}
          </div>

          <div className="t6-table-wrap">
            <table className="t6-table">
              <thead>
                <tr>
                  <th>SKU Code</th>
                  <th>Name</th>
                  <th>Category</th>
                  <th>Discount %</th>
                  <th>Available</th>
                  <th>Min Level</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="8" className="t6-empty" style={{ padding: 0 }}>
                      <CrmSkeleton name="tier6-inventory-table" loading layout="tier6-inventory-table">
                        <div style={{ minHeight: 240, width: "100%" }} />
                      </CrmSkeleton>
                    </td>
                  </tr>
                ) : inventory.length === 0 ? (
                  <tr><td colSpan="8" className="t6-empty"><FiPackage size={24} /><br />No warehouse stock. Use &quot;Sync &amp; Refresh&quot; to add company SKUs to this warehouse.</td></tr>
                ) : processedInventory.length === 0 ? (
                  <tr><td colSpan="8" className="t6-empty"><FiFilter size={24} /><br />No rows match your filters. Try &quot;Reset filters&quot; or clear search / category.</td></tr>
                ) : (
                  pagedStock.map((item) => {
                    const available = Number(item.on_hand || 0) - Number(item.reserved || 0);
                    const isLowStock = Number(item.on_hand) <= Number(item.min_stock_level || 0);
                    const isOutOfStock = Number(item.on_hand) <= 0;
                    const discountPercent = item.sku?.discount_percent != null ? Number(item.sku.discount_percent) : 0;
                    return (
                      <tr
                        key={item.id}
                        style={isOutOfStock ? { background: "#FEF2F2" } : isLowStock ? { background: "#FFFBEB" } : {}}
                      >
                        <td data-label="SKU Code"><code className="inventory-sku-code">{item.sku?.code || "-"}</code></td>
                        <td data-label="Name">
                          <strong>{item.sku?.name || "Unknown"}</strong>
                          {item.sku?.brand && <span style={{ display: "block", fontSize: 11, color: "#4B4B4B" }}>{item.sku.brand}</span>}
                        </td>
                        <td data-label="Category">{item.sku?.category || "-"}</td>
                        <td data-label="Discount %">{discountPercent > 0 ? `${discountPercent}%` : "-"}</td>
                        <td data-label="Available">{available}</td>
                        <td data-label="Min Level">{item.min_stock_level ?? 0}</td>
                        <td data-label="Status">
                          {isOutOfStock ? (
                            <span className="t6-badge t6-badge-cancelled">Out of Stock</span>
                          ) : isLowStock ? (
                            <span className="t6-badge t6-badge-submitted">Low Stock</span>
                          ) : (
                            <span className="t6-badge t6-badge-approved">In Stock</span>
                          )}
                        </td>
                        <td data-label="Actions">
                          <div className="t6-actions">
                            <button type="button" className="t6-btn-icon" onClick={() => handleEditClick(item)} title="Edit Stock"><FiEdit size={14} /></button>
                            <button type="button" className="t6-btn-icon" onClick={() => handleHistoryClick(item)} title="View History"><FiRotateCcw size={14} /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            {!loading && stockTotal > 0 && (
              <TablePagination
                page={stockPage}
                pageSize={STAFF_TABLE_PAGE_SIZE}
                total={stockTotal}
                onPageChange={setStockPage}
                itemLabel="stock items"
              />
            )}
          </div>
            </>
          )}
        </>
      )}

      {showEditModal && selectedItem && (
        <div className="t6-modal-overlay" onClick={() => setShowEditModal(false)}>
          <div className="t6-modal" onClick={(e) => e.stopPropagation()}>
            <div className="t6-modal-header">
              <div>
                <h2>Update Stock: {selectedItem.sku?.name}</h2>
              </div>
              <button type="button" className="t6-modal-close" onClick={() => setShowEditModal(false)}><FiX size={16} /></button>
            </div>
            <form onSubmit={handleUpdateStock}>
              <div className="t6-modal-body">
                <div className="t6-form-group">
                  <label>Current On Hand</label>
                  <input type="number" value={editFormData.on_hand} onChange={(e) => setEditFormData({ ...editFormData, on_hand: parseFloat(e.target.value) || 0 })} min={0} step="0.01" />
                </div>
                <div className="t6-form-group">
                  <label>Min Stock Level</label>
                  <input type="number" value={editFormData.min_stock_level} onChange={(e) => setEditFormData({ ...editFormData, min_stock_level: Number(e.target.value) })} min={0} />
                </div>
                <div className="t6-form-group">
                  <label>Reason for Change</label>
                  <input type="text" value={editFormData.reason} onChange={(e) => setEditFormData({ ...editFormData, reason: e.target.value })} placeholder="e.g., Physical count, Damage, etc." />
                </div>
              </div>
              <div className="t6-modal-footer">
                <button type="button" className="t6-btn t6-btn-secondary" onClick={() => setShowEditModal(false)}>Cancel</button>
                <button type="submit" className="t6-btn t6-btn-primary">Update Stock</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showHistoryModal && selectedItem && (
        <div className="t6-modal-overlay" onClick={() => setShowHistoryModal(false)}>
          <div className="t6-modal large" onClick={(e) => e.stopPropagation()}>
            <div className="t6-modal-header">
              <div>
                <h2>Stock History: {selectedItem.sku?.name}</h2>
              </div>
              <button type="button" className="t6-modal-close" onClick={() => setShowHistoryModal(false)}><FiX size={16} /></button>
            </div>
            <div className="t6-modal-body">
              {history.length === 0 ? (
                <div className="t6-empty">No transaction history available</div>
              ) : (
                <table className="t6-table">
                  <thead>
                    <tr><th>Date</th><th>Change</th><th>Reason</th><th>Received By</th><th>Action</th></tr>
                  </thead>
                  <tbody>
                    {history.map((item) => {
                      const target = getStockHistoryDetailTarget(item);
                      return (
                      <tr key={item.id}>
                        <td>{new Date(item.created_at).toLocaleString()}</td>
                        <td style={{ color: Number(item.qty) >= 0 ? "#059669" : "#DC2626", fontWeight: 600 }}>
                          {Number(item.qty) >= 0 ? "+" : ""}{item.qty}
                        </td>
                        <td>{item.display_reason || item.reason || "-"}</td>
                        <td>{item.user_name || "-"}</td>
                        <td>
                          {target ? (
                            <button
                              type="button"
                              className="t6-btn-icon"
                              title="View details"
                              aria-label="View details"
                              onClick={() => handleHistoryViewDetails(item)}
                            >
                              <FiEye size={14} />
                            </button>
                          ) : (
                            "-"
                          )}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
            <div className="t6-modal-footer">
              <button type="button" className="t6-btn t6-btn-secondary" onClick={() => setShowHistoryModal(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      <SkuFormModal open={skuModal.showSKUModal} {...skuModal} />
      <SkuViewModal
        open={skuModal.showSkuViewModal}
        sku={skuModal.viewingSKU}
        onClose={skuModal.closeSkuViewModal}
        formatMoney={formatMoney}
      />

      <style>{`
        .t6-spin { animation: t6-spin 0.8s linear infinite; }
        @keyframes t6-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}
