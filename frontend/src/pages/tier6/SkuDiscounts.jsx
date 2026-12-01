import React, { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import {
  FiPercent,
  FiSearch,
  FiX,
  FiAlertTriangle,
  FiCheckCircle,
  FiEdit,
  FiSave,
  FiRefreshCw,
  FiFilter,
} from "react-icons/fi";
import "./Tier6Theme.css";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { useRefetchOnVisible } from "../../hooks/useRefetchOnVisible";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export default function SkuDiscounts() {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const [skus, setSkus] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState("");
  const [savingId, setSavingId] = useState(null);

  const fetchSkus = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem("accessToken");
      const params = new URLSearchParams();
      if (search) params.append("search", search);
      if (categoryFilter) params.append("category", categoryFilter);
      const response = await axios.get(`${API_URL}/tier6/skus?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.data.success) setSkus(response.data.skus || []);
      else setSkus([]);
    } catch (err) {
      console.error("Error fetching SKUs:", err);
      if (!silent) setError("Failed to fetch SKUs");
      setSkus([]);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [search, categoryFilter]);

  useEffect(() => {
    fetchSkus(false);
  }, [fetchSkus]);

  const fetchSkusRef = useRef(fetchSkus);
  fetchSkusRef.current = fetchSkus;

  useEffect(() => {
    const POLL_MS = 20000;
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      fetchSkusRef.current(true);
    }, POLL_MS);
    return () => clearInterval(id);
  }, []);

  useRefetchOnVisible(() => {
    fetchSkusRef.current(true);
  });

  const categories = [...new Set(skus.map((s) => s.category).filter(Boolean))].sort();

  const startEdit = (sku) => {
    setEditingId(sku.id);
    setEditValue(sku.discount_percent != null ? String(sku.discount_percent) : "0");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditValue("");
  };

  const saveDiscount = async (skuId) => {
    const num = parseFloat(editValue);
    if (isNaN(num) || num < 0 || num > 100) {
      setError("Enter a discount between 0 and 100");
      setTimeout(() => setError(""), 3000);
      return;
    }
    try {
      setSavingId(skuId);
      setError("");
      const token = localStorage.getItem("accessToken");
      const response = await axios.patch(
        `${API_URL}/tier6/skus/${skuId}/discount`,
        { discount_percent: num },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (response.data.success) {
        setSuccess(response.data.pending_approval ? "Change submitted for Tier 1A approval" : "Discount updated");
        setTimeout(() => setSuccess(""), 3000);
        setEditingId(null);
        setEditValue("");
        fetchSkus(false);
      } else {
        setError(response.data.message || "Update failed");
        setTimeout(() => setError(""), 3000);
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update discount");
      setTimeout(() => setError(""), 3000);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="t6-container">
      <div className="t6-header">
        <div className="t6-header-text">
          <h1><FiPercent /> SKU Discounts</h1>
          <p>Define discount percentage per SKU for internal (branch) orders. These discounts apply when branches order from the warehouse.</p>
        </div>
        <button
          type="button"
          className="t6-btn t6-btn-primary"
          onClick={() => fetchSkus(false)}
          disabled={loading}
        >
          <FiRefreshCw size={14} className={loading ? "t6-spin" : ""} /> Refresh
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

      <div className="t6-toolbar t6-toolbar-orders">
        <FiFilter size={14} style={{ color: '#4B4B4B', flexShrink: 0 }} />
        <div className="t6-search t6-search--toolbar">
          <FiSearch size={14} />
          <input
            type="search"
            placeholder="Search by code or name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search SKUs"
          />
          {search && (
            <button type="button" className="t6-clear" onClick={() => setSearch("")} aria-label="Clear search">
              <FiX size={12} />
            </button>
          )}
        </div>
        <select
          className="t6-select"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by category"
        >
          <option value="">All categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>
        {(!!search.trim() || !!categoryFilter) && (
          <button
            type="button"
            className="t6-btn t6-btn-secondary t6-btn-sm"
            onClick={() => {
              setSearch("");
              setCategoryFilter("");
            }}
          >
            Clear filters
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
              <th>Cost</th>
              <th>Priority</th>
              <th>Discount %</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="7" className="t6-empty" style={{ padding: 0 }}>
                  <CrmSkeleton name="tier6-sku-discounts-table" loading layout="tier6-sku-discounts-table">
                    <div style={{ minHeight: 240, width: "100%" }} />
                  </CrmSkeleton>
                </td>
              </tr>
            ) : skus.length === 0 ? (
              <tr>
                <td colSpan="7" className="t6-empty">
                  <FiPercent size={24} /><br />
                  {(!!search.trim() || !!categoryFilter)
                    ? "No SKUs match your search or filters."
                    : "No SKUs found."}
                </td>
              </tr>
            ) : (
              skus.map((sku) => (
                <tr key={sku.id}>
                  <td data-label="SKU Code"><code className="inventory-sku-code">{sku.code || "-"}</code></td>
                  <td data-label="Name">{sku.name || "-"}</td>
                  <td data-label="Category">{sku.category || "-"}</td>
                  <td data-label="Cost">{formatMoney(Number(sku.cost || 0))}</td>
                  <td data-label="Priority">{sku.is_priority_item ? <span style={{ background: "#FEE2E2", color: "#991B1B", padding: "2px 8px", borderRadius: 4, fontSize: 11, fontWeight: 600 }}>Priority</span> : "—"}</td>
                  <td data-label="Discount %">
                    {editingId === sku.id ? (
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          style={{ width: 80, padding: "6px 8px", borderRadius: 6, border: "1px solid #E5E5E5" }}
                        />
                        <span style={{ fontSize: 12, color: "#4B4B4B" }}>%</span>
                        <button
                          type="button"
                          className="t6-btn t6-btn-primary"
                          style={{ padding: "4px 10px" }}
                          onClick={() => saveDiscount(sku.id)}
                          disabled={savingId === sku.id}
                        >
                          {savingId === sku.id ? "..." : <><FiSave size={12} /> Save</>}
                        </button>
                        <button
                          type="button"
                          className="t6-btn t6-btn-secondary"
                          style={{ padding: "4px 10px" }}
                          onClick={cancelEdit}
                          disabled={savingId === sku.id}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <span style={{ fontWeight: 600, color: (sku.discount_percent || 0) > 0 ? "#059669" : "#4B4B4B" }}>
                        {sku.discount_percent != null ? `${Number(sku.discount_percent)}%` : "0%"}
                      </span>
                    )}
                  </td>
                  <td data-label="Actions">
                    {editingId !== sku.id && (
                      <button
                        type="button"
                        className="t6-btn-icon"
                        onClick={() => startEdit(sku)}
                        title="Edit discount"
                      >
                        <FiEdit size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <style>{`
        .t6-spin { animation: t6-spin 0.8s linear infinite; }
        @keyframes t6-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}
