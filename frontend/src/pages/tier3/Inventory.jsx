import React, { useState, useEffect, useRef, useMemo } from "react";
import axios from "axios";
import {
  FiPackage, FiAlertCircle, FiTruck, FiRefreshCw,
  FiSearch, FiX, FiMapPin, FiCheckCircle, FiShoppingCart, FiPlus, FiAlertTriangle, FiDownload, FiEye, FiRotateCcw
} from "react-icons/fi";
import { useTabFromUrl } from "../../hooks/useTabFromUrl";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import InternalOrderBillModalContent from "../../components/internalOrders/InternalOrderBillModalContent";
import InternalOrderActivityAndChangeSections from "../../components/internalOrders/InternalOrderActivityAndChangeSections";
import InternalOrderItemsReadOnlyTable from "../../components/internalOrders/InternalOrderItemsReadOnlyTable";
import "../../components/internalOrders/InternalOrderDetailsModalLayout.css";
import {
  describeInternalOrderTrackingId,
  summarizeInternalOrderPricing,
  warehouseOrderHasSidebarContent,
} from "../../utils/internalOrderBillDisplay";
import { TIER1_TABLE_SCROLL, TIER1_PAGE_INNER, TIER1_PAGE_HEADER } from "../../utils/tier1Responsive";
import { sanitizeNumericString, numericInputProps } from "../../utils/numberInput";
import { formatStatusLabel } from "../../utils/formatStatusLabel";
import SkuViewModal from "../../components/inventory/SkuViewModal";
import StockHistoryModal, {
  getStockHistoryDetailTarget,
} from "../../components/inventory/StockHistoryModal";
import SkuImageThumbnail from "../../components/inventory/SkuImageThumbnail";
import TablePagination, { usePagedSlice, STAFF_TABLE_PAGE_SIZE } from "../../components/shared/TablePagination";
import { formatUnitLabel, formatPerUnitConversionLine, getPerUnitPayload, parseDecimalQty } from "../../utils/skuUom";

const createOrderNumericDecimal = numericInputProps({ allowDecimal: true });
const BULK_STOCK_UPDATE_TIMEOUT_MS = 120000;

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const theme = {
  primary: "#FF7A00",
  secondary: "#2E2E2E",
  background: "#FFFFFF",
  border: "#E5E5E5",
  textPrimary: "#1A1A1A",
  textSecondary: "#4B4B4B",
  error: "#FF5757",
  cards: "#F9F9F9",
  success: "#10B981",
  warning: "#f59e0b",
};

