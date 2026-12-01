import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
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
  FiEdit2,
  FiSend,
  FiPackage,
  FiFileText,
  FiUpload,
  FiFile,
  FiChevronDown,
  FiTruck,
  FiSearch,
  FiFilter,
  FiBox,
} from "react-icons/fi";
import "./Tier6Theme.css";
import PoBranchOrderModal from "../../components/tier6/PoBranchOrderModal";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { useRefetchOnVisible } from "../../hooks/useRefetchOnVisible";
import { formatPerUnitConversionLine, getPerUnitPayload, parseDecimalQty } from "../../utils/skuUom";
import { formatStatusLabel } from "../../utils/formatStatusLabel";
import {
  calcLinePricingWithDiscount,
  formatLineDiscountLabel,
  resolveLineDiscountFromSources,
} from "../../utils/lineDiscountPricing";
import T6LineDiscountInput from "../../components/tier6/T6LineDiscountInput";
import {
  numberInputDisplay,
  numericInputProps,
  sanitizeNumericString,
} from "../../utils/numberInput";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const poNumericDecimal = numericInputProps({ allowDecimal: true });

function poGrandTotal(po) {
  if (!po) return 0;
  if (po.grand_total != null && po.grand_total !== "") return Number(po.grand_total) || 0;
  return Number(po.total || 0);
}

function resolvePoLineDiscountState(item, skus) {
  const sku = skus.find((s) => String(s.id) === String(item.sku_id));
  return resolveLineDiscountFromSources({
    discountType: item.discount_type,
    discountValue: item.discount_value !== "" && item.discount_value != null ? item.discount_value : undefined,
    discountPercent: item.discount_percent,
    skuDiscountPercent: sku?.discount_percent,
  });
}

function pricingForPoLine(item, skus) {
  const { type, value } = resolvePoLineDiscountState(item, skus);
  return calcLinePricingWithDiscount({
    qty: Number(item.qty) || 0,
    unitCost: parseFloat(item.unit_cost) || 0,
    discountType: type,
    discountValue: value,
    taxRatePct: resolveItemTaxRate(item, skus),
  });
}

function pricingForSavedPoItem(item) {
  const sku = item.sku || {};
  const { type, value } = resolveLineDiscountFromSources({
    discountType: item.discount_type,
    discountValue: item.discount_value,
    discountPercent: item.discount_percent,
    skuDiscountPercent: sku.discount_percent,
  });
  return calcLinePricingWithDiscount({
    qty: Number(item.qty) || 0,
    unitCost: Number(item.unit_cost) || 0,
    discountType: type,
    discountValue: value,
    taxRatePct: Number(sku.tax_rate) || 0,
  });
}

function calcPoOrderTotals(items, skus) {
  let subtotal = 0;
  let totalDiscount = 0;
  let totalTax = 0;
  (items || []).forEach((item) => {
    const pricing = pricingForPoLine(item, skus);
    subtotal += pricing.lineBefore;
    totalDiscount += pricing.discountAmt;
    totalTax += pricing.taxAmt;
  });
  const afterDiscount = subtotal - totalDiscount;
  return {
    subtotal,
    totalDiscount,
    totalTax,
    grandTotal: afterDiscount + totalTax,
  };
}

const emptyPoLine = () => ({
  sku_id: "",
  qty: 1,
  unit_cost: "",
  discount_type: "percent",
  discount_value: "",
  tax_rate: "",
  tax_type_id: "",
});

function resolveItemTaxRate(item, skus) {
  if (item.tax_rate !== undefined && item.tax_rate !== null && item.tax_rate !== "") {
    const n = parseFloat(item.tax_rate);
    return Number.isFinite(n) ? n : 0;
  }
  const sku = skus.find((s) => String(s.id) === String(item.sku_id));
  const rate = sku?.tax_rate;
  if (rate == null || rate === "") return 0;
  const n = Number(rate);
  return Number.isFinite(n) ? n : 0;
}

function applySkuDefaultsToLine(sku) {
  if (!sku) return {};
  const perUnit = getPerUnitPayload(sku);
  return {
    unit_cost: sku.cost != null && sku.cost !== "" ? String(sku.cost) : "",
    discount_type: "percent",
    discount_value: sku.discount_percent != null && sku.discount_percent !== "" ? String(sku.discount_percent) : "",
    tax_rate: sku.tax_rate != null && sku.tax_rate !== "" ? String(sku.tax_rate) : "",
    tax_type_id: sku.tax_type_id || "",
    ...(perUnit || {}),
  };
}

