import React, { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { useTabFromUrl } from "../../hooks/useTabFromUrl";
import { createPortal } from "react-dom";
import {
  numberInputDisplay,
  numericInputProps,
  sanitizeNumericString,
} from "../../utils/numberInput";
import {
  calcLinePricingWithDiscount,
  formatLineDiscountLabel,
  resolveLineDiscountFromSources,
} from "../../utils/lineDiscountPricing";
import T6LineDiscountInput from "../../components/tier6/T6LineDiscountInput";
import api from "../../services/api";
import {
  FiPackage,
  FiTruck,
  FiCheckCircle,
  FiX,
  FiAlertTriangle,
  FiEye,
  FiBox,
  FiRefreshCw,
  FiFilter,
  FiMail,
  FiShoppingCart,
  FiDownload,
  FiDollarSign,
  FiPlus,
  FiEdit,
  FiTrash2,
  FiToggleLeft,
  FiToggleRight,
  FiFileText,
  FiClock,
  FiChevronDown,
  FiSearch,
  FiSave
} from "react-icons/fi";
import "./Tier6Theme.css";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { TIER1_TWO_COL_GRID } from "../../utils/tier1Responsive";
import { formatStatusLabel } from "../../utils/formatStatusLabel";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import { useRefetchOnVisible } from "../../hooks/useRefetchOnVisible";
import InternalOrderBillModalContent from "../../components/internalOrders/InternalOrderBillModalContent";
import "../../components/internalOrders/InternalOrderDetailsModalLayout.css";
import { isWarehouseAddedLine, WarehouseAddedLineMark } from "../../components/internalOrders/WarehouseAddedLineMark";
import {
  buildOrderChangesSummary,
  buildInternalOrderActivityTimeline,
  describeInternalOrderTrackingId,
} from "../../utils/internalOrderBillDisplay";
import { formatPerUnitConversionLine, getPerUnitPayload, parseDecimalQty } from "../../utils/skuUom";
import IoLineTaxCombobox from "../../components/inventory/IoLineTaxCombobox";

const EMPTY_IO_TAX = { tax_rate: "", tax_type_id: "" };

function skuTaxFieldsFromSku(sku) {
  if (!sku) return { ...EMPTY_IO_TAX };
  return {
    tax_rate: sku.tax_rate != null && sku.tax_rate !== "" ? String(sku.tax_rate) : "",
    tax_type_id: sku.tax_type_id || "",
  };
}

function parseIoTaxRate(value) {
  if (value === undefined || value === null || value === "") return 0;
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

function resolveIoLineTaxRate(item, taxOverrides) {
  if (item?.tax_rate !== undefined && item?.tax_rate !== null && item?.tax_rate !== "") {
    return parseIoTaxRate(item.tax_rate);
  }
  const ov = taxOverrides?.[item?.sku_id];
  if (ov?.tax_rate !== undefined && ov?.tax_rate !== null && ov?.tax_rate !== "") {
    return parseIoTaxRate(ov.tax_rate);
  }
  const sku = item?.sku_snapshot || item?.skus;
  return parseIoTaxRate(sku?.tax_rate);
}

function normalizeDiscountOverride(override) {
  if (override == null) return null;
  if (typeof override === "object") {
    return resolveLineDiscountFromSources({
      discountType: override.discount_type,
      discountValue: override.discount_value,
    });
  }
  const num = Number(override);
  if (Number.isFinite(num)) {
    return { type: "percent", value: Math.min(100, Math.max(0, num)) };
  }
  return null;
}

function resolveIoLineDiscount(item, discountOverrides) {
  const override = normalizeDiscountOverride(discountOverrides?.[item?.sku_id]);
  if (override) return override;
  return resolveLineDiscountFromSources({
    discountType: item?.discount_type,
    discountValue: item?.discount_value,
    discountPercent: item?.discount_percent,
    skuDiscountPercent: item?.sku_snapshot?.discount_percent ?? item?.skus?.discount_percent,
  });
}

function discountOverrideFromItem(item) {
  const { type, value } = resolveIoLineDiscount(item);
  return { discount_type: type, discount_value: value };
}

function calcIoLinePricing({ qty, unitCost, discountType, discountValue, taxRatePct }) {
  return calcLinePricingWithDiscount({
    qty,
    unitCost,
    discountType,
    discountValue,
    taxRatePct,
  });
}

const ioSkuOptionLabel = (sku) => `${sku.code} — ${sku.name}`;

const IO_PRIORITY_FILTER_OPTIONS = [
  { key: "", label: "All priorities" },
  { key: "low", label: "Low" },
  { key: "normal", label: "Normal" },
  { key: "high", label: "High" },
  { key: "urgent", label: "Urgent" },
];

function formatIoOrderDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString();
}

const ioNumericInt = numericInputProps({ allowDecimal: false });
const ioNumericQty = numericInputProps({ allowDecimal: true });
const ioNumericDecimal = numericInputProps({ allowDecimal: true });

function parseIoDraftQty(v) {
  if (v === undefined || v === null) return null;
  if (typeof v === "string" && v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Same rule as inventory-check: use approved_qty when set, else requested_qty */
function previewIoLineRequiredQty(item, draft) {
  const d = draft || {};
  const serverReq = Number(item.requested_qty || 0);
  const serverApp =
    item.approved_qty != null && item.approved_qty !== "" ? Number(item.approved_qty) : null;
  const effApp = d.approved !== undefined ? parseIoDraftQty(d.approved) : serverApp;
  const effReq = d.requested !== undefined ? parseIoDraftQty(d.requested) ?? serverReq : serverReq;
  if (effApp != null && effApp >= 0) return effApp;
  return effReq >= 0 ? effReq : 0;
}

/**
 * SKU picker: input stays instant; search is debounced and runs on the server
 * (avoids filtering thousands of SKUs in the main thread).
 */
function IoSkuSearchCombobox({
  searchSkus,
  value,
  onPick,
  onClearSelection,
  placeholder = "Search SKU code or name…",
  clearOnPick = false,
  hideChevron = false,
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [menuRect, setMenuRect] = useState(null);
  const wrapRef = useRef(null);
  const inputWrapRef = useRef(null);
  const menuRef = useRef(null);
  const pickedSkuRef = useRef(null);
  const searchSeq = useRef(0);

  const updateMenuRect = useCallback(() => {
    const el = inputWrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setMenuRect({
      top: rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, 160),
    });
  }, []);

  useEffect(() => {
    const id = setTimeout(() => setDebouncedQ(text.trim()), 160);
    return () => clearTimeout(id);
  }, [text]);

  useEffect(() => {
    if (!value) {
      pickedSkuRef.current = null;
      setText("");
    } else if (pickedSkuRef.current && String(pickedSkuRef.current.id) === String(value)) {
      setText(ioSkuOptionLabel(pickedSkuRef.current));
    }
  }, [value]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const q = debouncedQ;
    if (!q) {
      setResults([]);
      setSearching(false);
      return;
    }
    const seq = ++searchSeq.current;
    setSearching(true);
    (async () => {
      try {
        const rows = await searchSkus(q);
        if (cancelled || seq !== searchSeq.current) return;
        setResults(Array.isArray(rows) ? rows.slice(0, 80) : []);
      } catch {
        if (!cancelled && seq === searchSeq.current) setResults([]);
      } finally {
        if (!cancelled && seq === searchSeq.current) setSearching(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, debouncedQ, searchSkus]);

  useLayoutEffect(() => {
    if (!open) {
      setMenuRect(null);
      return;
    }
    updateMenuRect();
  }, [open, debouncedQ, results.length, searching, updateMenuRect]);

  useEffect(() => {
    if (!open) return;
    const onScrollOrResize = () => updateMenuRect();
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open, updateMenuRect]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => {
      const inInput = wrapRef.current?.contains(e.target);
      const inMenu = menuRef.current?.contains(e.target);
      if (!inInput && !inMenu) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const pick = (sku) => {
    onPick(sku);
    if (clearOnPick) {
      pickedSkuRef.current = null;
      setText("");
      setResults([]);
      setDebouncedQ("");
      setOpen(false);
      return;
    }
    pickedSkuRef.current = sku;
    setText(ioSkuOptionLabel(sku));
    setOpen(false);
  };

  const menuContent = !debouncedQ ? (
    <li className="t6-po-sku-combobox-empty">Type to search SKUs</li>
  ) : searching ? (
    <li className="t6-po-sku-combobox-empty">Searching…</li>
  ) : results.length === 0 ? (
    <li className="t6-po-sku-combobox-empty">No matching SKUs</li>
  ) : (
    results.map((sku) => (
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
  );

  return (
    <div ref={wrapRef} className="t6-po-sku-combobox">
      <div ref={inputWrapRef} className="t6-po-sku-combobox-input-wrap">
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder={placeholder}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            if (value) onClearSelection();
          }}
          onFocus={() => setOpen(true)}
        />
        {!hideChevron && <FiChevronDown className="t6-po-sku-chevron" size={14} aria-hidden />}
      </div>
      {open && menuRect && typeof document !== "undefined"
        ? createPortal(
            <ul
              ref={menuRef}
              className="t6-po-sku-combobox-list t6-po-sku-combobox-list--portal"
              role="listbox"
              style={{
                position: "fixed",
                top: menuRect.top,
                left: menuRect.left,
                width: menuRect.width,
              }}
            >
              {menuContent}
            </ul>,
            document.body
          )
        : null}
    </div>
  );
}

export default function WarehouseInternalOrders() {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState("orders");
  useTabFromUrl(setActiveTab, ["orders", "pricing"]);

  // Orders tab state
  const [orders, setOrders] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [orderSearch, setOrderSearch] = useState("");
  const [branchLocations, setBranchLocations] = useState([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Priority Pricing tab state
  const [pricingList, setPricingList] = useState([]);
  const [pricingLoading, setPricingLoading] = useState(false);
  const [showPricingModal, setShowPricingModal] = useState(false);
  const [editingPricing, setEditingPricing] = useState(null);
  const [pricingForm, setPricingForm] = useState({
    priority_key: "normal",
    label: "",
    extra_charge: '',
    charge_type: "flat",
    description: "",
    is_active: true
  });
  const [savingPricing, setSavingPricing] = useState(false);
  const [warehouses, setWarehouses] = useState([]);
  const [selectedWarehouse, setSelectedWarehouse] = useState("");

  const [showViewModal, setShowViewModal] = useState(false);
  const [showProcessModal, setShowProcessModal] = useState(false);
  const [showShipModal, setShowShipModal] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [packedItems, setPackedItems] = useState([]);
  const [shippedItems, setShippedItems] = useState([]);
  const [trackingNumber, setTrackingNumber] = useState("");
  const [inventoryCheck, setInventoryCheck] = useState(null);
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [reviewedOrderIds, setReviewedOrderIds] = useState(new Set());
  const [orderDiscounts, setOrderDiscounts] = useState({});
  const [orderTaxes, setOrderTaxes] = useState({});
  const [taxRates, setTaxRates] = useState([]);
  const [savingDiscount, setSavingDiscount] = useState(false);
  const [viewModalLoading, setViewModalLoading] = useState(false);
  const [downloadingBillId, setDownloadingBillId] = useState(null);
  const [showBillModal, setShowBillModal] = useState(false);
  const [billModalOrderId, setBillModalOrderId] = useState(null);
  const [billModalData, setBillModalData] = useState(null);
  const [billModalInternalOrder, setBillModalInternalOrder] = useState(null);
  const [billModalLoading, setBillModalLoading] = useState(false);
  const [billModalError, setBillModalError] = useState(null);
  const [billModalDownloading, setBillModalDownloading] = useState(false);

  const [addIoLine, setAddIoLine] = useState({ sku_id: "", requested_qty: 1, unit_cost: "", sku_snapshot: null });
  const [lineQtyDraft, setLineQtyDraft] = useState({});
  const [ioLineSavingId, setIoLineSavingId] = useState(null);
  const [addingIoLine, setAddingIoLine] = useState(false);
  const [ioLineRemoveConfirmItem, setIoLineRemoveConfirmItem] = useState(null);
  const [ioLineRemoveDeleting, setIoLineRemoveDeleting] = useState(false);
  const [pricingDeleteConfirmId, setPricingDeleteConfirmId] = useState(null);
  const [pricingDeleteDeleting, setPricingDeleteDeleting] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [createPriorityPricing, setCreatePriorityPricing] = useState([]);
  const [createSelectedPriorityPricing, setCreateSelectedPriorityPricing] = useState(null);
  const [createFormData, setCreateFormData] = useState({
    requesting_location_id: "",
    priority: "normal",
    requested_delivery_date: "",
    notes: "",
    items: [],
  });
  const [createOrderDiscounts, setCreateOrderDiscounts] = useState({});
  const [createStockBySku, setCreateStockBySku] = useState({});
  const [createStockLoading, setCreateStockLoading] = useState(false);

  const canEditIoLines = useMemo(() => {
    const s = selectedOrder?.status;
    return !!selectedOrder?.id && (s === "approved" || s === "processing");
  }, [selectedOrder?.id, selectedOrder?.status]);

  const orderTotals = useMemo(() => {
    if (!selectedOrder?.internal_order_items?.length) {
      return {
        subtotal: 0,
        totalDiscount: 0,
        afterDiscount: 0,
        totalTax: 0,
        grandTotal: 0,
        shipping: 0,
        other: 0,
        priorityCharge: 0,
      };
    }
    const items = selectedOrder.internal_order_items;
    let subtotal = 0;
    let totalDiscount = 0;
    let totalTax = 0;
    items.forEach((item) => {
      const unitCost = Number(item.unit_cost || 0);
      const qty = previewIoLineRequiredQty(item, lineQtyDraft[item.id]);
      const { type: discountType, value: discountValue } = resolveIoLineDiscount(item, orderDiscounts);
      const taxRatePct = resolveIoLineTaxRate(item, orderTaxes);
      const pricing = calcIoLinePricing({ qty, unitCost, discountType, discountValue, taxRatePct });
      subtotal += pricing.lineBefore;
      totalDiscount += pricing.discountAmt;
      totalTax += pricing.taxAmt;
    });
    const afterDiscount = subtotal - totalDiscount;
    const shipping = Number(selectedOrder.shipping_charges || 0);
    const other = Number(selectedOrder.special_order_charges || 0);
    const priorityCharge = Number(selectedOrder.priority_charge || 0);
    return {
      subtotal,
      totalDiscount,
      afterDiscount,
      totalTax,
      shipping,
      other,
      priorityCharge,
      grandTotal: afterDiscount + totalTax + shipping + other + priorityCharge,
    };
  }, [selectedOrder, orderDiscounts, orderTaxes, lineQtyDraft]);

  const orderActivityTimeline = useMemo(() => {
    if (!selectedOrder) return [];
    return buildInternalOrderActivityTimeline(selectedOrder);
  }, [selectedOrder]);

  const orderChangesSummaryText = useMemo(() => {
    if (!selectedOrder?.internal_order_items?.length) return null;
    return buildOrderChangesSummary(selectedOrder);
  }, [selectedOrder]);

  const fetchWarehouses = useCallback(async () => {
    try {
      const userData = JSON.parse(localStorage.getItem('userData') || '{}');
      const locId = userData.location_id || userData.locationId;
      if (locId) {
        setSelectedWarehouse(locId);
        setWarehouses([{ id: locId, name: userData.location_name || 'Warehouse' }]);
      }
    } catch (err) {
      console.error('Error determining warehouse:', err);
    }
  }, []);

  const fetchPricing = useCallback(async (silent = false) => {
    try {
      if (!silent) setPricingLoading(true);
      const params = selectedWarehouse ? `?warehouse_location_id=${selectedWarehouse}` : '';
      const response = await api.get(`/tier6/order-priority-pricing${params}`);
      if (response.data.success) {
        setPricingList(response.data.pricing || []);
      }
    } catch (err) {
      console.error('Error fetching pricing:', err);
      if (!silent) setError('Failed to fetch priority pricing');
    } finally {
      if (!silent) setPricingLoading(false);
    }
  }, [selectedWarehouse]);

  const handleSavePricing = async () => {
    if (!pricingForm.label.trim()) {
      setError('Label is required'); setTimeout(() => setError(''), 3000); return;
    }
    if (!selectedWarehouse) {
      setError('No warehouse selected'); setTimeout(() => setError(''), 3000); return;
    }
    try {
      setSavingPricing(true);
      await api.post('/tier6/order-priority-pricing', {
        warehouse_location_id: selectedWarehouse,
        priority_key: pricingForm.priority_key,
        label: pricingForm.label,
        extra_charge: Number(pricingForm.extra_charge) || 0,
        charge_type: pricingForm.charge_type,
        description: pricingForm.description,
        is_active: pricingForm.is_active
      });
      setSuccess(editingPricing ? 'Priority pricing updated' : 'Priority pricing created');
      setTimeout(() => setSuccess(''), 3000);
      setShowPricingModal(false);
      setEditingPricing(null);
      resetPricingForm();
      fetchPricing();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save pricing');
      setTimeout(() => setError(''), 3000);
    } finally {
      setSavingPricing(false);
    }
  };

  const executePricingDeleteConfirmed = async () => {
    const id = pricingDeleteConfirmId;
    if (!id) return;
    setPricingDeleteDeleting(true);
    try {
      await api.delete(`/tier6/order-priority-pricing/${id}`);
      setSuccess('Priority pricing deleted');
      setTimeout(() => setSuccess(''), 3000);
      fetchPricing();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete');
      setTimeout(() => setError(''), 3000);
    } finally {
      setPricingDeleteDeleting(false);
      setPricingDeleteConfirmId(null);
    }
  };

  const handleTogglePricing = async (item) => {
    try {
      await api.patch(`/tier6/order-priority-pricing/${item.id}/toggle`, {
        is_active: !item.is_active
      });
      fetchPricing();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to toggle');
      setTimeout(() => setError(''), 3000);
    }
  };

  const openEditPricing = (item) => {
    setEditingPricing(item);
    setPricingForm({
      priority_key: item.priority_key,
      label: item.label,
      extra_charge: item.extra_charge,
      charge_type: item.charge_type,
      description: item.description || "",
      is_active: item.is_active
    });
    setShowPricingModal(true);
  };

  const resetPricingForm = () => {
    setPricingForm({
      priority_key: "normal",
      label: "",
      extra_charge: '',
      charge_type: "flat",
      description: "",
      is_active: true
    });
  };

  const PRIORITY_OPTIONS = [
    { key: 'low', label: 'Low', color: '#6B7280' },
    { key: 'normal', label: 'Normal', color: '#2563EB' },
    { key: 'high', label: 'High', color: '#D97706' },
    { key: 'urgent', label: 'Urgent', color: '#DC2626' }
  ];

  const usedPriorityKeys = pricingList.map(p => p.priority_key);
  const availablePriorityKeys = editingPricing
    ? PRIORITY_OPTIONS
    : PRIORITY_OPTIONS.filter(p => !usedPriorityKeys.includes(p.key));

  const fetchCreatePriorityPricing = useCallback(async () => {
    if (!selectedWarehouse) return;
    try {
      const response = await api.get(
        `/tier6/order-priority-pricing?warehouse_location_id=${selectedWarehouse}`
      );
      if (response.data.success) {
        setCreatePriorityPricing(response.data.pricing || []);
      }
    } catch (err) {
      console.error("Error fetching priority pricing for create:", err);
    }
  }, [selectedWarehouse]);

  const fetchTaxRates = useCallback(async () => {
    try {
      const response = await api.get("/tier6/tax-rates");
      if (response.data.success) {
        setTaxRates((response.data.tax_rates || []).filter((t) => t.is_active !== false));
      }
    } catch (err) {
      console.error("Error fetching tax rates:", err);
    }
  }, []);

  const resetCreateForm = useCallback(() => {
    setCreateFormData({
      requesting_location_id: "",
      priority: "normal",
      requested_delivery_date: "",
      notes: "",
      items: [],
    });
    setCreateSelectedPriorityPricing(null);
    setCreateOrderDiscounts({});
    setCreateStockBySku({});
    setCreateStockLoading(false);
  }, []);

  const openCreateModal = useCallback(() => {
    resetCreateForm();
    setShowCreateModal(true);
    if (selectedWarehouse) {
      fetchCreatePriorityPricing();
    }
  }, [resetCreateForm, selectedWarehouse, fetchCreatePriorityPricing]);

  const removeCreateItem = (index) => {
    setCreateFormData((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  };

  const updateCreateItem = (index, field, value) => {
    setCreateFormData((prev) => {
      const items = [...prev.items];
      items[index] = { ...items[index], [field]: value };
      return { ...prev, items };
    });
  };

  const addCreateItemFromSku = (sku) => {
    if (!sku?.id) return;
    if (createFormData.items.some((it) => String(it.sku_id) === String(sku.id))) {
      setError("This SKU is already on the order");
      setTimeout(() => setError(""), 3000);
      return;
    }
    const perUnit = getPerUnitPayload(sku);
    setCreateOrderDiscounts((prev) => ({
      ...prev,
      [sku.id]: {
        discount_type: "percent",
        discount_value: sku.discount_percent != null ? Number(sku.discount_percent) : 0,
      },
    }));
    setCreateFormData((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          sku_id: sku.id,
          requested_qty: 1,
          unit_cost: sku.cost != null && sku.cost !== "" ? Number(sku.cost) : "",
          sku_snapshot: sku,
          ...skuTaxFieldsFromSku(sku),
          ...(perUnit || {}),
        },
      ],
    }));
  };

  const getCreateLineDiscount = useCallback((item) => {
    if (!item.sku_id) return { type: "percent", value: 0 };
    return resolveIoLineDiscount(item, createOrderDiscounts);
  }, [createOrderDiscounts]);

  const createOrderTotals = useMemo(() => {
    const validItems = createFormData.items.filter((it) => it.sku_id);
    let subtotal = 0;
    let totalDiscount = 0;
    let totalTax = 0;
    validItems.forEach((it) => {
      const qty = Number(it.requested_qty) || 0;
      const unitCost = Number(it.unit_cost) || 0;
      const { type: discountType, value: discountValue } = resolveIoLineDiscount(it, createOrderDiscounts);
      const taxRatePct = resolveIoLineTaxRate(it, null);
      const pricing = calcIoLinePricing({ qty, unitCost, discountType, discountValue, taxRatePct });
      subtotal += pricing.lineBefore;
      totalDiscount += pricing.discountAmt;
      totalTax += pricing.taxAmt;
    });
    const afterDiscount = subtotal - totalDiscount;
    let priorityCharge = 0;
    if (createSelectedPriorityPricing && Number(createSelectedPriorityPricing.extra_charge) > 0) {
      const raw = Number(createSelectedPriorityPricing.extra_charge) || 0;
      priorityCharge =
        createSelectedPriorityPricing.charge_type === "percent"
          ? (afterDiscount * raw) / 100
          : raw;
    }
    return {
      subtotal,
      totalDiscount,
      afterDiscount,
      totalTax,
      priorityCharge,
      grandTotal: afterDiscount + totalTax + priorityCharge,
    };
  }, [createFormData.items, createSelectedPriorityPricing, createOrderDiscounts]);

  useEffect(() => {
    if (!showCreateModal || !selectedWarehouse) {
      setCreateStockBySku({});
      return;
    }
    const skuIds = [...new Set(createFormData.items.map((it) => it.sku_id).filter(Boolean))];
    if (skuIds.length === 0) {
      setCreateStockBySku({});
      return;
    }
    let cancelled = false;
    (async () => {
      setCreateStockLoading(true);
      try {
        const res = await api.get(`/tier6/stock/by-location/${selectedWarehouse}`);
        if (cancelled || !res.data?.success) return;
        const map = {};
        (res.data.stock || []).forEach((row) => {
          if (skuIds.includes(row.sku_id)) {
            map[row.sku_id] = {
              available: (row.on_hand || 0) - (row.reserved || 0),
            };
          }
        });
        setCreateStockBySku(map);
      } catch (err) {
        console.error("Create order stock preview:", err);
        if (!cancelled) setCreateStockBySku({});
      } finally {
        if (!cancelled) setCreateStockLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showCreateModal, selectedWarehouse, createFormData.items]);

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    if (!createFormData.requesting_location_id) {
      setError("Please select a branch");
      setTimeout(() => setError(""), 3000);
      return;
    }
    const validItems = createFormData.items.filter((it) => it.sku_id);
    if (validItems.length === 0) {
      setError("Please add at least one SKU");
      setTimeout(() => setError(""), 3000);
      return;
    }
    for (const it of validItems) {
      const qty = Number(it.requested_qty);
      if (!Number.isFinite(qty) || qty <= 0) {
        setError("Each line must have a valid quantity");
        setTimeout(() => setError(""), 3000);
        return;
      }
    }

    setCreatingOrder(true);
    setError("");
    try {
      for (const it of validItems) {
        const disc = getCreateLineDiscount(it);
        if (disc.type === "percent") {
          const num = Math.min(100, Math.max(0, Number(disc.value) || 0));
          await api.patch(`/tier6/skus/${it.sku_id}/discount`, { discount_percent: num });
        }
        await api.patch(`/tier6/skus/${it.sku_id}/tax`, {
          tax_rate: resolveIoLineTaxRate(it, null),
          tax_type_id: it.tax_type_id || null,
        });
      }

      const response = await api.post(
        '/tier6/internal-orders',
        {
          requesting_location_id: createFormData.requesting_location_id,
          priority: createFormData.priority,
          requested_delivery_date: createFormData.requested_delivery_date || null,
          notes: createFormData.notes || "",
          total_amount: createOrderTotals.grandTotal,
          priority_pricing_id: createSelectedPriorityPricing?.id || null,
          priority_charge: createOrderTotals.priorityCharge,
          items: validItems.map((it) => {
            const perUnit = getPerUnitPayload(it.sku_snapshot || {}, it);
            const disc = getCreateLineDiscount(it);
            return {
              sku_id: it.sku_id,
              requested_qty: parseFloat(it.requested_qty) || 0,
              unit_cost: Number(it.unit_cost) || 0,
              discount_type: disc.type,
              discount_value: disc.value,
              discount_percent: disc.type === "percent" ? disc.value : 0,
              ...(perUnit || {}),
            };
          }),
        }
      );
      if (response.data.success) {
        setSuccess("Branch order submitted for Tier 1A approval");
        setTimeout(() => setSuccess(""), 3000);
        setShowCreateModal(false);
        resetCreateForm();
        fetchOrders(false);
        fetchStats();
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to create branch order");
      setTimeout(() => setError(""), 4000);
    } finally {
      setCreatingOrder(false);
    }
  };

  const fetchBranchLocations = useCallback(async () => {
    try {
      const response = await api.get('/tier1/locations');
      if (response.data.success) {
        const branches = (response.data.locations || [])
          .filter((loc) => !loc.is_warehouse)
          .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
        setBranchLocations(branches);
      }
    } catch (err) {
      console.error("Error fetching branch locations:", err);
    }
  }, []);

  const fetchOrders = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const params = new URLSearchParams();
      if (statusFilter) params.append('status', statusFilter);
      if (branchFilter) params.append('requesting_location_id', branchFilter);
      if (priorityFilter) params.append('priority', priorityFilter);
      const response = await api.get(`/tier6/internal-orders?${params.toString()}`);
      if (response.data.success) {
        setOrders(response.data.internal_orders || []);
      }
    } catch (err) {
      console.error('Error fetching orders:', err);
      if (!silent) setError('Failed to fetch orders');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [statusFilter, branchFilter, priorityFilter]);

  const branchFilterOptions = useMemo(() => {
    if (branchLocations.length > 0) return branchLocations;
    const byId = new Map();
    orders.forEach((order) => {
      const loc = order.requesting_location;
      if (loc?.id && !byId.has(loc.id)) {
        byId.set(loc.id, { id: loc.id, name: loc.name || "Branch" });
      }
    });
    return [...byId.values()].sort((a, b) =>
      String(a.name || "").localeCompare(String(b.name || ""))
    );
  }, [branchLocations, orders]);

  const displayOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter((order) => {
      const num = String(order.order_number || "").toLowerCase();
      const branch = String(order.requesting_location?.name || "").toLowerCase();
      return num.includes(q) || branch.includes(q);
    });
  }, [orders, orderSearch]);

  const hasActiveOrderFilters =
    !!statusFilter || !!branchFilter || !!priorityFilter || !!orderSearch.trim();

  const clearOrderFilters = () => {
    setStatusFilter("");
    setBranchFilter("");
    setPriorityFilter("");
    setOrderSearch("");
  };

  const fetchStats = useCallback(async () => {
    try {
      const response = await api.get('/tier6/internal-orders/stats');
      if (response.data.success) setStats(response.data.stats);
    } catch (err) { console.error('Error fetching stats:', err); }
  }, []);

  useEffect(() => {
    if (activeTab === "orders") {
      fetchOrders(false);
      fetchStats();
      fetchBranchLocations();
      fetchWarehouses();
      fetchTaxRates();
    } else if (activeTab === "pricing") {
      fetchWarehouses();
    }
  }, [activeTab, statusFilter, branchFilter, priorityFilter, fetchOrders, fetchStats, fetchWarehouses, fetchBranchLocations, fetchTaxRates]);

  useEffect(() => {
    if (selectedWarehouse) fetchPricing(false);
  }, [selectedWarehouse, fetchPricing]);

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const selectedWarehouseRef = useRef(selectedWarehouse);
  selectedWarehouseRef.current = selectedWarehouse;
  const showViewModalRef = useRef(false);
  const selectedOrderIdRef = useRef(null);
  showViewModalRef.current = showViewModal;
  selectedOrderIdRef.current = selectedOrder?.id ?? null;

  const fetchOrdersRef = useRef(fetchOrders);
  fetchOrdersRef.current = fetchOrders;
  const fetchStatsRef = useRef(fetchStats);
  fetchStatsRef.current = fetchStats;
  const fetchPricingRef = useRef(fetchPricing);
  fetchPricingRef.current = fetchPricing;

  const tier6InternalOrdersPollRef = useRef(async () => {});
  tier6InternalOrdersPollRef.current = async () => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const tab = activeTabRef.current;
    if (tab === 'orders') {
      await fetchOrdersRef.current(true);
      await fetchStatsRef.current();
      const oid = selectedOrderIdRef.current;
      if (showViewModalRef.current && oid) {
        try {
          const orderRes = await api.get(`/tier6/internal-orders/${oid}`);
          if (orderRes.data.success && orderRes.data.internal_order) {
            setSelectedOrder(orderRes.data.internal_order);
          }
        } catch (e) {
          console.error('Silent refresh order detail:', e);
        }
      }
    } else if (tab === 'pricing' && selectedWarehouseRef.current) {
      await fetchPricingRef.current(true);
    }
  };

  useEffect(() => {
    const POLL_MS = 20000;
    const id = setInterval(() => {
      tier6InternalOrdersPollRef.current();
    }, POLL_MS);
    return () => clearInterval(id);
  }, []);

  useRefetchOnVisible(() => {
    tier6InternalOrdersPollRef.current();
  });

  const handleViewOrder = useCallback(async (order) => {
    setShowViewModal(true);
    setSelectedOrder(null);
    setInventoryCheck(null);
    setViewModalLoading(true);
    setInventoryLoading(true);
    try {
      const [orderRes, invRes] = await Promise.all([
        api.get(`/tier6/internal-orders/${order.id}`),
        api.get(`/tier6/internal-orders/${order.id}/inventory-check`)
      ]);
      if (orderRes.data.success && orderRes.data.internal_order) {
        const fullOrder = orderRes.data.internal_order;
        setSelectedOrder(fullOrder);
        const discounts = {};
        const taxes = {};
        (fullOrder.internal_order_items || []).forEach((item) => {
          if (item.sku_id) {
            discounts[item.sku_id] = discountOverrideFromItem(item);
            taxes[item.sku_id] = skuTaxFieldsFromSku(item.skus);
          }
        });
        setOrderDiscounts(discounts);
        setOrderTaxes(taxes);
      }
      if (invRes.data.success) setInventoryCheck(invRes.data);
      setReviewedOrderIds(prev => new Set([...prev, order.id]));
    } catch (err) {
      console.error('Error loading order or inventory:', err);
      setError(err.response?.data?.message || 'Failed to load order details');
      setSelectedOrder(order);
      setOrderDiscounts({});
      setOrderTaxes({});
    } finally {
      setViewModalLoading(false);
      setInventoryLoading(false);
    }
  }, []);

  // Open existing order view modal when navigated from stock history (?orderId=)
  useEffect(() => {
    const orderId = searchParams.get("orderId");
    if (!orderId) return;
    handleViewOrder({ id: orderId });
    const next = new URLSearchParams(searchParams);
    next.delete("orderId");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, handleViewOrder]);

  const mergeLinePricingFromOrder = useCallback((fullOrder) => {
    const discounts = {};
    const taxes = {};
    (fullOrder.internal_order_items || []).forEach((item) => {
      if (item.sku_id) {
        discounts[item.sku_id] = discountOverrideFromItem(item);
        taxes[item.sku_id] = skuTaxFieldsFromSku(item.skus);
      }
    });
    setOrderDiscounts(discounts);
    setOrderTaxes(taxes);
  }, []);

  const refreshInventoryForViewOrder = useCallback(async (orderId, opts = {}) => {
    const silent = opts.silent === true;
    if (!orderId) return;
    if (!silent) setInventoryLoading(true);
    try {
      const invRes = await api.get(`/tier6/internal-orders/${orderId}/inventory-check`);
      if (invRes.data.success) setInventoryCheck(invRes.data);
    } catch (e) {
      console.error("inventory-check refresh:", e);
    } finally {
      if (!silent) setInventoryLoading(false);
    }
  }, []);

  const searchIoSkusRemote = useCallback(async (q) => {
    const t = (q || "").trim();
    if (t.length < 1) return [];
    const res = await api.get('/tier6/skus', {
      params: { search: t, active_only: "true" },
    });
    return res.data?.success ? res.data.skus || [] : [];
  }, []);

  useEffect(() => {
    if (!showViewModal) {
      setAddIoLine({ sku_id: "", requested_qty: 1, unit_cost: "", sku_snapshot: null });
    }
    setLineQtyDraft({});
  }, [showViewModal, selectedOrder?.id]);

  const persistIoLinePatch = async (item, patch) => {
    if (!selectedOrder?.id || !item?.id || ioLineSavingId) return;
    setIoLineSavingId(item.id);
    setError("");
    try {
      const res = await api.patch(
        `/tier6/internal-orders/${selectedOrder.id}/items/${item.id}`,
        patch
      );
      if (res.data.success && res.data.internal_order) {
        setSelectedOrder(res.data.internal_order);
        mergeLinePricingFromOrder(res.data.internal_order);
        setLineQtyDraft((prev) => {
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
        setIoLineSavingId(null);
        void refreshInventoryForViewOrder(selectedOrder.id, { silent: true });
        fetchOrders(true);
        fetchStats();
        return;
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update line");
      setTimeout(() => setError(""), 4000);
    } finally {
      setIoLineSavingId(null);
    }
  };

  const handleAddIoLine = async () => {
    if (!selectedOrder?.id || !addIoLine.sku_id || addingIoLine) return;
    const qty = Number(addIoLine.requested_qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError("Enter a valid quantity");
      setTimeout(() => setError(""), 3000);
      return;
    }
    setAddingIoLine(true);
    setError("");
    try {
      const body = {
        sku_id: addIoLine.sku_id,
        requested_qty: parseFloat(addIoLine.requested_qty) || 0,
      };
      const perUnit = getPerUnitPayload(addIoLine.sku_snapshot || {}, addIoLine);
      if (perUnit) Object.assign(body, perUnit);
      if (addIoLine.unit_cost !== "" && addIoLine.unit_cost != null) {
        body.unit_cost = Number(addIoLine.unit_cost);
      }
      const res = await api.post(`/tier6/internal-orders/${selectedOrder.id}/items`, body);
      if (res.data.success && res.data.internal_order) {
        setSelectedOrder(res.data.internal_order);
        mergeLinePricingFromOrder(res.data.internal_order);
        setLineQtyDraft({});
        setAddIoLine({ sku_id: "", requested_qty: 1, unit_cost: "", sku_snapshot: null });
        setSuccess("Item added to order");
        setTimeout(() => setSuccess(""), 2500);
        void refreshInventoryForViewOrder(selectedOrder.id, { silent: true });
        fetchOrders(true);
        fetchStats();
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to add item");
      setTimeout(() => setError(""), 4000);
    } finally {
      setAddingIoLine(false);
    }
  };

  const openRemoveIoLineConfirm = (item) => {
    if (!selectedOrder?.id || !item?.id || ioLineSavingId) return;
    setIoLineRemoveConfirmItem(item);
  };

  const executeRemoveIoLineConfirmed = async () => {
    const item = ioLineRemoveConfirmItem;
    if (!selectedOrder?.id || !item?.id) {
      setIoLineRemoveConfirmItem(null);
      return;
    }
    setIoLineRemoveDeleting(true);
    setIoLineSavingId(item.id);
    setError("");
    try {
      const res = await api.delete(
        `/tier6/internal-orders/${selectedOrder.id}/items/${item.id}`
      );
      if (res.data.success && res.data.internal_order) {
        setSelectedOrder(res.data.internal_order);
        mergeLinePricingFromOrder(res.data.internal_order);
        setLineQtyDraft({});
        setSuccess("Line removed");
        setTimeout(() => setSuccess(""), 2500);
        void refreshInventoryForViewOrder(selectedOrder.id, { silent: true });
        fetchOrders(true);
        fetchStats();
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to remove line");
      setTimeout(() => setError(""), 4000);
    } finally {
      setIoLineSavingId(null);
      setIoLineRemoveDeleting(false);
      setIoLineRemoveConfirmItem(null);
    }
  };

  const handleSaveLinePricing = async () => {
    if (!selectedOrder || savingDiscount) return;
    setSavingDiscount(true);
    setError('');
    try {
      const pricingItems = [];
      for (const item of selectedOrder.internal_order_items || []) {
        const skuId = item.skus?.id;
        if (skuId == null) continue;
        const discountValue = orderDiscounts[item.sku_id];
        if (discountValue !== undefined) {
          const disc = normalizeDiscountOverride(discountValue) || resolveIoLineDiscount(item, orderDiscounts);
          pricingItems.push({
            id: item.id,
            discount_type: disc.type,
            discount_value: disc.value,
            discount_percent: disc.type === "percent" ? disc.value : 0,
          });
          if (disc.type === "percent") {
            await api.patch(`/tier6/skus/${skuId}/discount`, { discount_percent: Math.min(100, Math.max(0, disc.value)) });
          }
        }
        const taxRow = orderTaxes[item.sku_id];
        if (taxRow !== undefined) {
          await api.patch(`/tier6/skus/${skuId}/tax`, {
            tax_rate: parseIoTaxRate(taxRow.tax_rate),
            tax_type_id: taxRow.tax_type_id || null,
          });
        }
      }
      if (pricingItems.length > 0) {
        const saved = await api.patch(
          `/tier6/internal-orders/${selectedOrder.id}/items-pricing`,
          { items: pricingItems }
        );
        if (saved.data.success && saved.data.internal_order) {
          setSelectedOrder(saved.data.internal_order);
          mergeLinePricingFromOrder(saved.data.internal_order);
        }
      } else {
        const updated = await api.get(`/tier6/internal-orders/${selectedOrder.id}`);
        if (updated.data.success && updated.data.internal_order) {
          setSelectedOrder(updated.data.internal_order);
          mergeLinePricingFromOrder(updated.data.internal_order);
        }
      }
      setSuccess('Discount and tax saved');
      setTimeout(() => setSuccess(''), 3000);
      fetchOrders();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save line pricing');
      setTimeout(() => setError(''), 3000);
    } finally {
      setSavingDiscount(false);
    }
  };

  const handleStartProcessing = (order) => {
    setSelectedOrder(order);
    const items = (order.internal_order_items || []).map(item => ({
      id: item.id, sku_code: item.skus?.code, sku_name: item.skus?.name,
      requested_qty: item.requested_qty,
      approved_qty: item.approved_qty || item.requested_qty,
      packed_qty: item.approved_qty || item.requested_qty
    }));
    setPackedItems(items);
    setShowProcessModal(true);
  };

  const handleProcessOrder = async () => {
    try {
      const response = await api.post(
        `/tier6/internal-orders/${selectedOrder.id}/process`,
        { packed_items: packedItems }
      );
      if (response.data.success) {
        setSuccess('Order processed and packed successfully');
        setShowProcessModal(false); fetchOrders(); fetchStats();
        setTimeout(() => setSuccess(""), 3000);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to process order');
      setTimeout(() => setError(""), 3000);
    }
  };

  const handleStartShipping = (order) => {
    setSelectedOrder(order);
    const items = (order.internal_order_items || []).map(item => ({
      id: item.id, sku_code: item.skus?.code, sku_name: item.skus?.name,
      packed_qty: item.packed_qty || item.approved_qty,
      shipped_qty: item.packed_qty || item.approved_qty
    }));
    setShippedItems(items);
    setTrackingNumber("");
    setShowShipModal(true);
  };

  const handleShipOrder = async () => {
    try {
      const response = await api.post(
        `/tier6/internal-orders/${selectedOrder.id}/ship`,
        { shipped_items: shippedItems, tracking_number: trackingNumber }
      );
      if (response.data.success) {
        setSuccess('Order shipped successfully');
        setShowShipModal(false); fetchOrders(); fetchStats();
        setTimeout(() => setSuccess(""), 3000);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to ship order');
      setTimeout(() => setError(""), 3000);
    }
  };

  const handleSendReceipt = async (orderId) => {
    try {
      const response = await api.post(
        `/tier6/internal-orders/${orderId}/send-receipt`, {}
      );
      if (response.data.success) {
        setSuccess('Receipt sent to branch');
        setTimeout(() => setSuccess(""), 3000);
        fetchOrders();
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send receipt');
      setTimeout(() => setError(""), 3000);
    }
  };

  const handleDownloadBillPdf = async (order) => {
    if (!order?.id) return;
    setDownloadingBillId(order.id);
    try {
      const response = await api.get(
        `/tier6/internal-orders/${order.id}/receipt/pdf`,
        { responseType: 'blob' }
      );
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const filename = `RCP-${order.order_number || order.id}.pdf`;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      setSuccess('Bill PDF downloaded');
      setTimeout(() => setSuccess(""), 3000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to download bill PDF');
      setTimeout(() => setError(""), 3000);
    } finally {
      setDownloadingBillId(null);
    }
  };

  const openWarehouseBillModal = async (order) => {
    if (!order?.id) return;
    setBillModalOrderId(order.id);
    setShowBillModal(true);
    setBillModalData(null);
    setBillModalInternalOrder(null);
    setBillModalError(null);
    setBillModalLoading(true);
    try {
      const [receiptRes, orderRes] = await Promise.all([
        api.get(`/tier6/internal-orders/${order.id}/receipt`),
        api.get(`/tier6/internal-orders/${order.id}`),
      ]);
      const r = receiptRes.data;
      if (r.success) setBillModalData(r.receipt);
      else setBillModalError(r.message || 'Failed to load bill');
      const io = r.internal_order || (orderRes.data?.success ? orderRes.data.internal_order : null);
      setBillModalInternalOrder(io || null);
    } catch (err) {
      setBillModalError(err.response?.data?.message || 'Failed to load bill');
    } finally {
      setBillModalLoading(false);
    }
  };

  const closeWarehouseBillModal = () => {
    setShowBillModal(false);
    setBillModalOrderId(null);
    setBillModalData(null);
    setBillModalInternalOrder(null);
    setBillModalError(null);
  };

  const handleBillModalDownloadPdf = async () => {
    if (!billModalOrderId) return;
    setBillModalDownloading(true);
    try {
      const response = await api.get(
        `/tier6/internal-orders/${billModalOrderId}/receipt/pdf`,
        { responseType: 'blob' }
      );
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const fname = (billModalData?.receipt_number || `bill-${billModalOrderId}`).replace(/\s/g, '-') + '.pdf';
      link.setAttribute('download', fname);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      setSuccess('Bill PDF downloaded');
      setTimeout(() => setSuccess(""), 3000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to download bill PDF');
      setTimeout(() => setError(""), 3000);
    } finally {
      setBillModalDownloading(false);
    }
  };

  const tabStyles = {
    tabs: { display: 'flex', borderBottom: '1px solid #E5E5E5', marginBottom: 12, gap: 0 },
    tab: {
      display: 'flex', alignItems: 'center', gap: 6, padding: '10px 16px',
      cursor: 'pointer', fontSize: 13, fontWeight: 600, color: '#4B4B4B',
      background: 'transparent', border: 'none', borderBottom: '2px solid transparent',
      transition: 'all 0.2s ease'
    },
    activeTab: { color: '#FF7A00', borderBottom: '2px solid #FF7A00' }
  };

  const renderPricingTab = () => (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#1A1A1A' }}>Order Priority Pricing</h3>
          <p style={{ margin: '2px 0 0', fontSize: 12, color: '#4B4B4B' }}>
            Define extra charges for different delivery priority levels. Branches will see these when placing orders.
          </p>
        </div>
        <button
          className="t6-btn t6-btn-primary"
          onClick={() => { resetPricingForm(); setEditingPricing(null); setShowPricingModal(true); }}
          disabled={availablePriorityKeys.length === 0}
          title={availablePriorityKeys.length === 0 ? 'All priority levels already defined' : 'Add new pricing'}
        >
          <FiPlus size={14} /> Add Priority Pricing
        </button>
      </div>

      {pricingLoading ? (
        <CrmSkeleton name="tier6-internal-orders-pricing" loading layout="tier6-internal-orders-pricing">
          <div style={{ minHeight: 180, width: "100%" }} />
        </CrmSkeleton>
      ) : pricingList.length === 0 ? (
        <div style={{ padding: 40, textAlign: 'center', color: '#4B4B4B', background: '#F9F9F9', borderRadius: 8, border: '1px solid #E5E5E5' }}>
          <FiDollarSign size={28} style={{ color: '#D0D5DD', marginBottom: 8 }} />
          <div style={{ fontWeight: 600, marginBottom: 4 }}>No priority pricing defined</div>
          <div style={{ fontSize: 12 }}>Add pricing rules so branches can select delivery priority when ordering.</div>
        </div>
      ) : (
        <div className="t6-table-wrap">
          <table className="t6-table">
            <thead>
              <tr>
                <th>Priority Level</th>
                <th>Label</th>
                <th>Extra Charge</th>
                <th>Type</th>
                <th>Description</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {pricingList.map(item => {
                const pOpt = PRIORITY_OPTIONS.find(p => p.key === item.priority_key);
                return (
                  <tr key={item.id}>
                    <td>
                      <span style={{
                        display: 'inline-flex', alignItems: 'center', gap: 6,
                        padding: '3px 10px', borderRadius: 4, fontSize: 12, fontWeight: 600,
                        background: item.priority_key === 'urgent' ? '#FEE2E2' :
                                    item.priority_key === 'high' ? '#FEF3C7' :
                                    item.priority_key === 'normal' ? '#EFF6FF' : '#F3F4F6',
                        color: pOpt?.color || '#4B4B4B'
                      }}>
                        {item.priority_key.charAt(0).toUpperCase() + item.priority_key.slice(1)}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }}>{item.label}</td>
                    <td style={{ fontWeight: 600, color: '#FF7A00' }}>
                      {item.charge_type === 'percent'
                        ? `${item.extra_charge}%`
                        : formatMoney(item.extra_charge)}
                    </td>
                    <td>
                      <span style={{
                        padding: '2px 8px', borderRadius: 4, fontSize: 11, fontWeight: 500,
                        background: item.charge_type === 'percent' ? '#F5F3FF' : '#FFF5EB',
                        color: item.charge_type === 'percent' ? '#7C3AED' : '#FF7A00'
                      }}>
                        {item.charge_type === 'percent' ? 'Percentage' : 'Flat'}
                      </span>
                    </td>
                    <td style={{ fontSize: 12, color: '#4B4B4B', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.description || '—'}
                    </td>
                    <td>
                      <button
                        onClick={() => handleTogglePricing(item)}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                        title={item.is_active ? 'Click to deactivate' : 'Click to activate'}
                      >
                        {item.is_active ? (
                          <><FiToggleRight size={20} style={{ color: '#059669' }} /><span style={{ fontSize: 11, fontWeight: 600, color: '#059669' }}>Active</span></>
                        ) : (
                          <><FiToggleLeft size={20} style={{ color: '#9CA3AF' }} /><span style={{ fontSize: 11, fontWeight: 600, color: '#9CA3AF' }}>Inactive</span></>
                        )}
                      </button>
                    </td>
                    <td>
                      <div className="t6-actions">
                        <button className="t6-btn-icon" onClick={() => openEditPricing(item)} title="Edit"><FiEdit size={14} /></button>
                        <button className="t6-btn-icon" onClick={() => setPricingDeleteConfirmId(item.id)} title="Delete" style={{ color: '#DC2626', borderColor: '#DC2626' }}><FiTrash2 size={14} /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pricing Modal */}
      {showPricingModal && (
        <div className="t6-modal-overlay" onClick={() => setShowPricingModal(false)}>
          <div className="t6-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="t6-modal-header">
              <div>
                <h2>{editingPricing ? 'Edit' : 'Add'} Priority Pricing</h2>
              </div>
              <button className="t6-modal-close" onClick={() => { setShowPricingModal(false); setEditingPricing(null); }}><FiX size={16} /></button>
            </div>
            <div className="t6-modal-body">
              <div style={{ display: 'grid', gap: 14 }}>
                <div className="t6-form-group">
                  <label>Priority Level *</label>
                  <select
                    value={pricingForm.priority_key}
                    onChange={(e) => setPricingForm({ ...pricingForm, priority_key: e.target.value })}
                    disabled={!!editingPricing}
                    style={editingPricing ? { opacity: 0.6, cursor: 'not-allowed' } : {}}
                  >
                    {(editingPricing ? PRIORITY_OPTIONS : availablePriorityKeys).map(opt => (
                      <option key={opt.key} value={opt.key}>{opt.label}</option>
                    ))}
                  </select>
                </div>
                <div className="t6-form-group">
                  <label>Display Label *</label>
                  <input
                    type="text"
                    value={pricingForm.label}
                    onChange={(e) => setPricingForm({ ...pricingForm, label: e.target.value })}
                    placeholder="e.g. Priority Delivery, Express Shipping"
                  />
                </div>
                <div className={TIER1_TWO_COL_GRID} style={{ gap: 12 }}>
                  <div className="t6-form-group">
                    <label>Charge Type</label>
                    <select
                      value={pricingForm.charge_type}
                      onChange={(e) => setPricingForm({ ...pricingForm, charge_type: e.target.value })}
                    >
                      <option value="flat">{`Flat Amount (${getCurrSym()})`}</option>
                      <option value="percent">Percentage (%)</option>
                    </select>
                  </div>
                  <div className="t6-form-group">
                    <label>Extra Charge {pricingForm.charge_type === 'percent' ? '(%)' : `(${getCurrSym()})`}</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={numberInputDisplay(pricingForm.extra_charge)}
                      onChange={(e) =>
                        setPricingForm({
                          ...pricingForm,
                          extra_charge: sanitizeNumericString(e.target.value, {
                            allowDecimal: true,
                          }),
                        })
                      }
                      {...ioNumericDecimal}
                    />
                  </div>
                </div>
                <div className="t6-form-group">
                  <label>Description (optional)</label>
                  <textarea
                    value={pricingForm.description}
                    onChange={(e) => setPricingForm({ ...pricingForm, description: e.target.value })}
                    placeholder="e.g. Guaranteed 24-hour delivery"
                    rows={2}
                    style={{ resize: 'vertical' }}
                  />
                </div>
              </div>
            </div>
            <div className="t6-modal-footer">
              <button className="t6-btn t6-btn-secondary" onClick={() => { setShowPricingModal(false); setEditingPricing(null); }}>Cancel</button>
              <button className="t6-btn t6-btn-primary" onClick={handleSavePricing} disabled={savingPricing}>
                {savingPricing ? 'Saving...' : (editingPricing ? 'Update Pricing' : 'Create Pricing')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className="t6-container">
      {/* Header */}
      <div className="t6-header">
        <div className="t6-header-text">
          <h1><FiTruck /> Branch Orders</h1>
          <p>Fulfill orders from branches requesting stock</p>
        </div>
        <div className="t6-header-actions">
          {activeTab === "orders" && (
            <>
              <button className="t6-btn t6-btn-primary" onClick={openCreateModal}>
                <FiPlus size={14} /> Create Branch Order
              </button>
              <button className="t6-btn t6-btn-secondary" onClick={() => fetchOrders(false)}>
                <FiRefreshCw size={14} /> Refresh
              </button>
            </>
          )}
          {activeTab === "pricing" && (
            <button className="t6-btn t6-btn-secondary" onClick={() => fetchPricing(false)}>
              <FiRefreshCw size={14} /> Refresh
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="tier1-tabs-scroll" style={tabStyles.tabs}>
        <button
          style={{ ...tabStyles.tab, ...(activeTab === 'orders' ? tabStyles.activeTab : {}) }}
          onClick={() => setActiveTab('orders')}
        >
          <FiShoppingCart size={14} /> Orders
        </button>
        <button
          style={{ ...tabStyles.tab, ...(activeTab === 'pricing' ? tabStyles.activeTab : {}) }}
          onClick={() => setActiveTab('pricing')}
        >
          <FiDollarSign size={14} /> Define Order Pricing
        </button>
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

      {activeTab === "pricing" && renderPricingTab()}

      {activeTab === "orders" && (
        <>
      {/* Stats */}
      {stats && (
        <div className="t6-stats">
          <div className="t6-stat-card" style={{ cursor: 'pointer' }} onClick={() => setStatusFilter('approved')}>
            <div className="t6-stat-icon" style={{ background: '#FEF3C7', color: '#D97706' }}><FiBox size={16} /></div>
            <div><div className="t6-stat-value" style={{ color: '#D97706' }}>{stats.approved || 0}</div><div className="t6-stat-label">Pending Processing</div></div>
          </div>
          <div className="t6-stat-card" style={{ cursor: 'pointer' }} onClick={() => setStatusFilter('processing,packed')}>
            <div className="t6-stat-icon info"><FiPackage size={16} /></div>
            <div><div className="t6-stat-value" style={{ color: '#2563EB' }}>{stats.processing || 0}</div><div className="t6-stat-label">Being Processed</div></div>
          </div>
          <div className="t6-stat-card" style={{ cursor: 'pointer' }} onClick={() => setStatusFilter('shipped')}>
            <div className="t6-stat-icon"><FiTruck size={16} /></div>
            <div><div className="t6-stat-value">{stats.shipped || 0}</div><div className="t6-stat-label">Shipped</div></div>
          </div>
          <div className="t6-stat-card" style={{ cursor: 'pointer' }} onClick={() => setStatusFilter('received,completed')}>
            <div className="t6-stat-icon success"><FiCheckCircle size={16} /></div>
            <div><div className="t6-stat-value" style={{ color: '#059669' }}>{stats.received || 0}</div><div className="t6-stat-label">Completed</div></div>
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
            placeholder="Search order # or branch…"
            value={orderSearch}
            onChange={(e) => setOrderSearch(e.target.value)}
            aria-label="Search orders"
          />
          {orderSearch && (
            <button type="button" className="t6-clear" onClick={() => setOrderSearch("")} aria-label="Clear search">
              <FiX size={12} />
            </button>
          )}
        </div>
        <select
          className="t6-select"
          value={branchFilter}
          onChange={(e) => setBranchFilter(e.target.value)}
          aria-label="Filter by branch"
        >
          <option value="">All branches</option>
          {branchFilterOptions.map((loc) => (
            <option key={loc.id} value={loc.id}>{loc.name}</option>
          ))}
        </select>
        <select
          className="t6-select"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          aria-label="Filter by priority"
        >
          {IO_PRIORITY_FILTER_OPTIONS.map((opt) => (
            <option key={opt.key || "all"} value={opt.key}>{opt.label}</option>
          ))}
        </select>
        <select className="t6-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          <option value="pending_tier1a">Pending Tier 1A approval</option>
          <option value="approved">Approved (Ready to Process)</option>
          <option value="processing,packed">Processing / Packed</option>
          <option value="shipped">Shipped</option>
          <option value="delivered">Delivered</option>
          <option value="received,completed">Received / Completed</option>
        </select>
        {hasActiveOrderFilters && (
          <button type="button" className="t6-btn t6-btn-secondary t6-btn-sm" onClick={clearOrderFilters}>
            Clear filters
          </button>
        )}
      </div>

      {/* Table */}
      <div className="t6-table-wrap">
        <table className="t6-table">
          <thead>
            <tr>
              <th>Order #</th><th>Branch</th><th>Items</th><th>Priority</th>
              <th>Status</th><th>Order Date</th><th>Requested Date</th><th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="8" className="t6-empty" style={{ padding: 0 }}>
                  <CrmSkeleton name="tier6-internal-orders-table" loading layout="tier6-internal-orders-table">
                    <div style={{ minHeight: 240, width: "100%" }} />
                  </CrmSkeleton>
                </td>
              </tr>
            ) : displayOrders.length === 0 ? (
              <tr><td colSpan="8" className="t6-empty"><FiTruck size={24} /><br />{orders.length === 0 ? "No orders found" : "No orders match your filters"}</td></tr>
            ) : (
              displayOrders.map(order => (
                <tr key={order.id}>
                  <td data-label="Order #"><strong>{order.order_number}</strong></td>
                  <td data-label="Branch">{order.requesting_location?.name || '-'}</td>
                  <td data-label="Items">
                    {(() => {
                      const n = order.internal_order_items?.length || 0;
                      return `${n} ${n === 1 ? "item" : "items"}`;
                    })()}
                  </td>
                  <td data-label="Priority">
                    <span className={`t6-badge ${
                      order.priority === 'urgent' ? 't6-badge-cancelled' :
                      order.priority === 'high' ? 't6-badge-submitted' :
                      order.priority === 'normal' ? 't6-badge-processing' : 't6-badge-draft'
                    }`}>{order.priority}</span>
                    {Number(order.priority_charge) > 0 && (
                      <span style={{ display: 'block', fontSize: 10, color: '#D97706', fontWeight: 600, marginTop: 2 }}>
                        +{formatMoney(order.priority_charge)}
                      </span>
                    )}
                  </td>
                  <td data-label="Status"><span className={`t6-badge t6-badge-${order.status}`}>{formatStatusLabel(order.status)}</span></td>
                  <td data-label="Order Date">{formatIoOrderDate(order.created_at)}</td>
                  <td data-label="Requested Date">{order.requested_delivery_date ? new Date(order.requested_delivery_date).toLocaleDateString() : '—'}</td>
                  <td data-label="Actions">
                    <div className="t6-actions">
                      <button className="t6-btn-icon" onClick={() => handleViewOrder(order)} title="View (review order first)"><FiEye size={14} /></button>
                      {order.status === 'approved' && (
                        <button
                          className="t6-btn-icon"
                          onClick={() => handleStartProcessing(order)}
                          title={reviewedOrderIds.has(order.id) ? "Process & Pack" : "Review order (View) first"}
                          style={{ color: reviewedOrderIds.has(order.id) ? '#2563EB' : '#9CA3AF', borderColor: reviewedOrderIds.has(order.id) ? '#2563EB' : '#D1D5DB', cursor: reviewedOrderIds.has(order.id) ? 'pointer' : 'not-allowed', opacity: reviewedOrderIds.has(order.id) ? 1 : 0.6 }}
                          disabled={!reviewedOrderIds.has(order.id)}
                        >
                          <FiBox size={14} />
                        </button>
                      )}
                      {order.status === 'packed' && (
                        <button className="t6-btn-icon" onClick={() => handleStartShipping(order)} title="Ship" style={{ color: '#059669', borderColor: '#059669' }}><FiTruck size={14} /></button>
                      )}
                      {order.status === 'shipped' && !order.receipt_sent && (
                        <button className="t6-btn-icon" onClick={() => handleSendReceipt(order.id)} title="Send Receipt" style={{ color: '#6366F1', borderColor: '#6366F1' }}><FiMail size={14} /></button>
                      )}
                      {order.status === 'shipped' && order.receipt_sent && (
                        <>
                          <button
                            type="button"
                            className="t6-btn-icon"
                            onClick={() => openWarehouseBillModal(order)}
                            title="View bill / receipt"
                            style={{ color: '#FF7A00', borderColor: '#FF7A00' }}
                          >
                            <FiFileText size={14} />
                          </button>
                          <button
                            className="t6-btn-icon"
                            onClick={() => handleDownloadBillPdf(order)}
                            disabled={downloadingBillId === order.id}
                            title="Download Bill PDF"
                            style={{ color: '#059669', borderColor: '#059669' }}
                          >
                            {downloadingBillId === order.id ? (
                              <span style={{ width: 14, height: 14, border: '2px solid #D1D5DB', borderTopColor: '#059669', borderRadius: '50%', display: 'inline-block', animation: 'spin 0.8s linear infinite' }} />
                            ) : (
                              <FiDownload size={14} />
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create Branch Order Modal */}
      {showCreateModal && (
        <div className="t6-modal-overlay" onClick={() => !creatingOrder && setShowCreateModal(false)}>
          <div className="t6-modal t6-modal-create-io t6-modal-order-details iod-modal-warehouse-order" onClick={(e) => e.stopPropagation()}>
            <div className="t6-modal-header">
              <div>
                <h2>Create Branch Order</h2>
              </div>
              <button
                type="button"
                className="t6-modal-close"
                onClick={() => !creatingOrder && setShowCreateModal(false)}
                disabled={creatingOrder}
              >
                <FiX size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateOrder}>
              <div className="t6-modal-body iod-modal-warehouse-order-body">
                <div className="t6-notice t6-create-notice">
                  <FiAlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>
                    Create an order on behalf of a branch without waiting for their stock request.
                    The order is sent to <strong>Tier 1A for approval</strong> before warehouse processing can begin.
                  </span>
                </div>

                <div className="t6-form-row">
                  <div className="t6-form-group">
                    <label className="required">Branch</label>
                    <select
                      value={createFormData.requesting_location_id}
                      onChange={(e) =>
                        setCreateFormData((prev) => ({ ...prev, requesting_location_id: e.target.value }))
                      }
                      required
                    >
                      <option value="">Select branch…</option>
                      {branchFilterOptions.map((loc) => (
                        <option key={loc.id} value={loc.id}>{loc.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="t6-form-group">
                    <label>Priority</label>
                    <select
                      value={createFormData.priority}
                      onChange={(e) => {
                        const key = e.target.value;
                        setCreateFormData((prev) => ({ ...prev, priority: key }));
                        const match = createPriorityPricing.find((p) => p.priority_key === key);
                        setCreateSelectedPriorityPricing(match || null);
                      }}
                    >
                      <option value="low">Low</option>
                      <option value="normal">Normal</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </div>
                </div>

                <div className="t6-form-row">
                  <div className="t6-form-group">
                    <label>Requested delivery date</label>
                    <input
                      type="date"
                      value={createFormData.requested_delivery_date}
                      onChange={(e) =>
                        setCreateFormData((prev) => ({ ...prev, requested_delivery_date: e.target.value }))
                      }
                    />
                  </div>
                  <div className="t6-form-group">
                    <label>Priority pricing</label>
                    <select
                      value={createSelectedPriorityPricing?.id || ""}
                      onChange={(e) => {
                        const id = e.target.value;
                        const row = createPriorityPricing.find((p) => String(p.id) === String(id));
                        setCreateSelectedPriorityPricing(row || null);
                        if (row?.priority_key) {
                          setCreateFormData((prev) => ({ ...prev, priority: row.priority_key }));
                        }
                      }}
                      disabled={createPriorityPricing.length === 0}
                    >
                      <option value="">
                        {createPriorityPricing.length === 0 ? "No pricing rules defined" : "None / use priority above"}
                      </option>
                      {createPriorityPricing.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label} ({p.charge_type === "percent" ? `${p.extra_charge}%` : formatMoney(p.extra_charge)})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="t6-io-create-lines-panel iod-order-items-section">
                  <div className="t6-io-create-lines-header">
                    <h3 className="iod-order-items-section-title">Line items</h3>
                  </div>

                  <div className="t6-io-sku-search-panel">
                    <div className="t6-io-sku-search-label">
                      <FiSearch size={14} aria-hidden />
                      <span>Search SKU</span>
                    </div>
                    <IoSkuSearchCombobox
                      searchSkus={searchIoSkusRemote}
                      value=""
                      clearOnPick
                      hideChevron
                      onPick={addCreateItemFromSku}
                      onClearSelection={() => {}}
                      placeholder="Search by SKU code or item name..."
                    />
                    <p className="t6-io-sku-search-hint">
                      Type to search and select an item to add to the order
                    </p>
                  </div>

                  <div className="t6-order-details-table-scroll iod-items-table-wrap">
                    <table className="t6-table t6-table-order-details">
                      <colgroup>
                        <col className="t6-col-io-sku" />
                        <col className="t6-col-io-item" />
                        <col className="t6-col-io-qty" />
                        <col className="t6-col-io-qty" />
                        <col className="t6-col-io-money" />
                        <col className="t6-col-io-discount" />
                        <col className="t6-col-io-money" />
                        <col className="t6-col-io-tax" />
                        <col className="t6-col-io-money" />
                        <col className="t6-col-io-money" />
                        <col className="t6-col-io-stock" />
                        <col className="t6-col-io-status" />
                        <col className="t6-col-io-actions" />
                      </colgroup>
                      <thead>
                        <tr>
                          <th>SKU</th>
                          <th>Item</th>
                          <th>Requested</th>
                          <th>Approved</th>
                          <th>Unit Cost</th>
                          <th className="t6-th-discount">Discount</th>
                          <th>Discount Amt</th>
                          <th className="t6-th-discount">Tax %</th>
                          <th>Tax Amt</th>
                          <th>Total</th>
                          <th>Available</th>
                          <th>Status</th>
                          <th className="t6-th-io-actions"> </th>
                        </tr>
                      </thead>
                      <tbody>
                        {createFormData.items.length === 0 ? (
                          <tr className="t6-io-create-empty-row">
                            <td colSpan={13}>
                              <div className="t6-io-create-empty">
                                <FiBox size={42} aria-hidden />
                                <strong>No items added yet</strong>
                                <span>Search and select an SKU above to add items to your order.</span>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          createFormData.items.map((item, index) => {
                            const lineDisc = getCreateLineDiscount(item);
                            const discState = createOrderDiscounts[item.sku_id] || {
                              discount_type: lineDisc.type,
                              discount_value: lineDisc.value,
                            };
                            const qty = Number(item.requested_qty) || 0;
                            const unitCost = Number(item.unit_cost) || 0;
                            const taxRatePct = resolveIoLineTaxRate(item, null);
                            const pricing = calcIoLinePricing({
                              qty,
                              unitCost,
                              discountType: discState.discount_type || lineDisc.type,
                              discountValue: discState.discount_value ?? lineDisc.value,
                              taxRatePct,
                            });
                            const { discountAmt, taxAmt, lineTotal } = pricing;
                            const available = item.sku_id && createStockBySku[item.sku_id]
                              ? Number(createStockBySku[item.sku_id].available || 0)
                              : null;
                            const previewSufficient = available != null && item.sku_id ? available >= qty : null;
                            const previewShortfall =
                              previewSufficient === false ? Math.max(0, qty - available) : 0;

                            return (
                              <tr key={item.sku_id || index}>
                                <td>{item.sku_snapshot?.code || "—"}</td>
                                <td>
                                  <span style={{ display: "block" }}>{item.sku_snapshot?.name || "—"}</span>
                                  {item.sku_snapshot && formatPerUnitConversionLine(item.sku_snapshot, item.requested_qty) && (
                                    <div style={{ fontSize: 10, color: "#6B7280", marginTop: 2 }}>
                                      {formatPerUnitConversionLine(item.sku_snapshot, item.requested_qty)}
                                    </div>
                                  )}
                                </td>
                                <td>
                                  <input
                                    type="number"
                                    min={0.01}
                                    step={0.01}
                                    className="t6-io-inline-input"
                                    value={item.requested_qty}
                                    onChange={(e) => {
                                      const raw = sanitizeNumericString(e.target.value, { allowDecimal: true });
                                      updateCreateItem(index, "requested_qty", raw === "" ? "" : parseDecimalQty(raw, 0));
                                    }}
                                    {...ioNumericQty}
                                    aria-label={`Requested quantity for line ${index + 1}`}
                                  />
                                </td>
                                <td>{qty || "—"}</td>
                                <td style={{ whiteSpace: "nowrap" }}>
                                  <input
                                    type="number"
                                    min={0}
                                    step={0.01}
                                    className="t6-io-inline-input"
                                    style={{ maxWidth: 96 }}
                                    value={numberInputDisplay(item.unit_cost)}
                                    onChange={(e) =>
                                      updateCreateItem(
                                        index,
                                        "unit_cost",
                                        sanitizeNumericString(e.target.value, { allowDecimal: true })
                                      )
                                    }
                                    {...ioNumericDecimal}
                                    placeholder="0.00"
                                    aria-label={`Unit cost for line ${index + 1}`}
                                  />
                                </td>
                                <td>
                                  <T6LineDiscountInput
                                    discountType={discState.discount_type || "percent"}
                                    discountValue={discState.discount_value ?? ""}
                                    onTypeChange={(type) =>
                                      setCreateOrderDiscounts((prev) => ({
                                        ...prev,
                                        [item.sku_id]: {
                                          ...(prev[item.sku_id] || { discount_value: lineDisc.value }),
                                          discount_type: type,
                                        },
                                      }))
                                    }
                                    onValueChange={(val) =>
                                      setCreateOrderDiscounts((prev) => ({
                                        ...prev,
                                        [item.sku_id]: {
                                          ...(prev[item.sku_id] || { discount_type: "percent" }),
                                          discount_value: val,
                                        },
                                      }))
                                    }
                                    ariaLabel={`Discount for line ${index + 1}`}
                                  />
                                </td>
                                <td style={{ whiteSpace: "nowrap", color: discountAmt > 0 ? "#059669" : "#4B4B4B" }}>
                                  {discountAmt > 0 ? `-${formatMoney(discountAmt)}` : "—"}
                                </td>
                                <td>
                                  <IoLineTaxCombobox
                                    taxRates={taxRates}
                                    taxRate={item.tax_rate}
                                    onChange={({ tax_rate, tax_type_id }) =>
                                      setCreateFormData((prev) => {
                                        const items = [...prev.items];
                                        items[index] = { ...items[index], tax_rate, tax_type_id };
                                        return { ...prev, items };
                                      })
                                    }
                                  />
                                </td>
                                <td style={{ whiteSpace: "nowrap", color: "#4B4B4B" }}>
                                  {taxAmt > 0 ? formatMoney(taxAmt) : "—"}
                                </td>
                                <td style={{ whiteSpace: "nowrap", fontWeight: 600 }}>
                                  {formatMoney(lineTotal)}
                                </td>
                                <td>
                                  {available != null
                                    ? available
                                    : (createStockLoading ? "..." : "-")}
                                </td>
                                <td>
                                  {available != null ? (
                                    previewSufficient === true ? (
                                      <span style={{ color: "#16A34A", fontWeight: 600, fontSize: 12 }}>
                                        <FiCheckCircle size={12} style={{ marginRight: 3 }} />Sufficient
                                      </span>
                                    ) : previewSufficient === false ? (
                                      <span style={{ color: "#DC2626", fontWeight: 600, fontSize: 12 }}>
                                        <FiAlertTriangle size={12} style={{ marginRight: 3 }} />Low (need {previewShortfall})
                                      </span>
                                    ) : (
                                      <span style={{ color: "#6B7280", fontSize: 12 }}>—</span>
                                    )
                                  ) : (
                                    createStockLoading ? "..." : "-"
                                  )}
                                </td>
                                <td style={{ textAlign: "center", width: 44 }}>
                                  <button
                                    type="button"
                                    className="t6-btn-icon"
                                    onClick={() => removeCreateItem(index)}
                                    title="Remove line"
                                    style={{ color: "#DC2626", borderColor: "#FECACA" }}
                                  >
                                    <FiTrash2 size={14} />
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                      {createFormData.items.length > 0 && (
                        <tfoot>
                          <tr style={{ borderTop: "2px solid #E5E5E5", background: "#FAFAFA" }}>
                            <td colSpan={5} style={{ textAlign: "right", padding: "10px 12px", fontWeight: 600 }}>Subtotal</td>
                            <td colSpan={5} style={{ padding: "10px 12px", fontWeight: 600 }}>{formatMoney(createOrderTotals.subtotal)}</td>
                            <td colSpan={3}></td>
                          </tr>
                          {createOrderTotals.totalDiscount > 0 && (
                            <tr style={{ background: "#F0FDF4" }}>
                              <td colSpan={5} style={{ textAlign: "right", padding: "8px 12px", fontWeight: 600, color: "#059669" }}>Total discount</td>
                              <td colSpan={5} style={{ padding: "8px 12px", fontWeight: 600, color: "#059669" }}>-{formatMoney(createOrderTotals.totalDiscount)}</td>
                              <td colSpan={3}></td>
                            </tr>
                          )}
                          {createOrderTotals.totalTax > 0 && (
                            <tr style={{ background: "#FAFAFA" }}>
                              <td colSpan={5} style={{ textAlign: "right", padding: "8px 12px", fontWeight: 600, color: "#4B4B4B" }}>Total tax</td>
                              <td colSpan={5} style={{ padding: "8px 12px", fontWeight: 600, color: "#4B4B4B" }}>{formatMoney(createOrderTotals.totalTax)}</td>
                              <td colSpan={3}></td>
                            </tr>
                          )}
                          {createOrderTotals.priorityCharge > 0 && (
                            <tr style={{ background: "#FEF3C7" }}>
                              <td colSpan={5} style={{ textAlign: "right", padding: "8px 12px", fontWeight: 600, color: "#D97706" }}>Priority charge</td>
                              <td colSpan={5} style={{ padding: "8px 12px", fontWeight: 600, color: "#D97706" }}>+{formatMoney(createOrderTotals.priorityCharge)}</td>
                              <td colSpan={3}></td>
                            </tr>
                          )}
                          <tr style={{ borderTop: "2px solid #FF7A00", background: "#FFF5EB" }}>
                            <td colSpan={5} style={{ textAlign: "right", padding: "12px", fontWeight: 700, fontSize: 15 }}>Grand total</td>
                            <td colSpan={5} style={{ padding: "12px", fontWeight: 700, fontSize: 15, color: "#FF7A00" }}>{formatMoney(createOrderTotals.grandTotal)}</td>
                            <td colSpan={3}></td>
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                </div>

                <div className="t6-form-group t6-form-group--flush">
                  <label>Notes (optional)</label>
                  <textarea
                    className="t6-notes-input"
                    rows={3}
                    value={createFormData.notes}
                    onChange={(e) => setCreateFormData((prev) => ({ ...prev, notes: e.target.value }))}
                    placeholder="Internal notes for this order…"
                  />
                </div>
              </div>
              <div className="t6-modal-footer">
                <button
                  type="button"
                  className="t6-btn t6-btn-secondary"
                  onClick={() => setShowCreateModal(false)}
                  disabled={creatingOrder}
                >
                  Cancel
                </button>
                <button type="submit" className="t6-btn t6-btn-primary" disabled={creatingOrder}>
                  {creatingOrder ? "Submitting…" : (<><FiSave size={14} /> Submit for approval</>)}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Modal */}
      {showViewModal && (selectedOrder || viewModalLoading) && (
        <div className="t6-modal-overlay" onClick={() => setShowViewModal(false)}>
          <div className="t6-modal large t6-modal-order-details iod-modal-warehouse-order" onClick={(e) => e.stopPropagation()}>
            <div className="t6-modal-header">
              <div>
                <h2>Order Details — {selectedOrder?.order_number || '...'}</h2>
              </div>
              <button className="t6-modal-close" onClick={() => setShowViewModal(false)}><FiX size={16} /></button>
            </div>
            <div className="t6-modal-body iod-modal-warehouse-order-body">
              {viewModalLoading ? (
                <CrmSkeleton name="tier6-internal-orders-view" loading layout="tier6-internal-orders-view">
                  <div style={{ minHeight: 280, width: "100%" }} />
                </CrmSkeleton>
              ) : selectedOrder && (
                <>
              <div className={TIER1_TWO_COL_GRID} style={{ gap: 12, marginBottom: 16 }}>
                <div style={{ background: '#f9f9f9', padding: 12, borderRadius: 6 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#4B4B4B', marginBottom: 6 }}>Requesting Branch</div>
                  <div style={{ fontWeight: 600, color: '#1A1A1A' }}>{selectedOrder.requesting_location?.name || '-'}</div>
                  <div style={{ fontSize: 12, color: '#4B4B4B' }}>{selectedOrder.requesting_location?.store_owner_email || ''}</div>
                </div>
                <div style={{ background: '#f9f9f9', padding: 12, borderRadius: 6 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#4B4B4B', marginBottom: 6 }}>Order Info</div>
                  <div style={{ fontSize: 13 }}><strong>Status:</strong> <span className={`t6-badge t6-badge-${selectedOrder.status}`}>{formatStatusLabel(selectedOrder.status)}</span></div>
                  <div style={{ fontSize: 13, marginTop: 4 }}><strong>Priority:</strong> {selectedOrder.priority}</div>
                  <div style={{ fontSize: 13, marginTop: 4 }}><strong>Total (after discount):</strong> <span style={{ fontWeight: 700, color: '#FF7A00' }}>{formatMoney(orderTotals.grandTotal)}</span></div>
                  {(() => {
                    const tr = describeInternalOrderTrackingId(selectedOrder);
                    return (
                      <div style={{ fontSize: 13, marginTop: 4 }}>
                        <strong>Shipping tracking ID:</strong>{' '}
                        {tr.isSet ? (
                          <span style={{ fontFamily: 'ui-monospace, monospace', fontWeight: 600, wordBreak: 'break-all' }}>{tr.text}</span>
                        ) : (
                          <span style={{ color: '#6B7280' }}>{tr.text}</span>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div
                className={
                  orderActivityTimeline.length > 0 || orderChangesSummaryText != null
                    ? 't6-order-details-main-layout iod-order-details-main-layout'
                    : 't6-order-details-main-layout t6-order-details-main-layout--single iod-order-details-main-layout iod-order-details-main-layout--single'
                }
              >
                <div className="t6-order-details-col-items iod-order-details-col-items">
              <div className="t6-section iod-order-items-section">
                <div className="t6-section-header"><h3>Items & Warehouse Inventory</h3></div>

                {inventoryLoading && (
                  <CrmSkeleton name="tier6-internal-orders-inventory" loading layout="tier6-internal-orders-inventory">
                    <div style={{ minHeight: 80, width: "100%" }} />
                  </CrmSkeleton>
                )}

                {inventoryCheck && inventoryCheck.low_stock_skus?.length > 0 && (
                  <div style={{
                    background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 8,
                    padding: '12px 16px', marginBottom: 12, display: 'flex', alignItems: 'flex-start', gap: 10
                  }}>
                    <FiAlertTriangle size={18} style={{ color: '#DC2626', flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <div style={{ fontWeight: 700, color: '#DC2626', fontSize: 13, marginBottom: 4 }}>
                        Low Inventory Warning — {inventoryCheck.low_stock_skus.length} SKU{inventoryCheck.low_stock_skus.length > 1 ? 's' : ''}
                      </div>
                      <div style={{ fontSize: 12, color: '#7F1D1D' }}>
                        The following SKUs do not have sufficient stock in the warehouse to fulfill this order.
                        Please create a vendor purchase order to restock.
                      </div>
                      <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {inventoryCheck.low_stock_skus.map(sku => (
                          <span key={sku.sku_id} style={{
                            background: '#FEE2E2', color: '#991B1B', padding: '3px 8px',
                            borderRadius: 4, fontSize: 11, fontWeight: 600
                          }}>
                            {sku.sku_code}: need {sku.shortfall} more
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {inventoryCheck && inventoryCheck.low_stock_skus?.length === 0 && (
                  <div style={{
                    background: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: 8,
                    padding: '10px 16px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8
                  }}>
                    <FiCheckCircle size={16} style={{ color: '#16A34A' }} />
                    <span style={{ fontSize: 13, color: '#166534', fontWeight: 600 }}>
                      All SKUs have sufficient warehouse stock to fulfill this order
                    </span>
                  </div>
                )}

                {canEditIoLines && (
                  <div
                    style={{
                      marginBottom: 12,
                      padding: 12,
                      background: "#FFF5EB",
                      border: "1px solid #FED7AA",
                      borderRadius: 8,
                      display: "grid",
                      gap: 10,
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 13, color: "#1A1A1A" }}>Add line item</div>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "minmax(180px, 1.2fr) 88px 100px auto",
                        gap: 10,
                        alignItems: "end",
                      }}
                      className="t6-io-add-line-grid"
                    >
                      <div className="t6-form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: 11 }}>SKU</label>
                        <IoSkuSearchCombobox
                          searchSkus={searchIoSkusRemote}
                          value={addIoLine.sku_id}
                          onPick={(sku) => {
                            const perUnit = getPerUnitPayload(sku);
                            setAddIoLine({
                              sku_id: sku.id,
                              requested_qty: 1,
                              unit_cost: sku.cost != null && sku.cost !== "" ? Number(sku.cost) : "",
                              sku_snapshot: sku,
                              ...skuTaxFieldsFromSku(sku),
                              ...(perUnit || {}),
                            });
                          }}
                          onClearSelection={() =>
                            setAddIoLine((p) => ({ ...p, sku_id: "", unit_cost: "", sku_snapshot: null }))
                          }
                          placeholder="Search SKU code or name…"
                        />
                      </div>
                      <div className="t6-form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: 11 }}>Qty</label>
                        <input
                          type="number"
                          min={0.01}
                          step={0.01}
                          value={addIoLine.requested_qty}
                          onChange={(e) => {
                            const raw = sanitizeNumericString(e.target.value, { allowDecimal: true });
                            setAddIoLine((p) => ({
                              ...p,
                              requested_qty: raw === "" ? "" : parseDecimalQty(raw, 0),
                            }));
                          }}
                          {...ioNumericQty}
                        />
                      </div>
                      <div className="t6-form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: 11 }}>Unit cost</label>
                        <input
                          type="number"
                          min={0}
                          step={0.01}
                          value={addIoLine.unit_cost}
                          onChange={(e) =>
                            setAddIoLine((p) => ({
                              ...p,
                              unit_cost: sanitizeNumericString(e.target.value, { allowDecimal: true }),
                            }))
                          }
                          {...ioNumericDecimal}
                        />
                      </div>
                      <button
                        type="button"
                        className="t6-btn t6-btn-primary"
                        onClick={handleAddIoLine}
                        disabled={addingIoLine || !addIoLine.sku_id}
                      >
                        {addingIoLine ? "Adding…" : (<><FiPlus size={14} style={{ verticalAlign: "middle", marginRight: 4 }} />Add</>)}
                      </button>
                    </div>
                    <div style={{ fontSize: 11, color: "#6B7280" }}>
                      Changes save to this order immediately and refresh totals and stock checks.
                    </div>
                  </div>
                )}

                <div className="t6-order-details-table-scroll iod-items-table-wrap">
                <table className="t6-table t6-table-order-details">
                  <colgroup>
                    <col className="t6-col-io-sku" />
                    <col className="t6-col-io-item" />
                    <col className="t6-col-io-qty" />
                    <col className="t6-col-io-qty" />
                    <col className="t6-col-io-money" />
                    <col className="t6-col-io-discount" />
                    <col className="t6-col-io-money" />
                    <col className="t6-col-io-tax" />
                    <col className="t6-col-io-money" />
                    <col className="t6-col-io-money" />
                    <col className="t6-col-io-stock" />
                    <col className="t6-col-io-status" />
                    {canEditIoLines && <col className="t6-col-io-actions" />}
                  </colgroup>
                  <thead>
                    <tr>
                      <th>SKU</th><th>Item</th><th>Requested</th><th>Approved</th>
                      <th>Unit Cost</th>
                      <th className="t6-th-discount">Discount</th>
                      <th>Discount Amt</th>
                      <th className="t6-th-discount">Tax %</th>
                      <th>Tax Amt</th>
                      <th>Total</th>
                      <th>Available</th><th>Status</th>
                      {canEditIoLines && <th className="t6-th-io-actions"> </th>}
                    </tr>
                  </thead>
                  <tbody>
                    {selectedOrder.internal_order_items?.map((item) => {
                      const inv = inventoryCheck?.inventory_check?.find(i => i.sku_id === item.sku_id);
                      const draftRow = lineQtyDraft[item.id];
                      const discState = orderDiscounts[item.sku_id] || discountOverrideFromItem(item);
                      const unitCost = Number(item.unit_cost || 0);
                      const qty = previewIoLineRequiredQty(item, draftRow);
                      const taxRatePct = resolveIoLineTaxRate(item, orderTaxes);
                      const pricing = calcIoLinePricing({
                        qty,
                        unitCost,
                        discountType: discState.discount_type || "percent",
                        discountValue: discState.discount_value ?? 0,
                        taxRatePct,
                      });
                      const { discountAmt, taxAmt, lineTotal } = pricing;
                      const rowBusy = ioLineSavingId === item.id;
                      const available = inv != null ? Number(inv.warehouse_available || 0) : null;
                      const previewSufficient =
                        inv != null && available != null ? available >= qty : null;
                      const previewShortfall =
                        previewSufficient === false ? Math.max(0, qty - available) : 0;
                      return (
                        <tr key={item.id} className={isWarehouseAddedLine(item) ? "iod-line--warehouse-added" : undefined}>
                          <td>{item.skus?.code || '-'}</td>
                          <td>
                            <span style={{ display: "block" }}>{item.skus?.name || '-'}</span>
                            {isWarehouseAddedLine(item) ? <WarehouseAddedLineMark compact /> : null}
                          </td>
                          <td>
                            {canEditIoLines ? (
                              <input
                                type="number"
                                min={0.01}
                                step={0.01}
                                className="t6-io-inline-input"
                                defaultValue={item.requested_qty}
                                key={`rq-${item.id}-${item.requested_qty}`}
                                disabled={rowBusy}
                                {...ioNumericQty}
                                onChange={(e) =>
                                  setLineQtyDraft((prev) => ({
                                    ...prev,
                                    [item.id]: { ...prev[item.id], requested: e.target.value },
                                  }))
                                }
                                onBlur={(e) => {
                                  const v = e.target.value === "" ? NaN : Number(e.target.value);
                                  if (!Number.isFinite(v) || v <= 0) return;
                                  if (v === Number(item.requested_qty)) return;
                                  persistIoLinePatch(item, { requested_qty: v });
                                }}
                              />
                            ) : (
                              item.requested_qty
                            )}
                          </td>
                          <td>
                            {canEditIoLines ? (
                              <input
                                type="number"
                                min={0}
                                step={0.01}
                                className="t6-io-inline-input"
                                defaultValue={item.approved_qty != null ? item.approved_qty : ""}
                                key={`aq-${item.id}-${item.approved_qty}`}
                                disabled={rowBusy}
                                placeholder="—"
                                {...ioNumericQty}
                                onChange={(e) =>
                                  setLineQtyDraft((prev) => ({
                                    ...prev,
                                    [item.id]: { ...prev[item.id], approved: e.target.value },
                                  }))
                                }
                                onBlur={(e) => {
                                  const raw = e.target.value.trim();
                                  if (raw === "") {
                                    if (item.approved_qty == null) return;
                                    persistIoLinePatch(item, { approved_qty: null });
                                    return;
                                  }
                                  const v = Number(raw);
                                  if (!Number.isFinite(v) || v < 0) return;
                                  if (v === Number(item.approved_qty)) return;
                                  persistIoLinePatch(item, { approved_qty: v });
                                }}
                              />
                            ) : (
                              item.approved_qty ?? '-'
                            )}
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {canEditIoLines ? (
                              <input
                                type="number"
                                min={0}
                                step={0.01}
                                className="t6-io-inline-input"
                                style={{ maxWidth: 96 }}
                                defaultValue={unitCost}
                                key={`uc-${item.id}-${item.unit_cost}`}
                                disabled={rowBusy}
                                {...ioNumericDecimal}
                                onBlur={(e) => {
                                  const v = e.target.value === "" ? NaN : Number(e.target.value);
                                  if (!Number.isFinite(v) || v < 0) return;
                                  if (Math.abs(v - unitCost) < 0.0001) return;
                                  persistIoLinePatch(item, { unit_cost: v });
                                }}
                              />
                            ) : (
                              formatMoney(unitCost)
                            )}
                          </td>
                          <td>
                            <T6LineDiscountInput
                              discountType={discState.discount_type || "percent"}
                              discountValue={discState.discount_value ?? ""}
                              onTypeChange={(type) =>
                                setOrderDiscounts((prev) => ({
                                  ...prev,
                                  [item.sku_id]: {
                                    ...(prev[item.sku_id] || discountOverrideFromItem(item)),
                                    discount_type: type,
                                  },
                                }))
                              }
                              onValueChange={(val) =>
                                setOrderDiscounts((prev) => ({
                                  ...prev,
                                  [item.sku_id]: {
                                    ...(prev[item.sku_id] || { discount_type: "percent" }),
                                    discount_value: val,
                                  },
                                }))
                              }
                              ariaLabel={`Discount for ${item.skus?.code || "line"}`}
                            />
                          </td>
                          <td style={{ whiteSpace: 'nowrap', color: discountAmt > 0 ? '#059669' : '#4B4B4B' }}>
                            {discountAmt > 0 ? `-${formatMoney(discountAmt)}` : '—'}
                          </td>
                          <td>
                            <IoLineTaxCombobox
                              taxRates={taxRates}
                              taxRate={
                                orderTaxes[item.sku_id]?.tax_rate !== undefined
                                  ? orderTaxes[item.sku_id].tax_rate
                                  : (item.skus?.tax_rate != null ? String(item.skus.tax_rate) : "")
                              }
                              onChange={({ tax_rate, tax_type_id }) =>
                                setOrderTaxes((prev) => ({
                                  ...prev,
                                  [item.sku_id]: { tax_rate, tax_type_id },
                                }))
                              }
                            />
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {taxAmt > 0 ? formatMoney(taxAmt) : '—'}
                          </td>
                          <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{formatMoney(lineTotal)}</td>
                          <td>{inv ? inv.warehouse_available : (inventoryLoading ? '...' : '-')}</td>
                          <td>
                            {inv ? (
                              previewSufficient === true ? (
                                <span style={{ color: '#16A34A', fontWeight: 600, fontSize: 12 }}>
                                  <FiCheckCircle size={12} style={{ marginRight: 3 }} />Sufficient
                                </span>
                              ) : previewSufficient === false ? (
                                <span style={{ color: '#DC2626', fontWeight: 600, fontSize: 12 }}>
                                  <FiAlertTriangle size={12} style={{ marginRight: 3 }} />Low (need {previewShortfall})
                                </span>
                              ) : (
                                <span style={{ color: '#6B7280', fontSize: 12 }}>—</span>
                              )
                            ) : (inventoryLoading ? '...' : '-')}
                          </td>
                          {canEditIoLines && (
                            <td style={{ textAlign: "center", width: 44 }}>
                              <button
                                type="button"
                                className="t6-btn-icon"
                                title="Remove line"
                                disabled={rowBusy || (selectedOrder.internal_order_items?.length || 0) <= 1}
                                onClick={() => openRemoveIoLineConfirm(item)}
                                style={{ color: "#DC2626", borderColor: "#FECACA" }}
                              >
                                <FiTrash2 size={14} />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{ borderTop: '2px solid #E5E5E5', background: '#FAFAFA' }}>
                      <td colSpan={5} style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 600 }}>Subtotal</td>
                      <td colSpan={5} style={{ padding: '10px 12px', fontWeight: 600 }}>{formatMoney(orderTotals.subtotal)}</td>
                      <td colSpan={canEditIoLines ? 3 : 2}></td>
                    </tr>
                    {orderTotals.totalDiscount > 0 && (
                      <tr style={{ background: '#F0FDF4' }}>
                        <td colSpan={5} style={{ textAlign: 'right', padding: '8px 12px', fontWeight: 600, color: '#059669' }}>Total discount</td>
                        <td colSpan={5} style={{ padding: '8px 12px', fontWeight: 600, color: '#059669' }}>-{formatMoney(orderTotals.totalDiscount)}</td>
                        <td colSpan={canEditIoLines ? 3 : 2}></td>
                      </tr>
                    )}
                    {orderTotals.totalTax > 0 && (
                      <tr style={{ background: '#FAFAFA' }}>
                        <td colSpan={5} style={{ textAlign: 'right', padding: '8px 12px', fontWeight: 600, color: '#4B4B4B' }}>Total tax</td>
                        <td colSpan={5} style={{ padding: '8px 12px', fontWeight: 600, color: '#4B4B4B' }}>{formatMoney(orderTotals.totalTax)}</td>
                        <td colSpan={canEditIoLines ? 3 : 2}></td>
                      </tr>
                    )}
                    {(orderTotals.shipping > 0 || orderTotals.other > 0) && (
                      <tr style={{ background: '#FAFAFA' }}>
                        <td colSpan={5} style={{ textAlign: 'right', padding: '8px 12px', color: '#4B4B4B' }}>Shipping / Other</td>
                        <td colSpan={5} style={{ padding: '8px 12px', color: '#4B4B4B' }}>{formatMoney(orderTotals.shipping + orderTotals.other)}</td>
                        <td colSpan={canEditIoLines ? 3 : 2}></td>
                      </tr>
                    )}
                    {orderTotals.priorityCharge > 0 && (
                      <tr style={{ background: '#FEF3C7' }}>
                        <td colSpan={5} style={{ textAlign: 'right', padding: '8px 12px', fontWeight: 600, color: '#D97706' }}>Priority charge</td>
                        <td colSpan={5} style={{ padding: '8px 12px', fontWeight: 600, color: '#D97706' }}>+{formatMoney(orderTotals.priorityCharge)}</td>
                        <td colSpan={canEditIoLines ? 3 : 2}></td>
                      </tr>
                    )}
                    <tr style={{ borderTop: '2px solid #FF7A00', background: '#FFF5EB' }}>
                      <td colSpan={5} style={{ textAlign: 'right', padding: '12px', fontWeight: 700, fontSize: 15 }}>Grand total</td>
                      <td colSpan={5} style={{ padding: '12px', fontWeight: 700, fontSize: 15, color: '#FF7A00' }}>{formatMoney(orderTotals.grandTotal)}</td>
                      <td colSpan={canEditIoLines ? 3 : 2}></td>
                    </tr>
                  </tfoot>
                </table>

                <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="button" className="t6-btn t6-btn-secondary" onClick={handleSaveLinePricing} disabled={savingDiscount} style={{ marginRight: 8 }}>
                    {savingDiscount ? 'Saving...' : 'Save discount & tax'}
                  </button>
                </div>
              </div>
              </div>
                </div>

                {(orderActivityTimeline.length > 0 || orderChangesSummaryText != null) && (
                  <aside className="t6-order-details-col-side iod-order-details-col-side" aria-label="Order activity and line changes">
                    {orderActivityTimeline.length > 0 && (
                      <div className="t6-section">
                        <div className="t6-section-header">
                          <h3><FiClock size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} /> Order activity</h3>
                        </div>
                        <ul style={{ listStyle: 'none', margin: 0, padding: '10px 12px' }}>
                          {orderActivityTimeline.map((row, i) => (
                            <li
                              key={`${row.when}-${row.label}-${i}`}
                              style={{
                                borderLeft: '3px solid #FF7A00',
                                paddingLeft: 10,
                                marginBottom: i === orderActivityTimeline.length - 1 ? 0 : 10,
                              }}
                            >
                              <div style={{ fontSize: 10, color: '#6B7280', marginBottom: 2 }}>{row.when}</div>
                              <div style={{ fontWeight: 700, fontSize: 12, color: '#1A1A1A' }}>{row.label}</div>
                              {row.detail ? (
                                <div style={{ fontSize: 11, color: '#4B4B4B', marginTop: 4, whiteSpace: 'pre-wrap' }}>{row.detail}</div>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {orderChangesSummaryText != null && (
                      <div className="t6-section">
                        <div className="t6-section-header">
                          <h3><FiPackage size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} /> Line item quantity changes</h3>
                        </div>
                        <div style={{ padding: '10px 12px', fontSize: 12, color: '#1A1A1A' }}>
                          {orderChangesSummaryText === 'No quantity adjustments' ? (
                            <span style={{ color: '#6B7280' }}>
                              Requested, approved, packed, shipped, and received quantities match for every SKU (no adjustments recorded).
                            </span>
                          ) : (
                            <ul style={{ margin: 0, paddingLeft: 18 }}>
                              {orderChangesSummaryText.split('\n').map((line, idx) => (
                                <li key={idx} style={{ marginBottom: 6 }}>{line}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    )}
                  </aside>
                )}
              </div>
                </>
              )}
            </div>
            <div className="t6-modal-footer">
              <button className="t6-btn t6-btn-secondary" onClick={() => { setShowViewModal(false); setInventoryCheck(null); setSelectedOrder(null); }}>Close</button>
              {inventoryCheck?.low_stock_skus?.length > 0 && (
                <a href="/tier6/purchase-orders" className="t6-btn t6-btn-secondary" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <FiShoppingCart size={14} /> Create Vendor PO to Restock
                </a>
              )}
              {selectedOrder?.status === 'approved' && reviewedOrderIds.has(selectedOrder.id) && (
                <button className="t6-btn t6-btn-primary" onClick={() => { setShowViewModal(false); setInventoryCheck(null); setSelectedOrder(null); handleStartProcessing(selectedOrder); }}>
                  <FiBox size={14} /> Process Order
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showBillModal && (
        <div className="t6-modal-overlay" onClick={closeWarehouseBillModal}>
          <div className="t6-modal iod-bill-modal" onClick={(e) => e.stopPropagation()}>
            <div className="t6-modal-header">
              <div>
                <h2>Bill / Receipt</h2>
              </div>
              <button type="button" className="t6-modal-close" onClick={closeWarehouseBillModal}><FiX size={16} /></button>
            </div>
            <div className="t6-modal-body iod-bill-modal-body" style={{ maxHeight: '75vh' }}>
              {billModalLoading && (
                <CrmSkeleton name="tier6-internal-orders-bill" loading={true} layout="tier6-internal-orders-bill">
                  <div style={{ minHeight: 200, width: '100%' }} />
                </CrmSkeleton>
              )}
              {billModalError && (
                <div style={{ padding: 16, color: '#DC2626', textAlign: 'center' }}>{billModalError}</div>
              )}
              {billModalData && !billModalLoading && (
                <InternalOrderBillModalContent
                  billData={billModalData}
                  internalOrder={billModalInternalOrder}
                  formatMoney={(n) => formatMoney(Number(n || 0))}
                  palette={{
                    primary: '#FF7A00',
                    textSecondary: '#4B4B4B',
                    textPrimary: '#1A1A1A',
                    success: '#059669',
                  }}
                />
              )}
            </div>
            <div className="t6-modal-footer">
              {billModalData && !billModalLoading && (
                <button
                  type="button"
                  className="t6-btn t6-btn-primary"
                  onClick={handleBillModalDownloadPdf}
                  disabled={billModalDownloading}
                  style={{ marginRight: 8 }}
                >
                  {billModalDownloading ? '...' : <><FiDownload size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} /> PDF</>}
                </button>
              )}
              <button type="button" className="t6-btn t6-btn-secondary" onClick={closeWarehouseBillModal}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Process Modal */}
      {showProcessModal && selectedOrder && (
        <div className="t6-modal-overlay" onClick={() => setShowProcessModal(false)}>
          <div className="t6-modal large" onClick={(e) => e.stopPropagation()}>
            <div className="t6-modal-header">
              <div>
                <h2>Pack Order — {selectedOrder.order_number}</h2>
              </div>
              <button className="t6-modal-close" onClick={() => setShowProcessModal(false)}><FiX size={16} /></button>
            </div>
            <div className="t6-modal-body">
              <div className="t6-notice" style={{ marginBottom: 12 }}>
                <FiAlertTriangle size={14} />
                <span>Verify and pack the following items. Update quantities if needed.</span>
              </div>
              <table className="t6-table">
                <thead><tr><th>SKU Code</th><th>Item</th><th>Requested</th><th>Approved</th><th>Pack Qty</th></tr></thead>
                <tbody>
                  {packedItems.map((item, idx) => (
                    <tr key={idx}>
                      <td>{item.sku_code}</td>
                      <td>{item.sku_name}</td>
                      <td>{item.requested_qty}</td>
                      <td>{item.approved_qty}</td>
                      <td>
                        <input
                          type="number"
                          className="t6-io-inline-input"
                          style={{ maxWidth: 80, textAlign: 'center' }}
                          value={item.packed_qty}
                          onChange={(e) => {
                            const raw = sanitizeNumericString(e.target.value, { allowDecimal: false });
                            const n = [...packedItems];
                            n[idx].packed_qty = raw === "" ? "" : Number(raw);
                            setPackedItems(n);
                          }}
                          min="0"
                          max={item.approved_qty}
                          {...ioNumericInt}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="t6-modal-footer">
              <button className="t6-btn t6-btn-secondary" onClick={() => setShowProcessModal(false)}>Cancel</button>
              <button className="t6-btn t6-btn-primary" onClick={handleProcessOrder}><FiCheckCircle size={14} /> Confirm Packing</button>
            </div>
          </div>
        </div>
      )}

      {/* Ship Modal */}
      {showShipModal && selectedOrder && (
        <div className="t6-modal-overlay" onClick={() => setShowShipModal(false)}>
          <div className="t6-modal" onClick={(e) => e.stopPropagation()}>
            <div className="t6-modal-header">
              <div>
                <h2>Ship Order — {selectedOrder.order_number}</h2>
              </div>
              <button className="t6-modal-close" onClick={() => setShowShipModal(false)}><FiX size={16} /></button>
            </div>
            <div className="t6-modal-body">
              <div className="t6-form-group">
                <label>Tracking Number (Optional)</label>
                <input type="text" value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} placeholder="Enter tracking number..." />
              </div>
              <div style={{ background: '#f9f9f9', padding: 12, borderRadius: 6, marginTop: 12 }}>
                <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Shipping Summary</div>
                <div style={{ fontSize: 13 }}><strong>To:</strong> {selectedOrder.requesting_location?.name}</div>
                <div style={{ fontSize: 13 }}><strong>Items:</strong> {shippedItems.length} items</div>
                {orderTotals.totalDiscount > 0 && (
                  <>
                    <div style={{ fontSize: 13, marginTop: 4 }}><strong>Subtotal:</strong> {formatMoney(orderTotals.subtotal)}</div>
                    <div style={{ fontSize: 13, marginTop: 2, color: '#059669' }}><strong>Discount:</strong> -{formatMoney(orderTotals.totalDiscount)}</div>
                  </>
                )}
                <div style={{ fontSize: 13, marginTop: 4, fontWeight: 700, color: '#FF7A00' }}><strong>Value (after discount):</strong> {formatMoney(orderTotals.grandTotal)}</div>
              </div>
            </div>
            <div className="t6-modal-footer">
              <button className="t6-btn t6-btn-secondary" onClick={() => setShowShipModal(false)}>Cancel</button>
              <button className="t6-btn t6-btn-primary" onClick={handleShipOrder}><FiTruck size={14} /> Confirm Shipment</button>
            </div>
          </div>
        </div>
      )}
        </>
      )}

      <ConfirmationModal
        isOpen={!!ioLineRemoveConfirmItem}
        onClose={() => !ioLineRemoveDeleting && setIoLineRemoveConfirmItem(null)}
        onConfirm={executeRemoveIoLineConfirmed}
        title="Remove line from order?"
        message={
          ioLineRemoveConfirmItem
            ? `Remove SKU ${ioLineRemoveConfirmItem.skus?.code || "—"}${ioLineRemoveConfirmItem.skus?.name ? ` (${ioLineRemoveConfirmItem.skus.name})` : ""} from order ${selectedOrder?.order_number || ""}? This cannot be undone.`
            : ""
        }
        confirmText="Remove line"
        cancelText="Cancel"
        type="danger"
        loading={ioLineRemoveDeleting}
      />

      <ConfirmationModal
        isOpen={pricingDeleteConfirmId != null}
        onClose={() => !pricingDeleteDeleting && setPricingDeleteConfirmId(null)}
        onConfirm={executePricingDeleteConfirmed}
        title="Delete priority pricing?"
        message="This removes the pricing rule for this warehouse. Continue?"
        confirmText="Delete"
        cancelText="Cancel"
        type="danger"
        loading={pricingDeleteDeleting}
      />
    </div>
  );
}