export default function Tier3Inventory() {
  // ========== Tier 3: Read-only SKUs, Stock Levels (own location), Request Transfers ==========
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const [activeTab, setActiveTab] = useState("skus");
  useTabFromUrl(setActiveTab, ["skus", "stock", "warehouse-orders", "transfers"], {
    "internal-orders": "warehouse-orders",
  });
  const [userLocation, setUserLocation] = useState(null);
  const [userLocationId, setUserLocationId] = useState(null);

  // SKUs state
  const [skus, setSKUs] = useState([]);
  const [skuSearchTerm, setSkuSearchTerm] = useState("");
  const [skuCategoryFilter, setSkuCategoryFilter] = useState("");
  const [skuBrandFilter, setSkuBrandFilter] = useState("");
  const [skuPage, setSkuPage] = useState(1);

  // Stock state
  const [stock, setStock] = useState([]);
  const [stockFilter, setStockFilter] = useState("available"); // all, available, low-stock
  const [stockSearchTerm, setStockSearchTerm] = useState("");
  const [stockPage, setStockPage] = useState(1);
  const [poPage, setPOPage] = useState(1);
  const [transferPage, setTransferPage] = useState(1);
  const [lowStockAlerts, setLowStockAlerts] = useState([]);
  const [showStockHistoryModal, setShowStockHistoryModal] = useState(false);
  const [selectedStockItem, setSelectedStockItem] = useState(null);
  const [stockHistory, setStockHistory] = useState([]);
  const [stockHistoryLoading, setStockHistoryLoading] = useState(false);

  // Stock Update (own location)
  const [showStockUpdateModal, setShowStockUpdateModal] = useState(false);
  const [stockUpdateData, setStockUpdateData] = useState([]);
  const [stockUpdateSearchTerm, setStockUpdateSearchTerm] = useState("");
  const [stockUpdatePreparing, setStockUpdatePreparing] = useState(false);
  const [stockUpdateSubmitting, setStockUpdateSubmitting] = useState(false);

  // Stock Transfers state
  const [stockTransfers, setStockTransfers] = useState([]);
  const [transferStatusFilter, setTransferStatusFilter] = useState("");
  const [transferFromLocationFilter, setTransferFromLocationFilter] = useState("");
  const [transferToLocationFilter, setTransferToLocationFilter] = useState("");
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [locations, setLocations] = useState([]);
  const [transferFormData, setTransferFormData] = useState({
    from_location_id: "",
    to_location_id: "",
    items: [],
    notes: ""
  });
  const [transferSkuSearchTerm, setTransferSkuSearchTerm] = useState("");
  const [transferSkuDropdownOpen, setTransferSkuDropdownOpen] = useState(false);

  // View Details Modal state (Read-only view)
  const [showViewModal, setShowViewModal] = useState(false);
  const [viewModalData, setViewModalData] = useState(null);
  const [showSkuViewModal, setShowSkuViewModal] = useState(false);
  const [viewingSKU, setViewingSKU] = useState(null);

  // Warehouse Orders (internal orders from warehouse) state
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [poStatusFilter, setPOStatusFilter] = useState("");
  const [poWarehouseFilter, setPOWarehouseFilter] = useState("");
  const [showViewOrderModal, setShowViewOrderModal] = useState(false);
  const [viewOrderData, setViewOrderData] = useState(null);
  const [viewOrderLoading, setViewOrderLoading] = useState(false);
  const [showBillModal, setShowBillModal] = useState(false);
  const [billOrderId, setBillOrderId] = useState(null);
  const [billData, setBillData] = useState(null);
  const [billInternalOrder, setBillInternalOrder] = useState(null);
  const [billLoading, setBillLoading] = useState(false);
  const [billError, setBillError] = useState(null);
  const [billDownloading, setBillDownloading] = useState(false);

  // Create order (Order from Warehouse) modal state
  const [showCreateOrderModal, setShowCreateOrderModal] = useState(false);
  const [createOrderFormData, setCreateOrderFormData] = useState({
    fulfilling_location_id: "",
    priority: "normal",
    requested_delivery_date: "",
    notes: "",
    items: []
  });
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [createOrderSkuSearchTerm, setCreateOrderSkuSearchTerm] = useState("");
  const [createOrderSkuDropdownOpen, setCreateOrderSkuDropdownOpen] = useState(false);
  const [noDeliveryCharges, setNoDeliveryCharges] = useState(false);
  const [userLocationIsFranchise, setUserLocationIsFranchise] = useState(false);

  // Priority pricing from warehouse
  const [priorityPricingOptions, setPriorityPricingOptions] = useState([]);
  const [selectedPriorityPricing, setSelectedPriorityPricing] = useState(null);

  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
  });

  const requestConfirmation = (title, message, onConfirm) => {
    setConfirmationModal({
      isOpen: true,
      title,
      message,
      onConfirm,
    });
  };

  const closeConfirmation = () => {
    setConfirmationModal((prev) => ({ ...prev, isOpen: false }));
  };

  const handleConfirmationAction = async () => {
    if (confirmationModal.onConfirm) {
      await confirmationModal.onConfirm();
    }
    closeConfirmation();
  };

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem('userData') || '{}');
    setUserLocation(user.location_name || 'Location Not Set');
    const locId = user.location_id || user.locationId || null;
    setUserLocationId(locId);

    setTransferFormData(prev => ({ ...prev, from_location_id: locId || "" }));

    fetchLocations();
  }, []);

  useEffect(() => {
    if (activeTab === "skus") {
      fetchSKUs();
    } else if (activeTab === "stock") {
      fetchStock();
      fetchLowStockAlerts();
    } else if (activeTab === "transfers") {
      fetchStockTransfers();
      fetchSKUs(true);
    } else if (activeTab === "warehouse-orders") {
      fetchPurchaseOrders();
      fetchWarehouses();
      fetchSKUs(); // For "Order from Warehouse" modal
    }
  }, [activeTab, userLocationId]);

  // ========== SKU Functions ==========
  const fetchSKUs = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const { data } = await axios.get(`${API_URL}/tier3/skus`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (data.success) {
        setSKUs(data.skus || []);
      }
      if (!silent) setLoading(false);
    } catch (err) {
      console.error('Error fetching SKUs:', err);
      showError("Error", "Failed to fetch SKUs");
      if (!silent) setLoading(false);
    }
  };

  // ========== Stock Functions ==========
  const fetchStock = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const params = userLocationId ? `?location_id=${userLocationId}` : '';
      const { data } = await axios.get(`${API_URL}/tier3/stock${params}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (data.success) {
        setStock(data.stock || []);
      }
      if (!silent) setLoading(false);
    } catch (err) {
      console.error('Error fetching stock:', err);
      showError("Error", "Failed to fetch stock");
      if (!silent) setLoading(false);
    }
  };

  const fetchLowStockAlerts = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const params = userLocationId ? `?location_id=${userLocationId}` : '';
      const { data } = await axios.get(`${API_URL}/tier3/stock/low-stock${params}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (data.success) {
        setLowStockAlerts(data.alerts || []);
      }
    } catch (err) {
      console.error('Error fetching low stock alerts:', err);
    }
  };

  const handleStockHistoryClick = async (item) => {
    setSelectedStockItem(item);
    setShowStockHistoryModal(true);
    setStockHistory([]);
    setStockHistoryLoading(true);
    try {
      const token = localStorage.getItem("accessToken");
      const { data } = await axios.get(`${API_URL}/tier3/stock/${item.id}/history`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (data.success) setStockHistory(data.history || []);
      else setStockHistory([]);
    } catch (err) {
      console.error("Error fetching stock history:", err);
      setStockHistory([]);
    } finally {
      setStockHistoryLoading(false);
    }
  };

  const openStockUpdateForm = async () => {
    if (!userLocationId) {
      showError("Validation Error", "Your assigned location is not set. Cannot update stock.");
      return;
    }

    try {
      setStockUpdatePreparing(true);
      const token = localStorage.getItem("accessToken");
      const headers = { Authorization: `Bearer ${token}` };

      const [{ data: stockData }, { data: skusData }] = await Promise.all([
        axios.get(`${API_URL}/tier3/stock/location/${userLocationId}`, {
          headers,
          timeout: BULK_STOCK_UPDATE_TIMEOUT_MS,
        }),
        axios.get(`${API_URL}/tier3/skus`, {
          headers,
          timeout: BULK_STOCK_UPDATE_TIMEOUT_MS,
        }),
      ]);

      if (stockData.success && skusData.success) {
        const updateForm = (skusData.skus || []).map((sku) => {
          const existingStock = (stockData.stock || []).find((s) => s.sku_id === sku.id);
          return {
            sku_id: sku.id,
            sku_code: sku.code,
            sku_name: sku.name,
            current_on_hand: existingStock?.on_hand || 0,
            new_on_hand: existingStock?.on_hand || 0,
          };
        });
        setStockUpdateData(updateForm);
        setStockUpdateSearchTerm("");
        setShowStockUpdateModal(true);
      } else {
        showError("Error", "Failed to prepare stock update form");
      }
    } catch (err) {
      console.error("Error preparing stock update:", err);
      showError("Error", err.response?.data?.message || "Failed to prepare stock update form");
    } finally {
      setStockUpdatePreparing(false);
    }
  };

  const handleStockUpdateSubmit = async () => {
    if (stockUpdateSubmitting) return;
    if (!userLocationId) {
      showError("Validation Error", "Your assigned location is not set.");
      return;
    }

    try {
      setStockUpdateSubmitting(true);
      const stock_updates = stockUpdateData
        .filter((item) => parseFloat(item.new_on_hand) !== parseFloat(item.current_on_hand))
        .map((item) => ({
          sku_id: item.sku_id,
          on_hand: parseFloat(item.new_on_hand),
        }));

      if (stock_updates.length === 0) {
        showSuccess("Success", "No stock quantity changes to submit.");
        setShowStockUpdateModal(false);
        setStockUpdateSearchTerm("");
        return;
      }

      const token = localStorage.getItem("accessToken");
      await axios.post(
        `${API_URL}/tier3/stock/bulk-update`,
        {
          location_id: userLocationId,
          stock_updates,
          form_date: new Date().toISOString(),
        },
        {
          headers: { Authorization: `Bearer ${token}` },
          timeout: BULK_STOCK_UPDATE_TIMEOUT_MS,
        }
      );

      showSuccess("Success", "Stock update completed successfully!");
      setShowStockUpdateModal(false);
      setStockUpdateSearchTerm("");
      fetchStock();
      fetchLowStockAlerts();
    } catch (err) {
      console.error("Error submitting stock update:", err);
      const isTimeout =
        err.code === "ECONNABORTED" || /timeout/i.test(String(err.message || ""));
      showError(
        "Error",
        isTimeout
          ? "The update timed out. If you have many SKUs, try again — the server may still be processing."
          : err.response?.data?.message || "Failed to update inventory"
      );
    } finally {
      setStockUpdateSubmitting(false);
    }
  };

  // ========== Stock Transfer Functions ==========
  const fetchStockTransfers = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const { data } = await axios.get(`${API_URL}/tier3/stock-transfers`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (data.success) {
        const relevantTransfers = (data.transfers || []).filter(t =>
          t.from_location_id === userLocationId || t.to_location_id === userLocationId
        );
        setStockTransfers(relevantTransfers);
      }
      if (!silent) setLoading(false);
    } catch (err) {
      console.error('Error fetching stock transfers:', err);
      if (!silent) setLoading(false);
    }
  };

  // ========== Warehouse Orders (Internal Orders) Functions ==========
  const fetchPurchaseOrders = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const { data } = await axios.get(`${API_URL}/tier3/internal-orders`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (data.success) {
        setPurchaseOrders(data.internal_orders || []);
      }
      if (!silent) setLoading(false);
    } catch (err) {
      console.error('Error fetching warehouse orders:', err);
      if (!silent) setLoading(false);
    }
  };

  const fetchLocations = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      // Branch list for transfer To dropdown (company locations except warehouse)
      const { data } = await axios.get(`${API_URL}/tier3/locations?for_branch_transfer=true`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (data.success) {
        const locs = data.locations || [];
        setLocations(locs);
        const user = JSON.parse(localStorage.getItem('userData') || '{}');
        const locId = user.location_id || user.locationId || null;
        const mine = locs.find(l => String(l.id) === String(locId));
        setUserLocationIsFranchise(!!mine?.is_franchise);
      }
    } catch (err) {
      console.error('Error fetching locations:', err);
    }
  };

  const fetchWarehouses = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const { data } = await axios.get(`${API_URL}/tier3/locations?is_warehouse=true`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (data.success) {
        setWarehouses(data.locations || []);
      }
    } catch (err) {
      console.error('Error fetching warehouses:', err);
    }
  };

  const activeTabPollRef = useRef(activeTab);
  activeTabPollRef.current = activeTab;

  const tier3InventoryPollRef = useRef(async () => {});
  tier3InventoryPollRef.current = async () => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const tab = activeTabPollRef.current;
    try {
      if (tab === 'skus') await fetchSKUs(true);
      else if (tab === 'stock') {
        await fetchStock(true);
        await fetchLowStockAlerts();
      } else if (tab === 'transfers') await fetchStockTransfers(true);
      else if (tab === 'warehouse-orders') {
        await fetchPurchaseOrders(true);
        await fetchSKUs(true);
      }
    } catch {
      /* logged in fetch helpers */
    }
  };

  useEffect(() => {
    const POLL_MS = 20000;
    const id = setInterval(() => tier3InventoryPollRef.current(), POLL_MS);
    return () => clearInterval(id);
  }, []);

  const fetchPriorityPricing = async (warehouseId) => {
    if (!warehouseId) { setPriorityPricingOptions([]); setSelectedPriorityPricing(null); return; }
    try {
      const token = localStorage.getItem('accessToken');
      const { data } = await axios.get(`${API_URL}/tier3/internal-orders/warehouse/${warehouseId}/priority-pricing`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (data.success) {
        const pricing = data.pricing || [];
        setPriorityPricingOptions(pricing);
        const normalPricing = pricing.find(p => p.priority_key === 'normal') || pricing[0] || null;
        setSelectedPriorityPricing(normalPricing);
        if (normalPricing) {
          setCreateOrderFormData(prev => ({ ...prev, priority: normalPricing.priority_key }));
        }
      }
    } catch (err) {
      console.error('Error fetching priority pricing:', err);
      setPriorityPricingOptions([]);
    }
  };

  const handleReceiveInternalOrder = (orderId) => {
    requestConfirmation(
      "Receive Order",
      "Confirm that you have received this order from the warehouse?",
      async () => {
        try {
          const token = localStorage.getItem('accessToken');
          await axios.post(
            `${API_URL}/tier3/internal-orders/${orderId}/receive`,
            {},
            { headers: { Authorization: `Bearer ${token}` } }
          );
          showSuccess("Success", "Order received and stock updated!");
          fetchPurchaseOrders();
          fetchStock();
        } catch (err) {
          console.error('Error receiving order:', err);
          showError("Error", err.response?.data?.message || "Failed to receive order");
        }
      }
    );
  };

  const openBillModal = async (order) => {
    setShowBillModal(true);
    setBillOrderId(order?.id || null);
    setBillData(null);
    setBillInternalOrder(null);
    setBillError(null);
    setBillLoading(true);
      const token = localStorage.getItem('accessToken');
    try {
      const [receiptRes, orderRes] = await Promise.all([
        axios.get(`${API_URL}/tier3/internal-orders/${order.id}/receipt`, { headers: { Authorization: `Bearer ${token}` } }),
        axios.get(`${API_URL}/tier3/internal-orders/${order.id}`, { headers: { Authorization: `Bearer ${token}` } })
      ]);
      if (receiptRes.data.success) setBillData(receiptRes.data.receipt);
      else setBillError(receiptRes.data.message || "Failed to load bill");
      const io = receiptRes.data.internal_order || (orderRes.data.success ? orderRes.data.internal_order : null);
      setBillInternalOrder(io || null);
    } catch (err) {
      setBillError(err.response?.data?.message || "No bill yet. Bill is sent after the warehouse ships the order.");
    } finally {
      setBillLoading(false);
    }
  };

  const closeBillModal = () => {
    setShowBillModal(false);
    setBillOrderId(null);
    setBillData(null);
    setBillInternalOrder(null);
    setBillError(null);
  };

  const handleDownloadBillPdf = async () => {
    if (!billOrderId) return;
    setBillDownloading(true);
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier3/internal-orders/${billOrderId}/receipt/pdf`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: "blob",
      });
      const blob = new Blob([response.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const filename = (billData?.receipt_number || `bill-${billOrderId}`).replace(/\s/g, "-") + ".pdf";
      link.setAttribute("download", filename);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      showSuccess("Success", "Bill PDF downloaded successfully");
    } catch (err) {
      console.error("Error downloading bill PDF:", err);
      showError("Error", err.response?.data?.message || "Failed to download bill PDF");
    } finally {
      setBillDownloading(false);
    }
  };

  const formatCurrency = (amount) => formatMoney(amount || 0);

  /** Match Tier 1 list + detail modal pricing (per-SKU discount, shipping/other; no priority in this subtotal). */
  const getOrderDiscountedTotal = (order) => {
    const items = order?.internal_order_items || [];
    if (!items.length) {
      const fallback = Number(order?.total_amount || order?.subtotal || 0);
      return { discountedTotal: fallback, totalDiscount: 0, hasDiscount: false };
    }
    const totals = summarizeInternalOrderPricing(order, items);
    return {
      discountedTotal: order?.total_amount ?? totals.grandTotal,
      totalDiscount: totals.totalDiscount,
      hasDiscount: totals.totalDiscount > 0,
    };
  };

  /** Status pill in warehouse order detail modal — same palette as Tier 1 Inventory. */
  const getWarehouseOrderModalStatusStyle = (status) => {
    const baseStyle = {
      padding: "4px 8px",
      borderRadius: "12px",
      fontSize: "11px",
      fontWeight: 700,
      textTransform: "uppercase",
    };
    const statusLower = status?.toLowerCase();
    switch (statusLower) {
      case "draft":
        return { ...baseStyle, background: "#f3f4f6", color: "#6b7280" };
      case "pending":
        return { ...baseStyle, background: "#fef3c7", color: "#d97706" };
      case "approved":
      case "sent":
        return { ...baseStyle, background: "#dcfce7", color: "#166534" };
      case "completed":
      case "received":
        return { ...baseStyle, background: "#dbeafe", color: "#1e40af" };
      case "cancelled":
        return { ...baseStyle, background: "#fee2e2", color: "#991b1b" };
      case "partial":
        return { ...baseStyle, background: "#fef3c7", color: "#92400e" };
      default:
        return { ...baseStyle, background: "#f3f4f6", color: "#374151" };
    }
  };

  const formatOrderDetailDate = (dateString) => {
    if (!dateString) return "N/A";
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  const openWarehouseOrderViewModal = async (po) => {
    setShowViewOrderModal(true);
    setViewOrderLoading(true);
    setViewOrderData(null);
    try {
      const token = localStorage.getItem("accessToken");
      const { data: response } = await axios.get(`${API_URL}/tier3/internal-orders/${po.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.success && response.internal_order) {
        setViewOrderData(response.internal_order);
      } else {
        showError("Error", response.message || "Could not load order details");
        setShowViewOrderModal(false);
      }
    } catch (err) {
      console.error("Error loading warehouse order:", err);
      showError("Error", err.response?.data?.message || "Failed to load order details");
      setShowViewOrderModal(false);
    } finally {
      setViewOrderLoading(false);
    }
  };

  const closeWarehouseOrderViewModal = () => {
    setShowViewOrderModal(false);
    setViewOrderData(null);
    setViewOrderLoading(false);
  };

  const getStatusBadgeStyle = (status) => {
    const base = { padding: "4px 8px", borderRadius: "12px", fontSize: "11px", fontWeight: 700, textTransform: "uppercase" };
    const map = {
      draft: { ...base, background: "#f3f4f6", color: "#374151" },
      pending_tier1: { ...base, background: "#FEF3C7", color: "#D97706" },
      pending_tier1a: { ...base, background: "#FEF3C7", color: "#92400E" },
      approved: { ...base, background: "#D1FAE5", color: "#065F46" },
      processing: { ...base, background: "#FFF7ED", color: "#C2410C" },
      packed: { ...base, background: "#FFEDD5", color: "#9A3412" },
      shipped: { ...base, background: "#DBEAFE", color: "#1E40AF" },
      delivered: { ...base, background: "#E0E7FF", color: "#4338CA" },
      received: { ...base, background: "#DCFCE7", color: "#166534" },
      completed: { ...base, background: "#DCFCE7", color: "#166534" },
      rejected: { ...base, background: "#FEE2E2", color: "#DC2626" },
    };
    return map[status] || { ...base, background: "#f3f4f6", color: "#374151" };
  };

  const resetCreateOrderForm = () => {
    const defaultWh = warehouses[0]?.id || "";
    setCreateOrderFormData({
      fulfilling_location_id: defaultWh,
      priority: "normal",
      requested_delivery_date: "",
      notes: "",
      items: []
    });
    setCreateOrderSkuSearchTerm("");
    setCreateOrderSkuDropdownOpen(false);
    setNoDeliveryCharges(false);
    setSelectedPriorityPricing(null);
    setPriorityPricingOptions([]);
    if (defaultWh) fetchPriorityPricing(defaultWh);
  };

  const createOrderSkuSearchResults = useMemo(() => {
    const t = (createOrderSkuSearchTerm || "").toLowerCase().trim();
    if (!t) return [];
    return skus
      .filter((sku) => `${sku.code || ""} ${sku.name || ""}`.toLowerCase().includes(t))
      .slice(0, 20);
  }, [skus, createOrderSkuSearchTerm]);

  const createOrderNeedsManagerApprovalNotice = useMemo(() => {
    const items = createOrderFormData.items.filter((it) => it.sku_id);
    return items.some((it) => {
      const sku = skus.find((s) => String(s.id) === String(it.sku_id));
      const min = sku?.min_quantity_ordered;
      if (min == null || min === "") return false;
      return Number(it.requested_qty) > Number(min);
    });
  }, [createOrderFormData.items, skus]);

  const addCreateOrderItemFromSku = (sku) => {
    if (!sku?.id) return;
    if (createOrderFormData.items.some((it) => String(it.sku_id) === String(sku.id))) {
      showError("Validation", "This SKU is already on the order");
      return;
    }
    const perUnit = getPerUnitPayload(sku);
    setCreateOrderFormData((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          sku_id: sku.id,
          requested_qty: 1,
          unit_cost: sku.cost != null && sku.cost !== "" ? String(sku.cost) : "0",
          tax_rate: sku.tax_rate != null && sku.tax_rate !== "" ? String(parseFloat(sku.tax_rate) || 0) : "0",
          ...(perUnit || {}),
        },
      ],
    }));
    setCreateOrderSkuSearchTerm("");
    setCreateOrderSkuDropdownOpen(false);
  };

  const removeCreateOrderItem = (index) => {
    setCreateOrderFormData((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  };

  const updateCreateOrderItem = (index, field, value) => {
    setCreateOrderFormData((prev) => {
      const newItems = [...prev.items];
      newItems[index] = { ...newItems[index], [field]: value };
      return { ...prev, items: newItems };
    });
  };

  const handleCreateOrderSubmit = async (e) => {
    e.preventDefault();
    const validItems = createOrderFormData.items.filter(it => it.sku_id);
    if (!createOrderFormData.fulfilling_location_id) {
      showError("Validation", "Please select a warehouse");
      return;
    }
    if (validItems.length === 0) {
      showError("Validation", "Please add at least one item");
      return;
    }
    const subtotalCost = validItems.reduce((sum, it) => sum + (parseDecimalQty(it.requested_qty, 0) * (parseFloat(it.unit_cost) || 0)), 0);
    const taxTotal = validItems.reduce((sum, it) => {
      const cost = parseDecimalQty(it.requested_qty, 0) * (parseFloat(it.unit_cost) || 0);
      return sum + (cost * (parseFloat(it.tax_rate) || 0) / 100);
    }, 0);
    const total_amount = subtotalCost + taxTotal;
    const priorityCharge = selectedPriorityPricing ? Number(selectedPriorityPricing.extra_charge) || 0 : 0;
    let computedPriorityCharge = 0;
    if (selectedPriorityPricing && priorityCharge > 0) {
      computedPriorityCharge = selectedPriorityPricing.charge_type === 'percent'
        ? (subtotalCost * priorityCharge / 100)
        : priorityCharge;
    }
    const totalWithPriority = total_amount + computedPriorityCharge;

    setCreatingOrder(true);
    try {
      const token = localStorage.getItem("accessToken");
      await axios.post(
        `${API_URL}/tier3/internal-orders`,
        {
          fulfilling_location_id: createOrderFormData.fulfilling_location_id,
          priority: createOrderFormData.priority,
          requested_delivery_date: createOrderFormData.requested_delivery_date || null,
          notes: createOrderFormData.notes || "",
          no_delivery_charges: noDeliveryCharges && !userLocationIsFranchise,
          total_amount: totalWithPriority,
          priority_pricing_id: selectedPriorityPricing?.id || null,
          priority_charge: computedPriorityCharge,
          items: validItems.map(it => {
            const skuRow = skus.find(s => String(s.id) === String(it.sku_id));
            const perUnit = getPerUnitPayload(skuRow, it);
            return {
              sku_id: it.sku_id,
              requested_qty: parseDecimalQty(it.requested_qty, 0),
              unit_cost: parseFloat(it.unit_cost) || 0,
              tax_rate: parseFloat(it.tax_rate) || 0,
              ...(perUnit || {}),
            };
          })
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      showSuccess("Success", "Stock request submitted for approval");
      setShowCreateOrderModal(false);
      resetCreateOrderForm();
      fetchPurchaseOrders();
    } catch (err) {
      showError("Error", err.response?.data?.message || "Failed to create stock request");
    } finally {
      setCreatingOrder(false);
    }
  };

  const resetTransferForm = () => {
    setTransferFormData({
      from_location_id: userLocationId || "",
      to_location_id: "",
      items: [],
      notes: ""
    });
    setTransferSkuSearchTerm("");
    setTransferSkuDropdownOpen(false);
  };

  const addTransferItemFromSku = (sku) => {
    if (!sku?.id) return;
    if (transferFormData.items.some((it) => String(it.sku_id) === String(sku.id))) {
      showError("Validation Error", "This SKU is already on the transfer");
      return;
    }
    setTransferFormData((prev) => ({
      ...prev,
      items: [...prev.items, { sku_id: sku.id, qty: 1 }],
    }));
    setTransferSkuSearchTerm("");
    setTransferSkuDropdownOpen(false);
  };

  const removeTransferItem = (index) => {
    setTransferFormData((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  };

  const updateTransferItem = (index, field, value) => {
    setTransferFormData((prev) => {
      const updatedItems = [...prev.items];
      updatedItems[index] = { ...updatedItems[index], [field]: value };
      return { ...prev, items: updatedItems };
    });
  };

  const handleRequestTransfer = async (e) => {
    e.preventDefault();
    const fromId = userLocationId || transferFormData.from_location_id;
    const toId = transferFormData.to_location_id;
    if (!fromId) {
      showError("Validation Error", "Your store location is not set");
      return;
    }
    if (!toId) {
      showError("Validation Error", "Please select a destination location");
      return;
    }
    if (String(fromId) === String(toId)) {
      showError("Validation Error", "Source and destination locations must be different");
      return;
    }
    if (transferFormData.items.length === 0) {
      showError("Validation Error", "Please add at least one item to the transfer");
      return;
    }
    const invalidItems = transferFormData.items.filter(item => !item.sku_id || item.qty <= 0);
    if (invalidItems.length > 0) {
      showError("Validation Error", "Please select SKUs and enter quantities for all items");
      return;
    }

    try {
      const token = localStorage.getItem('accessToken');
      const transferPromises = transferFormData.items.map(item =>
        axios.post(
        `${API_URL}/tier3/stock-transfers`,
          {
            from_location_id: fromId,
            to_location_id: toId,
            sku_id: item.sku_id,
            qty: item.qty,
            notes: transferFormData.notes || ""
          },
        { headers: { Authorization: `Bearer ${token}` } }
        )
      );
      await Promise.all(transferPromises);
      showSuccess("Success", `Successfully requested ${transferFormData.items.length} stock transfer(s)!`);
      setShowTransferModal(false);
      resetTransferForm();
      fetchStockTransfers();
    } catch (err) {
      console.error('Error requesting transfer:', err);
      showError("Error", err.response?.data?.message || 'Failed to request stock transfer');
    }
  };

  const handleAcceptTransfer = (transferId) => {
    requestConfirmation(
      "Accept Transfer",
      "Accept and receive this stock transfer?",
      async () => {
        try {
          const token = localStorage.getItem('accessToken');
          await axios.post(
            `${API_URL}/tier3/stock-transfers/${transferId}/accept`,
            {},
            { headers: { Authorization: `Bearer ${token}` } }
          );
          showSuccess("Success", 'Transfer received and stock updated!');
          fetchStockTransfers();
          fetchStock();
        } catch (err) {
          console.error('Error accepting transfer:', err);
          showError("Error", err.response?.data?.message || 'Failed to accept transfer');
        }
      }
    );
  };

  // View Details Modal functions
  const openViewModal = (transfer) => {
    setViewModalData(transfer);
    setShowViewModal(true);
  };

  const closeViewModal = () => {
    setShowViewModal(false);
    setViewModalData(null);
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  };

  // Filter functions
  const filteredSKUs = useMemo(() => skus.filter(sku => {
    if (skuSearchTerm.trim()) {
      const searchLower = skuSearchTerm.toLowerCase();
      const matchesSearch = (
        (sku.code && sku.code.toLowerCase().includes(searchLower)) ||
        (sku.name && sku.name.toLowerCase().includes(searchLower)) ||
        (sku.category && sku.category.toLowerCase().includes(searchLower)) ||
        (sku.brand && sku.brand.toLowerCase().includes(searchLower)) ||
        (sku.description && sku.description.toLowerCase().includes(searchLower))
      );
      if (!matchesSearch) return false;
    }
    if (skuCategoryFilter && sku.category !== skuCategoryFilter) return false;
    if (skuBrandFilter && sku.brand !== skuBrandFilter) return false;
    return true;
  }), [skus, skuSearchTerm, skuCategoryFilter, skuBrandFilter]);

  const filteredStock = useMemo(() => stock.filter(item => {
    const available = (item.on_hand || 0) - (item.reserved || 0);
    const reorderPoint = item.skus?.reorder_point || 0;
    const isLow = available <= reorderPoint;

    if (stockSearchTerm.trim()) {
      const searchLower = stockSearchTerm.toLowerCase();
      const matchesSearch = (
        (item.skus?.code && item.skus.code.toLowerCase().includes(searchLower)) ||
        (item.skus?.name && item.skus.name.toLowerCase().includes(searchLower)) ||
        (item.skus?.category && item.skus.category.toLowerCase().includes(searchLower))
      );
      if (!matchesSearch) return false;
    }

    if (stockFilter === "low-stock") return isLow;
    if (stockFilter === "available") return !isLow;
    return true;
  }), [stock, stockSearchTerm, stockFilter]);

  const filteredPOs = useMemo(() => purchaseOrders.filter(po => {
    if (poStatusFilter && po.status !== poStatusFilter) return false;
    if (poWarehouseFilter && po.fulfilling_location_id !== poWarehouseFilter) return false;
    return true;
  }), [purchaseOrders, poStatusFilter, poWarehouseFilter]);

  const filteredTransfers = useMemo(() => stockTransfers.filter(transfer => {
    if (transferStatusFilter && transfer.status !== transferStatusFilter) return false;
    if (transferFromLocationFilter) {
      const fromLocationId = transfer.from_location_id || transfer.from_location?.id;
      if (fromLocationId !== transferFromLocationFilter) return false;
    }
    if (transferToLocationFilter) {
      const toLocationId = transfer.to_location_id || transfer.to_location?.id;
      if (toLocationId !== transferToLocationFilter) return false;
    }
    return true;
  }), [stockTransfers, transferStatusFilter, transferFromLocationFilter, transferToLocationFilter]);

  const { slice: pagedSKUs, total: skuTotal, safePage: skuSafePage } = usePagedSlice(filteredSKUs, skuPage, STAFF_TABLE_PAGE_SIZE);
  const { slice: pagedStock, total: stockTotal, safePage: stockSafePage } = usePagedSlice(filteredStock, stockPage, STAFF_TABLE_PAGE_SIZE);
  const { slice: pagedPOs, total: poTotal, safePage: poSafePage } = usePagedSlice(filteredPOs, poPage, STAFF_TABLE_PAGE_SIZE);
  const { slice: pagedTransfers, total: transferTotal, safePage: transferSafePage } = usePagedSlice(filteredTransfers, transferPage, STAFF_TABLE_PAGE_SIZE);

  useEffect(() => { setSkuPage(1); }, [skuSearchTerm, skuCategoryFilter, skuBrandFilter]);
  useEffect(() => { setStockPage(1); }, [stockSearchTerm, stockFilter]);
  useEffect(() => { setPOPage(1); }, [poStatusFilter, poWarehouseFilter]);
  useEffect(() => { setTransferPage(1); }, [transferStatusFilter, transferFromLocationFilter, transferToLocationFilter]);
  useEffect(() => { if (skuPage !== skuSafePage) setSkuPage(skuSafePage); }, [skuPage, skuSafePage]);
  useEffect(() => { if (stockPage !== stockSafePage) setStockPage(stockSafePage); }, [stockPage, stockSafePage]);
  useEffect(() => { if (poPage !== poSafePage) setPOPage(poSafePage); }, [poPage, poSafePage]);
  useEffect(() => { if (transferPage !== transferSafePage) setTransferPage(transferSafePage); }, [transferPage, transferSafePage]);

  const getStockStatus = (onHand, reorderPoint) => {
    if (onHand <= 0) return { label: "Out of Stock", color: theme.error, bg: "#FEE2E2" };
    if (onHand <= reorderPoint) return { label: "Low Stock", color: theme.warning, bg: "#FEF3C7" };
    return { label: "In Stock", color: theme.success, bg: "#D1FAE5" };
  };

  const getTransferStatusStyle = (status) => {
    const baseStyle = {
      padding: "4px 8px",
      borderRadius: "12px",
      fontSize: "11px",
      fontWeight: 700,
      textTransform: "uppercase"
    };
    switch (status) {
      case 'requested':
        return { ...baseStyle, background: "#fef3c7", color: "#d97706" };
      case 'approved':
        return { ...baseStyle, background: "#dbeafe", color: "#1e40af" };
      case 'shipped':
        return { ...baseStyle, background: "#e0e7ff", color: "#4338ca" };
      case 'received':
        return { ...baseStyle, background: "#dcfce7", color: "#166534" };
      default:
        return { ...baseStyle, background: "#f3f4f6", color: "#374151" };
    }
  };

  // ========== Render Functions ==========
  const renderSKUsTab = () => {
    const uniqueCategories = Array.from(new Set(skus.map(sku => sku.category).filter(Boolean))).sort();
    const uniqueBrands = Array.from(new Set(skus.map(sku => sku.brand).filter(Boolean))).sort();

    return (
    <div style={styles.section}>
      <div style={styles.sectionHeader}>
        <h2 style={styles.sectionTitle}>SKU Catalog (View Only)</h2>
        <div style={styles.headerActions}>
          <div style={{ position: "relative" }}>
            <FiSearch style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: theme.textSecondary }} />
            <input
              type="text"
              placeholder="Search SKUs..."
              value={skuSearchTerm}
              onChange={(e) => setSkuSearchTerm(e.target.value)}
              style={styles.searchInput}
            />
            {skuSearchTerm && (
              <button onClick={() => setSkuSearchTerm("")} style={styles.clearSearch}>
                <FiX size={14} />
              </button>
            )}
          </div>
          <select
            value={skuCategoryFilter}
            onChange={(e) => setSkuCategoryFilter(e.target.value)}
            style={{ ...styles.select, minWidth: '150px', width: 'auto' }}
          >
            <option value="">All Categories</option>
            {uniqueCategories.map(cat => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
          <select
            value={skuBrandFilter}
            onChange={(e) => setSkuBrandFilter(e.target.value)}
            style={{ ...styles.select, minWidth: '150px', width: 'auto' }}
          >
            <option value="">All Brands</option>
            {uniqueBrands.map(brand => (
              <option key={brand} value={brand}>{brand}</option>
            ))}
          </select>
          <button onClick={fetchSKUs} style={styles.refreshButton}>
            <FiRefreshCw size={12} /> Refresh
          </button>
        </div>
      </div>

      <div className={`crm-inventory-table-wrap crm-inventory-mobile ${TIER1_TABLE_SCROLL}`} style={styles.tableContainer}>
        <table style={styles.table}>
          <thead>
            <tr style={styles.tableHeader}>
              <th style={{ ...styles.th, width: 52 }}>Image</th>
              <th style={styles.th}>SKU Code</th>
              <th style={styles.th}>Name</th>
              <th style={styles.th}>Category</th>
              <th style={styles.th}>Brand</th>
              <th style={styles.th}>Tax Rate</th>
              <th style={styles.th}>Reorder Point</th>
              <th style={styles.th}>Min Qty Order</th>
              <th style={styles.th}>Priority</th>
              <th style={styles.th}>UoP</th>
              <th style={styles.th}>Consumption</th>
              <th style={styles.th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredSKUs.length === 0 ? (
              <tr>
                <td colSpan="12" style={{ ...styles.noData, ...(loading ? { padding: 0 } : {}) }}>
                  {loading ? (
                    <CrmSkeleton name="tier3-inventory-skus" loading layout="tier3-inventory-skus">
                      <div style={{ minHeight: 200, width: "100%" }} />
                    </CrmSkeleton>
                  ) : (
                    <>
                  <FiPackage size={32} />
                      <span>No SKUs found</span>
                    </>
                  )}
                </td>
              </tr>
            ) : (
              pagedSKUs.map(sku => (
                <tr key={sku.id} style={styles.tr}>
                  <td style={styles.td} data-label="Image">
                    <SkuImageThumbnail skuId={sku.id} imageFileName={sku.image_file_name} size={32} alt={sku.name || sku.code} />
                  </td>
                  <td style={styles.td} data-label="SKU Code"><code className="inventory-sku-code">{sku.code}</code></td>
                  <td style={styles.td} data-label="Name">{sku.name}</td>
                  <td style={styles.td} data-label="Category">
                    <span style={styles.categoryBadge}>{sku.category || 'N/A'}</span>
                  </td>
                  <td style={styles.td} data-label="Brand">{sku.brand || '-'}</td>
                  <td style={styles.td} data-label="Tax Rate">
                    {sku.tax_rate > 0 ? (
                      <span style={{ background: '#FFF3E6', color: '#FF7A00', padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>
                        {sku.tax_rate}%
                      </span>
                    ) : (
                      <span style={{ color: '#9CA3AF', fontSize: '12px' }}>—</span>
                    )}
                  </td>
                  <td style={styles.td} data-label="Reorder Point">{sku.reorder_point || 0}</td>
                  <td style={styles.td} data-label="Min Qty Order">{sku.min_quantity_ordered != null ? sku.min_quantity_ordered : '—'}</td>
                  <td style={styles.td} data-label="Priority">
                    {sku.is_priority_item ? (
                      <span style={{ padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 600, background: '#FEE2E2', color: '#991B1B' }}>Priority</span>
                    ) : (
                      <span style={{ color: '#9CA3AF', fontSize: '12px' }}>—</span>
                    )}
                  </td>
                  <td style={styles.td} data-label="Unit of Procurement">{formatUnitLabel(sku.unit_of_procurement || 'pieces')}</td>
                  <td style={styles.td} data-label="Consumption">
                    <span style={{
                      padding: '2px 8px',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontWeight: 600,
                      background: (sku.consumption || 'absolute') === 'absolute' ? '#DCFCE7' : '#FEF3C7',
                      color: (sku.consumption || 'absolute') === 'absolute' ? '#166534' : '#92400E'
                    }}>
                      {(sku.consumption || 'absolute') === 'absolute' ? 'Absolute' : 'Partial'}
                    </span>
                  </td>
                  <td style={styles.td} data-label="Actions">
                    <button
                      type="button"
                      onClick={() => { setViewingSKU(sku); setShowSkuViewModal(true); }}
                      style={styles.smallViewButton}
                      title="View SKU details"
                    >
                      <FiEye size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                      View
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        {!loading && skuTotal > 0 && (
          <TablePagination
            page={skuPage}
            pageSize={STAFF_TABLE_PAGE_SIZE}
            total={skuTotal}
            onPageChange={setSkuPage}
            itemLabel="SKUs"
          />
        )}
      </div>
    </div>
    );
  };

  const renderStockTab = () => (
    <div style={styles.section}>
      <div style={styles.sectionHeader}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flex: 1 }}>
          <h2 style={styles.sectionTitle}>Stock Levels - {userLocation}</h2>
          <div style={{ display: 'flex', gap: '4px', border: '1px solid #E5E5E5', borderRadius: '6px', padding: '2px' }}>
            <button
              onClick={() => setStockFilter("all")}
              style={{
                padding: "6px 12px",
                background: stockFilter === "all" ? "#FF7A00" : "transparent",
                color: stockFilter === "all" ? "#FFFFFF" : "#4B4B4B",
                border: "none",
                borderRadius: "4px",
                fontWeight: stockFilter === "all" ? 600 : 500,
                cursor: "pointer",
                fontSize: "12px",
                transition: "all 0.2s ease"
              }}
            >
              All
            </button>
            <button
              onClick={() => setStockFilter("available")}
              style={{
                padding: "6px 12px",
                background: stockFilter === "available" ? "#FF7A00" : "transparent",
                color: stockFilter === "available" ? "#FFFFFF" : "#4B4B4B",
                border: "none",
                borderRadius: "4px",
                fontWeight: stockFilter === "available" ? 600 : 500,
                cursor: "pointer",
                fontSize: "12px",
                transition: "all 0.2s ease"
              }}
            >
              Available
            </button>
            <button
              onClick={() => setStockFilter("low-stock")}
              style={{
                padding: "6px 12px",
                background: stockFilter === "low-stock" ? "#FF7A00" : "transparent",
                color: stockFilter === "low-stock" ? "#FFFFFF" : "#4B4B4B",
                border: "none",
                borderRadius: "4px",
                fontWeight: stockFilter === "low-stock" ? 600 : 500,
                cursor: "pointer",
                fontSize: "12px",
                transition: "all 0.2s ease"
              }}
            >
              Low Stock
            </button>
          </div>
        </div>
        <div style={styles.headerActions}>
          <div style={{ position: "relative" }}>
            <FiSearch style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: theme.textSecondary }} />
            <input
              type="text"
              placeholder="Search stock..."
              value={stockSearchTerm}
              onChange={(e) => setStockSearchTerm(e.target.value)}
              style={styles.searchInput}
            />
            {stockSearchTerm && (
              <button onClick={() => setStockSearchTerm("")} style={styles.clearSearch}>
                <FiX size={14} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={openStockUpdateForm}
            disabled={stockUpdatePreparing || !userLocationId}
            style={{
              ...styles.secondaryButton,
              opacity: stockUpdatePreparing || !userLocationId ? 0.65 : 1,
            }}
          >
            <FiRefreshCw
              size={12}
              style={{ animation: stockUpdatePreparing ? "spin 1s linear infinite" : "none" }}
            />
            {stockUpdatePreparing ? "Loading..." : "Stock Update"}
          </button>
          <button onClick={() => { fetchStock(); fetchLowStockAlerts(); }} style={styles.refreshButton}>
            <FiRefreshCw size={12} /> Refresh
          </button>
        </div>
      </div>

      {lowStockAlerts.length > 0 && (
        <div style={styles.alert}>
          <FiAlertCircle />
          <span>{lowStockAlerts.length} items are below reorder point</span>
        </div>
      )}

      <div className={`crm-inventory-table-wrap crm-inventory-mobile ${TIER1_TABLE_SCROLL}`} style={styles.tableContainer}>
        <table style={styles.table}>
          <thead>
            <tr style={styles.tableHeader}>
              <th style={styles.th}>SKU Code</th>
              <th style={styles.th}>Name</th>
              <th style={styles.th}>Category</th>
              <th style={styles.th}>On Hand</th>
              <th style={styles.th}>Reserved</th>
              <th style={styles.th}>Available</th>
              <th style={styles.th}>Reorder Point</th>
              <th style={styles.th}>Status</th>
              <th style={styles.th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredStock.length === 0 ? (
              <tr>
                <td colSpan="9" style={{ ...styles.noData, ...(loading ? { padding: 0 } : {}) }}>
                  {loading ? (
                    <CrmSkeleton name="tier3-inventory-stock" loading layout="tier3-inventory-stock">
                      <div style={{ minHeight: 200, width: "100%" }} />
                    </CrmSkeleton>
                  ) : (
                    <>
                  <FiPackage size={32} />
                      <span>No stock data found for your location</span>
                    </>
                  )}
                </td>
              </tr>
            ) : (
              pagedStock.map(item => {
                const available = (item.on_hand || 0) - (item.reserved || 0);
                const reorderPoint = item.skus?.reorder_point || 0;
                const status = getStockStatus(available, reorderPoint);

                return (
                  <tr key={item.id} style={{ ...styles.tr, ...(available <= reorderPoint ? styles.rowWarning : {}) }}>
                    <td style={styles.td} data-label="SKU Code"><code className="inventory-sku-code">{item.skus?.code}</code></td>
                    <td style={styles.td} data-label="Name">{item.skus?.name}</td>
                    <td style={styles.td} data-label="Category">
                      <span style={styles.categoryBadge}>{item.skus?.category || 'N/A'}</span>
                    </td>
                    <td style={styles.td} data-label="On Hand">{item.on_hand || 0}</td>
                    <td style={styles.td} data-label="Reserved">{item.reserved || 0}</td>
                    <td style={{ ...styles.td, fontWeight: 700, color: available > 0 ? theme.success : theme.error }} data-label="Available">{available}</td>
                    <td style={styles.td} data-label="Reorder Point">{reorderPoint}</td>
                    <td style={styles.td} data-label="Status">
                      <span style={{
                        padding: "4px 8px",
                        background: status.bg,
                        color: status.color,
                        borderRadius: "12px",
                        fontSize: "11px",
                        fontWeight: 700
                      }}>
                        {status.label}
                      </span>
                    </td>
                    <td style={styles.td} data-label="Actions">
                      <button
                        type="button"
                        onClick={() => handleStockHistoryClick(item)}
                        style={styles.deleteButton}
                        title="View History"
                      >
                        <FiRotateCcw size={14} />
                      </button>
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
    </div>
  );

  const renderWarehouseOrdersTab = () => {
    const uniqueStatuses = Array.from(new Set(purchaseOrders.map(po => po.status).filter(Boolean))).sort();

    return (
      <div style={styles.section}>
        <div style={styles.sectionHeader}>
          <h2 style={styles.sectionTitle}>Warehouse Orders</h2>
          <div style={styles.headerActions}>
            <select
              value={poStatusFilter}
              onChange={(e) => setPOStatusFilter(e.target.value)}
              style={{ ...styles.select, minWidth: '150px', width: 'auto' }}
            >
              <option value="">All Statuses</option>
              {uniqueStatuses.map(s => (
                <option key={s} value={s}>{formatStatusLabel(s)}</option>
              ))}
            </select>
            <select
              value={poWarehouseFilter}
              onChange={(e) => setPOWarehouseFilter(e.target.value)}
              style={{ ...styles.select, minWidth: '150px', width: 'auto' }}
            >
              <option value="">All Warehouses</option>
              {warehouses.map(wh => (
                <option key={wh.id} value={wh.id}>{wh.name}</option>
              ))}
            </select>
            <button onClick={() => { setShowCreateOrderModal(true); resetCreateOrderForm(); }} style={styles.addButton}>
              <FiShoppingCart size={12} style={{ marginRight: "4px" }} />
              Order from Warehouse
            </button>
            <button onClick={fetchPurchaseOrders} style={styles.refreshButton}>
              <FiRefreshCw size={12} /> Refresh
            </button>
          </div>
        </div>
        <div className={TIER1_TABLE_SCROLL} style={styles.tableContainer}>
          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeader}>
                <th style={styles.th}>Order #</th>
                <th style={styles.th}>Warehouse</th>
                <th style={styles.th}>Items</th>
                <th style={styles.th}>Priority</th>
                <th style={styles.th}>Date</th>
                <th style={styles.th}>Status</th>
                <th style={styles.th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredPOs.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ ...styles.noData, ...(loading ? { padding: 0 } : {}) }}>
                    {loading ? (
                      <CrmSkeleton name="tier3-inventory-warehouse-orders" loading layout="tier3-inventory-warehouse-orders">
                        <div style={{ minHeight: 200, width: "100%" }} />
                      </CrmSkeleton>
                    ) : (
                      <>
                    <FiShoppingCart size={32} />
                        <span>No warehouse orders found</span>
                      </>
                    )}
                  </td>
                </tr>
              ) : (
                pagedPOs.map(po => (
                  <tr key={po.id} style={styles.tr}>
                    <td style={styles.td}><strong>{po.order_number || po.id?.substring?.(0, 8) || po.id}</strong></td>
                    <td style={styles.td}>{po.fulfilling_location?.name || '—'}</td>
                    <td style={styles.td}>{po.internal_order_items?.length || 0} items</td>
                    <td style={styles.td}>
                      <span style={{
                        padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 600,
                        background: po.priority === 'urgent' ? '#FEE2E2' : po.priority === 'high' ? '#FEF3C7' : po.priority === 'normal' ? '#EFF6FF' : '#F3F4F6',
                        color: po.priority === 'urgent' ? '#DC2626' : po.priority === 'high' ? '#D97706' : po.priority === 'normal' ? '#FF7A00' : '#6B7280'
                      }}>
                        {po.priority || 'normal'}
                      </span>
                    </td>
                    <td style={styles.td}>{po.created_at ? new Date(po.created_at).toLocaleDateString() : '—'}</td>
                    <td style={styles.td}>
                      <span style={getStatusBadgeStyle(po.status)}>{formatStatusLabel(po.status)}</span>
                    </td>
                    <td style={styles.td}>
                      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                        <button onClick={() => openWarehouseOrderViewModal(po)} style={styles.smallViewButton}>View</button>
                        {['shipped', 'delivered'].includes(po.status) && (
                          <button onClick={() => handleReceiveInternalOrder(po.id)} style={styles.smallSuccessButton}>
                            <FiCheckCircle size={12} /> Receive
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          {!loading && poTotal > 0 && (
            <TablePagination
              page={poPage}
              pageSize={STAFF_TABLE_PAGE_SIZE}
              total={poTotal}
              onPageChange={setPOPage}
              itemLabel="warehouse orders"
            />
          )}
        </div>
      </div>
    );
  };

  const renderTransfersTab = () => {
    const uniqueStatuses = Array.from(new Set(stockTransfers.map(tr => tr.status).filter(Boolean))).sort();

    return (
    <div style={styles.section}>
      <div style={styles.sectionHeader}>
        <h2 style={styles.sectionTitle}>Stock Transfers</h2>
        <div style={styles.headerActions}>
          <select
            value={transferStatusFilter}
            onChange={(e) => setTransferStatusFilter(e.target.value)}
            style={{ ...styles.select, minWidth: '150px', width: 'auto' }}
          >
            <option value="">All Statuses</option>
            {uniqueStatuses.map(status => (
              <option key={status} value={status}>{status.charAt(0).toUpperCase() + status.slice(1)}</option>
            ))}
          </select>
          <select
            value={transferFromLocationFilter}
            onChange={(e) => setTransferFromLocationFilter(e.target.value)}
            style={{ ...styles.select, minWidth: '150px', width: 'auto' }}
          >
            <option value="">All From Locations</option>
            {locations.map(loc => (
              <option key={loc.id} value={loc.id}>{loc.name}</option>
            ))}
          </select>
          <select
            value={transferToLocationFilter}
            onChange={(e) => setTransferToLocationFilter(e.target.value)}
            style={{ ...styles.select, minWidth: '150px', width: 'auto' }}
          >
            <option value="">All To Locations</option>
            {locations.map(loc => (
              <option key={loc.id} value={loc.id}>{loc.name}</option>
            ))}
          </select>
          <button
            onClick={() => {
              setTransferFormData((prev) => ({
                ...prev,
                from_location_id: userLocationId || prev.from_location_id || "",
                to_location_id: prev.to_location_id && String(prev.to_location_id) !== String(userLocationId)
                  ? prev.to_location_id
                  : "",
              }));
              setShowTransferModal(true);
            }}
            style={styles.addButton}
          >
            <FiTruck size={12} style={{ marginRight: "4px" }} />
            Create Transfer
          </button>
          <button onClick={fetchStockTransfers} style={styles.refreshButton}>
            <FiRefreshCw size={12} /> Refresh
          </button>
        </div>
      </div>

      <div className={TIER1_TABLE_SCROLL} style={styles.tableContainer}>
        <table style={styles.table}>
          <thead>
            <tr style={styles.tableHeader}>
              <th style={styles.th}>Transfer ID</th>
              <th style={styles.th}>SKU</th>
              <th style={styles.th}>From</th>
              <th style={styles.th}>To</th>
              <th style={styles.th}>Quantity</th>
              <th style={styles.th}>Status</th>
              <th style={styles.th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredTransfers.length === 0 ? (
              <tr>
                <td colSpan="7" style={{ ...styles.noData, ...(loading ? { padding: 0 } : {}) }}>
                  {loading ? (
                    <CrmSkeleton name="tier3-inventory-transfers" loading layout="tier3-inventory-transfers">
                      <div style={{ minHeight: 200, width: "100%" }} />
                    </CrmSkeleton>
                  ) : (
                    <>
                  <FiTruck size={32} />
                      <span>No stock transfers found</span>
                    </>
                  )}
                </td>
              </tr>
            ) : (
              pagedTransfers.map(transfer => (
                <tr key={transfer.id} style={styles.tr}>
                  <td style={styles.td}><strong>{transfer.id?.substring(0, 8)}</strong></td>
                  <td style={styles.td}>
                    <span style={{ color: theme.primary, fontWeight: 600 }}>{transfer.skus?.code}</span>
                    <br />
                    <span style={{ fontSize: "11px", color: theme.textSecondary }}>{transfer.skus?.name}</span>
                  </td>
                  <td style={styles.td}>{transfer.from_location?.name || 'N/A'}</td>
                  <td style={styles.td}>{transfer.to_location?.name || 'N/A'}</td>
                  <td style={styles.td}><strong>{transfer.qty}</strong></td>
                  <td style={styles.td}>
                    <span style={getTransferStatusStyle(transfer.status)}>{transfer.status}</span>
                  </td>
                  <td style={styles.td}>
                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                      <button
                        onClick={() => openViewModal(transfer)}
                        style={styles.smallViewButton}
                        title="View Details"
                      >
                        View
                      </button>
                      {transfer.status === 'shipped' && transfer.to_location_id === userLocationId && (
                        <button
                          onClick={() => handleAcceptTransfer(transfer.id)}
                          style={styles.smallSuccessButton}
                        >
                          <FiCheckCircle size={12} /> Accept
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        {!loading && transferTotal > 0 && (
          <TablePagination
            page={transferPage}
            pageSize={STAFF_TABLE_PAGE_SIZE}
            total={transferTotal}
            onPageChange={setTransferPage}
            itemLabel="stock transfers"
          />
        )}
      </div>
    </div>
    );
  };

  if (loading && !skus.length && !stock.length) {
    return (
      <CrmSkeleton name="tier3-inventory-page" loading layout="tier3-inventory-page">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  return (
    <div className={TIER1_PAGE_INNER} style={styles.container}>
      {/* Header Section */}
      <div style={styles.headerContainer}>
        <div className={TIER1_PAGE_HEADER} style={styles.headerContent}>
          <div style={styles.headerText}>
            <h1 style={styles.title}>Store Inventory</h1>
            <p style={styles.subtitle}>View SKUs, stock levels, and manage transfers</p>
          </div>
          <div style={styles.headerStats}>
            <div style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "6px 12px",
              background: "#FFF5EB",
              color: theme.primary,
              borderRadius: "16px",
              fontSize: "12px",
              fontWeight: 600,
              border: `1px solid ${theme.primary}`,
            }}>
              <FiMapPin size={14} />
              <span>{userLocation}</span>
            </div>
            <div style={styles.statsCard}>
              <div style={styles.statsIcon}>
                <FiPackage size={12} />
              </div>
              <div style={styles.statsContent}>
                <span style={styles.statsNumber}>{skus.length}</span>
                <span style={styles.statsLabel}>Total SKUs</span>
              </div>
            </div>
            {lowStockAlerts.length > 0 && (
              <div style={{ ...styles.statsCard, background: "#FEF3C7", border: `1px solid ${theme.warning}` }}>
                <div style={{ ...styles.statsIcon, background: "#FEF3C7" }}>
                  <FiAlertCircle size={12} color={theme.warning} />
                </div>
                <div style={styles.statsContent}>
                  <span style={{ ...styles.statsNumber, color: theme.warning }}>{lowStockAlerts.length}</span>
                  <span style={styles.statsLabel}>Low Stock</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tabs Section */}
      <div style={styles.tabs} className="tier1-tabs-scroll">
        <button
          style={{
            ...styles.tab,
            ...(activeTab === 'skus' ? styles.activeTab : {})
          }}
          onClick={() => setActiveTab('skus')}
        >
          <FiPackage size={14} />
          SKUs
        </button>
        <button
          style={{
            ...styles.tab,
            ...(activeTab === 'stock' ? styles.activeTab : {})
          }}
          onClick={() => setActiveTab('stock')}
        >
          <FiAlertCircle size={14} />
          Stock Levels
        </button>
        <button
          style={{
            ...styles.tab,
            ...(activeTab === 'warehouse-orders' ? styles.activeTab : {})
          }}
          onClick={() => setActiveTab('warehouse-orders')}
        >
          <FiShoppingCart size={14} />
          Warehouse Orders
        </button>
        <button
          style={{
            ...styles.tab,
            ...(activeTab === 'transfers' ? styles.activeTab : {})
          }}
          onClick={() => setActiveTab('transfers')}
        >
          <FiTruck size={14} />
          Stock Transfers
        </button>
      </div>

      {/* Content Section */}
      <div style={styles.content}>
        {activeTab === 'skus' && renderSKUsTab()}
        {activeTab === 'stock' && renderStockTab()}
        {activeTab === 'warehouse-orders' && renderWarehouseOrdersTab()}
        {activeTab === 'transfers' && renderTransfersTab()}
      </div>

      {/* Create Stock Transfer Modal (aligned with Tier 1) */}
      {showTransferModal && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modal, maxWidth: "800px", width: "90%", display: "flex", flexDirection: "column" }}>
            <div className="crm-modal-header">
          <div className="crm-modal-header-center">
            <h2>Create Stock Transfer</h2>
          </div>
<button
              type="button"
              className="crm-modal-close"
              onClick={() => { setShowTransferModal(false); resetTransferForm(); }}
              aria-label="Close"
            >
            <FiX />
          </button>
        </div>
            <form onSubmit={handleRequestTransfer} style={{ ...styles.form, flex: 1, minHeight: 0, overflowY: "auto", padding: "20px" }}>
              <div style={styles.formGrid}>
              <div style={styles.inputGroup}>
                <label style={styles.label}>From Location *</label>
                <input
                  type="text"
                  value={userLocation || "Your store"}
                  readOnly
                  style={{ ...styles.input, height: "36px", background: "#f0f0f0", cursor: "not-allowed" }}
                />
              </div>
              <div style={styles.inputGroup}>
                  <label style={styles.label}>To Location *</label>
                <select
                  required
                  value={transferFormData.to_location_id}
                  onChange={(e) => setTransferFormData({ ...transferFormData, to_location_id: e.target.value })}
                  style={{ ...styles.input, height: "36px", background: "#f9f9f9" }}
                >
                  <option value="">Select destination location</option>
                  {locations
                    .filter(loc => !loc.is_warehouse && String(loc.id) !== String(userLocationId))
                    .map(loc => (
                      <option key={loc.id} value={loc.id}>{loc.name}</option>
                    ))}
                </select>
              </div>
              </div>

              <div style={{ marginTop: "8px", marginBottom: "16px" }}>
                <div style={{ marginBottom: "8px" }}>
                  <label style={{ ...styles.label, margin: 0 }}>Items *</label>
                </div>
                <div className="iod-wh-form-sku-search-panel">
                  <label className="iod-wh-form-sku-search-label">
                    <FiSearch size={14} aria-hidden />
                    <span>Search SKU</span>
                  </label>
                  <div className="iod-wh-form-sku-search-input-wrap">
                    <FiSearch size={16} className="iod-wh-form-sku-search-icon" aria-hidden />
                    <input
                      type="text"
                      placeholder="Search by SKU code or item name..."
                      value={transferSkuSearchTerm}
                      onChange={(e) => {
                        setTransferSkuSearchTerm(e.target.value);
                        setTransferSkuDropdownOpen(true);
                      }}
                      onFocus={() => setTransferSkuDropdownOpen(true)}
                      onBlur={() => setTimeout(() => setTransferSkuDropdownOpen(false), 180)}
                      className="iod-wh-form-sku-search-input"
                      autoComplete="off"
                    />
                    {transferSkuSearchTerm && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setTransferSkuSearchTerm("");
                          setTransferSkuDropdownOpen(false);
                        }}
                        className="iod-wh-form-sku-search-clear"
                        aria-label="Clear SKU search"
                      >
                        <FiX size={14} />
                      </button>
                    )}
                    {transferSkuDropdownOpen && transferSkuSearchTerm.trim() && (
                      <div className="iod-wh-form-sku-search-dropdown">
                        {(() => {
                          const searchLower = transferSkuSearchTerm.toLowerCase().trim();
                          const matches = skus
                            .filter((sku) =>
                              (sku.code || "").toLowerCase().includes(searchLower) ||
                              (sku.name || "").toLowerCase().includes(searchLower)
                            )
                            .slice(0, 20);
                          if (matches.length === 0) {
                            return <div className="iod-wh-form-sku-search-empty">No matching SKUs</div>;
                          }
                          return matches.map((sku) => (
                            <button
                              key={sku.id}
                              type="button"
                              className="iod-wh-form-sku-search-option"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => addTransferItemFromSku(sku)}
                            >
                              <span className="iod-wh-form-sku-search-option-name">{sku.name}</span>
                              <span className="iod-wh-form-sku-search-option-meta">{sku.code}</span>
                            </button>
                          ));
                        })()}
                      </div>
                    )}
                  </div>
                  <p className="iod-wh-form-sku-search-hint">
                    Type to search and select an item to add to the transfer
                  </p>
                </div>

                {transferFormData.items.length === 0 ? (
                  <div className="iod-wh-form-empty-items">
                    <FiPackage size={32} color="#FFB366" style={{ marginBottom: "8px" }} />
                    <div style={{ fontWeight: 700, color: "#6B7280", marginBottom: 4 }}>No items added yet</div>
                    <div>Search and select an SKU above to add items to your transfer.</div>
                  </div>
                ) : (
                  <div className={`iod-items-table-wrap iod-warehouse-order-form-table ${TIER1_TABLE_SCROLL}`}>
                    <table>
                      <thead>
                        <tr>
                          <th style={{ width: "45%" }}>SKU</th>
                          <th className="iod-wh-form-th-num" style={{ width: "25%" }}>Quantity</th>
                          <th className="iod-wh-form-th-action"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {transferFormData.items.map((item, index) => {
                          const currentSKU = skus.find((s) => String(s.id) === String(item.sku_id));
                          return (
                            <tr key={item.sku_id || index}>
                              <td>
                                <div style={{ fontWeight: 700, color: theme.textPrimary }}>{currentSKU?.code || "—"}</div>
                                <div style={{ fontSize: "0.72rem", color: "#6B7280", marginTop: 2 }}>{currentSKU?.name || ""}</div>
                              </td>
                              <td className="iod-wh-form-td-num">
                                <input
                                  type="number"
                                  min="0.01"
                                  step="0.01"
                                  required
                                  value={item.qty}
                                  onChange={(e) => updateTransferItem(index, "qty", parseDecimalQty(e.target.value, 0))}
                                  placeholder="Qty"
                                  className="iod-wh-form-num-input"
                                  aria-label={`Quantity for ${currentSKU?.code || "item"}`}
                                />
                              </td>
                              <td className="iod-wh-form-td-action">
                                <button
                                  type="button"
                                  onClick={() => removeTransferItem(index)}
                                  className="iod-wh-form-remove-btn"
                                  title="Remove item"
                                  aria-label="Remove item"
                                >
                                  <FiX size={14} />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div style={{ ...styles.inputGroup, marginTop: "8px" }}>
                <label style={styles.label}>Notes</label>
                <textarea
                  value={transferFormData.notes}
                  onChange={(e) => setTransferFormData({ ...transferFormData, notes: e.target.value })}
                  style={{
                    ...styles.input,
                    minHeight: "80px",
                    resize: "vertical",
                    fontFamily: "inherit"
                  }}
                  placeholder="Optional notes about this transfer..."
                />
              </div>
              <div className="crm-modal-footer">
                <button type="button" onClick={() => { setShowTransferModal(false); resetTransferForm(); }} className="crm-modal-btn crm-modal-btn-cancel">
                  Cancel
                </button>
                <button type="submit" className="crm-modal-btn crm-modal-btn-primary">
                  <FiTruck size={14} style={{ marginRight: "4px" }} />
                  Create Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Create Order from Warehouse Modal (same flow as Tier 1) */}
      {showCreateOrderModal && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modal, maxWidth: '720px', width: '95%', maxHeight: '90vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: 0 }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Order from Warehouse</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => { setShowCreateOrderModal(false); }} aria-label="Close">
                <FiX />
              </button>
            </div>
            <form onSubmit={handleCreateOrderSubmit} className="iod-warehouse-order-form">
              <div className="iod-warehouse-order-form-body">
              <div className="iod-warehouse-order-form-grid">
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Warehouse *</label>
                  <select
                    required
                    value={createOrderFormData.fulfilling_location_id}
                    onChange={(e) => {
                      const whId = e.target.value;
                      setCreateOrderFormData({ ...createOrderFormData, fulfilling_location_id: whId, priority: 'normal' });
                      fetchPriorityPricing(whId);
                    }}
                    style={styles.select}
                  >
                    <option value="">Select warehouse</option>
                    {warehouses.map(wh => (
                      <option key={wh.id} value={wh.id}>{wh.name}</option>
                    ))}
                  </select>
                </div>
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Priority</label>
                  {priorityPricingOptions.length > 0 ? (
                    <select
                      value={createOrderFormData.priority}
                      onChange={(e) => {
                        const key = e.target.value;
                        setCreateOrderFormData({ ...createOrderFormData, priority: key });
                        setSelectedPriorityPricing(priorityPricingOptions.find(p => p.priority_key === key) || null);
                      }}
                      style={styles.select}
                    >
                      {priorityPricingOptions.map(pp => (
                        <option key={pp.priority_key} value={pp.priority_key}>
                          {pp.label}{Number(pp.extra_charge) > 0
                            ? ` (+${pp.charge_type === 'percent' ? pp.extra_charge + '%' : formatMoney(pp.extra_charge)})`
                            : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div style={{ padding: '8px 12px', background: '#F3F4F6', borderRadius: 6, fontSize: 12, color: '#6B7280' }}>
                      {createOrderFormData.fulfilling_location_id ? 'No priority options defined by warehouse' : 'Select a warehouse first'}
                    </div>
                  )}
                  {selectedPriorityPricing && Number(selectedPriorityPricing.extra_charge) > 0 && (
                    <div style={{ fontSize: 11, color: '#D97706', marginTop: 4, fontWeight: 500 }}>
                      {selectedPriorityPricing.description || `Extra charge: ${selectedPriorityPricing.charge_type === 'percent' ? selectedPriorityPricing.extra_charge + '%' : formatMoney(selectedPriorityPricing.extra_charge)}`}
                    </div>
                  )}
                </div>
              </div>
              <div style={{ marginBottom: '16px' }}>
                <label style={styles.label}>Requested delivery date</label>
                <input
                  type="date"
                  value={createOrderFormData.requested_delivery_date}
                  onChange={(e) => setCreateOrderFormData({ ...createOrderFormData, requested_delivery_date: e.target.value })}
                  style={styles.input}
                />
              </div>
              <div style={{ marginBottom: '16px' }}>
                <div style={{ marginBottom: '8px' }}>
                  <label style={styles.label}>Items *</label>
                </div>
                <div className="iod-wh-form-sku-search-panel">
                  <label className="iod-wh-form-sku-search-label">
                    <FiSearch size={14} aria-hidden />
                    <span>Search SKU</span>
                  </label>
                  <div className="iod-wh-form-sku-search-input-wrap">
                    <FiSearch size={16} className="iod-wh-form-sku-search-icon" aria-hidden />
                    <input
                      type="text"
                      value={createOrderSkuSearchTerm}
                      onChange={(e) => {
                        setCreateOrderSkuSearchTerm(e.target.value);
                        setCreateOrderSkuDropdownOpen(true);
                      }}
                      onFocus={() => setCreateOrderSkuDropdownOpen(true)}
                      onBlur={() => setTimeout(() => setCreateOrderSkuDropdownOpen(false), 180)}
                      placeholder="Search by SKU code or item name..."
                      className="iod-wh-form-sku-search-input"
                      autoComplete="off"
                    />
                    {createOrderSkuSearchTerm && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setCreateOrderSkuSearchTerm("");
                          setCreateOrderSkuDropdownOpen(false);
                        }}
                        className="iod-wh-form-sku-search-clear"
                        aria-label="Clear SKU search"
                      >
                        <FiX size={14} />
                      </button>
                    )}
                    {createOrderSkuDropdownOpen && createOrderSkuSearchTerm.trim() && (
                      <div className="iod-wh-form-sku-search-dropdown">
                        {createOrderSkuSearchResults.length === 0 ? (
                          <div className="iod-wh-form-sku-search-empty">No matching SKUs</div>
                        ) : (
                          createOrderSkuSearchResults.map((sku) => (
                            <button
                              key={sku.id}
                              type="button"
                              className="iod-wh-form-sku-search-option"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => addCreateOrderItemFromSku(sku)}
                            >
                              <span className="iod-wh-form-sku-search-option-name">{sku.name}</span>
                              <span className="iod-wh-form-sku-search-option-meta">
                                {sku.code} · {formatMoney(sku.cost || 0)}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                  <p className="iod-wh-form-sku-search-hint">
                    Type to search and select an item to add to the order
                  </p>
                </div>
                {createOrderFormData.items.length === 0 ? (
                  <div className="iod-wh-form-empty-items">
                    <FiPackage size={32} color="#FFB366" style={{ marginBottom: '8px' }} />
                    <div style={{ fontWeight: 700, color: '#6B7280', marginBottom: 4 }}>No items added yet</div>
                    <div>Search and select an SKU above to add items to your order.</div>
                  </div>
                ) : (
                  <div className={`iod-items-table-wrap iod-warehouse-order-form-table ${TIER1_TABLE_SCROLL}`}>
                    <table>
                      <thead>
                        <tr>
                          <th style={{ width: '34%' }}>SKU</th>
                          <th className="iod-wh-form-th-num" style={{ width: '12%' }}>Qty</th>
                          <th className="iod-wh-form-th-num" style={{ width: '14%' }}>{`Unit cost (${getCurrSym()})`}</th>
                          <th className="iod-wh-form-th-num" style={{ width: '10%' }}>Tax %</th>
                          <th className="iod-wh-form-th-num" style={{ width: '14%' }}>Line total</th>
                          <th className="iod-wh-form-th-action"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {createOrderFormData.items.map((item, index) => {
                          const skuRow = skus.find((s) => String(s.id) === String(item.sku_id));
                          const qty = parseDecimalQty(item.requested_qty, 0);
                          const unitCost = parseFloat(item.unit_cost) || 0;
                          const linePre = qty * unitCost;
                          const lineTax = (linePre * (parseFloat(item.tax_rate) || 0)) / 100;
                          const lineTotal = linePre + lineTax;
                          return (
                            <tr key={item.sku_id || index}>
                              <td>
                                <div style={{ fontWeight: 700, color: theme.textPrimary }}>{skuRow?.code || "—"}</div>
                                <div style={{ fontSize: "0.72rem", color: "#6B7280", marginTop: 2 }}>{skuRow?.name || ""}</div>
                                {skuRow && formatPerUnitConversionLine(skuRow, item.requested_qty) && (
                                  <div style={{ fontSize: "0.65rem", color: "#6B7280", marginTop: 2 }}>
                                    {formatPerUnitConversionLine(skuRow, item.requested_qty)}
                                  </div>
                                )}
                              </td>
                              <td className="iod-wh-form-td-num">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={item.requested_qty ?? ""}
                                  onChange={(e) =>
                                    updateCreateOrderItem(
                                      index,
                                      "requested_qty",
                                      sanitizeNumericString(e.target.value, { allowDecimal: true })
                                    )
                                  }
                                  className="iod-wh-form-num-input"
                                  aria-label={`Quantity line ${index + 1}`}
                                  {...createOrderNumericDecimal}
                                />
                              </td>
                              <td className="iod-wh-form-td-num">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={item.unit_cost ?? ""}
                                  onChange={(e) =>
                                    updateCreateOrderItem(
                                      index,
                                      "unit_cost",
                                      sanitizeNumericString(e.target.value, { allowDecimal: true })
                                    )
                                  }
                                  className="iod-wh-form-num-input"
                                  aria-label={`Unit cost line ${index + 1}`}
                                  {...createOrderNumericDecimal}
                                />
                              </td>
                              <td className="iod-wh-form-td-num">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={item.tax_rate ?? ""}
                                  onChange={(e) =>
                                    updateCreateOrderItem(
                                      index,
                                      "tax_rate",
                                      sanitizeNumericString(e.target.value, { allowDecimal: true })
                                    )
                                  }
                                  placeholder="0"
                                  className="iod-wh-form-num-input"
                                  style={{ maxWidth: "64px" }}
                                  aria-label={`Tax percent line ${index + 1}`}
                                  {...createOrderNumericDecimal}
                                />
                              </td>
                              <td className="iod-wh-form-td-num" style={{ fontWeight: 700 }}>
                                {skuRow ? formatMoney(lineTotal) : "—"}
                              </td>
                              <td className="iod-wh-form-td-action">
                                <button
                                  type="button"
                                  onClick={() => removeCreateOrderItem(index)}
                                  className="iod-wh-form-remove-btn"
                                  title="Remove"
                                  aria-label="Remove line"
                                >
                                  <FiX size={14} />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                {createOrderFormData.items.some((it) => it.sku_id) && (() => {
                  const validItems = createOrderFormData.items.filter((it) => it.sku_id);
                  const subtotalCost = validItems.reduce(
                    (sum, it) => sum + parseDecimalQty(it.requested_qty, 0) * (parseFloat(it.unit_cost) || 0),
                    0
                  );
                  const taxTotal = validItems.reduce((sum, it) => {
                    const cost = parseDecimalQty(it.requested_qty, 0) * (parseFloat(it.unit_cost) || 0);
                    return sum + (cost * (parseFloat(it.tax_rate) || 0)) / 100;
                  }, 0);
                  const baseTotal = subtotalCost + taxTotal;
                  let priorityChargeAmt = 0;
                  if (selectedPriorityPricing && Number(selectedPriorityPricing.extra_charge) > 0) {
                    priorityChargeAmt =
                      selectedPriorityPricing.charge_type === "percent"
                        ? (subtotalCost * Number(selectedPriorityPricing.extra_charge)) / 100
                        : Number(selectedPriorityPricing.extra_charge);
                  }
                  const grandTotal = baseTotal + priorityChargeAmt;
                  return (
                    <div className="iod-wh-form-totals-box">
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                        <span>Subtotal:</span>
                        <span>{formatMoney(subtotalCost)}</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                        <span>Tax:</span>
                        <span>{formatMoney(taxTotal)}</span>
                      </div>
                      {priorityChargeAmt > 0 && (
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px", color: "#D97706" }}>
                          <span>Priority charge ({selectedPriorityPricing?.label}):</span>
                          <span>+{formatMoney(priorityChargeAmt)}</span>
                        </div>
                      )}
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontWeight: 700,
                          paddingTop: "8px",
                          borderTop: "1px solid #E5E7EB",
                          color: theme.primary,
                        }}
                      >
                        <span>Total:</span>
                        <span>{formatMoney(grandTotal)}</span>
                      </div>
                    </div>
                  );
                })()}
              </div>
              <div style={{ marginBottom: '16px' }}>
                <label style={styles.label}>Notes</label>
                <textarea
                  value={createOrderFormData.notes}
                  onChange={(e) => setCreateOrderFormData({ ...createOrderFormData, notes: e.target.value })}
                  placeholder="Additional notes..."
                  rows={2}
                  style={{ ...styles.input, resize: 'vertical' }}
                />
              </div>
              {!userLocationIsFranchise && (
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', marginBottom: '16px', padding: '10px 12px', background: '#F9FAFB', borderRadius: '8px', border: `1px solid ${theme.border}`, fontSize: '12px' }}>
                  <input
                    type="checkbox"
                    id="tier3-no-delivery-charges"
                    checked={noDeliveryCharges}
                    onChange={(e) => setNoDeliveryCharges(e.target.checked)}
                    style={{ marginTop: '2px' }}
                  />
                  <label htmlFor="tier3-no-delivery-charges" style={{ cursor: 'pointer', color: theme.textPrimary, lineHeight: 1.4 }}>
                    No delivery charges (request $0 shipping for this order)
                  </label>
                </div>
              )}
              {createOrderNeedsManagerApprovalNotice && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', padding: '10px 12px', background: '#FEF3C7', borderRadius: '8px', border: '1px solid #FCD34D', fontSize: '12px', color: '#92400E' }}>
                <FiAlertTriangle size={16} style={{ flexShrink: 0 }} />
                <span>This request will be submitted for manager approval.</span>
              </div>
              )}
              </div>
              <div className="crm-modal-footer iod-warehouse-order-form-footer" style={{ gap: '8px' }}>
                <button type="button" onClick={() => setShowCreateOrderModal(false)} style={styles.secondaryButton}>Cancel</button>
                <button type="submit" disabled={creatingOrder} style={styles.primaryButton}>
                  {creatingOrder ? 'Submitting…' : 'Submit request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Warehouse Order Modal (aligned with Tier 1) */}
      {showViewOrderModal && (
        <div style={styles.modalOverlay}>
          <div
            className="iod-modal-warehouse-order iod-modal-warehouse-order--compact"
            style={{
              background: "#fff",
              borderRadius: "8px",
              maxHeight: "92vh",
              display: "flex",
              flexDirection: "column",
              padding: 0,
              boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
              overflow: "hidden",
            }}
          >
            <div className="crm-modal-header">
          <div className="crm-modal-header-center">
            <h2>Warehouse Order Details</h2>
          </div>
          <button type="button" className="crm-modal-close" onClick={closeWarehouseOrderViewModal} aria-label="Close">
            <FiX />
          </button>
        </div>
            <div style={{ flex: 1, overflowY: "auto", overflowX: "hidden", padding: "20px 24px", minWidth: 0 }}>
              {viewOrderLoading ? (
                <CrmSkeleton name="tier3-inventory-view-warehouse-order" loading layout="tier3-inventory-bill">
                  <div style={{ minHeight: 200, width: "100%" }} />
                </CrmSkeleton>
              ) : viewOrderData ? (
                <div>
                  <div style={{ marginBottom: "1.5rem" }}>
                    <h3 style={{ fontSize: "0.9rem", fontWeight: 700, margin: "0 0 0.75rem 0", color: "#1A1A1A", borderBottom: "2px solid #FF7A00", paddingBottom: "0.5rem", textAlign: "center" }}>
                      Warehouse Order Information
                    </h3>
                    <div className="iod-order-summary-grid--compact" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", columnGap: "0.35rem", rowGap: "0.5rem" }}>
                      <div style={{ order: 1, minWidth: 0 }}>
                        <div style={{ fontSize: "0.75rem", color: "#4B4B4B", marginBottom: "0.25rem", fontWeight: 600 }}>Order #</div>
                        <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#1A1A1A" }}>
                          {viewOrderData.order_number || viewOrderData.id?.substring(0, 8) || viewOrderData.id}
              </div>
              </div>
                      <div style={{ order: 2, minWidth: 0 }}>
                        <div style={{ fontSize: "0.75rem", color: "#4B4B4B", marginBottom: "0.25rem", fontWeight: 600 }}>Priority</div>
                        <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#1A1A1A", textTransform: "capitalize" }}>{viewOrderData.priority || "N/A"}</div>
              </div>
                      <div style={{ order: 5, minWidth: 0 }}>
                        <div style={{ fontSize: "0.75rem", color: "#4B4B4B", marginBottom: "0.25rem", fontWeight: 600 }}>Warehouse</div>
                        <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#1A1A1A" }}>{viewOrderData.fulfilling_location?.name || "N/A"}</div>
              </div>
                      <div style={{ order: 3, minWidth: 0 }}>
                        <div style={{ fontSize: "0.75rem", color: "#4B4B4B", marginBottom: "0.25rem", fontWeight: 600 }}>Status</div>
                        <span style={getWarehouseOrderModalStatusStyle(viewOrderData.status)}>{formatStatusLabel(viewOrderData.status)}</span>
              </div>
                      <div style={{ order: 4, minWidth: 0 }}>
                        <div style={{ fontSize: "0.75rem", color: "#4B4B4B", marginBottom: "0.25rem", fontWeight: 600 }}>Date Created</div>
                        <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#1A1A1A" }}>{formatOrderDetailDate(viewOrderData.created_at)}</div>
            </div>
                      <div style={{ order: 6, minWidth: 0 }}>
                        <div style={{ fontSize: "0.75rem", color: "#4B4B4B", marginBottom: "0.25rem", fontWeight: 600 }}>Requesting branch</div>
                        <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#1A1A1A" }}>{viewOrderData.requesting_location?.name || "N/A"}</div>
                        {viewOrderData.requesting_location?.store_owner_email ? (
                          <div style={{ fontSize: "0.75rem", color: "#6B7280", marginTop: 4 }}>{viewOrderData.requesting_location.store_owner_email}</div>
                        ) : null}
            </div>
                      <div style={{ order: 7, minWidth: 0 }}>
                          <div style={{ fontSize: "0.75rem", color: "#4B4B4B", marginBottom: "0.25rem", fontWeight: 600 }}>Shipped</div>
                          <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#1A1A1A" }}>{viewOrderData.shipped_at ? formatOrderDetailDate(viewOrderData.shipped_at) : "N/A"}</div>
          </div>
                      <div style={{ order: 8, minWidth: 0 }}>
                        <div style={{ fontSize: "0.75rem", color: "#4B4B4B", marginBottom: "0.25rem", fontWeight: 600 }}>Shipping tracking ID</div>
                        <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#1A1A1A" }}>
                          {(() => {
                            const tr = describeInternalOrderTrackingId(viewOrderData);
                            return tr.isSet ? (
                              <span style={{ fontFamily: "ui-monospace, monospace", wordBreak: "break-all" }}>{tr.text}</span>
                            ) : (
                              <span style={{ color: "#6B7280", fontWeight: 500 }}>{tr.text}</span>
                            );
                          })()}
        </div>
                      </div>
                    </div>
                  </div>

                  {warehouseOrderHasSidebarContent(viewOrderData) && (
                    <div className="iod-order-changes-above--compact">
                      <InternalOrderActivityAndChangeSections
                        order={viewOrderData}
                        accentColor={theme.primary}
                        compact
                        section="changes"
                      />
                    </div>
                  )}

                  <div
                    className={
                      warehouseOrderHasSidebarContent(viewOrderData)
                        ? "iod-order-details-main-layout iod-order-details-main-layout--compact"
                        : "iod-order-details-main-layout iod-order-details-main-layout--single"
                    }
                  >
                    <div className="iod-order-details-col-items">
                  <div className="iod-order-items-section">
                    <h3 className="iod-order-items-section-title iod-order-items-section-title--accent">
                      Items ({viewOrderData.internal_order_items?.length || 0})
                    </h3>
                    <InternalOrderItemsReadOnlyTable
                      order={viewOrderData}
                      formatCurrency={formatCurrency}
                      theme="orange"
                      showFinancialColumns={false}
                    />
                  </div>
                    </div>

                    {warehouseOrderHasSidebarContent(viewOrderData) && (
                      <aside className="iod-order-details-col-side" aria-label="Order activity and line changes">
                        <InternalOrderActivityAndChangeSections
                          order={viewOrderData}
                          accentColor={theme.primary}
                          embeddedInSidebar
                          compact
                          section="timeline"
                        />
                      </aside>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
            <div className="crm-modal-footer" style={{ padding: "16px 24px" }}>
              <button type="button" onClick={closeWarehouseOrderViewModal} style={styles.secondaryButton}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bill / Receipt Modal (aligned with Tier 1 warehouse bill) */}
      {showBillModal && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modal, maxWidth: '95vw', width: '720px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', padding: 0 }}>
            <div className="crm-modal-header">
          <div className="crm-modal-header-center">
            <h2>Bill / Receipt</h2>
          </div>
          <button type="button" className="crm-modal-close" onClick={closeBillModal} aria-label="Close">
            <FiX />
          </button>
        </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
              {billLoading ? (
                <CrmSkeleton name="tier3-inventory-bill" loading layout="tier3-inventory-bill">
                  <div style={{ minHeight: 200, width: "100%" }} />
                </CrmSkeleton>
              ) : billError ? (
                <div style={{ padding: '1rem', color: '#DC2626', textAlign: 'center' }}>{billError}</div>
              ) : billData ? (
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
              ) : null}
                        </div>
            <div className="crm-modal-footer" style={{ borderTop: '1px solid #E5E5E5', padding: '16px 24px', display: 'flex', gap: '12px', justifyContent: 'center' }}>
              {billData && (
                <button
                  type="button"
                  onClick={handleDownloadBillPdf}
                  disabled={billDownloading}
                  style={{ ...styles.primaryButton, display: 'inline-flex', alignItems: 'center', gap: 8 }}
                >
                  {billDownloading ? (
                    <span style={{ width: 16, height: 16, border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                  ) : (
                    <FiDownload size={16} />
                  )}
                  {billDownloading ? 'Downloading...' : 'Download PDF'}
                </button>
              )}
              <button onClick={closeBillModal} style={styles.secondaryButton}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* SKU View Modal */}
      <SkuViewModal
        open={showSkuViewModal}
        sku={viewingSKU}
        onClose={() => { setShowSkuViewModal(false); setViewingSKU(null); }}
        formatMoney={formatMoney}
        showCost={false}
      />

      {/* Stock Update Modal */}
      {showStockUpdateModal && (
        <div style={styles.modalOverlay}>
          <div
            style={{
              background: "#fff",
              borderRadius: "8px",
              width: "90%",
              maxWidth: "900px",
              maxHeight: "90vh",
              display: "flex",
              flexDirection: "column",
              boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "20px 24px",
                background: "#fff",
                borderBottom: "1px solid #E5E5E5",
                flexShrink: 0,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "16px", flex: 1 }}>
                <h2 style={{ margin: 0, color: "#FF7A00", fontSize: "20px", fontWeight: 700 }}>
                  Stock Update
                </h2>
                <div style={{ fontSize: "12px", color: theme.textSecondary }}>
                  {userLocation || "Your location"}
                </div>
                <div
                  style={{
                    position: "relative",
                    display: "flex",
                    alignItems: "center",
                    flex: 1,
                    maxWidth: "300px",
                  }}
                >
                  <FiSearch
                    size={14}
                    style={{
                      position: "absolute",
                      left: "12px",
                      color: "#4B4B4B",
                      pointerEvents: "none",
                    }}
                  />
                  <input
                    type="text"
                    placeholder="Search SKUs..."
                    value={stockUpdateSearchTerm}
                    onChange={(e) => setStockUpdateSearchTerm(e.target.value)}
                    style={{
                      ...styles.input,
                      paddingLeft: "36px",
                      width: "100%",
                      height: "36px",
                      fontSize: "12px",
                    }}
                  />
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowStockUpdateModal(false);
                    setStockUpdateSearchTerm("");
                  }}
                  style={styles.secondaryButton}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleStockUpdateSubmit}
                  disabled={stockUpdateSubmitting}
                  style={{
                    ...styles.primaryButton,
                    opacity: stockUpdateSubmitting ? 0.7 : 1,
                    cursor: stockUpdateSubmitting ? "not-allowed" : "pointer",
                  }}
                >
                  <FiCheckCircle
                    size={14}
                    style={{ animation: stockUpdateSubmitting ? "spin 1s linear infinite" : "none" }}
                  />
                  {stockUpdateSubmitting ? "Submitting..." : "Submit Update"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowStockUpdateModal(false);
                    setStockUpdateSearchTerm("");
                  }}
                  style={{
                    border: "none",
                    background: "transparent",
                    cursor: "pointer",
                    color: "#4B4B4B",
                    padding: 0,
                    display: "flex",
                    alignItems: "center",
                  }}
                  aria-label="Close"
                >
                  <FiX size={18} />
                </button>
              </div>
            </div>

            <div style={{ flex: 1, overflowY: "auto", overflowX: "auto", padding: "20px 24px" }}>
              <div style={styles.tableContainer}>
                <table style={styles.table}>
                  <thead>
                    <tr style={styles.tableHeader}>
                      <th style={styles.th}>SKU Code</th>
                      <th style={styles.th}>Name</th>
                      <th style={styles.th}>Current Stock</th>
                      <th style={styles.th}>New Stock Count</th>
                      <th style={styles.th}>Difference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stockUpdateData
                      .filter((item) => {
                        if (!stockUpdateSearchTerm.trim()) return true;
                        const searchLower = stockUpdateSearchTerm.toLowerCase();
                        return (
                          (item.sku_code && item.sku_code.toLowerCase().includes(searchLower)) ||
                          (item.sku_name && item.sku_name.toLowerCase().includes(searchLower))
                        );
                      })
                      .map((item) => {
                        const diff = item.new_on_hand - item.current_on_hand;
                        return (
                          <tr key={item.sku_id} style={styles.tr}>
                            <td style={styles.td} data-label="SKU Code">
                              <strong>{item.sku_code}</strong>
                            </td>
                            <td style={styles.td} data-label="Name">
                              {item.sku_name}
                            </td>
                            <td style={styles.td} data-label="Current Stock">
                              {item.current_on_hand}
                            </td>
                            <td style={styles.td} data-label="New Stock Count">
                              <input
                                type="number"
                                min="0"
                                value={item.new_on_hand}
                                onChange={(e) => {
                                  const qty = parseDecimalQty(e.target.value, 0);
                                  setStockUpdateData((prev) =>
                                    prev.map((row) =>
                                      row.sku_id === item.sku_id
                                        ? { ...row, new_on_hand: qty }
                                        : row
                                    )
                                  );
                                }}
                                placeholder="0"
                                style={{
                                  padding: "6px 10px",
                                  borderRadius: "4px",
                                  border: "1px solid #E5E5E5",
                                  fontSize: "13px",
                                  width: "100px",
                                  background: "#FFFFFF",
                                  textAlign: "center",
                                  fontWeight: 500,
                                }}
                              />
                            </td>
                            <td
                              style={{
                                ...styles.td,
                                color: diff > 0 ? "#15803d" : diff < 0 ? "#dc2626" : "#4B4B4B",
                                fontWeight: 600,
                              }}
                              data-label="Difference"
                            >
                              {diff > 0 ? "+" : ""}
                              {diff}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      <StockHistoryModal
        open={showStockHistoryModal}
        skuName={selectedStockItem?.skus?.name}
        history={stockHistory}
        loading={stockHistoryLoading}
        canViewDetail={(target) => target?.kind === "internal_order"}
        onViewDetails={(item, target) => {
          const t = target || getStockHistoryDetailTarget(item);
          if (!t || t.kind !== "internal_order") return;
          setShowStockHistoryModal(false);
          setSelectedStockItem(null);
          setStockHistory([]);
          openWarehouseOrderViewModal({ id: t.id });
        }}
        onClose={() => {
          setShowStockHistoryModal(false);
          setSelectedStockItem(null);
          setStockHistory([]);
        }}
      />

      {/* View Details Modal (Read-only) */}
      {showViewModal && viewModalData && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modal, maxWidth: '90vw', width: '600px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', padding: 0 }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Stock Transfer Details</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={closeViewModal} aria-label="Close">
                <FiX size={18} />
              </button>
            </div>
            <div className="crm-modal-body-pad" style={{ flex: 1 }}>
              {/* Transfer Information */}
              <div style={{ marginBottom: '1.5rem' }}>
                <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.75rem 0', color: '#1A1A1A', borderBottom: '2px solid #FF7A00', paddingBottom: '0.5rem' }}>
                  Transfer Information
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '1rem' }}>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>Transfer ID</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {viewModalData?.id?.substring(0, 8) || viewModalData?.id}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>Status</div>
                    <span style={getTransferStatusStyle(viewModalData?.status)}>{viewModalData?.status}</span>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>Created Date</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {formatDate(viewModalData?.created_at)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Route Information */}
              <div style={{ marginBottom: '1.5rem' }}>
                <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.75rem 0', color: '#1A1A1A', borderBottom: '2px solid #FF7A00', paddingBottom: '0.5rem' }}>
                  Transfer Route
                </h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', background: '#FFF5EB', padding: '1rem', borderRadius: '8px', border: '1px solid #FFD4A8' }}>
                  <div style={{ flex: 1, textAlign: 'center' }}>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>From Location</div>
                    <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1A1A1A' }}>
                      {viewModalData?.from_location?.name || 'N/A'}
                    </div>
                  </div>
                  <div style={{ fontSize: '1.5rem', color: '#FF7A00' }}>→</div>
                  <div style={{ flex: 1, textAlign: 'center' }}>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>To Location</div>
                    <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1A1A1A' }}>
                      {viewModalData?.to_location?.name || 'N/A'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Item Details */}
              <div style={{ marginBottom: '1.5rem' }}>
                <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.75rem 0', color: '#1A1A1A', borderBottom: '2px solid #FF7A00', paddingBottom: '0.5rem' }}>
                  Item Details
                </h3>
                <div style={{ background: '#FFF5EB', padding: '1rem', borderRadius: '8px', border: '1px solid #FFD4A8' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid #FF7A00' }}>
                        <th style={{ textAlign: 'left', padding: '0.75rem', fontSize: '0.75rem', fontWeight: 700, color: '#FF7A00' }}>SKU Code</th>
                        <th style={{ textAlign: 'left', padding: '0.75rem', fontSize: '0.75rem', fontWeight: 700, color: '#FF7A00' }}>Item Name</th>
                        <th style={{ textAlign: 'right', padding: '0.75rem', fontSize: '0.75rem', fontWeight: 700, color: '#FF7A00' }}>Quantity</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr style={{ background: '#fff' }}>
                        <td style={{ padding: '0.75rem', fontSize: '0.8rem', fontWeight: 600, color: '#FF7A00' }}>{viewModalData?.skus?.code || 'N/A'}</td>
                        <td style={{ padding: '0.75rem', fontSize: '0.8rem', color: '#1A1A1A' }}>{viewModalData?.skus?.name || 'N/A'}</td>
                        <td style={{ padding: '0.75rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 700, color: '#FF7A00' }}>{viewModalData?.qty || 0}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Notes */}
              {viewModalData?.notes && (
                <div>
                  <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.75rem 0', color: '#1A1A1A', borderBottom: '2px solid #FF7A00', paddingBottom: '0.5rem' }}>
                    Notes
                  </h3>
                  <div style={{ background: '#FFF5EB', padding: '1rem', borderRadius: '8px', border: '1px solid #FFD4A8', fontSize: '0.85rem', color: '#1A1A1A' }}>
                    {viewModalData?.notes}
                  </div>
                </div>
              )}
            </div>
            <div className="crm-modal-footer" style={{ borderTop: '1px solid #E5E5E5', padding: '16px 24px', display: 'flex', justifyContent: 'center' }}>
              <button onClick={closeViewModal} style={styles.secondaryButton}>Close</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={confirmationModal.isOpen}
        title={confirmationModal.title}
        message={confirmationModal.message}
        onConfirm={handleConfirmationAction}
        onCancel={closeConfirmation}
      />
    </div>
  );
}

// Styles
const styles = {
  container: {
    fontFamily: "'Inter', sans-serif",
    padding: "12px",
    background: "#FFFFFF",
    minHeight: "100vh",
    boxSizing: "border-box",
    maxWidth: "100%",
    overflowX: "hidden",
  },
  headerContainer: {
    background: "#FFFFFF",
    borderRadius: "8px",
    padding: "12px 16px",
    marginBottom: "12px",
    border: "1px solid #E5E5E5",
  },
  headerContent: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "8px"
  },
  headerText: {
    flex: 1
  },
  title: {
    color: "#1A1A1A",
    margin: 0,
    fontSize: "18px",
    fontWeight: 700,
    marginBottom: "2px",
  },
  subtitle: {
    margin: 0,
    color: "#4B4B4B",
    fontSize: "11px",
    fontWeight: 500
  },
  headerStats: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
    alignItems: "center"
  },
  statsCard: {
    background: "#FFFFFF",
    padding: "8px 12px",
    borderRadius: "8px",
    border: "1px solid #E5E5E5",
    display: "flex",
    alignItems: "center",
    gap: "8px"
  },
  statsIcon: {
    width: "28px",
    height: "28px",
    background: "#FFF5EB",
    borderRadius: "6px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  statsContent: {
    display: "flex",
    flexDirection: "column"
  },
  statsNumber: {
    fontSize: "14px",
    fontWeight: 800,
    color: "#FF7A00",
    lineHeight: 1,
  },
  statsLabel: {
    fontSize: "10px",
    color: "#4B4B4B",
    fontWeight: 600,
  },
  tabs: {
    display: "flex",
    gap: "0.5rem",
    marginBottom: "12px",
    background: "#FFFFFF",
    padding: "0 12px",
    borderRadius: "8px 8px 0 0",
    border: "1px solid #E5E5E5",
    borderBottom: "none"
  },
  tab: {
    padding: "12px 16px",
    background: "none",
    border: "none",
    borderBottom: "2px solid transparent",
    fontWeight: 600,
    color: "#4B4B4B",
    cursor: "pointer",
    transition: "all 0.2s",
    display: "flex",
    alignItems: "center",
    gap: "6px",
    fontSize: "13px"
  },
  activeTab: {
    color: "#FF7A00",
    borderBottom: "2px solid #FF7A00"
  },
  content: {
    background: "#FFFFFF",
    borderRadius: "0 0 8px 8px",
    border: "1px solid #E5E5E5",
    borderTop: "none",
    overflow: "hidden"
  },
  section: {
    minHeight: "400px"
  },
  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "12px 16px",
    background: "#f9f9f9",
    borderBottom: "1px solid #E5E5E5",
    flexWrap: "wrap",
    gap: "8px"
  },
  sectionTitle: {
    fontSize: "14px",
    color: "#1A1A1A",
    margin: 0,
    fontWeight: 700
  },
  headerActions: {
    display: "flex",
    gap: "8px",
    alignItems: "center",
    flexWrap: "wrap"
  },
  searchInput: {
    padding: "6px 12px 6px 32px",
    borderRadius: "6px",
    border: "1px solid #E5E5E5",
    fontSize: "12px",
    width: "200px",
    background: "#FFFFFF"
  },
  clearSearch: {
    position: "absolute",
    right: 8,
    top: "50%",
    transform: "translateY(-50%)",
    background: "none",
    border: "none",
    cursor: "pointer",
    color: "#4B4B4B"
  },
  refreshButton: {
    background: "#FFFFFF",
    color: "#344054",
    padding: "6px 12px",
    borderRadius: "6px",
    border: "1px solid #D0D5DD",
    fontWeight: 500,
    display: "flex",
    alignItems: "center",
    gap: "4px",
    cursor: "pointer",
    fontSize: "12px",
    height: "32px"
  },
  addButton: {
    background: "#FF7A00",
    color: "#fff",
    padding: "6px 12px",
    borderRadius: "6px",
    border: "none",
    fontWeight: 500,
    display: "flex",
    alignItems: "center",
    gap: "4px",
    cursor: "pointer",
    fontSize: "12px",
    height: "32px"
  },
  alert: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "10px 16px",
    background: "#FEF3C7",
    color: "#D97706",
    fontSize: "12px",
    fontWeight: 500,
    borderBottom: "1px solid #FDE68A"
  },
  tableContainer: {
    overflowX: "auto",
    background: "#FFFFFF",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    minWidth: "700px"
  },
  tableHeader: {
    background: "#f9f9f9",
  },
  th: {
    textAlign: "left",
    padding: "10px 12px",
    fontSize: "12px",
    color: "#4B4B4B",
    fontWeight: 600,
    borderBottom: "1px solid #E5E5E5"
  },
  tr: {
    borderBottom: "1px solid #E5E5E5",
  },
  td: {
    padding: "10px 12px",
    fontSize: "12px",
    color: "#1A1A1A",
    verticalAlign: "middle"
  },
  rowWarning: {
    background: "#FEF3C7"
  },
  categoryBadge: {
    padding: "3px 8px",
    background: "#F3F4F6",
    color: "#374151",
    borderRadius: "4px",
    fontSize: "11px",
    fontWeight: 500
  },
  smallSuccessButton: {
    padding: "4px 10px",
    background: "#dcfce7",
    color: "#166534",
    border: "1px solid #bbf7d0",
    borderRadius: "4px",
    cursor: "pointer",
    fontSize: "11px",
    fontWeight: 600,
    display: "flex",
    alignItems: "center",
    gap: "4px"
  },
  smallViewButton: {
    padding: "4px 8px",
    background: "#FFF5EB",
    color: "#FF7A00",
    border: "1px solid #FFD4A8",
    borderRadius: "4px",
    cursor: "pointer",
    fontSize: "11px",
    fontWeight: 600
  },
  deleteButton: {
    background: "#f9f9f9",
    border: "1px solid #E5E5E5",
    padding: "6px 8px",
    borderRadius: "4px",
    cursor: "pointer",
    color: "#4B4B4B"
  },
  noData: {
    padding: "40px",
    textAlign: "center",
    color: "#4B4B4B",
    fontSize: "13px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "8px"
  },
  modalOverlay: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: "rgba(0,0,0,0.4)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 9999
  },
  modal: {
    background: "#fff",
    borderRadius: "8px",
    padding: 0,
    width: "90%",
    maxWidth: "450px",
    maxHeight: "90vh",
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
    boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
  },
  modalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "16px"
  },
  closeBtn: {
    border: "none",
    background: "transparent",
    cursor: "pointer",
    color: "#4B4B4B",
    fontSize: "20px"
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "12px"
  },
  formGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
    gap: "12px"
  },
  inputGroup: {
    display: "flex",
    flexDirection: "column",
    gap: "4px"
  },
  label: {
    fontSize: "12px",
    fontWeight: 500,
    color: "#1A1A1A"
  },
  input: {
    padding: "8px 12px",
    borderRadius: "6px",
    border: "1px solid #E5E5E5",
    fontSize: "13px",
    width: "100%",
    boxSizing: "border-box",
    background: "#f9f9f9"
  },
  select: {
    padding: "8px 12px",
    borderRadius: "6px",
    border: "1px solid #E5E5E5",
    fontSize: "13px",
    width: "100%",
    boxSizing: "border-box",
    background: "#f9f9f9"
  },
  formActions: {
    display: "flex",
    gap: "8px",
    justifyContent: 'center',
    marginTop: "8px"
  },
  secondaryButton: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    padding: "8px 14px",
    background: "#FFFFFF",
    color: "#344054",
    border: "1px solid #D0D5DD",
    borderRadius: "6px",
    cursor: "pointer",
    fontSize: "12px",
    fontWeight: 500
  },
  primaryButton: {
    background: "#FF7A00",
    color: "#FFFFFF",
    padding: "8px 14px",
    borderRadius: "6px",
    border: "none",
    fontWeight: 600,
    cursor: "pointer",
    fontSize: "12px",
    display: "flex",
    alignItems: "center",
    gap: "4px"
  }
};