/** Editable tax % with preset dropdown (single field). */
function PoLineTaxCombobox({ taxRates, taxRate, onChange }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const wrapRef = useRef(null);

  useEffect(() => {
    if (taxRate === "" || taxRate == null) setText("");
    else setText(String(taxRate));
  }, [taxRate]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const options = useMemo(() => {
    const presets = [
      { id: "", label: "— No Tax —", rate: "" },
      ...taxRates.map((t) => ({
        id: t.id,
        label: t.name ? `${t.name} (${t.rate}%)` : `${t.rate}%`,
        rate: String(t.rate),
      })),
    ];
    const q = text.trim().toLowerCase();
    if (!q) return presets;
    return presets.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.rate && o.rate.includes(q))
    );
  }, [taxRates, text]);

  const applySelection = (opt) => {
    if (!opt.id) {
      onChange({ tax_type_id: "", tax_rate: "" });
      setText("");
    } else {
      onChange({ tax_type_id: opt.id, tax_rate: opt.rate });
      setText(opt.rate);
    }
    setOpen(false);
  };

  return (
    <div ref={wrapRef} className="t6-po-sku-combobox t6-po-tax-combobox">
      <div className="t6-po-sku-combobox-input-wrap">
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder="0"
          value={text}
          onChange={(e) => {
            const raw = sanitizeNumericString(e.target.value, { allowDecimal: true });
            setText(raw);
            setOpen(true);
            const matched =
              raw !== ""
                ? taxRates.find((t) => Math.abs(parseFloat(t.rate) - parseFloat(raw)) < 0.001)
                : null;
            onChange({
              tax_rate: raw,
              tax_type_id: matched ? matched.id : "",
            });
          }}
          onFocus={() => setOpen(true)}
          {...poNumericDecimal}
          aria-label="Tax rate percent"
        />
        <button
          type="button"
          className="t6-po-tax-chevron-btn"
          tabIndex={-1}
          aria-label="Show tax presets"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setOpen((prev) => !prev)}
        >
          <FiChevronDown size={14} aria-hidden />
        </button>
      </div>
      {open && (
        <ul className="t6-po-sku-combobox-list" role="listbox">
          {options.length === 0 ? (
            <li className="t6-po-sku-combobox-empty">No matching tax rates</li>
          ) : (
            options.map((opt) => (
              <li key={opt.id || "no-tax"}>
                <button
                  type="button"
                  role="option"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applySelection(opt)}
                >
                  {opt.label}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

const skuOptionLabel = (sku) => `${sku.code} — ${sku.name}`;

/** Type-to-search SKU picker for PO line items (Tier 6). */
function PoSkuSearchCombobox({
  skus,
  value,
  displayValue = "",
  onValueChange,
  onTextChange,
  placeholder = "Search SKU code or name…",
  clearOnPick = false,
  hideChevron = false,
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const wrapRef = useRef(null);

  useEffect(() => {
    if (value) {
      const s = skus.find((x) => String(x.id) === String(value));
      if (s) setText(skuOptionLabel(s));
    } else {
      setText(displayValue || "");
    }
  }, [value, displayValue, skus]);

  const filtered = useMemo(() => {
    const q = text.trim().toLowerCase();
    if (!q) return clearOnPick ? [] : skus.slice(0, 100);
    return skus
      .filter(
        (s) =>
          (s.code || "").toLowerCase().includes(q) ||
          (s.name || "").toLowerCase().includes(q)
      )
      .slice(0, 100);
  }, [skus, text, clearOnPick]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const pick = (sku) => {
    onValueChange(sku.id);
    if (clearOnPick) {
      setText("");
      setOpen(false);
      return;
    }
    setText(skuOptionLabel(sku));
    setOpen(false);
  };

  return (
    <div ref={wrapRef} className="t6-po-sku-combobox">
      <div className="t6-po-sku-combobox-input-wrap">
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder={placeholder}
          value={text}
          onChange={(e) => {
            const v = e.target.value;
            setText(v);
            setOpen(true);
            if (value) onValueChange("");
            if (onTextChange) onTextChange(v);
          }}
          onFocus={() => setOpen(true)}
        />
        {!hideChevron && <FiChevronDown className="t6-po-sku-chevron" size={14} aria-hidden />}
      </div>
      {open && (
        <ul className="t6-po-sku-combobox-list" role="listbox">
          {filtered.length === 0 ? (
            <li className="t6-po-sku-combobox-empty">{text.trim() ? "No matching SKUs" : "Type to search SKUs"}</li>
          ) : (
            filtered.map((sku) => (
              <li key={sku.id}>
                <button
                  type="button"
                  role="option"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(sku)}
                >
                  <span>{sku.name}</span>
                  <span className="t6-po-sku-meta">{sku.code}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

export default function StoreOwnerPurchaseOrders() {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const [searchParams, setSearchParams] = useSearchParams();
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [skus, setSkus] = useState([]);
  const [taxRates, setTaxRates] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [vendorFilter, setVendorFilter] = useState("");
  const [poSearch, setPoSearch] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showPoUploadModal, setShowPoUploadModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedPO, setSelectedPO] = useState(null);
  const [formData, setFormData] = useState({
    vendor_id: "", expected_date: "", notes: "",
    items: []
  });
  const [poUploadFile, setPoUploadFile] = useState(null);
  const [poExtracting, setPoExtracting] = useState(false);
  const [poExtractionMeta, setPoExtractionMeta] = useState(null);
  const [poExtractionWarnings, setPoExtractionWarnings] = useState([]);
  const [poExtractionConfirmed, setPoExtractionConfirmed] = useState(false);
  const [poFormSource, setPoFormSource] = useState("manual");
  const [editFormData, setEditFormData] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [openingPdfId, setOpeningPdfId] = useState(null);
  const [linkedDraftPoId, setLinkedDraftPoId] = useState(null);
  const [showBranchOrderModal, setShowBranchOrderModal] = useState(false);
  const [branchOrderContext, setBranchOrderContext] = useState(null);
  const [openingBranchOrder, setOpeningBranchOrder] = useState(false);

  const showViewModalRef = useRef(false);
  const showEditModalRef = useRef(false);
  const selectedPOIdRef = useRef(null);
  showViewModalRef.current = showViewModal;
  showEditModalRef.current = showEditModal;
  selectedPOIdRef.current = selectedPO?.id ?? null;

  const fetchPurchaseOrders = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const params = new URLSearchParams();
      if (statusFilter) params.append('status', statusFilter);
      if (vendorFilter) params.append('vendor_id', vendorFilter);
      const response = await axios.get(`${API_URL}/tier6/purchase-orders?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.data.success) setPurchaseOrders(response.data.purchaseOrders || []);
    } catch (err) {
      if (!silent) setError('Failed to fetch purchase orders');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [statusFilter, vendorFilter]);

  const fetchVendors = useCallback(async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier6/vendors`, { headers: { Authorization: `Bearer ${token}` } });
      if (response.data.success) setVendors(response.data.vendors || []);
    } catch (err) { console.error('Error fetching vendors:', err); }
  }, []);

  const fetchSKUs = useCallback(async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier6/skus`, { headers: { Authorization: `Bearer ${token}` } });
      if (response.data.success) setSkus(response.data.skus || []);
    } catch (err) { console.error('Error fetching SKUs:', err); }
  }, []);

  const fetchTaxRates = useCallback(async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier6/tax-rates`, { headers: { Authorization: `Bearer ${token}` } });
      if (response.data.success) {
        setTaxRates((response.data.tax_rates || []).filter((t) => t.is_active !== false));
      }
    } catch (err) { console.error('Error fetching tax rates:', err); }
  }, []);

  const fetchStats = useCallback(async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier6/purchase-orders/stats`, { headers: { Authorization: `Bearer ${token}` } });
      if (response.data.success) setStats(response.data.stats);
    } catch (err) { console.error('Error fetching stats:', err); }
  }, []);

  useEffect(() => {
    fetchVendors();
    fetchSKUs();
    fetchTaxRates();
    fetchStats();
  }, [fetchVendors, fetchSKUs, fetchTaxRates, fetchStats]);

  useEffect(() => {
    fetchPurchaseOrders(false);
  }, [fetchPurchaseOrders]);

  const displayPurchaseOrders = useMemo(() => {
    const q = poSearch.trim().toLowerCase();
    if (!q) return purchaseOrders;
    return purchaseOrders.filter((po) => {
      const id = String(po.id || "").toLowerCase();
      const vendor = String(po.vendor?.name || "").toLowerCase();
      const notes = String(po.notes || "").toLowerCase();
      return id.includes(q) || vendor.includes(q) || notes.includes(q);
    });
  }, [purchaseOrders, poSearch]);

  const hasActivePoFilters =
    !!statusFilter || !!vendorFilter || !!poSearch.trim();

  const clearPoFilters = () => {
    setStatusFilter("");
    setVendorFilter("");
    setPoSearch("");
  };

  // Open existing PO view modal when navigated from stock history (?poId=)
  useEffect(() => {
    const poId = searchParams.get("poId");
    if (!poId) return;
    let cancelled = false;
    (async () => {
      try {
        const token = localStorage.getItem("accessToken");
        const res = await axios.get(`${API_URL}/tier6/purchase-orders/${poId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (cancelled) return;
        if (res.data.success && res.data.purchaseOrder) {
          setSelectedPO(res.data.purchaseOrder);
          setShowViewModal(true);
        } else {
          setError(res.data.message || "Purchase order not found");
          setTimeout(() => setError(""), 3000);
        }
      } catch (err) {
        if (cancelled) return;
        setError(err.response?.data?.message || "Failed to load purchase order");
        setTimeout(() => setError(""), 3000);
      } finally {
        if (!cancelled) {
          const next = new URLSearchParams(searchParams);
          next.delete("poId");
          setSearchParams(next, { replace: true });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams, setSearchParams]);

  const tier6PoPollRef = useRef(async () => {});
  tier6PoPollRef.current = async () => {
    if (typeof document !== 'undefined' && document.hidden) return;
    await Promise.all([
      fetchPurchaseOrders(true),
      fetchStats(),
      fetchVendors(),
      fetchSKUs(),
      fetchTaxRates(),
    ]);
    const poId = selectedPOIdRef.current;
    if (poId && showViewModalRef.current && !showEditModalRef.current) {
      try {
        const token = localStorage.getItem('accessToken');
        const res = await axios.get(`${API_URL}/tier6/purchase-orders/${poId}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.data.success && res.data.purchaseOrder) {
          setSelectedPO(res.data.purchaseOrder);
        }
      } catch (e) {
        if (e?.response?.status === 404) {
          setShowViewModal(false);
          setSelectedPO(null);
        }
      }
    }
  };

  useEffect(() => {
    const POLL_MS = 20000;
    const id = setInterval(() => tier6PoPollRef.current(), POLL_MS);
    return () => clearInterval(id);
  }, [fetchPurchaseOrders, fetchStats, fetchVendors, fetchSKUs, fetchTaxRates]);

  useRefetchOnVisible(() => {
    tier6PoPollRef.current();
  });

  const downloadPoPdf = async (po) => {
    if (!po?.id) return;
    setOpeningPdfId(po.id);
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier6/purchase-orders/${po.id}/pdf`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob'
      });
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const base = String(po.order_number || po.id).replace(/[^a-zA-Z0-9-_]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 72) || 'PO';
      link.setAttribute('download', `PO-${base}.pdf`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      setSuccess('Purchase order PDF downloaded');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      let msg = 'Failed to download PO PDF';
      const d = err.response?.data;
      if (d instanceof Blob) {
        try {
          const txt = await d.text();
          const p = JSON.parse(txt);
          if (p.message) msg = p.message;
          else if (p.error) msg = p.error;
        } catch {
          /* keep default */
        }
      } else if (d && typeof d === 'object' && (d.message || d.error)) {
        msg = d.message || d.error;
      } else if (typeof d === 'string') {
        try {
          const p = JSON.parse(d);
          if (p.message) msg = p.message;
        } catch {
          if (d) msg = d.slice(0, 200);
        }
      } else if (err.message) msg = err.message;
      setError(msg);
      setTimeout(() => setError(''), 5000);
    } finally {
      setOpeningPdfId(null);
    }
  };

  const buildPoPayload = (data) => ({
    vendor_id: data.vendor_id,
    expected_date: data.expected_date,
    notes: data.notes,
    items: (data.items || []).map((it) => {
      const skuRow = skus.find((s) => String(s.id) === String(it.sku_id));
      const perUnit = getPerUnitPayload(skuRow, it);
      const { type, value } = resolvePoLineDiscountState(it, skus);
      return {
        sku_id: it.sku_id,
        extracted_sku_code: it.extracted_sku_code || "",
        extracted_sku_name: it.extracted_sku_name || "",
        extracted_sku_description: it.extracted_sku_description || "",
        qty: parseFloat(it.qty) || 0,
        unit_cost: parseFloat(it.unit_cost) || 0,
        discount_type: type,
        discount_value: value,
        discount_percent: type === "percent" ? value : 0,
        tax_rate: resolveItemTaxRate(it, skus),
        ...(perUnit || {}),
      };
    }),
  });

  const resetPoExtractionState = () => {
    setPoUploadFile(null);
    setPoExtractionMeta(null);
    setPoExtractionWarnings([]);
    setPoExtractionConfirmed(false);
    setPoFormSource("manual");
  };

  const normalizeMatchText = (value) =>
    String(value || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "")
      .trim();

  const normalizeExtractedDate = (value) => {
    const raw = String(value || "").trim();
    if (!raw) return "";
    const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (iso) return `${iso[1]}-${String(iso[2]).padStart(2, "0")}-${String(iso[3]).padStart(2, "0")}`;
    const local = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (local) {
      const year = local[3].length === 2 ? `20${local[3]}` : local[3];
      return `${year}-${String(local[2]).padStart(2, "0")}-${String(local[1]).padStart(2, "0")}`;
    }
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
    return "";
  };

  const findVendorMatch = (name) => {
    const target = normalizeMatchText(name);
    if (!target) return null;
    return vendors.find((v) => normalizeMatchText(v.name) === target)
      || vendors.find((v) => {
        const candidate = normalizeMatchText(v.name);
        return candidate && (candidate.includes(target) || target.includes(candidate));
      })
      || null;
  };

  const findSkuMatch = (item) => {
    const code = normalizeMatchText(item?.sku_code);
    const name = normalizeMatchText(item?.sku_name || item?.description);
    if (!code && !name) return null;
    return skus.find((sku) => normalizeMatchText(sku.code) === code)
      || skus.find((sku) => normalizeMatchText(sku.name) === name)
      || skus.find((sku) => {
        const skuCode = normalizeMatchText(sku.code);
        const skuName = normalizeMatchText(sku.name);
        return (code && skuCode && (skuCode.includes(code) || code.includes(skuCode)))
          || (name && skuName && (skuName.includes(name) || name.includes(skuName)));
      })
      || null;
  };

  const mapExtractedPurchaseOrderToForm = (extracted, fileName) => {
    const warnings = [];
    const vendor = findVendorMatch(extracted?.vendor_name);
    if (extracted?.vendor_name && !vendor) {
      warnings.push(`Vendor "${extracted.vendor_name}" was extracted but not matched. Please select it manually.`);
    }

    const extractedItems = Array.isArray(extracted?.items) && extracted.items.length > 0
      ? extracted.items
      : [];

    const items = extractedItems.map((item) => {
      const sku = findSkuMatch(item);
      const extractedLabel = [item.sku_code, item.sku_name || item.description].filter(Boolean).join(" — ");
      const qty = Number(item.qty || 0) || 1;
      const lineTotal = Number(item.line_total || 0) || 0;
      const extractedCost = Number(item.unit_cost || 0) || (lineTotal && qty ? lineTotal / qty : 0);
      const defaults = sku ? applySkuDefaultsToLine(sku) : {};
      const taxRate = item.tax_rate !== undefined && item.tax_rate !== null && item.tax_rate !== ""
        ? String(item.tax_rate)
        : defaults.tax_rate || "";

      return {
        sku_id: sku?.id || "",
        extracted_sku_code: sku ? "" : item.sku_code || "",
        extracted_sku_name: sku ? "" : item.sku_name || item.description || item.sku_code || "Extracted SKU",
        extracted_sku_description: sku ? "" : item.description || item.sku_name || "",
        extracted_sku_display: sku ? "" : extractedLabel || item.description || item.sku_name || item.sku_code || "",
        qty,
        unit_cost: extractedCost ? String(Math.round(extractedCost * 100) / 100) : defaults.unit_cost || "",
        tax_rate: taxRate,
        tax_type_id: defaults.tax_type_id || "",
        ...(sku ? getPerUnitPayload(sku) || {} : {}),
      };
    });

    if (items.length === 0) {
      warnings.push("No line items were extracted. You can still enter them manually.");
    }

    const noteParts = [
      `Extracted from ${fileName || "uploaded file"}.`,
      extracted?.bill_number ? `Bill/Invoice #: ${extracted.bill_number}.` : "",
      extracted?.bill_date ? `Bill date: ${extracted.bill_date}.` : "",
      extracted?.notes || "",
    ].filter(Boolean);

    return {
      form: {
        vendor_id: vendor?.id || "",
        expected_date: normalizeExtractedDate(extracted?.expected_date || extracted?.bill_date),
        notes: noteParts.join(" "),
        items: items.length > 0 ? items : [],
      },
      warnings,
    };
  };

  const openManualCreatePO = () => {
    resetPoExtractionState();
    resetForm();
    setShowPoUploadModal(false);
    setShowCreateModal(true);
  };

  const closeCreateModal = () => {
    setShowCreateModal(false);
    resetForm();
    resetPoExtractionState();
  };

  const handleExtractPurchaseOrderFile = async () => {
    if (!poUploadFile) {
      setError("Please choose a PDF or image file first");
      setTimeout(() => setError(""), 3000);
      return;
    }
    try {
      setPoExtracting(true);
      const token = localStorage.getItem('accessToken');
      const payload = new FormData();
      payload.append("file", poUploadFile);
      const response = await axios.post(`${API_URL}/tier6/purchase-orders/extract`, payload, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const extracted = response.data?.extracted || {};
      const mapped = mapExtractedPurchaseOrderToForm(extracted, poUploadFile.name);
      setFormData(mapped.form);
      setPoExtractionWarnings(mapped.warnings);
      setPoExtractionMeta({ ...(response.data?.meta || {}), extracted });
      setPoExtractionConfirmed(false);
      setPoFormSource("extracted");
      setShowPoUploadModal(false);
      setShowCreateModal(true);
    } catch (err) {
      setError(err.response?.data?.error || err.response?.data?.message || "Failed to extract purchase order details");
      setTimeout(() => setError(""), 5000);
    } finally {
      setPoExtracting(false);
    }
  };

  const handleCreatePO = async (e) => {
    e.preventDefault();
    if (poFormSource === "extracted" && !poExtractionConfirmed) {
      setError("Please confirm the extracted purchase order details before creating the PO");
      setTimeout(() => setError(""), 4000);
      return;
    }
    if (!formData.vendor_id || formData.items.length === 0) {
      setError('Please select a vendor and add at least one item'); return;
    }
    if (formData.items.some((it) => !it.sku_id && !(it.extracted_sku_code || it.extracted_sku_name))) {
      setError('Please select or enter a SKU for each line item');
      setTimeout(() => setError(''), 4000);
      return;
    }
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.post(`${API_URL}/tier6/purchase-orders`, buildPoPayload(formData), { headers: { Authorization: `Bearer ${token}` } });
      if (response.data.success) {
        setSuccess('Purchase order created as draft. Submit it to send for approval.');
        setLinkedDraftPoId(response.data.purchaseOrder?.id || null);
        setShowCreateModal(false); resetForm(); resetPoExtractionState(); fetchPurchaseOrders(); fetchStats();
        setTimeout(() => setSuccess(""), 3000);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create purchase order');
      setTimeout(() => setError(""), 3000);
    }
  };

  const resetForm = () => {
    setFormData({ vendor_id: "", expected_date: "", notes: "", items: [] });
    setLinkedDraftPoId(null);
  };

  const buildBranchOrderLinesFromPo = (po) => {
    return (po.items || []).map((it) => {
      const poQty = Number(it.qty) || 0;
      const allocated = Number(it.qty_branch_allocated) || 0;
      return {
        po_item_id: it.id,
        sku_id: it.sku_id || it.sku?.id,
        po_qty: poQty,
        po_qty_remaining: Math.max(0, poQty - allocated),
        unit_cost: it.unit_cost,
        discount_type: it.discount_type,
        discount_value: it.discount_value,
        discount_percent: it.discount_percent,
        tax_rate: it.sku?.tax_rate,
        sku: it.sku || skus.find((s) => String(s.id) === String(it.sku_id)),
      };
    }).filter((row) => row.sku_id && row.po_qty_remaining > 0);
  };

  const ensurePoSavedForBranchOrder = async () => {
    if (!formData.vendor_id || formData.items.length === 0) {
      throw new Error('Please select a vendor and add at least one item');
    }
    if (formData.items.some((it) => !it.sku_id)) {
      throw new Error('Please select a SKU for each line item');
    }
    const token = localStorage.getItem('accessToken');
    const headers = { Authorization: `Bearer ${token}` };
    const payload = buildPoPayload(formData);

    if (linkedDraftPoId) {
      await axios.put(`${API_URL}/tier6/purchase-orders/${linkedDraftPoId}`, payload, { headers });
      const res = await axios.get(`${API_URL}/tier6/purchase-orders/${linkedDraftPoId}`, { headers });
      if (!res.data.success) throw new Error('Failed to refresh purchase order');
      return res.data.purchaseOrder;
    }

    const response = await axios.post(`${API_URL}/tier6/purchase-orders`, payload, { headers });
    if (!response.data.success) throw new Error('Failed to save purchase order');
    const po = response.data.purchaseOrder;
    setLinkedDraftPoId(po.id);
    if (!po.items?.length) {
      const detail = await axios.get(`${API_URL}/tier6/purchase-orders/${po.id}`, { headers });
      return detail.data.purchaseOrder;
    }
    return po;
  };

  const openBranchOrderModalForPo = (po) => {
    const lines = buildBranchOrderLinesFromPo(po);
    if (lines.length === 0) {
      setError('No remaining PO quantity available for branch allocation');
      setTimeout(() => setError(''), 4000);
      return;
    }
    setBranchOrderContext({
      purchaseOrderId: po.id,
      poLabel: po.id?.slice(0, 8),
      initialLines: lines,
    });
    setShowBranchOrderModal(true);
  };

  const handleSendForBranchOrderFromCreate = async () => {
    try {
      setOpeningBranchOrder(true);
      setError('');
      const po = await ensurePoSavedForBranchOrder();
      fetchPurchaseOrders(true);
      fetchStats();
      openBranchOrderModalForPo(po);
      setSuccess('Purchase order saved as draft. Complete the branch order below.');
      setTimeout(() => setSuccess(''), 4000);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to prepare branch order');
      setTimeout(() => setError(''), 4000);
    } finally {
      setOpeningBranchOrder(false);
    }
  };

  const handleSendForBranchOrderFromView = () => {
    if (!selectedPO) return;
    openBranchOrderModalForPo(selectedPO);
  };

  const handleBranchOrderSuccess = async () => {
    setSuccess('Branch order submitted for Tier 1A approval. PO quantities updated.');
    setTimeout(() => setSuccess(''), 4000);
    await fetchPurchaseOrders(false);
    await fetchStats();
    if (linkedDraftPoId) {
      try {
        const token = localStorage.getItem('accessToken');
        const res = await axios.get(`${API_URL}/tier6/purchase-orders/${linkedDraftPoId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.data.success && res.data.purchaseOrder) {
          setSelectedPO(res.data.purchaseOrder);
        }
      } catch {
        /* ignore */
      }
    } else if (selectedPO?.id) {
      try {
        const token = localStorage.getItem('accessToken');
        const res = await axios.get(`${API_URL}/tier6/purchase-orders/${selectedPO.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.data.success) setSelectedPO(res.data.purchaseOrder);
      } catch {
        /* ignore */
      }
    }
  };

  const handleSubmitPO = async (poId) => {
    try {
      setSubmitting(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.post(`${API_URL}/tier6/purchase-orders/${poId}/submit`, {}, { headers: { Authorization: `Bearer ${token}` } });
      if (response.data.success) {
        setSuccess('Purchase order submitted for Tier 1A approval');
        setShowViewModal(false);
        setSelectedPO(null);
        fetchPurchaseOrders();
        fetchStats();
        setTimeout(() => setSuccess(""), 3000);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit purchase order');
      setTimeout(() => setError(""), 4000);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReceivePO = async (poId) => {
    try {
      setSubmitting(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.post(`${API_URL}/tier6/purchase-orders/${poId}/receive`, {}, { headers: { Authorization: `Bearer ${token}` } });
      if (response.data.success) {
        setSuccess('Purchase order received and inventory updated.');
        setShowViewModal(false);
        setSelectedPO(null);
        fetchPurchaseOrders();
        fetchStats();
        window.dispatchEvent(new Event('tier6-stock-refresh'));
        setTimeout(() => setSuccess(""), 3000);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to receive purchase order');
      setTimeout(() => setError(""), 4000);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEdit = (po) => {
    setSelectedPO(po);
    setEditFormData({
      vendor_id: po.vendor_id || "",
      expected_date: po.expected_date ? po.expected_date.split('T')[0] : "",
      notes: po.approval_notes || "",
      items: (po.items || []).map(it => {
        const sku = skus.find((s) => String(s.id) === String(it.sku_id));
        const taxRate = sku?.tax_rate != null && sku.tax_rate !== "" ? String(sku.tax_rate) : "";
        const discountType =
          it.discount_type === "flat" ? "flat" : "percent";
        const discountValue =
          it.discount_value != null && it.discount_value !== ""
            ? String(it.discount_value)
            : (it.discount_percent != null && it.discount_percent !== ""
              ? String(it.discount_percent)
              : (sku?.discount_percent != null && sku.discount_percent !== "" ? String(sku.discount_percent) : ""));
        return {
          sku_id: it.sku_id,
          qty: Number(it.qty) || 1,
          unit_cost: it.unit_cost != null && it.unit_cost !== "" ? String(it.unit_cost) : "",
          discount_type: discountType,
          discount_value: discountValue,
          tax_rate: taxRate,
          tax_type_id: sku?.tax_type_id || "",
        };
      })
    });
    if (po.items?.length === 0) setEditFormData(prev => ({ ...prev, items: [emptyPoLine()] }));
    setShowEditModal(true);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!selectedPO || !editFormData) return;
    if (editFormData.items.some((it) => !it.sku_id)) {
      setError('Please select a SKU for each line item');
      setTimeout(() => setError(''), 4000);
      return;
    }
    try {
      setSubmitting(true);
      const token = localStorage.getItem('accessToken');
      await axios.put(`${API_URL}/tier6/purchase-orders/${selectedPO.id}`, buildPoPayload(editFormData), { headers: { Authorization: `Bearer ${token}` } });
      setSuccess('Purchase order updated');
      setShowEditModal(false);
      setSelectedPO(null);
      setEditFormData(null);
      fetchPurchaseOrders();
      fetchStats();
      setTimeout(() => setSuccess(""), 3000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update purchase order');
      setTimeout(() => setError(""), 4000);
    } finally {
      setSubmitting(false);
    }
  };

  const addItemFromSku = (skuId) => {
    const sku = skus.find((s) => String(s.id) === String(skuId));
    if (!sku) return;
    if (formData.items.some((it) => String(it.sku_id) === String(sku.id))) {
      setError("This SKU is already on the order");
      setTimeout(() => setError(""), 3000);
      return;
    }
    setFormData((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          sku_id: sku.id,
          qty: 1,
          ...applySkuDefaultsToLine(sku),
        },
      ],
    }));
  };

  const removeItem = (index) => {
    setFormData((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  };

  const updateItem = (index, field, value) => {
    const newItems = [...formData.items];
    const isPatch = typeof field === "object" && field !== null && value === undefined;
    if (isPatch) {
      newItems[index] = { ...newItems[index], ...field };
    } else {
      newItems[index] = { ...newItems[index], [field]: value };
    }
    const skuId = isPatch ? field.sku_id : field === "sku_id" ? value : undefined;
    if (skuId !== undefined) {
      const sku = skus.find((s) => String(s.id) === String(skuId));
      if (sku) {
        newItems[index] = {
          ...newItems[index],
          ...applySkuDefaultsToLine(sku),
          extracted_sku_code: "",
          extracted_sku_name: "",
          extracted_sku_description: "",
          extracted_sku_display: "",
        };
      }
    }
    setFormData({ ...formData, items: newItems });
  };

  const updateEditItem = (index, field, value) => {
    if (!editFormData) return;
    const newItems = [...editFormData.items];
    const isPatch = typeof field === "object" && field !== null && value === undefined;
    if (isPatch) {
      newItems[index] = { ...newItems[index], ...field };
    } else {
      newItems[index] = { ...newItems[index], [field]: value };
    }
    const skuId = isPatch ? field.sku_id : field === "sku_id" ? value : undefined;
    if (skuId !== undefined) {
      const sku = skus.find((s) => String(s.id) === String(skuId));
      if (sku) {
        newItems[index] = { ...newItems[index], ...applySkuDefaultsToLine(sku) };
      }
    }
    setEditFormData({ ...editFormData, items: newItems });
  };

  const createOrderTotals = useMemo(() => calcPoOrderTotals(formData.items, skus), [formData.items, skus]);
  const editOrderTotals = useMemo(
    () => (editFormData ? calcPoOrderTotals(editFormData.items, skus) : null),
    [editFormData, skus]
  );

  const viewOrderTotals = useMemo(() => {
    if (!selectedPO?.items?.length) {
      return {
        subtotal: Number(selectedPO?.subtotal || 0),
        totalDiscount: Number(selectedPO?.discount_amount || 0),
        totalTax: Number(selectedPO?.tax || 0),
        grandTotal: poGrandTotal(selectedPO),
      };
    }
    let subtotal = 0;
    let totalDiscount = 0;
    let totalTax = 0;
    selectedPO.items.forEach((item) => {
      const pricing = pricingForSavedPoItem(item);
      subtotal += pricing.lineBefore;
      totalDiscount += pricing.discountAmt;
      totalTax += pricing.taxAmt;
    });
    return {
      subtotal,
      totalDiscount,
      totalTax,
      grandTotal: subtotal - totalDiscount + totalTax,
    };
  }, [selectedPO]);

  return (
    <div className="t6-container">
      {/* Header */}
      <div className="t6-header">
        <div className="t6-header-text">
          <h1><FiShoppingCart /> Purchase Orders</h1>
          <p>Create and manage warehouse purchase orders</p>
        </div>
        <div className="t6-header-actions">
          <button className="t6-btn t6-btn-primary" onClick={() => setShowPoUploadModal(true)}>
            <FiPlus size={14} /> Create PO
          </button>
        </div>
      </div>

      {/* Alerts */}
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

      {/* Stats */}
      {stats && (
        <div className="t6-stats">
          <div className="t6-stat-card">
            <div className="t6-stat-icon"><FiShoppingCart size={16} /></div>
            <div><div className="t6-stat-value">{stats.draft}</div><div className="t6-stat-label">Draft</div></div>
          </div>
          <div className="t6-stat-card">
            <div className="t6-stat-icon" style={{ background: '#FEF3C7', color: '#D97706' }}><FiAlertTriangle size={16} /></div>
            <div><div className="t6-stat-value" style={{ color: '#D97706' }}>{(stats.pending_tier1 || 0) + (stats.pending_tier1a || 0) + (stats.submitted || 0)}</div><div className="t6-stat-label">Pending Approval</div></div>
          </div>
          <div className="t6-stat-card">
            <div className="t6-stat-icon success"><FiCheckCircle size={16} /></div>
            <div><div className="t6-stat-value" style={{ color: '#059669' }}>{stats.approved}</div><div className="t6-stat-label">Approved</div></div>
          </div>
          <div className="t6-stat-card">
            <div className="t6-stat-icon info"><FiShoppingCart size={16} /></div>
            <div><div className="t6-stat-value" style={{ color: '#2563EB' }}>{formatMoney(Number(stats.totalValue || 0))}</div><div className="t6-stat-label">Total Value</div></div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="t6-toolbar t6-toolbar-orders">
        <FiFilter size={14} style={{ color: '#4B4B4B', flexShrink: 0 }} />
        <div className="t6-search t6-search--toolbar">
          <FiSearch size={14} />
          <input
            type="search"
            placeholder="Search PO # or vendor…"
            value={poSearch}
            onChange={(e) => setPoSearch(e.target.value)}
            aria-label="Search purchase orders"
          />
          {poSearch && (
            <button type="button" className="t6-clear" onClick={() => setPoSearch("")} aria-label="Clear search">
              <FiX size={12} />
            </button>
          )}
        </div>
        <select
          className="t6-select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          <option value="draft">Draft</option>
          <option value="pending_tier1">Pending Tier 1</option>
          <option value="pending_tier1a">Pending Tier 1A</option>
          <option value="submitted">Submitted</option>
          <option value="approved">Approved</option>
          <option value="finalized">Finalized</option>
          <option value="received">Received</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select
          className="t6-select"
          value={vendorFilter}
          onChange={(e) => setVendorFilter(e.target.value)}
          aria-label="Filter by vendor"
        >
          <option value="">All vendors</option>
          {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
        {hasActivePoFilters && (
          <button type="button" className="t6-btn t6-btn-secondary t6-btn-sm" onClick={clearPoFilters}>
            Clear filters
          </button>
        )}
        <button type="button" className="t6-btn t6-btn-secondary" onClick={() => fetchPurchaseOrders(false)}>
          <FiRefreshCw size={14} /> Refresh
        </button>
      </div>

      {/* Table */}
      <div className="t6-table-wrap">
        <table className="t6-table">
          <thead>
            <tr>
              <th>PO #</th><th>Vendor</th><th>Items</th><th>Total</th>
              <th>Expected</th><th>Status</th><th>Created</th><th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="8" className="t6-empty" style={{ padding: 0 }}>
                  <CrmSkeleton name="tier6-purchase-orders-table" loading layout="tier6-purchase-orders-table">
                    <div style={{ minHeight: 240, width: "100%" }} />
                  </CrmSkeleton>
                </td>
              </tr>
            ) : displayPurchaseOrders.length === 0 ? (
              <tr>
                <td colSpan="8" className="t6-empty">
                  <FiShoppingCart size={24} /><br />
                  {hasActivePoFilters ? "No purchase orders match your search or filters." : "No purchase orders found"}
                </td>
              </tr>
            ) : (
              displayPurchaseOrders.map(po => (
                <tr key={po.id}>
                  <td data-label="PO #">{po.id.slice(0, 8)}</td>
                  <td data-label="Vendor">{po.vendor?.name || '-'}</td>
                  <td data-label="Items">{po.items?.length || 0} items</td>
                  <td data-label="Total">{formatMoney(poGrandTotal(po))}</td>
                  <td data-label="Expected">{po.expected_date || '-'}</td>
                  <td data-label="Status"><span className={`t6-badge t6-badge-${po.status}`}>{formatStatusLabel(po.status)}</span></td>
                  <td data-label="Created">{new Date(po.created_at).toLocaleDateString()}</td>
                  <td data-label="Actions">
                    <div className="t6-actions-cell">
                      <button
                        className="t6-btn-icon"
                        type="button"
                        onClick={() => downloadPoPdf(po)}
                        disabled={openingPdfId === po.id}
                        title="Download PO as PDF"
                      >
                        <FiFileText size={14} />
                      </button>
                      <button className="t6-btn-icon" onClick={() => { setSelectedPO(po); setShowViewModal(true); }} title="View"><FiEye size={14} /></button>
                      {po.status === 'draft' && (
                        <>
                          <button className="t6-btn-icon t6-btn-icon-edit" onClick={() => handleOpenEdit(po)} title="Edit"><FiEdit2 size={14} /></button>
                          <button className="t6-btn t6-btn-primary t6-btn-sm" onClick={() => handleSubmitPO(po.id)} disabled={submitting} title="Submit for approval"><FiSend size={12} /> Submit</button>
                        </>
                      )}
                      {po.status === 'approved' && (
                        <button className="t6-btn t6-btn-primary t6-btn-sm" onClick={() => handleReceivePO(po.id)} disabled={submitting} title="Receive and update inventory"><FiPackage size={12} /> Receive</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Optional extraction step before Create PO */}
      {showPoUploadModal && (
        <div className="t6-modal-overlay" onClick={() => !poExtracting && setShowPoUploadModal(false)}>
          <div className="t6-modal" onClick={(e) => e.stopPropagation()}>
            <div className="t6-modal-header">
              <div>
                <h2>Upload Details</h2>
              </div>
              <button type="button" className="t6-modal-close" disabled={poExtracting} onClick={() => setShowPoUploadModal(false)}>
                <FiX size={16} />
              </button>
            </div>
            <div className="t6-modal-body">
              <div className="t6-po-extract-card">
                <div className="t6-po-extract-icon"><FiFile size={22} /></div>
                <div>
                  <h3>Upload bill, invoice, PDF, or photo</h3>
                  <p>Gemini reads the document and Tesseract OCR is used for images. Extracted values can still be edited before creation.</p>
                </div>
              </div>
              <label className="t6-po-file-drop">
                <FiUpload size={20} />
                <span>{poUploadFile ? poUploadFile.name : "Choose PDF or image file"}</span>
                <input
                  type="file"
                  accept="application/pdf,image/*"
                  onChange={(e) => setPoUploadFile(e.target.files?.[0] || null)}
                  disabled={poExtracting}
                />
              </label>
              <div className="t6-notice">
                <FiAlertTriangle size={14} />
                <span>Upload is optional. Manual PO creation stays available.</span>
              </div>
            </div>
            <div className="t6-modal-footer">
              <button type="button" className="t6-btn t6-btn-secondary" disabled={poExtracting} onClick={openManualCreatePO}>
                Create Manually
              </button>
              <button type="button" className="t6-btn t6-btn-primary" disabled={!poUploadFile || poExtracting} onClick={handleExtractPurchaseOrderFile}>
                <FiUpload size={14} /> {poExtracting ? "Extracting..." : "Upload & Extract"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create PO Modal */}
      {showCreateModal && (
        <div className="t6-modal-overlay" onClick={closeCreateModal}>
          <div className="t6-modal t6-modal-po t6-modal-order-details" onClick={(e) => e.stopPropagation()}>
            <div className="t6-modal-header">
              <div>
                <h2>{poFormSource === "extracted" ? "Review Extracted Purchase Order" : "Create Purchase Order"}</h2>
              </div>
              <button type="button" className="t6-modal-close" onClick={closeCreateModal}><FiX size={16} /></button>
            </div>
            <form onSubmit={handleCreatePO}>
              <div className="t6-modal-body">
                <div className="t6-form-row">
                  <div className="t6-form-group">
                    <label className="required">Vendor</label>
                    <select value={formData.vendor_id} onChange={(e) => setFormData({ ...formData, vendor_id: e.target.value })} required>
                      <option value="">Select Vendor</option>
                      {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  </div>
                  <div className="t6-form-group">
                    <label>Expected Date</label>
                    <input type="date" value={formData.expected_date} onChange={(e) => setFormData({ ...formData, expected_date: e.target.value })} />
                  </div>
                </div>
                <div className="t6-form-group">
                  <label>Notes</label>
                  <textarea className="t6-notes-input" value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} placeholder="Additional notes..." rows="2" />
                </div>

                {poFormSource === "extracted" && (
                  <div className="t6-po-extraction-review">
                    <div className="t6-po-extraction-review-head">
                      <FiCheckCircle size={16} />
                      <div>
                        <strong>Review extracted details</strong>
                        <span>{poExtractionMeta?.file_name ? `From ${poExtractionMeta.file_name}` : "From uploaded file"}</span>
                      </div>
                    </div>
                    {poExtractionWarnings.length > 0 && (
                      <ul className="t6-po-extraction-warnings">
                        {poExtractionWarnings.map((warning, idx) => <li key={`${warning}-${idx}`}>{warning}</li>)}
                      </ul>
                    )}
                    <label className="t6-po-confirm-checkbox">
                      <input
                        type="checkbox"
                        checked={poExtractionConfirmed}
                        onChange={(e) => setPoExtractionConfirmed(e.target.checked)}
                      />
                      <span>I confirm the extracted PO details are correct, or I have edited them.</span>
                    </label>
                  </div>
                )}

                <div className="t6-io-create-lines-panel iod-order-items-section">
                  <div className="t6-io-create-lines-header">
                    <h3 className="iod-order-items-section-title">Items</h3>
                  </div>

                  <div className="t6-io-sku-search-panel">
                    <div className="t6-io-sku-search-label">
                      <FiSearch size={14} aria-hidden />
                      <span>Search SKU</span>
                    </div>
                    <PoSkuSearchCombobox
                      skus={skus}
                      value=""
                      clearOnPick
                      hideChevron
                      onValueChange={addItemFromSku}
                      placeholder="Search by SKU code or item name..."
                    />
                    <p className="t6-io-sku-search-hint">
                      Type to search and select an item to add to the order
                    </p>
                  </div>

                  <div className="t6-order-details-table-scroll iod-items-table-wrap">
                    <table className="t6-table t6-table-order-details t6-table-po-create">
                      <colgroup>
                        <col className="t6-col-po-sku" />
                        <col className="t6-col-po-qty" />
                        <col className="t6-col-po-money" />
                        <col className="t6-col-po-money" />
                        <col className="t6-col-po-discount" />
                        <col className="t6-col-po-money" />
                        <col className="t6-col-po-tax" />
                        <col className="t6-col-po-money" />
                        <col className="t6-col-po-money" />
                        <col className="t6-col-po-actions" />
                      </colgroup>
                      <thead>
                        <tr>
                          <th>SKU</th>
                          <th>Qty</th>
                          <th>Unit Cost</th>
                          <th>Total Cost</th>
                          <th className="t6-th-discount">Discount</th>
                          <th>Disc Amt</th>
                          <th className="t6-th-discount">Tax %</th>
                          <th>Tax Amt</th>
                          <th>Total</th>
                          <th className="t6-th-io-actions"> </th>
                        </tr>
                      </thead>
                      <tbody>
                        {formData.items.length === 0 ? (
                          <tr className="t6-io-create-empty-row">
                            <td colSpan={10}>
                              <div className="t6-io-create-empty">
                                <FiBox size={42} aria-hidden />
                                <strong>No items added yet</strong>
                                <span>Search and select an SKU above to add items to your order.</span>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          formData.items.map((item, index) => {
                            const pricing = pricingForPoLine(item, skus);
                            const { lineBefore, discountAmt, taxAmt, lineTotal } = pricing;
                            const skuRow = skus.find((s) => String(s.id) === String(item.sku_id));
                            const uomLine = skuRow ? formatPerUnitConversionLine(skuRow, item.qty) : "";
                            return (
                              <tr key={item.sku_id || `extracted-${index}`}>
                                <td>
                                  {item.sku_id && skuRow ? (
                                    <div className="t6-po-line-sku">
                                      <span className="t6-po-line-sku-code">{skuRow.code || "—"}</span>
                                      <span className="t6-po-line-sku-name">{skuRow.name || ""}</span>
                                    </div>
                                  ) : (
                                    <PoSkuSearchCombobox
                                      skus={skus}
                                      value={item.sku_id}
                                      displayValue={item.extracted_sku_display || item.extracted_sku_code || item.extracted_sku_name || ""}
                                      onValueChange={(id) => updateItem(index, "sku_id", id)}
                                      onTextChange={(text) => updateItem(index, {
                                        extracted_sku_display: text,
                                        extracted_sku_code: text,
                                        extracted_sku_name: text,
                                      })}
                                      placeholder="Link extracted SKU…"
                                    />
                                  )}
                                </td>
                                <td>
                                  <input
                                    type="number"
                                    className="t6-io-inline-input"
                                    value={item.qty}
                                    onChange={(e) => updateItem(index, "qty", parseDecimalQty(e.target.value, 0))}
                                    min="0.01"
                                    step="0.01"
                                    placeholder="Qty"
                                    required
                                    {...poNumericDecimal}
                                    aria-label={`Quantity for line ${index + 1}`}
                                  />
                                  {uomLine ? (
                                    <div style={{ fontSize: 10, color: "#6B7280", marginTop: 2 }}>{uomLine}</div>
                                  ) : null}
                                </td>
                                <td style={{ whiteSpace: "nowrap" }}>
                                  <input
                                    type="text"
                                    className="t6-io-inline-input"
                                    style={{ maxWidth: 96 }}
                                    value={numberInputDisplay(item.unit_cost)}
                                    onChange={(e) => updateItem(index, "unit_cost", sanitizeNumericString(e.target.value, { allowDecimal: true }))}
                                    placeholder="0.00"
                                    required
                                    {...poNumericDecimal}
                                    aria-label={`Unit cost for line ${index + 1}`}
                                  />
                                </td>
                                <td style={{ whiteSpace: "nowrap", fontWeight: 600 }}>{formatMoney(lineBefore)}</td>
                                <td>
                                  {item.sku_id ? (
                                    <T6LineDiscountInput
                                      discountType={item.discount_type || "percent"}
                                      discountValue={item.discount_value}
                                      onTypeChange={(type) => updateItem(index, "discount_type", type)}
                                      onValueChange={(val) => updateItem(index, "discount_value", val)}
                                      ariaLabel={`Discount for line ${index + 1}`}
                                    />
                                  ) : (
                                    "—"
                                  )}
                                </td>
                                <td style={{ whiteSpace: "nowrap", color: discountAmt > 0 ? "#059669" : "#4B4B4B" }}>
                                  {item.sku_id && discountAmt > 0 ? `-${formatMoney(discountAmt)}` : "—"}
                                </td>
                                <td>
                                  <PoLineTaxCombobox
                                    taxRates={taxRates}
                                    taxRate={item.tax_rate}
                                    onChange={(patch) => updateItem(index, patch)}
                                  />
                                </td>
                                <td style={{ whiteSpace: "nowrap", color: "#4B4B4B" }}>
                                  {taxAmt > 0 ? formatMoney(taxAmt) : "—"}
                                </td>
                                <td style={{ whiteSpace: "nowrap", fontWeight: 600 }}>
                                  {item.sku_id ? formatMoney(lineTotal) : "—"}
                                </td>
                                <td style={{ textAlign: "center", width: 44 }}>
                                  <button
                                    type="button"
                                    className="t6-btn-icon"
                                    onClick={() => removeItem(index)}
                                    title="Remove line"
                                    style={{ color: "#DC2626", borderColor: "#FECACA" }}
                                  >
                                    <FiX size={14} />
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                      {formData.items.length > 0 && (
                        <tfoot>
                          <tr style={{ borderTop: "2px solid #E5E5E5", background: "#FAFAFA" }}>
                            <td colSpan={4} style={{ textAlign: "right", padding: "10px 12px", fontWeight: 600 }}>Subtotal</td>
                            <td colSpan={5} style={{ padding: "10px 12px", fontWeight: 600 }}>{formatMoney(createOrderTotals.subtotal)}</td>
                            <td />
                          </tr>
                          {createOrderTotals.totalDiscount > 0 && (
                            <tr style={{ background: "#F0FDF4" }}>
                              <td colSpan={4} style={{ textAlign: "right", padding: "8px 12px", fontWeight: 600, color: "#059669" }}>Total discount</td>
                              <td colSpan={5} style={{ padding: "8px 12px", fontWeight: 600, color: "#059669" }}>-{formatMoney(createOrderTotals.totalDiscount)}</td>
                              <td />
                            </tr>
                          )}
                          <tr style={{ background: "#FAFAFA" }}>
                            <td colSpan={4} style={{ textAlign: "right", padding: "8px 12px", fontWeight: 600, color: "#4B4B4B" }}>Tax</td>
                            <td colSpan={5} style={{ padding: "8px 12px", fontWeight: 600, color: "#4B4B4B" }}>{formatMoney(createOrderTotals.totalTax)}</td>
                            <td />
                          </tr>
                          <tr style={{ borderTop: "2px solid #FF7A00", background: "#FFF5EB" }}>
                            <td colSpan={4} style={{ textAlign: "right", padding: "12px", fontWeight: 700, fontSize: 15 }}>Total</td>
                            <td colSpan={5} style={{ padding: "12px", fontWeight: 700, fontSize: 15, color: "#FF7A00" }}>{formatMoney(createOrderTotals.grandTotal)}</td>
                            <td />
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                </div>

                <div className="t6-notice">
                  <FiAlertTriangle size={14} />
                  <span>This purchase order will be submitted for Tier 1A approval.</span>
                </div>
              </div>
              <div className="t6-modal-footer">
                <button type="button" className="t6-btn t6-btn-secondary" onClick={closeCreateModal}>Cancel</button>
                <button
                  type="button"
                  className="t6-btn t6-btn-secondary"
                  onClick={handleSendForBranchOrderFromCreate}
                  disabled={
                    openingBranchOrder ||
                    (poFormSource === "extracted" && !poExtractionConfirmed) ||
                    formData.items.every((it) => !it.sku_id && !(it.extracted_sku_code || it.extracted_sku_name))
                  }
                  title="Save PO and create a branch order from these line items"
                >
                  <FiTruck size={14} /> {openingBranchOrder ? 'Saving…' : 'Send for Branch Order'}
                </button>
                <button type="submit" className="t6-btn t6-btn-primary" disabled={poFormSource === "extracted" && !poExtractionConfirmed}>
                  <FiSave size={14} /> Create & Submit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View PO Modal */}
      {showViewModal && selectedPO && (
        <div className="t6-modal-overlay" onClick={() => setShowViewModal(false)}>
          <div className="t6-modal large t6-modal-order-details" onClick={(e) => e.stopPropagation()}>
            <div className="t6-modal-header">
              <div>
                <h2>Purchase Order Details</h2>
              </div>
              <button type="button" className="t6-modal-close" onClick={() => setShowViewModal(false)}><FiX size={16} /></button>
            </div>
            <div className="t6-modal-body">
              <div className="t6-detail-grid t6-detail-grid--fluid" style={{ marginBottom: 16 }}>
                <div className="t6-detail-item">
                  <FiShoppingCart size={14} />
                  <div><label>PO Number</label><span>{selectedPO.id.slice(0, 8)}</span></div>
                </div>
                <div className="t6-detail-item">
                  <FiCheckCircle size={14} />
                  <div><label>Status</label><span className={`t6-badge t6-badge-${selectedPO.status}`}>{formatStatusLabel(selectedPO.status)}</span></div>
                </div>
                <div className="t6-detail-item">
                  <FiShoppingCart size={14} />
                  <div><label>Vendor</label><span>{selectedPO.vendor?.name || '-'}</span></div>
                </div>
                <div className="t6-detail-item">
                  <FiShoppingCart size={14} />
                  <div><label>Subtotal</label><span>{formatMoney(viewOrderTotals.subtotal)}</span></div>
                </div>
                {viewOrderTotals.totalDiscount > 0 && (
                  <div className="t6-detail-item">
                    <FiShoppingCart size={14} />
                    <div><label>Total discount</label><span style={{ color: '#059669' }}>-{formatMoney(viewOrderTotals.totalDiscount)}</span></div>
                  </div>
                )}
                <div className="t6-detail-item">
                  <FiShoppingCart size={14} />
                  <div><label>Tax</label><span>{formatMoney(viewOrderTotals.totalTax)}</span></div>
                </div>
                <div className="t6-detail-item t6-detail-item--emphasis">
                  <FiShoppingCart size={14} />
                  <div><label>Total</label><span>{formatMoney(viewOrderTotals.grandTotal)}</span></div>
                </div>
              </div>

              <div className="t6-section iod-order-items-section">
                <div className="t6-section-header"><h3>Items</h3></div>
                <div className="t6-order-details-table-scroll iod-items-table-wrap">
                <table className="t6-table t6-table-order-details t6-table-po-details">
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Qty</th>
                      <th>Branch Allocation</th>
                      <th>Warehouse Qty</th>
                      <th>Unit Cost</th>
                      <th>Line Subtotal</th>
                      <th className="t6-th-discount">Discount</th>
                      <th>Discount Amount</th>
                      <th className="t6-th-discount">Tax %</th>
                      <th>Tax Amount</th>
                      <th>Line Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedPO.items?.map((item, index) => {
                      const pricing = pricingForSavedPoItem(item);
                      const poQty = Number(item.qty) || 0;
                      const branchAlloc = Number(item.qty_branch_allocated) || 0;
                      const whRecv = Math.max(0, poQty - branchAlloc);
                      const discLabel = formatLineDiscountLabel(
                        item.discount_type || "percent",
                        item.discount_value ?? item.discount_percent ?? item.sku?.discount_percent,
                        formatMoney
                      );
                      const taxPct = Number(item.sku?.tax_rate) || 0;
                      return (
                        <tr key={index}>
                          <td>{item.sku?.code || item.sku?.name || '-'}</td>
                          <td>{item.qty}</td>
                          <td style={{ color: branchAlloc > 0 ? '#D97706' : undefined }}>{branchAlloc || '—'}</td>
                          <td style={{ fontWeight: whRecv !== poQty ? 600 : undefined }}>{whRecv}</td>
                          <td>{formatMoney(Number(item.unit_cost || 0))}</td>
                          <td>{formatMoney(pricing.lineBefore)}</td>
                          <td>{discLabel}</td>
                          <td style={{ color: pricing.discountAmt > 0 ? '#059669' : undefined }}>
                            {pricing.discountAmt > 0 ? `-${formatMoney(pricing.discountAmt)}` : '—'}
                          </td>
                          <td>{taxPct ? `${taxPct}%` : '—'}</td>
                          <td>{pricing.taxAmt > 0 ? formatMoney(pricing.taxAmt) : '—'}</td>
                          <td style={{ fontWeight: 600 }}>{formatMoney(pricing.lineTotal)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
              </div>
            </div>
            <div className="t6-modal-footer">
              {selectedPO?.status === 'draft' && (
                <>
                  <button className="t6-btn t6-btn-secondary" onClick={handleSendForBranchOrderFromView} title="Create branch order from this PO">
                    <FiTruck size={14} /> Send for Branch Order
                  </button>
                  <button className="t6-btn t6-btn-secondary" onClick={() => { handleOpenEdit(selectedPO); setShowViewModal(false); setShowEditModal(true); }}><FiEdit2 size={14} /> Edit</button>
                  <button className="t6-btn t6-btn-primary" onClick={() => handleSubmitPO(selectedPO.id)} disabled={submitting}><FiSend size={14} /> Submit for Approval</button>
                </>
              )}
              {(selectedPO?.status === 'approved' || selectedPO?.status === 'submitted' || selectedPO?.status === 'pending_tier1a') && (
                <button className="t6-btn t6-btn-secondary" onClick={handleSendForBranchOrderFromView} title="Create branch order from remaining PO quantity">
                  <FiTruck size={14} /> Send for Branch Order
                </button>
              )}
              {selectedPO?.status === 'approved' && (
                <button className="t6-btn t6-btn-primary" onClick={() => handleReceivePO(selectedPO.id)} disabled={submitting}><FiPackage size={14} /> Receive (Update Inventory)</button>
              )}
              <button className="t6-btn t6-btn-secondary" onClick={() => { setShowViewModal(false); setSelectedPO(null); }}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Edit PO Modal (draft only) */}
      {showEditModal && selectedPO && editFormData && (
        <div className="t6-modal-overlay" onClick={() => { setShowEditModal(false); setSelectedPO(null); setEditFormData(null); }}>
          <div className="t6-modal t6-modal-po" onClick={(e) => e.stopPropagation()}>
            <div className="t6-modal-header">
              <div>
                <h2>Edit Purchase Order</h2>
              </div>
              <button type="button" className="t6-modal-close" onClick={() => { setShowEditModal(false); setSelectedPO(null); setEditFormData(null); }}><FiX size={16} /></button>
            </div>
            <form onSubmit={handleSaveEdit}>
              <div className="t6-modal-body">
                <div className="t6-form-row">
                  <div className="t6-form-group">
                    <label className="required">Vendor</label>
                    <select value={editFormData.vendor_id} onChange={(e) => setEditFormData({ ...editFormData, vendor_id: e.target.value })} required>
                      <option value="">Select Vendor</option>
                      {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  </div>
                  <div className="t6-form-group">
                    <label>Expected Date</label>
                    <input type="date" value={editFormData.expected_date} onChange={(e) => setEditFormData({ ...editFormData, expected_date: e.target.value })} />
                  </div>
                </div>
                <div className="t6-form-group">
                  <label>Notes</label>
                  <textarea className="t6-notes-input" value={editFormData.notes} onChange={(e) => setEditFormData({ ...editFormData, notes: e.target.value })} rows="2" />
                </div>
                <div className="t6-items-section">
                  <div className="t6-items-header">
                    <h3>Items</h3>
                    <button type="button" className="t6-btn t6-btn-secondary t6-btn-sm" onClick={() => setEditFormData({ ...editFormData, items: [...editFormData.items, emptyPoLine()] })}><FiPlus size={12} /> Add Item</button>
                  </div>
                  <div className="t6-items-table-head t6-items-table-head-with-discount">
                    <span>SKU</span><span>Qty</span><span>Unit Cost</span><span className="t6-col-total t6-readonly-total">Total Cost</span><span className="t6-col-disc-pct">Discount</span><span className="t6-col-total t6-readonly-total">Disc Amt</span><span className="t6-col-tax-pct">Tax %</span><span className="t6-col-total t6-readonly-total">Tax Amt</span><span className="t6-col-total t6-readonly-total">Total</span><span></span>
                  </div>
                  {editFormData.items.map((item, index) => {
                    const pricing = pricingForPoLine(item, skus);
                    const { lineBefore, discountAmt, taxAmt, lineTotal } = pricing;
                    return (
                      <div key={index} className="t6-item-row t6-item-row-with-discount">
                        <PoSkuSearchCombobox
                          skus={skus}
                          value={item.sku_id}
                          onValueChange={(id) => updateEditItem(index, 'sku_id', id)}
                          placeholder="Search SKU…"
                        />
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <input type="number" value={item.qty} onChange={(e) => updateEditItem(index, 'qty', parseDecimalQty(e.target.value, 0))} min="0.01" step="0.01" required {...poNumericDecimal} />
                          {(() => {
                            const skuRow = skus.find((s) => String(s.id) === String(item.sku_id));
                            const line = skuRow ? formatPerUnitConversionLine(skuRow, item.qty) : '';
                            return line ? <span style={{ fontSize: 10, color: '#6B7280' }}>{line}</span> : null;
                          })()}
                        </div>
                        <input
                          className="t6-po-unit-cost-input"
                          type="text"
                          value={numberInputDisplay(item.unit_cost)}
                          onChange={(e) => updateEditItem(index, 'unit_cost', sanitizeNumericString(e.target.value, { allowDecimal: true }))}
                          placeholder="0.00"
                          required
                          {...poNumericDecimal}
                        />
                        <span className="t6-item-total t6-readonly-total" aria-readonly="true">{formatMoney(lineBefore)}</span>
                        {item.sku_id ? (
                          <T6LineDiscountInput
                            discountType={item.discount_type || "percent"}
                            discountValue={item.discount_value}
                            onTypeChange={(type) => updateEditItem(index, "discount_type", type)}
                            onValueChange={(val) => updateEditItem(index, "discount_value", val)}
                            ariaLabel={`Discount for line ${index + 1}`}
                          />
                        ) : (
                          <span className="t6-item-total t6-readonly-total">—</span>
                        )}
                        <span className="t6-item-total t6-readonly-total" style={{ color: discountAmt > 0 ? '#059669' : undefined }} aria-readonly="true">
                          {item.sku_id && discountAmt > 0 ? `-${formatMoney(discountAmt)}` : '—'}
                        </span>
                        <PoLineTaxCombobox
                          taxRates={taxRates}
                          taxRate={item.tax_rate}
                          onChange={(patch) => updateEditItem(index, patch)}
                        />
                        <span className="t6-item-total t6-readonly-total" aria-readonly="true">{taxAmt > 0 ? formatMoney(taxAmt) : '—'}</span>
                        <span className="t6-item-total t6-readonly-total" style={{ fontWeight: 600 }} aria-readonly="true">{item.sku_id ? formatMoney(lineTotal) : '—'}</span>
                        {editFormData.items.length > 1 ? (
                          <button type="button" className="t6-btn-remove" onClick={() => setEditFormData({ ...editFormData, items: editFormData.items.filter((_, i) => i !== index) })} aria-label="Remove line"><FiX size={12} /></button>
                        ) : (
                          <span className="t6-po-item-actions-spacer" aria-hidden="true" />
                        )}
                      </div>
                    );
                  })}
                  {editOrderTotals && (
                    <div className="t6-totals-block">
                      <div className="t6-total-line"><span>Subtotal</span><span>{formatMoney(editOrderTotals.subtotal)}</span></div>
                      {editOrderTotals.totalDiscount > 0 && (
                        <div className="t6-total-line"><span>Total discount</span><span style={{ color: '#059669' }}>-{formatMoney(editOrderTotals.totalDiscount)}</span></div>
                      )}
                      <div className="t6-total-line"><span>Tax</span><span>{formatMoney(editOrderTotals.totalTax)}</span></div>
                      <div className="t6-total-row"><span>Total</span><span>{formatMoney(editOrderTotals.grandTotal)}</span></div>
                    </div>
                  )}
                </div>
              </div>
              <div className="t6-modal-footer">
                <button type="button" className="t6-btn t6-btn-secondary" onClick={() => { setShowEditModal(false); setSelectedPO(null); setEditFormData(null); }}>Cancel</button>
                <button type="submit" className="t6-btn t6-btn-primary" disabled={submitting}><FiSave size={14} /> Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PoBranchOrderModal
        open={showBranchOrderModal}
        onClose={() => {
          setShowBranchOrderModal(false);
          setBranchOrderContext(null);
        }}
        purchaseOrderId={branchOrderContext?.purchaseOrderId}
        poLabel={branchOrderContext?.poLabel}
        initialLines={branchOrderContext?.initialLines || []}
        onSuccess={handleBranchOrderSuccess}
      />
    </div>
  );
}
