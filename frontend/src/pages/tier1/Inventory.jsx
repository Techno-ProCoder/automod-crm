import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { numberInputDisplay, sanitizeNumericString, numericInputProps, moneyNumericProps } from "../../utils/numberInput";
import ReactDOM from "react-dom";
import { useTabFromUrl } from "../../hooks/useTabFromUrl";
import {
  FiPlus, FiEdit, FiPackage, FiAlertCircle,
  FiTruck, FiRefreshCw, FiShoppingCart, FiCheckCircle,
  FiUsers, FiSearch, FiX, FiXCircle, FiUpload, FiFile, FiChevronDown, FiEye, FiDownload, FiRotateCcw
} from "react-icons/fi";
import { getApiPrefix } from "../../utils/apiPrefix";
import api from "../../services/api";
import "./InventoryNew.css";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import { useAuth } from "../../contexts/AuthContext";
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
import { responsiveModalSize } from "../../components/shared/staffTableUi";
import { formatStatusLabel } from "../../utils/formatStatusLabel";
import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";
import BulkCategorySelect from "../../components/inventory/BulkCategorySelect";
import BulkSkuRowsTable from "../../components/inventory/BulkSkuRowsTable";
import SkuViewModal from "../../components/inventory/SkuViewModal";
import StockHistoryModal, {
  getStockHistoryDetailTarget,
} from "../../components/inventory/StockHistoryModal";
import SkuImageThumbnail from "../../components/inventory/SkuImageThumbnail";
import SkuImageUploadField, { buildSkuFormData } from "../../components/inventory/SkuImageUploadField";
import TablePagination, { usePagedSlice, STAFF_TABLE_PAGE_SIZE } from "../../components/shared/TablePagination";
import {
  UNITS_OF_PROCUREMENT,
  PER_UNIT_UOMS,
  formatUnitLabel,
  formatPerUnitConversionLine,
  getPerUnitPayload,
  parseDecimalQty,
  getPerUnitMeasurementType,
  inferPerUnitMeasurementType,
  applyPerUnitUomChange,
} from "../../utils/skuUom";

const poNumericDecimal = numericInputProps({ allowDecimal: true });
const BULK_STOCK_UPDATE_TIMEOUT_MS = 120000;

const isWarehouseLocation = (location) => {
  const type = String(location?.location_type || location?.type || "").toLowerCase();
  return location?.is_warehouse === true || type === "warehouse";
};

const normalizeStockAddonKey = (value) => String(value || "").trim().toLowerCase();

const isTier1AUserTier = (tier) => Number(tier) === 11;

const findStockAddonSkuMatch = (row, skuList) => {
  const codeKey = normalizeStockAddonKey(row.sku_code);
  const nameKey = normalizeStockAddonKey(row.sku_name);

  if (codeKey) {
    const byCode = (skuList || []).find(
      (sku) => normalizeStockAddonKey(sku.code) === codeKey
    );
    if (byCode) return { sku: byCode, matchedBy: "code" };
  }

  if (nameKey) {
    const byName = (skuList || []).find(
      (sku) => normalizeStockAddonKey(sku.name) === nameKey
    );
    if (byName) return { sku: byName, matchedBy: "name" };
  }

  return null;
};

export default function InventoryNew() {
  // ========== Tier 1 has FULL access: Create/Edit/Delete SKUs, Approve POs, Approve Transfers ==========
  const { user } = useAuth();
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const isFranchise = user?.isFranchiseStaff || false;
  const [activeTab, setActiveTab] = useState(() => {
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    return tabParam || "skus";
  });
  useTabFromUrl(setActiveTab, ["skus", "stock", "purchase-orders", "transfers", "approvals"]);
  const [isTier1A, setIsTier1A] = useState(() => {
    try {
      const userStr = localStorage.getItem('userData');
      const parsed = userStr ? JSON.parse(userStr) : {};
      const tier = parsed.tier_level ?? parsed.tierLevel;
      return isTier1AUserTier(tier) || window.location.pathname.includes('/tier1a/');
    } catch {
      return window.location.pathname.includes('/tier1a/');
    }
  });
  const isTier2 = Number(user?.tier_level ?? user?.tierLevel) === 2;
  const canUseStockAddon =
    isTier1A ||
    Number(user?.tier_level ?? user?.tierLevel) === 1 ||
    isTier2 ||
    window.location.pathname.includes("/tier1/") ||
    window.location.pathname.includes("/tier2/");
  const showSkuCost = isTier1A;
  const showWarehouseOrderFinancials = isTier1A;

  useEffect(() => {
    try {
      const userStr = localStorage.getItem('userData');
      const parsed = userStr ? JSON.parse(userStr) : {};
      const tier = parsed.tier_level ?? parsed.tierLevel ?? user?.tier_level ?? user?.tierLevel;
      setIsTier1A(isTier1AUserTier(tier) || window.location.pathname.includes('/tier1a/'));
    } catch (err) {
      console.error('Error parsing user data:', err);
      setIsTier1A(
        isTier1AUserTier(user?.tier_level ?? user?.tierLevel) ||
        window.location.pathname.includes('/tier1a/')
      );
    }
  }, [user?.tier_level, user?.tierLevel]);

  // SKUs state
  const [skus, setSKUs] = useState([]);
  const [skuSearchTerm, setSkuSearchTerm] = useState("");
  const [skuCategoryFilter, setSkuCategoryFilter] = useState("");
  const [skuBrandFilter, setSkuBrandFilter] = useState("");
  const [skuPage, setSkuPage] = useState(1);
  const [stockPage, setStockPage] = useState(1);
  const [poPage, setPOPage] = useState(1);
  const [transferPage, setTransferPage] = useState(1);
  const [showSKUModal, setShowSKUModal] = useState(false);
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [categorySearchTerm, setCategorySearchTerm] = useState("");
  const [validCategories, setValidCategories] = useState([]);
  const [monthlyUpdateSearchTerm, setMonthlyUpdateSearchTerm] = useState("");
  const [poWarehouseSearchTerm, setPOWarehouseSearchTerm] = useState("");
  const [poWarehouseDropdownOpen, setPOWarehouseDropdownOpen] = useState(false);
  const [poSkuSearchTerm, setPOSkuSearchTerm] = useState({});
  const [poSkuDropdownOpen, setPOSkuDropdownOpen] = useState({});
  const [transferSkuSearchTerm, setTransferSkuSearchTerm] = useState("");
  const [transferSkuDropdownOpen, setTransferSkuDropdownOpen] = useState(false);
  const [editingSKU, setEditingSKU] = useState(null);
  const [skuFormData, setSKUFormData] = useState({
    code: "",
    name: "",
    category: "",
    brand: "",
    description: "",
    cost: 0,
    reorder_point: 0,
    min_quantity_ordered: null,
    is_priority_item: false,
    consumption: "absolute",
    unit_of_procurement: "pieces",
    volume_per_unit: null,
    weight_per_unit: null,
    length_per_unit: null,
    per_unit_uom: "",
    service_ids: [],
    tax_type_id: "",
    tax_rate: 0
  });

  // Tax rates state
  const [taxRates, setTaxRates] = useState([]);

  // Services for SKU dropdown (used in add/edit)
  const [allServices, setAllServices] = useState([]);
  const [servicesDropdownOpen, setServicesDropdownOpen] = useState(false);
  const [servicesSearchTerm, setServicesSearchTerm] = useState("");
  const [servicesDropdownRow, setServicesDropdownRow] = useState(null); // for bulk: which row's dropdown is open
  const servicesTriggerRef = useRef(null);
  const [servicesDropdownRect, setServicesDropdownRect] = useState(null); // { top, left, width } for portal positioning
  const bulkServicesTriggerRef = useRef({}); // refs per row index for bulk add Services dropdown
  const [bulkServicesDropdownRect, setBulkServicesDropdownRect] = useState(null); // for bulk add portal
  const [categoryDropdownRow, setCategoryDropdownRow] = useState(null);
  const [categoryBulkSearchTerm, setCategoryBulkSearchTerm] = useState("");
  const bulkCategoryTriggerRef = useRef({});
  const [bulkCategoryDropdownRect, setBulkCategoryDropdownRect] = useState(null);

  // Bulk SKU state
  const [skuModalMode, setSkuModalMode] = useState("multiple"); // "multiple" or "upload"
  const [bulkSkus, setBulkSkus] = useState([{
    code: "",
    name: "",
    category: "",
    brand: "",
    description: "",
    cost: 0,
    reorder_point: 0,
    min_quantity_ordered: null,
    is_priority_item: false,
    consumption: "absolute",
    unit_of_procurement: "pieces",
    volume_per_unit: null,
    weight_per_unit: null,
    length_per_unit: null,
    per_unit_uom: "",
    service_ids: [],
    tax_type_id: "",
    tax_rate: 0
  }]);
  const [uploadedFileData, setUploadedFileData] = useState(null);
  const [uploadingSkus, setUploadingSkus] = useState(false);
  const [imageFile, setImageFile] = useState(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [existingImageFileName, setExistingImageFileName] = useState(null);

  // Stock state
  const [stock, setStock] = useState([]);
  const [locations, setLocations] = useState([]);
  const [selectedLocation, setSelectedLocation] = useState("");
  const stockLocationOptions = useMemo(
    () => (isTier1A ? locations : locations.filter((loc) => !isWarehouseLocation(loc))),
    [isTier1A, locations]
  );
  const [lowStockAlerts, setLowStockAlerts] = useState([]);
  const [stockFilter, setStockFilter] = useState("available"); // all, available, low-stock
  const [stockSearchTerm, setStockSearchTerm] = useState("");
  const [showStockHistoryModal, setShowStockHistoryModal] = useState(false);
  const [selectedStockItem, setSelectedStockItem] = useState(null);
  const [stockHistory, setStockHistory] = useState([]);
  const [stockHistoryLoading, setStockHistoryLoading] = useState(false);

  // Purchase Orders (Warehouse Orders) state
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [poStatusFilter, setPOStatusFilter] = useState("");
  const [poWarehouseFilter, setPOWarehouseFilter] = useState("");
  const [showPOModal, setShowPOModal] = useState(false);
  const [poFormData, setPOFormData] = useState({
    requesting_location_id: "",
    warehouse_id: "",
    expected_date: "",
    priority: "normal",
    items: []
  });
  const [poLocationSearchTerm, setPOLocationSearchTerm] = useState("");
  const [poLocationDropdownOpen, setPOLocationDropdownOpen] = useState(false);

  // Priority pricing from warehouse
  const [priorityPricingOptions, setPriorityPricingOptions] = useState([]);
  const [selectedPriorityPricing, setSelectedPriorityPricing] = useState(null);

  // Stock Transfers state
  const [stockTransfers, setStockTransfers] = useState([]);
  const [transferStatusFilter, setTransferStatusFilter] = useState("");
  const [transferFromLocationFilter, setTransferFromLocationFilter] = useState("");
  const [transferToLocationFilter, setTransferToLocationFilter] = useState("");
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferFormData, setTransferFormData] = useState({
    from_location_id: "",
    to_location_id: "",
    items: [],
    notes: ""
  });

  // Stock Update state (formerly Monthly Update)
  const [showMonthlyUpdateModal, setShowMonthlyUpdateModal] = useState(false);
  const [monthlyUpdateData, setMonthlyUpdateData] = useState([]);
  const [updateLocationId, setUpdateLocationId] = useState("");

  // Stock Addon state (Tier 1, 1A, and 2)
  const [showStockAddonModal, setShowStockAddonModal] = useState(false);
  const [stockAddonData, setStockAddonData] = useState([]);
  const [stockAddonLocationId, setStockAddonLocationId] = useState("");
  const [stockAddonUploadFileName, setStockAddonUploadFileName] = useState("");
  const [stockAddonSubmitting, setStockAddonSubmitting] = useState(false);
  const [stockAddonDownloading, setStockAddonDownloading] = useState(false);
  const stockAddonFileInputRef = useRef(null);

  // Inventory Approvals (Tier 1A)
  const [purchaseOrdersPending, setPurchaseOrdersPending] = useState([]);
  const [transfersPending, setTransfersPending] = useState([]);
  const [internalOrdersPending, setInternalOrdersPending] = useState([]);
  const [skuApprovalsPending, setSkuApprovalsPending] = useState([]);
  const [approvalsLoading, setApprovalsLoading] = useState(false);
  const [submittingIds, setSubmittingIds] = useState({ po: {}, tr: {}, io: {}, sku: {} });
  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [selectedApproval, setSelectedApproval] = useState(null); // { type: 'po' | 'transfer', data: {...} }
  const [rejectionReason, setRejectionReason] = useState('');

  // Review Modal state (Tier 1)
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [selectedReview, setSelectedReview] = useState(null); // { type: 'po' | 'transfer', data: {...} }
  const [isEditingReview, setIsEditingReview] = useState(false);
  const [editPOData, setEditPOData] = useState(null);
  const [editTransferData, setEditTransferData] = useState(null);
  const [editPOSkuSearchTerm, setEditPOSkuSearchTerm] = useState({});
  const [editPOSkuDropdownOpen, setEditPOSkuDropdownOpen] = useState({});
  const [editTransferSkuSearchTerm, setEditTransferSkuSearchTerm] = useState({});
  const [editTransferSkuDropdownOpen, setEditTransferSkuDropdownOpen] = useState({});

  // View Details Modal state (Read-only view)
  const [showViewModal, setShowViewModal] = useState(false);
  const [viewModalData, setViewModalData] = useState(null); // { type: 'po' | 'transfer', data: {...} }
  const [showSkuViewModal, setShowSkuViewModal] = useState(false);
  const [viewingSKU, setViewingSKU] = useState(null);
  const [viewModalLoading, setViewModalLoading] = useState(false);

  // Bill modal state (receipt for warehouse order)
  const [showBillModal, setShowBillModal] = useState(false);
  const [billOrderId, setBillOrderId] = useState(null);
  const [billData, setBillData] = useState(null);
  const [billInternalOrder, setBillInternalOrder] = useState(null);
  const [billLoading, setBillLoading] = useState(false);
  const [billError, setBillError] = useState(null);
  const [billDownloading, setBillDownloading] = useState(false);

  // Goods Receipt Modal state
  const [showReceiveGoodsModal, setShowReceiveGoodsModal] = useState(false);
  const [selectedPOForReceipt, setSelectedPOForReceipt] = useState(null);
  const [receiveGoodsLocation, setReceiveGoodsLocation] = useState("");
  const [receiveGoodsItems, setReceiveGoodsItems] = useState([]);
  const [receiveGoodsNotes, setReceiveGoodsNotes] = useState("");
  const [receivingGoods, setReceivingGoods] = useState(false);

  const [skusLoading, setSkusLoading] = useState(false);
  const [stockLoading, setStockLoading] = useState(false);
  const [purchaseOrdersLoading, setPurchaseOrdersLoading] = useState(false);
  const [transfersLoading, setTransfersLoading] = useState(false);
  const [monthlyUpdatePreparing, setMonthlyUpdatePreparing] = useState(false);
  const [monthlyUpdateSubmitting, setMonthlyUpdateSubmitting] = useState(false);
  const [_error, setError] = useState(null);

  // Confirmation Modal State
  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
    type: "warning"
  });

  const requestConfirmation = (title, message, onConfirm, type = "warning") => {
    setConfirmationModal({ isOpen: true, title, message, onConfirm, type });
  };

  const closeConfirmation = () => {
    setConfirmationModal(prev => ({ ...prev, isOpen: false }));
  };

  const handleConfirmationAction = () => {
    if (confirmationModal.onConfirm) confirmationModal.onConfirm();
    closeConfirmation();
  };

  const fetchInitialData = async () => {
    try {
      const { data } = await api.get(`/${getApiPrefix()}/locations`);
      if (data.success) {
        const allLocations = data.locations || [];
        const allowedStockLocations = isTier1A
          ? allLocations
          : allLocations.filter((loc) => !isWarehouseLocation(loc));
        setLocations(allLocations);
        if (allowedStockLocations.length > 0) {
          setSelectedLocation(allowedStockLocations[0].id);
        }
      }
    } catch (err) {
      console.error('Error fetching locations:', err);
    }
  };

  // Fetch valid SKU categories from API
  const fetchValidCategories = async () => {
    try {
      const { data } = await api.get(`/${getApiPrefix()}/skus/categories`);
      if (data.success && data.categories) {
        setValidCategories(data.categories);
      }
    } catch (err) {
      console.error('Error fetching categories:', err);
      setValidCategories(['parts', 'consumables', 'chemicals', 'tools', 'accessories', 'fluids', 'filters', 'electrical', 'other']);
    }
  };

  const fetchLowStockAlerts = useCallback(async () => {
    try {
      const params = selectedLocation ? `?location_id=${selectedLocation}` : '';
      const { data } = await api.get(`/${getApiPrefix()}/stock/low-stock${params}`);
      if (data.success) {
        setLowStockAlerts(data.alerts);
      }
    } catch (err) {
      console.error('Error fetching low stock alerts:', err);
    }
  }, [selectedLocation]);

  useEffect(() => {
    fetchInitialData();
    fetchValidCategories();
    // Fetch tax rates for SKU form
    (async () => {
      try {
        const { data } = await api.get(`/${getApiPrefix()}/tax-rates`);
        if (data.success) setTaxRates(data.tax_rates || []);
      } catch (err) { console.error('Error fetching tax rates:', err); }
    })();
  }, []);

  // Fetch low stock alerts on mount and when location changes (for header display)
  useEffect(() => {
    if (selectedLocation || locations.length > 0) {
      fetchLowStockAlerts();
    }
  }, [selectedLocation, locations.length, fetchLowStockAlerts]);

  const fetchServices = useCallback(async () => {
    try {
      const { data } = await api.get(`/${getApiPrefix()}/services`, {
        params: { active_only: false }
      });
      const list = data?.services ?? data?.data ?? [];
      setAllServices(Array.isArray(list) ? list : []);
    } catch (err) {
      console.error('Error fetching services:', err);
      setAllServices([]);
    }
  }, []);

  // Measure Services dropdown trigger for portal positioning (Edit SKU form)
  useEffect(() => {
    if (servicesDropdownOpen && servicesTriggerRef.current) {
      const rect = servicesTriggerRef.current.getBoundingClientRect();
      setServicesDropdownRect({ top: rect.bottom + 4, left: rect.left, width: Math.max(rect.width, 280) });
    } else {
      setServicesDropdownRect(null);
    }
  }, [servicesDropdownOpen]);

  // Measure bulk-add Services dropdown trigger for portal (per-row)
  useEffect(() => {
    if (servicesDropdownRow !== null && bulkServicesTriggerRef.current[servicesDropdownRow]) {
      const rect = bulkServicesTriggerRef.current[servicesDropdownRow].getBoundingClientRect();
      setBulkServicesDropdownRect({ top: rect.bottom + 4, left: rect.left, width: Math.max(rect.width, 240) });
    } else {
      setBulkServicesDropdownRect(null);
    }
  }, [servicesDropdownRow]);

  // Measure bulk-add Category dropdown trigger for portal (per-row)
  useEffect(() => {
    if (categoryDropdownRow !== null && bulkCategoryTriggerRef.current[categoryDropdownRow]) {
      const rect = bulkCategoryTriggerRef.current[categoryDropdownRow].getBoundingClientRect();
      setBulkCategoryDropdownRect({ top: rect.bottom + 4, left: rect.left, width: rect.width });
    } else {
      setBulkCategoryDropdownRect(null);
    }
  }, [categoryDropdownRow]);

  useEffect(() => {
    if (activeTab === "skus") {
      fetchSKUs();
      fetchServices();
    } else if (activeTab === "stock") {
      fetchStock();
      fetchLowStockAlerts();
    } else if (activeTab === "purchase-orders") {
      fetchPurchaseOrders();
      fetchWarehouses();
      fetchSKUs(); // Also fetch SKUs for PO creation
    } else if (activeTab === "transfers") {
      fetchStockTransfers();
      fetchSKUs(); // Also fetch SKUs for transfer creation
    } else if (activeTab === "approvals" && isTier1A) {
      fetchPendingApprovals();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, selectedLocation, fetchLowStockAlerts, isTier1A]);

  // ========== SKU Functions ==========
  const fetchSKUs = async (silent = false) => {
    try {
      if (!silent) setSkusLoading(true);
      const { data } = await api.get(`/${getApiPrefix()}/skus`);
      if (data.success) {
        setSKUs(data.skus);
      }
      if (!silent) setSkusLoading(false);
    } catch (err) {
      console.error('Error fetching SKUs:', err);
      setError('Failed to fetch SKUs');
      if (!silent) setSkusLoading(false);
    }
  };

  const handleSKUSubmit = async (e) => {
    e.preventDefault();
    try {
      const formattedData = {
        code: skuFormData.code.trim(),
        name: skuFormData.name.trim(),
        category: skuFormData.category.trim().toLowerCase(),
        brand: skuFormData.brand?.trim() || null,
        description: skuFormData.description?.trim() || null,
        cost: showSkuCost ? (skuFormData.cost ? parseFloat(skuFormData.cost) : null) : (editingSKU ? editingSKU.cost ?? null : null),
        reorder_point: skuFormData.reorder_point ? parseInt(skuFormData.reorder_point) : null,
        min_quantity_ordered: skuFormData.min_quantity_ordered != null && skuFormData.min_quantity_ordered !== '' ? parseFloat(skuFormData.min_quantity_ordered) : null,
        is_priority_item: !!skuFormData.is_priority_item,
        consumption: skuFormData.consumption === "partial" ? "partial" : "absolute",
        unit_of_procurement: skuFormData.unit_of_procurement || "pieces",
        volume_per_unit: skuFormData.volume_per_unit != null && skuFormData.volume_per_unit !== "" ? parseFloat(skuFormData.volume_per_unit) : null,
        weight_per_unit: skuFormData.weight_per_unit != null && skuFormData.weight_per_unit !== "" ? parseFloat(skuFormData.weight_per_unit) : null,
        length_per_unit: skuFormData.length_per_unit != null && skuFormData.length_per_unit !== "" ? parseFloat(skuFormData.length_per_unit) : null,
        per_unit_uom: skuFormData.per_unit_uom?.trim() || null,
        service_ids: Array.isArray(skuFormData.service_ids) ? skuFormData.service_ids.filter(Boolean) : [],
        tax_type_id: skuFormData.tax_type_id || null,
        tax_rate: skuFormData.tax_type_id ? (parseFloat(skuFormData.tax_rate) || 0) : 0
      };
      const formData = buildSkuFormData(formattedData, { imageFile, removeImage });

      if (editingSKU) {
        await api.patch(`/${getApiPrefix()}/skus/${editingSKU.id}`, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      } else {
        await api.post(`/${getApiPrefix()}/skus`, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      }

      fetchSKUs();
      resetSKUForm();
      setShowSKUModal(false);
    } catch (err) {
      console.error('Error saving SKU:', err);
      const errorMessage = err.response?.data?.message || err.response?.data?.error || 'Failed to save SKU';
      showError("Error", errorMessage);
    }
  };

  const handleSKUEdit = (sku) => {
    setEditingSKU(sku);
    setExistingImageFileName(sku.image_file_name || null);
    setImageFile(null);
    setLocalPreviewUrl(null);
    setRemoveImage(false);
    const ids = sku.service_ids ?? (sku.services || []).map(s => s.id ?? s).filter(Boolean);
    setSKUFormData({
      code: sku.code || "",
      name: sku.name || "",
      category: sku.category || "",
      brand: sku.brand || "",
      description: sku.description || "",
      cost: sku.cost || 0,
      reorder_point: sku.reorder_point || 0,
      min_quantity_ordered: sku.min_quantity_ordered ?? "",
      is_priority_item: !!sku.is_priority_item,
      consumption: sku.consumption === "partial" ? "partial" : "absolute",
      unit_of_procurement: sku.unit_of_procurement || "pieces",
      volume_per_unit: sku.volume_per_unit ?? "",
      weight_per_unit: sku.weight_per_unit ?? "",
      length_per_unit: sku.length_per_unit ?? "",
      per_unit_uom: sku.per_unit_uom || "",
      service_ids: Array.isArray(ids) ? ids : [],
      tax_type_id: sku.tax_type_id || "",
      tax_rate: sku.tax_rate || 0
    });
    setSkuModalMode("multiple");
    setShowSKUModal(true);
  };



  const resetSKUForm = () => {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setSKUFormData({
      code: "",
      name: "",
      category: "",
      brand: "",
      description: "",
      cost: 0,
      reorder_point: 0,
      min_quantity_ordered: null,
      is_priority_item: false,
      consumption: "absolute",
      unit_of_procurement: "pieces",
      volume_per_unit: null,
      weight_per_unit: null,
      length_per_unit: null,
      per_unit_uom: "",
      service_ids: [],
      tax_type_id: "",
      tax_rate: 0
    });
    setEditingSKU(null);
    setCategorySearchTerm("");
    setCategoryDropdownOpen(false);
    setServicesDropdownOpen(false);
    setServicesSearchTerm("");
    setServicesDropdownRow(null);
    setCategoryDropdownRow(null);
    setCategoryBulkSearchTerm("");
    setSkuModalMode("multiple");
    setBulkSkus([{
      code: "",
      name: "",
      category: "",
      brand: "",
      description: "",
      cost: 0,
      reorder_point: 0,
      min_quantity_ordered: null,
      is_priority_item: false,
      consumption: "absolute",
      unit_of_procurement: "pieces",
      volume_per_unit: null,
      weight_per_unit: null,
      length_per_unit: null,
      per_unit_uom: "",
      service_ids: [],
      tax_type_id: "",
      tax_rate: 0
    }]);
    setUploadedFileData(null);
    setImageFile(null);
    setLocalPreviewUrl(null);
    setRemoveImage(false);
    setExistingImageFileName(null);
  };

  // ========== Bulk SKU Functions ==========
  const parseCSV = (text) => {
    const lines = text.split(/\r?\n/).filter(line => line.trim());
    if (lines.length < 2) return [];

    // Simple CSV parser that handles quoted fields
    const parseCSVLine = (line) => {
      const result = [];
      let current = '';
      let inQuotes = false;

      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') {
          inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
          result.push(current.trim());
          current = '';
        } else {
          current += char;
        }
      }
      result.push(current.trim());
      return result;
    };

    // Parse header
    const headers = parseCSVLine(lines[0]).map(h => h.replace(/^"|"$/g, '').trim().toLowerCase());

    // Find column indices
    const codeIdx = headers.findIndex(h => h.includes('code') || h.includes('sku'));
    const nameIdx = headers.findIndex(h => h.includes('name') || h.includes('product'));
    const categoryIdx = headers.findIndex(h => h.includes('category'));
    const brandIdx = headers.findIndex(h => h.includes('brand'));
    const descriptionIdx = headers.findIndex(h => h.includes('description'));
    const costIdx = headers.findIndex(h => h.includes('cost') || h.includes('price'));
    const reorderIdx = headers.findIndex(h => h.includes('reorder') || h.includes('reorder_point'));
    const minQtyIdx = headers.findIndex(h => h.includes('min_quantity') || h.includes('min qty') || h.includes('min_quantity_ordered'));
    const priorityIdx = headers.findIndex(h => h.includes('priority') || h.includes('is_priority'));
    const consumptionIdx = headers.findIndex(h => h.includes('consumption'));
    const uopIdx = headers.findIndex(h => h.includes('unit of procurement') || h.includes('unit_of_procurement') || h === 'uop');
    const volPerUnitIdx = headers.findIndex(h => h.includes('volume per unit') || h.includes('volume_per_unit'));
    const wtPerUnitIdx = headers.findIndex(h => h.includes('weight per unit') || h.includes('weight_per_unit'));
    const lenPerUnitIdx = headers.findIndex(h => h.includes('length per unit') || h.includes('length_per_unit'));
    const perUnitUomIdx = headers.findIndex(h => h.includes('per-unit uom') || h.includes('per_unit_uom') || h.includes('per unit uom'));
    const servicesIdx = headers.findIndex(h => h.includes('service_ids') || h.includes('service ids') || h.includes('services'));
    const taxTypeIdx = headers.findIndex(h => h.includes('tax_type_id') || h.includes('tax type id') || h.includes('tax type'));
    const taxRateIdx = headers.findIndex(h => h.includes('tax_rate') || h.includes('tax rate'));

    if (codeIdx === -1 || nameIdx === -1) {
      throw new Error('CSV must contain "Code" (or "SKU") and "Name" columns');
    }

    const parsed = [];
    for (let i = 1; i < lines.length; i++) {
      const values = parseCSVLine(lines[i]).map(v => v.replace(/^"|"$/g, '').trim());
      if (values.length === 0) continue;

      const code = values[codeIdx] || '';
      const name = values[nameIdx] || '';

      if (!code || !name) continue;

      const consumptionVal = consumptionIdx >= 0 ? (values[consumptionIdx] || '').toLowerCase() : '';
      const serviceIdsRaw = servicesIdx >= 0 ? (values[servicesIdx] || '') : '';
      const serviceIds = serviceIdsRaw
        ? serviceIdsRaw
            .split(/[|,;]/)
            .map(v => parseInt(String(v).trim(), 10))
            .filter(v => !Number.isNaN(v))
        : [];
      parsed.push({
        code: code,
        name: name,
        category: (values[categoryIdx] || '').toLowerCase(),
        brand: values[brandIdx] || '',
        description: descriptionIdx >= 0 ? (values[descriptionIdx] || '') : '',
        cost: showSkuCost && values[costIdx] ? parseFloat(values[costIdx]) || 0 : 0,
        reorder_point: values[reorderIdx] ? parseInt(values[reorderIdx]) || 0 : 0,
        min_quantity_ordered: minQtyIdx >= 0 && values[minQtyIdx] ? (parseFloat(values[minQtyIdx]) || null) : null,
        is_priority_item: priorityIdx >= 0 && values[priorityIdx] ? (String(values[priorityIdx]).toLowerCase() === 'true' || String(values[priorityIdx]).toLowerCase() === 'yes' || String(values[priorityIdx]) === '1') : false,
        consumption: consumptionVal === 'partial' ? 'partial' : 'absolute',
        unit_of_procurement: uopIdx >= 0 && values[uopIdx] ? values[uopIdx].toLowerCase() : 'pieces',
        volume_per_unit: volPerUnitIdx >= 0 && values[volPerUnitIdx] ? (parseFloat(values[volPerUnitIdx]) || null) : null,
        weight_per_unit: wtPerUnitIdx >= 0 && values[wtPerUnitIdx] ? (parseFloat(values[wtPerUnitIdx]) || null) : null,
        length_per_unit: lenPerUnitIdx >= 0 && values[lenPerUnitIdx] ? (parseFloat(values[lenPerUnitIdx]) || null) : null,
        per_unit_uom: perUnitUomIdx >= 0 ? (values[perUnitUomIdx] || '') : '',
        service_ids: serviceIds,
        tax_type_id: taxTypeIdx >= 0 ? String(values[taxTypeIdx] || '').trim() : '',
        tax_rate: taxRateIdx >= 0 && values[taxRateIdx] ? (parseFloat(values[taxRateIdx]) || 0) : 0
      });
    }
    return parsed;
  };

  const parseExcel = async (file) => {
    try {
      // Dynamic import for xlsx library - handle gracefully if not available
      let XLSX;
      try {
        XLSX = await import('xlsx');
      } catch {
        throw new Error('Excel parsing requires xlsx library. Please install it: npm install xlsx');
      }

      const reader = new FileReader();

      return new Promise((resolve, reject) => {
        reader.onload = (e) => {
          try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
            const jsonData = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });

            if (jsonData.length < 2) {
              resolve([]);
              return;
            }

            // Parse header
            const headers = jsonData[0].map(h => String(h || '').trim().toLowerCase());

            // Find column indices
            const codeIdx = headers.findIndex(h => h.includes('code') || h.includes('sku'));
            const nameIdx = headers.findIndex(h => h.includes('name') || h.includes('product'));
            const categoryIdx = headers.findIndex(h => h.includes('category'));
            const brandIdx = headers.findIndex(h => h.includes('brand'));
            const descriptionIdx = headers.findIndex(h => h.includes('description'));
            const costIdx = headers.findIndex(h => h.includes('cost') || h.includes('price'));
            const reorderIdx = headers.findIndex(h => h.includes('reorder') || h.includes('reorder_point'));
            const minQtyIdx = headers.findIndex(h => h.includes('min_quantity') || h.includes('min qty') || h.includes('min_quantity_ordered'));
            const priorityIdx = headers.findIndex(h => h.includes('priority') || h.includes('is_priority'));
            const consumptionIdx = headers.findIndex(h => h.includes('consumption'));
            const uopIdx = headers.findIndex(h => h.includes('unit of procurement') || h.includes('unit_of_procurement') || h === 'uop');
            const volPerUnitIdx = headers.findIndex(h => h.includes('volume per unit') || h.includes('volume_per_unit'));
            const wtPerUnitIdx = headers.findIndex(h => h.includes('weight per unit') || h.includes('weight_per_unit'));
            const lenPerUnitIdx = headers.findIndex(h => h.includes('length per unit') || h.includes('length_per_unit'));
            const perUnitUomIdx = headers.findIndex(h => h.includes('per-unit uom') || h.includes('per_unit_uom') || h.includes('per unit uom'));
            const servicesIdx = headers.findIndex(h => h.includes('service_ids') || h.includes('service ids') || h.includes('services'));
            const taxTypeIdx = headers.findIndex(h => h.includes('tax_type_id') || h.includes('tax type id') || h.includes('tax type'));
            const taxRateIdx = headers.findIndex(h => h.includes('tax_rate') || h.includes('tax rate'));

            if (codeIdx === -1 || nameIdx === -1) {
              reject(new Error('Excel file must contain "Code" (or "SKU") and "Name" columns'));
              return;
            }

            const parsed = [];
            for (let i = 1; i < jsonData.length; i++) {
              const row = jsonData[i];
              if (!row || row.length === 0) continue;

              const code = String(row[codeIdx] || '').trim();
              const name = String(row[nameIdx] || '').trim();

              if (!code || !name) continue;

              const consumptionVal = consumptionIdx >= 0 ? String(row[consumptionIdx] || '').trim().toLowerCase() : '';
              const serviceIdsRaw = servicesIdx >= 0 ? String(row[servicesIdx] || '').trim() : '';
              const serviceIds = serviceIdsRaw
                ? serviceIdsRaw
                    .split(/[|,;]/)
                    .map(v => parseInt(String(v).trim(), 10))
                    .filter(v => !Number.isNaN(v))
                : [];
              parsed.push({
                code: code,
                name: name,
                category: String(row[categoryIdx] || '').trim().toLowerCase(),
                brand: String(row[brandIdx] || '').trim() || null,
                description: descriptionIdx >= 0 ? String(row[descriptionIdx] || '').trim() : '',
                cost: showSkuCost && row[costIdx] !== undefined && row[costIdx] !== null ? (parseFloat(row[costIdx]) || 0) : 0,
                reorder_point: row[reorderIdx] !== undefined && row[reorderIdx] !== null ? (parseInt(row[reorderIdx]) || 0) : 0,
                min_quantity_ordered: minQtyIdx >= 0 && row[minQtyIdx] !== undefined && row[minQtyIdx] !== null && String(row[minQtyIdx]).trim() !== '' ? (parseFloat(row[minQtyIdx]) || null) : null,
                is_priority_item: priorityIdx >= 0 && row[priorityIdx] !== undefined && row[priorityIdx] !== null ? (String(row[priorityIdx]).toLowerCase() === 'true' || String(row[priorityIdx]).toLowerCase() === 'yes' || String(row[priorityIdx]) === '1') : false,
                consumption: consumptionVal === 'partial' ? 'partial' : 'absolute',
                unit_of_procurement: uopIdx >= 0 && row[uopIdx] != null ? String(row[uopIdx]).trim().toLowerCase() : 'pieces',
                volume_per_unit: volPerUnitIdx >= 0 && row[volPerUnitIdx] != null && String(row[volPerUnitIdx]).trim() !== '' ? (parseFloat(row[volPerUnitIdx]) || null) : null,
                weight_per_unit: wtPerUnitIdx >= 0 && row[wtPerUnitIdx] != null && String(row[wtPerUnitIdx]).trim() !== '' ? (parseFloat(row[wtPerUnitIdx]) || null) : null,
                length_per_unit: lenPerUnitIdx >= 0 && row[lenPerUnitIdx] != null && String(row[lenPerUnitIdx]).trim() !== '' ? (parseFloat(row[lenPerUnitIdx]) || null) : null,
                per_unit_uom: perUnitUomIdx >= 0 ? String(row[perUnitUomIdx] || '').trim() : '',
                service_ids: serviceIds,
                tax_type_id: taxTypeIdx >= 0 ? String(row[taxTypeIdx] || '').trim() : '',
                tax_rate: taxRateIdx >= 0 && row[taxRateIdx] !== undefined && row[taxRateIdx] !== null && String(row[taxRateIdx]).trim() !== '' ? (parseFloat(row[taxRateIdx]) || 0) : 0
              });
            }
            resolve(parsed);
          } catch (err) {
            reject(err);
          }
        };
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsArrayBuffer(file);
      });
    } catch (err) {
      console.error('Error parsing Excel:', err);
      throw err;
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const fileName = file.name.toLowerCase();
    let parsedData = [];

    try {
      if (fileName.endsWith('.csv')) {
        const text = await file.text();
        parsedData = parseCSV(text);
      } else if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
        parsedData = await parseExcel(file);
      } else {
        showError("Invalid File", 'Please upload a CSV or Excel file (.csv, .xlsx, .xls)');
        return;
      }

      if (parsedData.length === 0) {
        showError("No Data Found", `No valid data found in the file. Please check the format.\n\nRequired columns: Code (or SKU), Name, Category\nOptional columns: ${[
          'Brand',
          'Description',
          'Service IDs',
          showSkuCost ? 'Cost' : null,
          'Reorder Point',
          'Min Quantity Ordered',
          'Is Priority Item',
          'Consumption',
          'Tax Type ID',
          'Tax Rate'
        ].filter(Boolean).join(', ')}`);
        return;
      }

      setUploadedFileData({ fileName: file.name, count: parsedData.length });
      setBulkSkus(parsedData.map(p => ({ ...p, service_ids: p.service_ids ?? [], tax_type_id: p.tax_type_id ?? "", tax_rate: p.tax_rate ?? 0 })));
      setSkuModalMode("multiple");
    } catch (err) {
      console.error('Error parsing file:', err);
      showError("Parse Error", 'Error parsing file: ' + (err.message || 'Unknown error') + '\n\nPlease ensure your file has the required columns: Code (or SKU), Name, Category');
    }

    // Reset file input
    e.target.value = '';
  };

  const downloadSkuUploadTemplate = () => {
    const templateHeaders = [
      'Code*',
      'Name*',
      'Category*',
      'Brand (optional)',
      'Description (optional)',
      'Service IDs (optional)',
      ...(showSkuCost ? ['Cost (optional)'] : []),
      'Reorder Point (optional)',
      'Min Quantity Ordered (optional)',
      'Is Priority Item (optional)',
      'Consumption (optional)',
      'Unit of Procurement (optional)',
      'Volume Per Unit (optional)',
      'Weight Per Unit (optional)',
      'Length Per Unit (optional)',
      'Per-Unit UoM (optional)',
      'Tax Type ID (optional)',
      'Tax Rate (optional)'
    ];

    const sampleRow = [
      'CC1001',
      'Engine Oil 1L',
      'lubricants',
      'Castrol',
      'Premium synthetic engine oil',
      '3|7',
      '450',
      '12',
      '6',
      'false',
      'absolute',
      'pieces',
      '0.5',
      '',
      '',
      'litre',
      '',
      '18'
    ];

    const csvRows = [templateHeaders, sampleRow];
    const csvContent = csvRows
      .map((row) => row.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'sku-upload-template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  };

  const addBulkSKU = () => {
    setBulkSkus([...bulkSkus, {
      code: "",
      name: "",
      category: "",
      brand: "",
      description: "",
      cost: 0,
      reorder_point: 0,
      min_quantity_ordered: null,
      is_priority_item: false,
      consumption: "absolute",
      unit_of_procurement: "pieces",
      volume_per_unit: null,
      weight_per_unit: null,
      length_per_unit: null,
      per_unit_uom: "",
      service_ids: [],
      tax_type_id: "",
      tax_rate: 0
    }]);
  };

  const removeBulkSKU = (index) => {
    setBulkSkus(bulkSkus.filter((_, i) => i !== index));
  };

  const updateBulkSKU = (index, field, value) => {
    const updated = [...bulkSkus];
    updated[index] = { ...updated[index], [field]: value };
    setBulkSkus(updated);
  };

  const handleBulkSKUSubmit = async (e) => {
    e.preventDefault();

    if (bulkSkus.length === 0) {
      showError("Validation Error", 'Please add at least one SKU');
      return;
    }

    // Validate all SKUs
    const invalidSkus = bulkSkus.filter(sku => !sku.name.trim() || !sku.category.trim());
    if (invalidSkus.length > 0) {
      showError("Validation Error", 'Please fill in Name and Category for all SKUs');
      return;
    }

    try {
      setUploadingSkus(true);

      // Create all SKUs
      const promises = bulkSkus.map(sku => {
      const selectedTax = taxRates.find(t => String(t.id) === String(sku.tax_type_id));
        const formattedData = {
          code: sku.code.trim(),
          name: sku.name.trim(),
          category: sku.category.trim().toLowerCase(),
          brand: sku.brand?.trim() || null,
          description: sku.description?.trim() || null,
          cost: showSkuCost && sku.cost != null && sku.cost !== "" ? parseFloat(sku.cost) : null,
          reorder_point: sku.reorder_point != null && sku.reorder_point !== '' ? parseInt(sku.reorder_point) : null,
          min_quantity_ordered: sku.min_quantity_ordered != null && sku.min_quantity_ordered !== '' ? parseFloat(sku.min_quantity_ordered) : null,
          is_priority_item: !!sku.is_priority_item,
          consumption: sku.consumption === "partial" ? "partial" : "absolute",
          unit_of_procurement: sku.unit_of_procurement || "pieces",
          volume_per_unit: sku.volume_per_unit != null && sku.volume_per_unit !== '' ? parseFloat(sku.volume_per_unit) : null,
          weight_per_unit: sku.weight_per_unit != null && sku.weight_per_unit !== '' ? parseFloat(sku.weight_per_unit) : null,
          length_per_unit: sku.length_per_unit != null && sku.length_per_unit !== '' ? parseFloat(sku.length_per_unit) : null,
          per_unit_uom: sku.per_unit_uom?.trim() || null,
          service_ids: Array.isArray(sku.service_ids) ? sku.service_ids.filter(Boolean) : [],
          tax_type_id: sku.tax_type_id || null,
          tax_rate: selectedTax ? selectedTax.rate : (parseFloat(sku.tax_rate) || 0)
        };

        return api.post(`/${getApiPrefix()}/skus`, formattedData);
      });

      const results = await Promise.allSettled(promises);

      // Count successes and failures
      const successful = results.filter(r => r.status === 'fulfilled').length;
      const failed = results.filter(r => r.status === 'rejected').length;

      if (successful > 0) {
        fetchSKUs();
      }

      if (failed > 0) {
        const errors = results
          .filter(r => r.status === 'rejected')
          .map(r => r.reason?.response?.data?.message || r.reason?.message || 'Unknown error')
          .join('\n');
        showError("Partial Success", `${successful} SKU(s) created successfully. ${failed} failed:\n${errors}`);
      } else {
        showSuccess("Success", `${successful} SKU(s) created successfully!`);
      }

      resetSKUForm();
      setShowSKUModal(false);
    } catch (err) {
      console.error('Error creating bulk SKUs:', err);
      showError("Error", 'Failed to create SKUs: ' + (err.response?.data?.message || err.message));
    } finally {
      setUploadingSkus(false);
    }
  };

  // ========== Stock Functions ==========
  const fetchStock = async (silent = false) => {
    try {
      if (!silent) setStockLoading(true);
      const params = selectedLocation ? `?location_id=${selectedLocation}` : '';
      const { data } = await api.get(`/${getApiPrefix()}/stock${params}`);
      if (data.success) {
        setStock(data.stock);
      }
      if (!silent) setStockLoading(false);
    } catch (err) {
      console.error('Error fetching stock:', err);
      setError('Failed to fetch stock');
      if (!silent) setStockLoading(false);
    }
  };

  const handleStockHistoryClick = async (item) => {
    setSelectedStockItem(item);
    setShowStockHistoryModal(true);
    setStockHistory([]);
    setStockHistoryLoading(true);
    try {
      const { data } = await api.get(`/${getApiPrefix()}/stock/${item.id}/history`);
      if (data.success) setStockHistory(data.history || []);
      else setStockHistory([]);
    } catch (err) {
      console.error("Error fetching stock history:", err);
      setStockHistory([]);
    } finally {
      setStockHistoryLoading(false);
    }
  };

  // ========== Stock Update Functions ==========
  const openMonthlyUpdateForm = async () => {
    if (!selectedLocation) {
      showError("Validation Error", 'Please select a location first');
      return;
    }

    try {
      setMonthlyUpdatePreparing(true);

      // Fetch current stock for the location
      const { data: stockData } = await api.get(
        `/${getApiPrefix()}/stock/location/${selectedLocation}`,
        { timeout: BULK_STOCK_UPDATE_TIMEOUT_MS }
      );

      // Fetch all SKUs
      const { data: skusData } = await api.get(`/${getApiPrefix()}/skus`, {
        timeout: BULK_STOCK_UPDATE_TIMEOUT_MS,
      });

      if (stockData.success && skusData.success) {
        // Create update form with pre-filled data
        const updateForm = skusData.skus.map(sku => {
          const existingStock = stockData.stock.find(s => s.sku_id === sku.id);
          return {
            sku_id: sku.id,
            sku_code: sku.code,
            sku_name: sku.name,
            current_on_hand: existingStock?.on_hand || 0,
            new_on_hand: existingStock?.on_hand || 0
          };
        });

        setMonthlyUpdateData(updateForm);
        setUpdateLocationId(selectedLocation);
        setShowMonthlyUpdateModal(true);
      }
      setMonthlyUpdatePreparing(false);
    } catch (err) {
      console.error('Error preparing stock update:', err);
      showError("Error", 'Failed to prepare stock update form');
      setMonthlyUpdatePreparing(false);
    }
  };

  const handleMonthlyUpdateSubmit = async () => {
    if (monthlyUpdateSubmitting) return;

    try {
      setMonthlyUpdateSubmitting(true);

      const stock_updates = monthlyUpdateData
        .filter((item) => parseFloat(item.new_on_hand) !== parseFloat(item.current_on_hand))
        .map((item) => ({
          sku_id: item.sku_id,
          on_hand: parseFloat(item.new_on_hand),
        }));

      if (stock_updates.length === 0) {
        showSuccess("Success", "No stock quantity changes to submit.");
        setShowMonthlyUpdateModal(false);
        setMonthlyUpdateSearchTerm("");
        return;
      }

      await api.post(
        `/${getApiPrefix()}/stock/bulk-update`,
        {
          location_id: updateLocationId,
          stock_updates,
          form_date: new Date().toISOString(),
        },
        { timeout: BULK_STOCK_UPDATE_TIMEOUT_MS }
      );

      showSuccess("Success", "Stock update completed successfully!");
      setShowMonthlyUpdateModal(false);
      setMonthlyUpdateSearchTerm("");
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
      setMonthlyUpdateSubmitting(false);
    }
  };

  const parseStockAddonExcel = async (file) => {
    let XLSX;
    try {
      XLSX = await import('xlsx');
    } catch {
      throw new Error('Excel parsing requires xlsx library. Please install it: npm install xlsx');
    }

    const reader = new FileReader();

    return new Promise((resolve, reject) => {
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target.result);
          const workbook = XLSX.read(data, { type: 'array' });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          const jsonData = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });

          if (jsonData.length < 2) {
            resolve([]);
            return;
          }

          const headers = jsonData[0].map(h => String(h || '').trim().toLowerCase());
          const codeIdx = headers.findIndex(h => h.includes('code') || h.includes('sku'));
          const nameIdx = headers.findIndex(h => h.includes('name'));
          const qtyIdx = headers.findIndex(h => h.includes('quantity') || h.includes('qty'));

          if (codeIdx === -1 || qtyIdx === -1) {
            reject(new Error('Excel file must contain "SKU Code" and "Quantity" columns'));
            return;
          }

          const parsed = [];
          for (let i = 1; i < jsonData.length; i++) {
            const row = jsonData[i];
            if (!row || row.length === 0) continue;

            const sku_code = String(row[codeIdx] || '').trim();
            const sku_name = nameIdx >= 0 ? String(row[nameIdx] || '').trim() : '';
            const quantity = parseFloat(row[qtyIdx]);

            if (!sku_code) continue;

            parsed.push({
              sku_code,
              sku_name,
              quantity: Number.isFinite(quantity) ? quantity : 0,
            });
          }

          resolve(parsed);
        } catch (parseErr) {
          reject(parseErr);
        }
      };
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsArrayBuffer(file);
    });
  };

  const downloadStockAddonTemplate = async () => {
    try {
      setStockAddonDownloading(true);
      let skuRows = skus;
      if (!skuRows.length) {
        const { data } = await api.get(`/${getApiPrefix()}/skus`);
        if (data.success) skuRows = data.skus || [];
      }
      if (!skuRows.length) {
        showError("No SKUs", "No SKUs found to include in the template.");
        return;
      }

      const XLSX = await import('xlsx');
      const sheetData = [
        ['SKU Code', 'SKU Name', 'Quantity'],
        ...skuRows.map((sku) => [sku.code, sku.name, 0]),
      ];
      const ws = XLSX.utils.aoa_to_sheet(sheetData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Stock Addon');
      XLSX.writeFile(wb, 'stock-addon-template.xlsx');
    } catch (err) {
      console.error('Error downloading stock addon template:', err);
      showError("Error", err.message || 'Failed to download template');
    } finally {
      setStockAddonDownloading(false);
    }
  };

  const handleStockAddonFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const fileName = file.name.toLowerCase();
    if (!fileName.endsWith('.xlsx') && !fileName.endsWith('.xls')) {
      showError("Invalid File", 'Please upload an Excel file (.xlsx or .xls)');
      e.target.value = '';
      return;
    }

    try {
      const parsed = await parseStockAddonExcel(file);
      if (!parsed.length) {
        showError("Empty File", 'No valid rows found in the uploaded file.');
        return;
      }
      setStockAddonData(parsed);
      setStockAddonUploadFileName(file.name);
      showSuccess("File Loaded", `${parsed.length} SKU row(s) loaded from ${file.name}`);
    } catch (err) {
      console.error('Error parsing stock addon file:', err);
      showError("Parse Error", err.message || 'Failed to parse Excel file');
    }

    e.target.value = '';
  };

  const openStockAddonModal = () => {
    if (!canUseStockAddon) {
      showError("Access Denied", "Stock addon is only available for Tier 1, Tier 1A, and Tier 2 users.");
      return;
    }
    setStockAddonData([]);
    setStockAddonLocationId(selectedLocation || "");
    setStockAddonUploadFileName("");
    setShowStockAddonModal(true);
    if (!skus.length) {
      fetchSKUs(true);
    }
  };

  const handleStockAddonSubmit = async () => {
    if (!canUseStockAddon) {
      showError("Access Denied", "Stock addon is only available for Tier 1, Tier 1A, and Tier 2 users.");
      return;
    }

    if (!stockAddonLocationId) {
      showError("Validation Error", 'Please select a location');
      return;
    }

    const updates = stockAddonResolvedRows;
    if (!updates.length) {
      showError("Validation Error", 'No quantities to apply. Enter quantities greater than 0 in the Excel file.');
      return;
    }

    try {
      setStockAddonSubmitting(true);
      const { data } = await api.post(
        `/${getApiPrefix()}/stock/stock-addon`,
        {
          location_id: stockAddonLocationId,
          stock_addons: updates.map((item) => ({
            sku_code: item.sku_code,
            sku_name: item.sku_name || item.matchedSku?.name || "",
            quantity: parseFloat(item.quantity),
          })),
        },
        { timeout: BULK_STOCK_UPDATE_TIMEOUT_MS }
      );

      if (data.updated > 0) {
        showSuccess("Success", data.message || 'Stock addon completed successfully!');
        setShowStockAddonModal(false);
        setStockAddonData([]);
        setStockAddonLocationId("");
        setStockAddonUploadFileName("");
        fetchStock();
        fetchSKUs();
        fetchLowStockAlerts();
      } else {
        showError("Error", data.message || 'Stock addon failed');
      }
    } catch (err) {
      console.error('Error submitting stock addon:', err);
      const apiMessage = err.response?.data?.message;
      if (err.response?.status === 403) {
        showError("Access Denied", apiMessage || "Stock addon is only available for Tier 1, Tier 1A, and Tier 2 users.");
      } else {
        showError("Error", apiMessage || 'Failed to apply stock addon');
      }
    } finally {
      setStockAddonSubmitting(false);
    }
  };

  const stockAddonResolvedRows = useMemo(
    () =>
      stockAddonData
        .filter((item) => Number(item.quantity) > 0)
        .map((item) => {
          const match = findStockAddonSkuMatch(item, skus);
          return {
            ...item,
            isNewSku: !match,
            matchedBy: match?.matchedBy || null,
            matchedSku: match?.sku || null,
          };
        }),
    [stockAddonData, skus]
  );

  const stockAddonNewSkuRows = useMemo(
    () => stockAddonResolvedRows.filter((item) => item.isNewSku),
    [stockAddonResolvedRows]
  );

  const stockAddonExistingSkuRows = useMemo(
    () => stockAddonResolvedRows.filter((item) => !item.isNewSku),
    [stockAddonResolvedRows]
  );

  // ========== Purchase Order (Warehouse Order) Functions ==========
  const fetchPurchaseOrders = async (silent = false) => {
    try {
      if (!silent) setPurchaseOrdersLoading(true);
      const { data } = await api.get(`/${getApiPrefix()}/internal-orders`);
      if (data.success) {
        setPurchaseOrders(data.internal_orders || []);
      }
      if (!silent) setPurchaseOrdersLoading(false);
    } catch (err) {
      console.error('Error fetching warehouse orders:', err);
      if (!silent) setPurchaseOrdersLoading(false);
    }
  };

  const fetchWarehouses = async () => {
    try {
      const { data } = await api.get(`/${getApiPrefix()}/locations/warehouses`);
      if (data.success) {
        setWarehouses(data.warehouses || []);
      }
    } catch (err) {
      console.error('Error fetching warehouses:', err);
    }
  };

  const fetchPriorityPricing = async (warehouseId) => {
    if (!warehouseId) { setPriorityPricingOptions([]); setSelectedPriorityPricing(null); return; }
    try {
      const { data } = await api.get(`/${getApiPrefix()}/internal-orders/warehouse/${warehouseId}/priority-pricing`);
      if (data.success) {
        const pricing = data.pricing || [];
        setPriorityPricingOptions(pricing);
        const normalPricing = pricing.find(p => p.priority_key === 'normal') || pricing[0] || null;
        setSelectedPriorityPricing(normalPricing);
        if (normalPricing) {
          setPOFormData(prev => ({ ...prev, priority: normalPricing.priority_key }));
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
          const { data: orderData } = await api.get(
            `/${getApiPrefix()}/internal-orders/${orderId}`
          );
          const order = orderData.internal_order;
          const receivedItems = (order?.internal_order_items || []).map(item => ({
            id: item.id,
            sku_id: item.sku_id,
            received_qty: item.shipped_qty || item.approved_qty || item.requested_qty
          }));
          await api.post(
            `/${getApiPrefix()}/internal-orders/${orderId}/receive`,
            { received_items: receivedItems }
          );
          showSuccess("Success", 'Order received and stock updated!');
          fetchPurchaseOrders();
        } catch (err) {
          console.error('Error receiving order:', err);
          showError("Error", err.response?.data?.message || 'Failed to receive order');
        }
      }
    );
  };

  const handleApprovePO = (poId) => {
    const confirmTitle = isTier1A ? "Approve Order" : "Submit for Approval";
    const confirmMsg = isTier1A
      ? "This order will be directly approved and sent to the warehouse. Continue?"
      : "This order will be sent to Tier 1A for final approval before going to the warehouse. Continue?";
    requestConfirmation(
      confirmTitle,
      confirmMsg,
      async () => {
        try {
          await api.post(`/${getApiPrefix()}/internal-orders/${poId}/approve-tier1`, {});
          showSuccess("Success", isTier1A ? 'Order approved and sent to warehouse!' : 'Order sent to Tier 1A for approval!');
          fetchPurchaseOrders();
        } catch (err) {
          console.error('Error approving order:', err);
          showError("Error", err.response?.data?.message || 'Failed to submit order for approval');
        }
      },
      "success"
    );
  };

  const handleReceiveGoods = async (poId) => {
    try {
      // Fetch full PO details with items
      const { data } = await api.get(`/${getApiPrefix()}/purchase-orders/${poId}`);

      if (data.success && data.purchase_order) {
        const po = data.purchase_order;

        // Initialize received items with ordered quantities
        const items = (po.po_items || []).map(item => ({
          sku_id: item.sku_id || item.skus?.id,
          qty_ordered: Number(item.qty) || 0,
          qty_received: Number(item.qty) || 0, // Default to ordered quantity, user can adjust
          sku: item.skus || {}
        }));

        setSelectedPOForReceipt(po);
        setReceiveGoodsItems(items);
        setReceiveGoodsLocation(selectedLocation || (locations.length > 0 ? locations[0].id : ""));
        setReceiveGoodsNotes("");
        setShowReceiveGoodsModal(true);
      } else {
        showError("Error", 'Failed to load purchase order details');
      }
    } catch (err) {
      console.error('Error loading PO for receipt:', err);
      showError("Error", err.response?.data?.message || 'Failed to load purchase order');
    }
  };

  const handleReceiveGoodsSubmit = async (e) => {
    e.preventDefault();

    if (!receiveGoodsLocation) {
      showError("Validation Error", 'Please select a location');
      return;
    }

    if (receiveGoodsItems.length === 0) {
      showError("Validation Error", 'No items to receive');
      return;
    }

    // Validate all items have valid received quantities
    const invalidItems = receiveGoodsItems.filter(item => {
      const qty = parseFloat(item.qty_received);
      const hasValidQty = !isNaN(qty) && qty > 0;
      const hasSkuId = item.sku_id || item.sku?.id;
      return !hasValidQty || !hasSkuId;
    });

    if (invalidItems.length > 0) {
      showError("Validation Error", 'Please enter valid received quantities for all items');
      return;
    }

    try {
      setReceivingGoods(true);

      // Prepare received items for API
      const received_items = receiveGoodsItems.map(item => ({
        sku_id: item.sku_id || item.sku?.id,
        qty_received: parseFloat(item.qty_received)
      }));

      const { data } = await api.post(`/${getApiPrefix()}/goods-receipts/receive`, {
        po_id: selectedPOForReceipt.id,
        location_id: receiveGoodsLocation,
        received_items: received_items,
        notes: receiveGoodsNotes || undefined
      });

      if (data.success) {
        showSuccess("Success", 'Goods received and stock updated successfully!');
        setShowReceiveGoodsModal(false);
        setSelectedPOForReceipt(null);
        setReceiveGoodsItems([]);
        setReceiveGoodsNotes("");
        // Refresh data
        await fetchPurchaseOrders();
        await fetchStock();
        await fetchLowStockAlerts();
      } else {
        showError("Error", data.message || 'Failed to receive goods');
      }
    } catch (err) {
      console.error('Error receiving goods:', err);
      showError("Error", err.response?.data?.message || 'Failed to receive goods');
    } finally {
      setReceivingGoods(false);
    }
  };

  const updateReceivedQuantity = (index, qty) => {
    const updated = [...receiveGoodsItems];
    updated[index].qty_received = parseFloat(qty) || 0;
    setReceiveGoodsItems(updated);
  };

  const closeReceiveGoodsModal = () => {
    setShowReceiveGoodsModal(false);
    setSelectedPOForReceipt(null);
    setReceiveGoodsItems([]);
    setReceiveGoodsLocation("");
    setReceiveGoodsNotes("");
  };

  const handlePOSubmit = async (e) => {
    e.preventDefault();

    if (!poFormData.requesting_location_id) {
      showError("Validation Error", 'Please select a requesting location');
      return;
    }
    const warehouseId = poFormData.warehouse_id;
    if (!warehouseId) {
      showError("Validation Error", 'Please select a warehouse');
      return;
    }
    if (poFormData.items.length === 0) {
      showError("Validation Error", 'Please add at least one item to the order');
      return;
    }

    const invalidItems = poFormData.items.filter(item => !item.sku_id);
    if (invalidItems.length > 0) {
      showError("Validation Error", 'Please select SKUs for all items');
      return;
    }

    try {
      const subtotalCost = poFormData.items.reduce((sum, it) => sum + (parseDecimalQty(it.qty, 0) * (parseFloat(it.unit_price) || 0)), 0);
      const taxTotal = poFormData.items.reduce((sum, it) => {
        const currentSKU = skus.find(s => s.id === it.sku_id);
        const taxRate = it.tax_rate ?? currentSKU?.tax_rate ?? 0;
        const cost = parseDecimalQty(it.qty, 0) * (parseFloat(it.unit_price) || 0);
        return sum + (cost * (parseFloat(taxRate) || 0) / 100);
      }, 0);
      const baseTotal = subtotalCost + taxTotal;

      let priorityChargeAmt = 0;
      if (selectedPriorityPricing && Number(selectedPriorityPricing.extra_charge) > 0) {
        priorityChargeAmt = selectedPriorityPricing.charge_type === 'percent'
          ? (subtotalCost * Number(selectedPriorityPricing.extra_charge) / 100)
          : Number(selectedPriorityPricing.extra_charge);
      }
      const total_amount = baseTotal + priorityChargeAmt;

      await api.post(`/${getApiPrefix()}/internal-orders`, {
        requesting_location_id: poFormData.requesting_location_id,
        fulfilling_location_id: warehouseId,
        requested_delivery_date: poFormData.expected_date || null,
        priority: poFormData.priority || 'normal',
        priority_pricing_id: selectedPriorityPricing?.id || null,
        priority_charge: priorityChargeAmt,
        total_amount,
        items: poFormData.items.map(item => {
          const skuRow = skus.find(s => s.id === item.sku_id);
          const perUnit = getPerUnitPayload(skuRow, item);
          return {
            sku_id: item.sku_id,
            requested_qty: parseFloat(item.qty) || parseDecimalQty(item.qty, 0),
            unit_cost: parseFloat(item.unit_price) || 0,
            ...(perUnit || {}),
          };
        })
      });

      showSuccess("Success", 'Order to warehouse created successfully!');
      setShowPOModal(false);
      resetPOForm();
      fetchPurchaseOrders();
    } catch (err) {
      console.error('Error creating warehouse order:', err);
      showError("Error", err.response?.data?.message || 'Failed to create warehouse order');
    }
  };

  const removePOItem = (index) => {
    const updatedItems = poFormData.items.filter((_, i) => i !== index);
    setPOFormData({ ...poFormData, items: updatedItems });
    // Clear search term for removed item
    const updatedSearchTerms = { ...poSkuSearchTerm };
    delete updatedSearchTerms[index];
    // Reindex remaining search terms
    const reindexed = {};
    Object.keys(updatedSearchTerms).forEach(key => {
      const oldIndex = parseInt(key);
      if (oldIndex < index) {
        reindexed[oldIndex] = updatedSearchTerms[oldIndex];
      } else if (oldIndex > index) {
        reindexed[oldIndex - 1] = updatedSearchTerms[oldIndex];
      }
    });
    setPOSkuSearchTerm(reindexed);
    // Clear dropdown state for removed item
    const updatedDropdowns = { ...poSkuDropdownOpen };
    delete updatedDropdowns[index];
    // Reindex remaining dropdown states
    const reindexedDropdowns = {};
    Object.keys(updatedDropdowns).forEach(key => {
      const oldIndex = parseInt(key);
      if (oldIndex < index) {
        reindexedDropdowns[oldIndex] = updatedDropdowns[oldIndex];
      } else if (oldIndex > index) {
        reindexedDropdowns[oldIndex - 1] = updatedDropdowns[oldIndex];
      }
    });
    setPOSkuDropdownOpen(reindexedDropdowns);
  };

  const updatePOItem = (index, field, value) => {
    const updatedItems = [...poFormData.items];
    updatedItems[index] = { ...updatedItems[index], [field]: value };
    setPOFormData({ ...poFormData, items: updatedItems });
  };

  const resetPOForm = () => {
    setPOFormData({
      requesting_location_id: "",
      warehouse_id: "",
      expected_date: "",
      priority: "normal",
      items: []
    });
    setPOLocationSearchTerm("");
    setPOLocationDropdownOpen(false);
    setPOWarehouseSearchTerm("");
    setPOWarehouseDropdownOpen(false);
    setSelectedPriorityPricing(null);
    setPriorityPricingOptions([]);
    setPOSkuSearchTerm({});
    setPOSkuDropdownOpen({});
  };

  // ========== Stock Transfer Functions ==========
  const fetchStockTransfers = async (silent = false) => {
    try {
      if (!silent) setTransfersLoading(true);
      const { data } = await api.get(`/${getApiPrefix()}/stock-transfers`);
      if (data.success) {
        setStockTransfers(data.transfers);
      }
      if (!silent) setTransfersLoading(false);
    } catch (err) {
      console.error('Error fetching stock transfers:', err);
      if (!silent) setTransfersLoading(false);
    }
  };

  const handleApproveTransfer = (transferId) => {
    requestConfirmation(
      "Approve Transfer",
      "Approve this stock transfer?",
      async () => {
        try {
          await api.post(`/${getApiPrefix()}/stock-transfers/${transferId}/approve`, {});
          showSuccess("Success", 'Transfer approved and shipped!');
          fetchStockTransfers();
        } catch (err) {
          console.error('Error approving transfer:', err);
          showError("Error", err.response?.data?.message || 'Failed to approve transfer');
        }
      }
    );
  };

  const handleAcceptTransfer = (transferId) => {
    requestConfirmation(
      "Accept Transfer",
      "Accept and receive this stock transfer?",
      async () => {
        try {
          await api.post(`/${getApiPrefix()}/stock-transfers/${transferId}/accept`, {});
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

  const handleTransferSubmit = async (e) => {
    e.preventDefault();
    if (!transferFormData.from_location_id) {
      showError("Validation Error", 'Please select a source location');
      return;
    }
    if (!transferFormData.to_location_id) {
      showError("Validation Error", 'Please select a destination location');
      return;
    }
    if (transferFormData.from_location_id === transferFormData.to_location_id) {
      showError("Validation Error", 'Source and destination locations must be different');
      return;
    }
    if (transferFormData.items.length === 0) {
      showError("Validation Error", 'Please add at least one item to the transfer');
      return;
    }

    // Validate all items have SKU IDs and quantities
    const invalidItems = transferFormData.items.filter(item => !item.sku_id || item.qty <= 0);
    if (invalidItems.length > 0) {
      showError("Validation Error", 'Please select SKUs and enter quantities for all items');
      return;
    }

    try {
      // Create a transfer for each item
      const transferPromises = transferFormData.items.map(item =>
        api.post(`/${getApiPrefix()}/stock-transfers`, {
          from_location_id: transferFormData.from_location_id,
          to_location_id: transferFormData.to_location_id,
          sku_id: item.sku_id,
          qty: item.qty,
          notes: transferFormData.notes || ""
        })
      );

      await Promise.all(transferPromises);

      showSuccess("Success", `Successfully created ${transferFormData.items.length} stock transfer(s)!`);
      setShowTransferModal(false);
      resetTransferForm();
      fetchStockTransfers();
    } catch (err) {
      console.error('Error creating stock transfer:', err);
      showError("Error", err.response?.data?.message || 'Failed to create stock transfer');
    }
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

  const resetTransferForm = () => {
    setTransferFormData({
      from_location_id: "",
      to_location_id: "",
      items: [],
      notes: ""
    });
    setTransferSkuSearchTerm("");
    setTransferSkuDropdownOpen(false);
  };

  // ========== Inventory Approvals Functions (Tier 1A) ==========
  const fetchPendingApprovals = async (silent = false) => {
    try {
      if (!silent) setApprovalsLoading(true);
      const [poRes, trRes, ioRes, skuRes] = await Promise.all([
        api.get('/tier1a/purchase-orders?status=pending_tier1a,approved_tier1'),
        api.get('/tier1a/stock-transfers?status=approved_tier1'),
        api.get('/tier1a/internal-orders?status=pending_tier1a').catch(() => ({ data: { success: true, internal_orders: [] } })),
        api.get('/tier1a/sku-approvals/pending').catch(() => ({ data: { success: true, approvals: [] } }))
      ]);
      if (poRes.data?.success) setPurchaseOrdersPending(poRes.data.purchase_orders || []);
      if (trRes.data?.success) setTransfersPending(trRes.data.transfers || []);
      if (ioRes.data?.success) setInternalOrdersPending(ioRes.data.internal_orders || []);
      if (skuRes.data?.success) setSkuApprovalsPending(skuRes.data.approvals || []);
    } catch (err) {
      console.error("Error fetching approvals:", err);
      if (!silent) showError("Error", err.response?.data?.message || "Failed to fetch pending approvals");
    } finally {
      if (!silent) setApprovalsLoading(false);
    }
  };

  const activeTabPollRef = useRef(activeTab);
  activeTabPollRef.current = activeTab;
  const isTier1APollRef = useRef(isTier1A);
  isTier1APollRef.current = isTier1A;

  const inventorySilentPollRef = useRef(async () => {});
  inventorySilentPollRef.current = async () => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const tab = activeTabPollRef.current;
    const t1a = isTier1APollRef.current;
    try {
      if (tab === 'skus') await fetchSKUs(true);
      else if (tab === 'stock') {
        await fetchStock(true);
        await fetchLowStockAlerts();
      } else if (tab === 'purchase-orders') await fetchPurchaseOrders(true);
      else if (tab === 'transfers') await fetchStockTransfers(true);
      else if (tab === 'approvals' && t1a) await fetchPendingApprovals(true);
    } catch (_) {
      /* errors logged inside fetch helpers */
    }
  };

  useEffect(() => {
    const POLL_MS = 20000;
    const id = setInterval(() => inventorySilentPollRef.current(), POLL_MS);
    return () => clearInterval(id);
  }, []);

  const openApprovalModal = (type, data) => {
    setSelectedApproval({ type, data });
    setRejectionReason('');
    setShowApprovalModal(true);
  };

  const closeApprovalModal = () => {
    setShowApprovalModal(false);
    setSelectedApproval(null);
    setRejectionReason('');
  };

  const finalizePO = async (poId) => {
    try {
      setSubmittingIds((s) => ({ ...s, po: { ...s.po, [poId]: true } }));
      await api.post(`/tier1a/purchase-orders/${poId}/finalize`, {});
      await fetchPendingApprovals();
      await fetchPurchaseOrders();
      showSuccess("Success", "Purchase order finalized successfully!");
      closeApprovalModal();
    } catch (err) {
      console.error("Error finalizing PO:", err);
      showError("Error", err.response?.data?.message || "Failed to finalize purchase order");
    } finally {
      setSubmittingIds((s) => ({ ...s, po: { ...s.po, [poId]: false } }));
    }
  };

  const rejectPO = async (poId, reason) => {
    if (!reason || reason.trim() === '') {
      showError("Validation Error", "Please provide a reason for rejection");
      return;
    }
    try {
      setSubmittingIds((s) => ({ ...s, po: { ...s.po, [poId]: true } }));
      await api.patch(`/purchase-orders/${poId}`, { status: 'rejected', rejection_reason: reason });
      await fetchPendingApprovals();
      await fetchPurchaseOrders();
      showSuccess("Success", "Purchase order rejected successfully!");
      closeApprovalModal();
    } catch (err) {
      console.error("Error rejecting PO:", err);
      showError("Error", err.response?.data?.message || "Failed to reject purchase order");
    } finally {
      setSubmittingIds((s) => ({ ...s, po: { ...s.po, [poId]: false } }));
    }
  };

  const finalizeTransfer = async (transferId) => {
    try {
      setSubmittingIds((s) => ({ ...s, tr: { ...s.tr, [transferId]: true } }));
      await api.post(`/tier1a/stock-transfers/${transferId}/finalize`, {});
      await fetchPendingApprovals();
      await fetchStockTransfers();
      showSuccess("Success", "Stock transfer finalized successfully!");
      closeApprovalModal();
    } catch (err) {
      console.error("Error finalizing transfer:", err);
      showError("Error", err.response?.data?.message || "Failed to finalize transfer");
    } finally {
      setSubmittingIds((s) => ({ ...s, tr: { ...s.tr, [transferId]: false } }));
    }
  };

  const rejectTransfer = async (transferId, reason) => {
    if (!reason || reason.trim() === '') {
      showError("Validation Error", "Please provide a reason for rejection");
      return;
    }
    try {
      setSubmittingIds((s) => ({ ...s, tr: { ...s.tr, [transferId]: true } }));
      await api.patch(`/stock-transfers/${transferId}`, { status: 'rejected', notes: reason });
      await fetchPendingApprovals();
      await fetchStockTransfers();
      showSuccess("Success", "Stock transfer rejected successfully!");
      closeApprovalModal();
    } catch (err) {
      console.error("Error rejecting transfer:", err);
      showError("Error", err.response?.data?.message || "Failed to reject stock transfer");
    } finally {
      setSubmittingIds((s) => ({ ...s, tr: { ...s.tr, [transferId]: false } }));
    }
  };

  const approveInternalOrderTier1a = async (orderId) => {
    try {
      setSubmittingIds((s) => ({ ...s, io: { ...s.io, [orderId]: true } }));
      await api.post(`/tier1a/internal-orders/${orderId}/approve-tier1a`, {});
      await fetchPendingApprovals();
      await fetchPurchaseOrders();
      showSuccess("Success", "Branch order approved and sent to warehouse!");
      closeApprovalModal();
    } catch (err) {
      console.error("Error approving internal order:", err);
      showError("Error", err.response?.data?.message || "Failed to approve branch order");
    } finally {
      setSubmittingIds((s) => ({ ...s, io: { ...s.io, [orderId]: false } }));
    }
  };

  const rejectInternalOrderTier1a = async (orderId, reason) => {
    if (!reason || reason.trim() === '') {
      showError("Validation Error", "Please provide a reason for rejection");
      return;
    }
    try {
      setSubmittingIds((s) => ({ ...s, io: { ...s.io, [orderId]: true } }));
      await api.post(`/tier1a/internal-orders/${orderId}/reject`, { reason });
      await fetchPendingApprovals();
      await fetchPurchaseOrders();
      showSuccess("Success", "Branch order rejected!");
      closeApprovalModal();
    } catch (err) {
      console.error("Error rejecting internal order:", err);
      showError("Error", err.response?.data?.message || "Failed to reject branch order");
    } finally {
      setSubmittingIds((s) => ({ ...s, io: { ...s.io, [orderId]: false } }));
    }
  };

  const approveSkuPriceDiscount = async (approvalId) => {
    try {
      setSubmittingIds((s) => ({ ...s, sku: { ...s.sku, [approvalId]: true } }));
      await api.post(`/tier1a/sku-approvals/${approvalId}/approve`, {});
      await fetchPendingApprovals();
      await fetchSKUs();
      showSuccess("Success", "SKU price/discount change approved!");
    } catch (err) {
      showError("Error", err.response?.data?.message || "Failed to approve");
    } finally {
      setSubmittingIds((s) => ({ ...s, sku: { ...s.sku, [approvalId]: false } }));
    }
  };

  const rejectSkuPriceDiscount = async (approvalId, reason) => {
    try {
      setSubmittingIds((s) => ({ ...s, sku: { ...s.sku, [approvalId]: true } }));
      await api.post(`/tier1a/sku-approvals/${approvalId}/reject`, { rejection_reason: reason || undefined });
      await fetchPendingApprovals();
      showSuccess("Success", "SKU change rejected");
    } catch (err) {
      showError("Error", err.response?.data?.message || "Failed to reject");
    } finally {
      setSubmittingIds((s) => ({ ...s, sku: { ...s.sku, [approvalId]: false } }));
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const formatCurrency = (amount) => {
    return formatMoney(amount || 0);
  };

  // Compute discounted total for an internal/warehouse order (from items + per-SKU discount)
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

  // ========== Review Modal Functions (Tier 1) ==========
  const openReviewModal = async (type, data) => {
    try {
      let fullData = data;

      if (type === 'po') {
        const { data: response } = await api.get(
          `/${getApiPrefix()}/internal-orders/${data.id}`
        );
        if (response.success) {
          fullData = response.internal_order;
        }
      } else if (type === 'transfer' && !data.skus) {
        const { data: response } = await api.get(
          `/${getApiPrefix()}/stock-transfers/${data.id}`
        );
        if (response.success) {
          fullData = response.transfer;
        }
      }

      setSelectedReview({ type, data: fullData });
      setIsEditingReview(false);
      setEditPOData(null);
      setEditTransferData(null);
      setShowReviewModal(true);
    } catch (err) {
      console.error("Error opening review modal:", err);
      showError("Error", "Failed to load details");
    }
  };

  const closeReviewModal = () => {
    setShowReviewModal(false);
    setSelectedReview(null);
    setIsEditingReview(false);
    setEditPOData(null);
    setEditTransferData(null);
    setEditPOSkuSearchTerm({});
    setEditPOSkuDropdownOpen({});
    setEditTransferSkuSearchTerm({});
    setEditTransferSkuDropdownOpen({});
  };

  // ========== View Details Modal Functions (Read-only) ==========
  const openViewModal = async (type, data) => {
    try {
      setViewModalLoading(true);
      setViewModalData({ type, data });
      setShowViewModal(true);
      let fullData = data;

      if (type === 'po') {
        const { data: response } = await api.get(
          `/${getApiPrefix()}/internal-orders/${data.id}`
        );
        if (response.success) {
          fullData = response.internal_order;
        }
      } else if (type === 'transfer' && !data.skus) {
        const { data: response } = await api.get(
          `/${getApiPrefix()}/stock-transfers/${data.id}`
        );
        if (response.success) {
          fullData = response.transfer;
        }
      }

      setViewModalData({ type, data: fullData });
    } catch (err) {
      console.error("Error opening view modal:", err);
      showError("Error", "Failed to load details");
      setShowViewModal(false);
    } finally {
      setViewModalLoading(false);
    }
  };

  const closeViewModal = () => {
    setShowViewModal(false);
    setViewModalData(null);
    setViewModalLoading(false);
  };

  const openBillModal = async (order) => {
    setShowBillModal(true);
    setBillOrderId(order?.id || null);
    setBillData(null);
    setBillInternalOrder(null);
    setBillError(null);
    setBillLoading(true);
    try {
      const [receiptRes, orderRes] = await Promise.all([
        api.get(`/${getApiPrefix()}/internal-orders/${order.id}/receipt`),
        api.get(`/${getApiPrefix()}/internal-orders/${order.id}`),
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
      const response = await api.get(`/${getApiPrefix()}/internal-orders/${billOrderId}/receipt/pdf`, {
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

  const handleEditReview = () => {
    if (!selectedReview) return;

    if (selectedReview.type === 'po') {
      // Preserve SKU data from po_items
      const items = selectedReview.data.po_items?.map(item => ({
        sku_id: item.sku_id,
        qty: item.qty,
        unit_cost: item.unit_cost,
        skus: item.skus // Preserve the nested SKU data
      })) || [];

      setEditPOData({
        warehouse_id: selectedReview.data.fulfilling_location_id || selectedReview.data.vendor_id,
        expected_date: selectedReview.data.expected_date
          ? selectedReview.data.expected_date.split('T')[0]
          : selectedReview.data.requested_delivery_date
            ? selectedReview.data.requested_delivery_date.split('T')[0]
            : '',
        items: items
      });

      setEditPOSkuSearchTerm({});
      setEditPOSkuDropdownOpen({});
    } else {
      const items = [{
        sku_id: selectedReview.data.sku_id,
        qty: selectedReview.data.qty,
        skus: selectedReview.data.skus // Preserve the nested SKU data
      }];

      setEditTransferData({
        from_location_id: selectedReview.data.from_location_id,
        to_location_id: selectedReview.data.to_location_id,
        items: items,
        notes: selectedReview.data.notes || ''
      });

      setEditTransferSkuSearchTerm({});
      setEditTransferSkuDropdownOpen({});
    }

    setIsEditingReview(true);
  };

  const handleSaveEdit = async () => {
    try {
      if (selectedReview.type === 'po') {
        showSuccess("Success", "Warehouse order updated!");
      } else {
        // Validate items
        if (!editTransferData.items || editTransferData.items.length === 0) {
          showError("Validation Error", 'Please add at least one item to the transfer');
          return;
        }

        const invalidItems = editTransferData.items.filter(item => !item.sku_id || item.qty <= 0);
        if (invalidItems.length > 0) {
          showError("Validation Error", 'Please select SKUs and enter quantities for all items');
          return;
        }

        // Update the first transfer (existing one)
        await api.patch(`/${getApiPrefix()}/stock-transfers/${selectedReview.data.id}`, {
          from_location_id: editTransferData.from_location_id,
          to_location_id: editTransferData.to_location_id,
          sku_id: editTransferData.items[0].sku_id,
          qty: editTransferData.items[0].qty,
          notes: editTransferData.notes
        });

        // Create new transfers for additional items
        if (editTransferData.items.length > 1) {
          const additionalItems = editTransferData.items.slice(1);
          const transferPromises = additionalItems.map(item =>
            api.post(`/${getApiPrefix()}/stock-transfers`, {
              from_location_id: editTransferData.from_location_id,
              to_location_id: editTransferData.to_location_id,
              sku_id: item.sku_id,
              qty: item.qty,
              notes: editTransferData.notes || ""
            })
          );
          await Promise.all(transferPromises);
        }

        // Reset status to requested for re-approval (only for the first/updated transfer)
        await api.post(`/${getApiPrefix()}/stock-transfers/${selectedReview.data.id}/resubmit`, {});

        showSuccess("Success", "Stock transfer updated and resubmitted for approval!");
      }

      // Refresh data
      await fetchPurchaseOrders();
      await fetchStockTransfers();
      closeReviewModal();
    } catch (err) {
      console.error("Error saving edit:", err);
      showError("Error", err.response?.data?.message || "Failed to save changes");
    }
  };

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
    const available = item.on_hand - item.reserved;
    const reorderPoint = item.skus?.reorder_point || 0;
    const isLow = available <= reorderPoint;

    if (stockSearchTerm.trim()) {
      const searchLower = stockSearchTerm.toLowerCase();
      const matchesSearch = (
        (item.skus?.code && item.skus.code.toLowerCase().includes(searchLower)) ||
        (item.skus?.name && item.skus.name.toLowerCase().includes(searchLower)) ||
        (item.skus?.category && item.skus.category.toLowerCase().includes(searchLower)) ||
        (item.locations?.name && item.locations.name.toLowerCase().includes(searchLower))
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
  useEffect(() => { setStockPage(1); }, [stockSearchTerm, stockFilter, selectedLocation]);
  useEffect(() => { setPOPage(1); }, [poStatusFilter, poWarehouseFilter]);
  useEffect(() => { setTransferPage(1); }, [transferStatusFilter, transferFromLocationFilter, transferToLocationFilter]);
  useEffect(() => { if (skuPage !== skuSafePage) setSkuPage(skuSafePage); }, [skuPage, skuSafePage]);
  useEffect(() => { if (stockPage !== stockSafePage) setStockPage(stockSafePage); }, [stockPage, stockSafePage]);
  useEffect(() => { if (poPage !== poSafePage) setPOPage(poSafePage); }, [poPage, poSafePage]);
  useEffect(() => { if (transferPage !== transferSafePage) setTransferPage(transferSafePage); }, [transferPage, transferSafePage]);

  // ========== Render Functions ==========
  const renderSKUsTab = () => {
    const uniqueCategories = Array.from(new Set(skus.map(sku => sku.category).filter(Boolean))).sort();
    const uniqueBrands = Array.from(new Set(skus.map(sku => sku.brand).filter(Boolean))).sort();

    return (
      <div style={styles.section}>
        <div style={styles.sectionHeader}>
          <h2 style={styles.sectionTitle}>SKU Management</h2>
          <div style={styles.headerActions}>
            <div style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center'
            }}>
              <FiSearch
                size={14}
                style={{
                  position: 'absolute',
                  left: '12px',
                  color: '#4B4B4B',
                  pointerEvents: 'none'
                }}
              />
              <input
                type="text"
                placeholder="Search SKUs..."
                value={skuSearchTerm}
                onChange={(e) => setSkuSearchTerm(e.target.value)}
                style={{
                  ...styles.input,
                  paddingLeft: '36px',
                  width: '250px',
                  height: '34px',
                  fontSize: '12px'
                }}
              />
            </div>
            <select
              value={skuCategoryFilter}
              onChange={(e) => setSkuCategoryFilter(e.target.value)}
              style={{
                ...styles.locationSelect,
                minWidth: '150px'
              }}
            >
              <option value="">All Categories</option>
              {uniqueCategories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            <select
              value={skuBrandFilter}
              onChange={(e) => setSkuBrandFilter(e.target.value)}
              style={{
                ...styles.locationSelect,
                minWidth: '150px'
              }}
            >
              <option value="">All Brands</option>
              {uniqueBrands.map(brand => (
                <option key={brand} value={brand}>{brand}</option>
              ))}
            </select>
            {!isTier2 && (
              <button
                onClick={() => { resetSKUForm(); setShowSKUModal(true); }}
                style={styles.addButton}
              >
                <FiPlus size={12} style={{ marginRight: "4px" }} />
                Add SKU
              </button>
            )}
            {canUseStockAddon && (
              <button
                type="button"
                onClick={openStockAddonModal}
                style={styles.secondaryButton}
              >
                <FiUpload size={12} style={{ marginRight: "4px" }} />
                Stock Addon
              </button>
            )}
          </div>
        </div>

        <div className="crm-inventory-table-wrap crm-inventory-mobile tier1-table-scroll-wrap" style={styles.tableContainer}>
          {skusLoading ? (
            <CrmSkeleton name="tier1-inventory-skus" loading layout="tier1-table-page">
              <div style={{ minHeight: 360, width: "100%" }} />
            </CrmSkeleton>
          ) : (
          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeader}>
                <th style={{ ...styles.th, width: 52 }}>Image</th>
                <th style={styles.th}>SKU Code</th>
                <th style={styles.th}>Name</th>
                <th style={styles.th}>Category</th>
                <th style={styles.th}>Brand</th>
                {showSkuCost && <th style={styles.th}>Cost</th>}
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
                  <td colSpan={showSkuCost ? 13 : 12} style={styles.noData}>
                    <FiPackage size={32} />
                    <span>{skuSearchTerm ? 'No SKUs found matching your search' : 'No SKUs found'}</span>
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
                    <td style={styles.td} data-label="Category">{sku.category}</td>
                    <td style={styles.td} data-label="Brand">{sku.brand || '-'}</td>
                    {showSkuCost && <td style={styles.td} data-label="Cost">{formatMoney(sku.cost || 0)}</td>}
                    <td style={styles.td} data-label="Tax Rate">
                      {sku.tax_rate > 0 ? (
                        <span style={{ background: '#FFF3E6', color: '#FF7A00', padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>
                          {sku.tax_rate}%
                        </span>
                      ) : (
                        <span style={{ color: '#9CA3AF', fontSize: '12px' }}></span>
                      )}
                    </td>
                    <td style={styles.td} data-label="Reorder Point">{sku.reorder_point || 0}</td>
                    <td style={styles.td} data-label="Min Qty Order">{sku.min_quantity_ordered != null ? sku.min_quantity_ordered : '-'}</td>
                    <td style={styles.td} data-label="Priority">
                      {sku.is_priority_item ? (
                        <span style={{ padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 600, background: '#FEE2E2', color: '#991B1B' }}>Priority</span>
                      ) : (
                        <span style={{ color: '#9CA3AF', fontSize: '12px' }}></span>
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
                      <div style={styles.actionButtons}>
                        <button
                          onClick={() => { setViewingSKU(sku); setShowSkuViewModal(true); }}
                          style={styles.editButton}
                          title="View SKU"
                        >
                          <FiEye size={14} />
                        </button>
                        <button onClick={() => handleSKUEdit(sku)} style={styles.editButton} title="Edit SKU">
                          <FiEdit size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          )}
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
      </div>
    );
  };

  const renderStockTab = () => {
    return (
      <div style={styles.section}>
        <div style={styles.sectionHeader}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flex: 1 }}>
            <h2 style={styles.sectionTitle}>Stock Levels</h2>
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
            <div style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center'
            }}>
              <FiSearch
                size={14}
                style={{
                  position: 'absolute',
                  left: '12px',
                  color: '#4B4B4B',
                  pointerEvents: 'none'
                }}
              />
              <input
                type="text"
                placeholder="Search stock..."
                value={stockSearchTerm}
                onChange={(e) => setStockSearchTerm(e.target.value)}
                style={{
                  ...styles.input,
                  paddingLeft: '36px',
                  width: '250px',
                  height: '34px',
                  fontSize: '12px'
                }}
              />
            </div>
            {!isFranchise && (
              <select
                value={selectedLocation}
                onChange={(e) => setSelectedLocation(e.target.value)}
                style={styles.locationSelect}
              >
                {isTier1A && <option value="">All Locations</option>}
                {stockLocationOptions.map(loc => (
                  <option key={loc.id} value={loc.id}>{loc.name}</option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={openMonthlyUpdateForm}
              disabled={monthlyUpdatePreparing || !selectedLocation}
              style={{ ...styles.secondaryButton, opacity: monthlyUpdatePreparing || !selectedLocation ? 0.65 : 1 }}
            >
              <FiRefreshCw size={12} style={{ marginRight: "4px", animation: monthlyUpdatePreparing ? "spin 1s linear infinite" : "none" }} />
              {monthlyUpdatePreparing ? "Loading..." : "Stock Update"}
            </button>
            {canUseStockAddon && (
              <button
                type="button"
                onClick={openStockAddonModal}
                style={styles.addButton}
              >
                <FiUpload size={12} style={{ marginRight: "4px" }} />
                Stock Addon
              </button>
            )}
          </div>
        </div>

        {lowStockAlerts.length > 0 && (
          <div style={styles.alert}>
            <FiAlertCircle />
            <span>{lowStockAlerts.length} items are below reorder point</span>
          </div>
        )}

        <div style={styles.tableContainer}>
          {stockLoading ? (
            <CrmSkeleton name="tier1-inventory-stock" loading layout="tier1-table-page">
              <div style={{ minHeight: 360, width: "100%" }} />
            </CrmSkeleton>
          ) : (
          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeader}>
                <th style={styles.th}>SKU Code</th>
                <th style={styles.th}>Name</th>
                <th style={styles.th}>Category</th>
                <th style={styles.th}>Location</th>
                <th style={styles.th}>Available</th>
                <th style={styles.th}>Reorder Point</th>
                <th style={styles.th}>Status</th>
                <th style={styles.th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredStock.length === 0 ? (
                <tr>
                  <td colSpan="8" style={styles.noData}>
                    <FiPackage size={32} />
                    <span>{stockSearchTerm ? 'No stock found matching your search' : 'No stock found'}</span>
                  </td>
                </tr>
              ) : (
                pagedStock.map(item => {
                  const available = item.on_hand - item.reserved;
                  const reorderPoint = item.skus?.reorder_point || 0;
                  const isLow = available <= reorderPoint;

                  return (
                    <tr key={item.id} style={{ ...styles.tr, ...(isLow ? styles.rowWarning : {}) }}>
                      <td style={styles.td}><strong>{item.skus?.code}</strong></td>
                      <td style={styles.td}>{item.skus?.name}</td>
                      <td style={styles.td}>{item.skus?.category}</td>
                      <td style={styles.td}>{item.locations?.name}</td>
                      <td style={styles.td}>{available}</td>
                      <td style={styles.td}>{reorderPoint}</td>
                      <td style={styles.td}>
                        {isLow ? (
                          <span style={styles.badgeWarning}>Low Stock</span>
                        ) : (
                          <span style={styles.badgeSuccess}>OK</span>
                        )}
                      </td>
                      <td style={styles.td}>
                        <div style={styles.actionButtons}>
                          <button
                            type="button"
                            onClick={() => handleStockHistoryClick(item)}
                            style={styles.editButton}
                            title="View History"
                          >
                            <FiRotateCcw size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          )}
          {!stockLoading && stockTotal > 0 && (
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
  };

  const renderPurchaseOrdersTab = () => {
    const uniqueStatuses = Array.from(new Set(purchaseOrders.map(po => po.status).filter(Boolean))).sort();

    return (
      <div style={styles.section}>
        <div style={styles.sectionHeader}>
          <h2 style={styles.sectionTitle}>Warehouse Orders</h2>
          <div style={styles.headerActions}>
            <select
              value={poStatusFilter}
              onChange={(e) => setPOStatusFilter(e.target.value)}
              style={{
                ...styles.locationSelect,
                minWidth: '150px'
              }}
            >
              <option value="">All Statuses</option>
              {uniqueStatuses.map(status => (
                <option key={status} value={status}>{formatStatusLabel(status)}</option>
              ))}
            </select>
            <select
              value={poWarehouseFilter}
              onChange={(e) => setPOWarehouseFilter(e.target.value)}
              style={{
                ...styles.locationSelect,
                minWidth: '150px'
              }}
            >
              <option value="">All Warehouses</option>
              {warehouses.map(wh => (
                <option key={wh.id} value={wh.id}>{wh.name}</option>
              ))}
            </select>
            <button onClick={() => setShowPOModal(true)} style={styles.addButton}>
              <FiShoppingCart size={12} style={{ marginRight: "4px" }} />
              Order from Warehouse
            </button>
          </div>
        </div>

        <div style={styles.tableContainer}>
          {purchaseOrdersLoading ? (
            <CrmSkeleton name="tier1-inventory-po" loading layout="tier1-table-page">
              <div style={{ minHeight: 360, width: "100%" }} />
            </CrmSkeleton>
          ) : (
          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeader}>
                <th style={styles.th}>Order #</th>
                <th style={styles.th}>Warehouse</th>
                <th style={styles.th}>Items</th>
                <th style={styles.th}>Date</th>
                {showWarehouseOrderFinancials && <th style={styles.th}>Total</th>}
                <th style={styles.th}>Status</th>
                <th style={styles.th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredPOs.length === 0 ? (
                <tr>
                  <td colSpan={showWarehouseOrderFinancials ? 7 : 6} style={styles.noData}>
                    <FiShoppingCart size={32} />
                    <span>No warehouse orders found</span>
                  </td>
                </tr>
              ) : (
                pagedPOs.map(po => (
                  <tr key={po.id} style={styles.tr}>
                    <td style={styles.td}><strong>{po.order_number || po.id?.substring?.(0, 8) || po.id}</strong></td>
                    <td style={styles.td}>{po.fulfilling_location?.name || '-'}</td>
                    <td style={styles.td}>{po.internal_order_items?.length || 0} items</td>
                    <td style={styles.td}>{new Date(po.created_at).toLocaleDateString()}</td>
                    {showWarehouseOrderFinancials && (
                      <td style={styles.td}>
                        {(() => {
                          const { discountedTotal, hasDiscount } = getOrderDiscountedTotal(po);
                          return (
                            <span>
                              <span style={{ fontWeight: 600 }}>{formatMoney(discountedTotal)}</span>
                              {hasDiscount && (
                                <span style={{ display: 'block', fontSize: '10px', color: '#059669', fontWeight: 600, marginTop: 2 }}>Discounted</span>
                              )}
                            </span>
                          );
                        })()}
                      </td>
                    )}
                    <td style={styles.td}>
                      <span style={getStatusBadgeStyle(po.status)}>{formatStatusLabel(po.status)}</span>
                    </td>
                    <td style={styles.td}>
                      <div style={styles.actionButtons}>
                        <button
                          onClick={() => openViewModal('po', po)}
                          style={{ ...styles.smallViewButton, marginRight: '4px' }}
                          title="View Details"
                        >
                          View
                        </button>
                        {showWarehouseOrderFinancials && (
                          <button
                            onClick={() => openBillModal(po)}
                            style={{ ...styles.smallViewButton, marginRight: '4px' }}
                            title="View Bill / Receipt"
                          >
                            Bill
                          </button>
                        )}
                        {po.status === 'draft' && (
                          <button
                            onClick={() => handleApprovePO(po.id)}
                            style={{ ...styles.smallSuccessButton, marginRight: '4px' }}
                          >
                            {isTier1A ? 'Approve' : 'Submit for Approval'}
                          </button>
                        )}
                        {['pending_tier1', 'pending_tier2'].includes(po.status) && (
                          <button
                            onClick={() => handleApprovePO(po.id)}
                            style={{ ...styles.smallSuccessButton, marginRight: '4px' }}
                          >
                            Approve
                          </button>
                        )}
                        {po.status === 'pending_tier1a' && isTier1A && (
                          <button
                            onClick={() => approveInternalOrderTier1a(po.id)}
                            style={{ ...styles.smallSuccessButton, marginRight: '4px' }}
                          >
                            Approve
                          </button>
                        )}
                        {po.status === 'pending_tier1a' && !isTier1A && (
                          <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: '#FEF3C7', color: '#D97706', fontWeight: 600, marginRight: '4px' }}>Pending T1A Approval</span>
                        )}
                        {po.status === 'approved' && (
                          <span style={{ ...styles.badgeSuccess, fontSize: '11px', marginRight: '4px' }}>Approved</span>
                        )}
                        {['processing', 'packed'].includes(po.status) && (
                          <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: '#FFF7ED', color: '#C2410C', fontWeight: 600 }}>Processing</span>
                        )}
                        {['shipped', 'delivered'].includes(po.status) && (
                          <button
                            onClick={() => handleReceiveInternalOrder(po.id)}
                            style={{ ...styles.smallPrimaryButton, marginRight: '4px' }}
                          >
                            Receive
                          </button>
                        )}
                        {po.status === 'received' && (
                          <span style={{ ...styles.badgeSuccess, fontSize: '11px' }}>Received</span>
                        )}
                        {po.status === 'completed' && (
                          <span style={{ ...styles.badgeSuccess, fontSize: '11px' }}>Completed</span>
                        )}
                        {po.status === 'rejected' && (
                          <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: '#FEF2F2', color: '#DC2626', fontWeight: 600 }}>Rejected</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          )}
          {!purchaseOrdersLoading && poTotal > 0 && (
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
              style={{
                ...styles.locationSelect,
                minWidth: '150px'
              }}
            >
              <option value="">All Statuses</option>
              {uniqueStatuses.map(status => (
                <option key={status} value={status}>{status.charAt(0).toUpperCase() + status.slice(1)}</option>
              ))}
            </select>
            <select
              value={transferFromLocationFilter}
              onChange={(e) => setTransferFromLocationFilter(e.target.value)}
              style={{
                ...styles.locationSelect,
                minWidth: '150px'
              }}
            >
              <option value="">All From Locations</option>
              {locations.map(loc => (
                <option key={loc.id} value={loc.id}>{loc.name}</option>
              ))}
            </select>
            <select
              value={transferToLocationFilter}
              onChange={(e) => setTransferToLocationFilter(e.target.value)}
              style={{
                ...styles.locationSelect,
                minWidth: '150px'
              }}
            >
              <option value="">All To Locations</option>
              {locations.map(loc => (
                <option key={loc.id} value={loc.id}>{loc.name}</option>
              ))}
            </select>
            <button onClick={() => setShowTransferModal(true)} style={styles.addButton}>
              <FiTruck size={12} style={{ marginRight: "4px" }} />
              Create Transfer
            </button>
          </div>
        </div>

        <div style={styles.tableContainer}>
          {transfersLoading ? (
            <CrmSkeleton name="tier1-inventory-transfers" loading layout="tier1-table-page">
              <div style={{ minHeight: 360, width: "100%" }} />
            </CrmSkeleton>
          ) : (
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
                  <td colSpan="7" style={styles.noData}>
                    <FiTruck size={32} />
                    <span>No stock transfers found</span>
                  </td>
                </tr>
              ) : (
                pagedTransfers.map(transfer => (
                  <tr key={transfer.id} style={styles.tr}>
                    <td style={styles.td}><strong>{transfer.id.substring(0, 8)}</strong></td>
                    <td style={styles.td}>{transfer.skus?.code} - {transfer.skus?.name}</td>
                    <td style={styles.td}>{transfer.from_location?.name}</td>
                    <td style={styles.td}>{transfer.to_location?.name}</td>
                    <td style={styles.td}>{transfer.qty}</td>
                    <td style={styles.td}>
                      <span style={getStatusBadgeStyle(transfer.status)}>{formatStatusLabel(transfer.status)}</span>
                    </td>
                    <td style={styles.td}>
                      <div style={styles.actionButtons}>
                        <button
                          onClick={() => openViewModal('transfer', transfer)}
                          style={{ ...styles.smallViewButton, marginRight: '4px' }}
                          title="View Details"
                        >
                          View
                        </button>
                        <button
                          onClick={() => openReviewModal('transfer', transfer)}
                          style={{ ...styles.smallPrimaryButton, marginRight: '4px' }}
                          title="Review & Edit"
                        >
                          Review
                        </button>
                        {transfer.status === 'requested' && (
                          <button
                            onClick={() => handleApproveTransfer(transfer.id)}
                            style={styles.smallSuccessButton}
                          >
                            Approve
                          </button>
                        )}
                        {transfer.status === 'approved' && (
                          <button
                            onClick={() => handleAcceptTransfer(transfer.id)}
                            style={styles.smallPrimaryButton}
                          >
                            Accept
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          )}
          {!transfersLoading && transferTotal > 0 && (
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

  const renderApprovalsTab = () => {
    return (
      <div style={styles.section}>
        <div style={styles.sectionHeader}>
          <h2 style={styles.sectionTitle}>Inventory Approvals</h2>
          <div style={styles.headerActions}>
            <button
              onClick={fetchPendingApprovals}
              disabled={approvalsLoading}
              style={styles.addButton}
            >
              <FiRefreshCw size={12} style={{ marginRight: "4px", animation: approvalsLoading ? 'spin 1s linear infinite' : 'none' }} />
              Refresh
            </button>
          </div>
        </div>

        {approvalsLoading ? (
          <div style={{ padding: "2rem", textAlign: "center" }}>
            <CrmSkeleton name="tier1-inventory-approvals" loading layout="tier1-inventory-approvals">
              <div style={{ height: 160 }} />
            </CrmSkeleton>
          </div>
        ) : (
          <div className="tier1-approval-split-grid">
            {/* Purchase Orders Section */}
            <div style={{
              background: '#F9F9F9',
              borderRadius: '8px',
              border: '1px solid #E5E5E5',
              padding: '1rem',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '600px'
            }}>
              <div style={{ marginBottom: '1rem', paddingBottom: '0.5rem', borderBottom: '1px solid #E5E5E5' }}>
                <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.3rem 0', color: '#1A1A1A', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <FiPackage size={14} /> Purchase Orders Awaiting Finalization
                </h3>
                <p style={{ fontSize: '0.75rem', color: '#4B4B4B', margin: 0 }}>
                  {purchaseOrdersPending.length} order{purchaseOrdersPending.length !== 1 ? 's' : ''} pending
                </p>
              </div>
              <div style={{ flex: 1, overflowY: 'auto' }}>
                {purchaseOrdersPending.length === 0 ? (
                  <div style={{ padding: '2rem', textAlign: 'center' }}>
                    <FiPackage size={32} color="#cbd5e1" style={{ margin: '0 auto 0.5rem' }} />
                    <p style={{ fontSize: '0.85rem', color: '#4B4B4B', margin: 0 }}>No purchase orders pending</p>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {purchaseOrdersPending.map((po) => (
                      <div
                        key={po.id}
                        style={{
                          padding: '0.75rem',
                          background: 'white',
                          borderRadius: '6px',
                          border: '1px solid #E5E5E5',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem', marginBottom: '0.5rem' }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.3rem', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1A1A1A' }}>
                                PO #{po.id?.substring(0, 8) || po.id}
                              </span>
                              <span style={{
                                fontSize: '0.65rem', padding: '0.2rem 0.4rem', borderRadius: '4px', fontWeight: 700,
                                background: po.status === 'pending_tier1a' ? '#FEE2E2' : '#FEF3C7',
                                color: po.status === 'pending_tier1a' ? '#991B1B' : '#92400E'
                              }}>
                                {po.status === 'pending_tier1a' ? 'Pending Approval' : 'Awaiting Finalization'}
                              </span>
                              {po.source_warehouse_id && (
                                <span style={{ fontSize: '0.65rem', padding: '0.2rem 0.4rem', borderRadius: '4px', fontWeight: 600, background: '#EDE9FE', color: '#5B21B6' }}>
                                  Warehouse PO
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '0.75rem', color: '#4B4B4B', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                              <div><strong>Vendor:</strong> {po.vendors?.name || 'N/A'}</div>
                              <div><strong>Items:</strong> {(po.internal_order_items || po.po_items)?.length || 0} item{((po.internal_order_items || po.po_items)?.length || 0) !== 1 ? 's' : ''}</div>
                              <div><strong>Total:</strong> {formatCurrency(po.total_amount || po.total)}</div>
                              {po.expected_date && (
                                <div><strong>Expected:</strong> {formatDate(po.expected_date)}</div>
                              )}
                            </div>
                          </div>
                          <button
                            onClick={() => openApprovalModal('po', po)}
                            disabled={!!submittingIds.po[po.id]}
                            style={{
                              background: '#10B981',
                              color: 'white',
                              border: 'none',
                              padding: '0.5rem 0.75rem',
                              borderRadius: '6px',
                              fontWeight: 600,
                              fontSize: '0.75rem',
                              cursor: submittingIds.po[po.id] ? 'not-allowed' : 'pointer',
                              opacity: submittingIds.po[po.id] ? 0.6 : 1,
                              whiteSpace: 'nowrap',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.3rem'
                            }}
                          >
                            <FiCheckCircle size={14} />
                            Review
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Stock Transfers Section */}
            <div style={{
              background: '#F9F9F9',
              borderRadius: '8px',
              border: '1px solid #E5E5E5',
              padding: '1rem',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '600px'
            }}>
              <div style={{ marginBottom: '1rem', paddingBottom: '0.5rem', borderBottom: '1px solid #E5E5E5' }}>
                <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.3rem 0', color: '#1A1A1A', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <FiTruck size={14} /> Stock Transfers Awaiting Finalization
                </h3>
                <p style={{ fontSize: '0.75rem', color: '#4B4B4B', margin: 0 }}>
                  {transfersPending.length} transfer{transfersPending.length !== 1 ? 's' : ''} pending
                </p>
              </div>
              <div style={{ flex: 1, overflowY: 'auto' }}>
                {transfersPending.length === 0 ? (
                  <div style={{ padding: '2rem', textAlign: 'center' }}>
                    <FiTruck size={32} color="#cbd5e1" style={{ margin: '0 auto 0.5rem' }} />
                    <p style={{ fontSize: '0.85rem', color: '#4B4B4B', margin: 0 }}>No stock transfers pending</p>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {transfersPending.map((tr) => (
                      <div
                        key={tr.id}
                        style={{
                          padding: '0.75rem',
                          background: 'white',
                          borderRadius: '6px',
                          border: '1px solid #E5E5E5',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem', marginBottom: '0.5rem' }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.3rem', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1A1A1A' }}>
                                Transfer #{tr.id?.substring(0, 8) || tr.id}
                              </span>
                              <span style={{ fontSize: '0.65rem', padding: '0.2rem 0.4rem', borderRadius: '4px', fontWeight: 700, background: '#FEF3C7', color: '#92400E' }}>
                                Awaiting Finalization
                              </span>
                            </div>
                            <div style={{ fontSize: '0.75rem', color: '#4B4B4B', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                              <div><strong>SKU:</strong> {tr.skus?.code || tr.sku_id} - {tr.skus?.name || 'N/A'}</div>
                              <div><strong>Quantity:</strong> {tr.qty}</div>
                              <div><strong>Route:</strong> {tr.from_location?.name || tr.from_location_id} {tr.to_location?.name || tr.to_location_id}</div>
                              {tr.created_at && (
                                <div><strong>Created:</strong> {formatDate(tr.created_at)}</div>
                              )}
                            </div>
                          </div>
                          <button
                            onClick={() => openApprovalModal('transfer', tr)}
                            disabled={!!submittingIds.tr[tr.id]}
                            style={{
                              background: '#10B981',
                              color: 'white',
                              border: 'none',
                              padding: '0.5rem 0.75rem',
                              borderRadius: '6px',
                              fontWeight: 600,
                              fontSize: '0.75rem',
                              cursor: submittingIds.tr[tr.id] ? 'not-allowed' : 'pointer',
                              opacity: submittingIds.tr[tr.id] ? 0.6 : 1,
                              whiteSpace: 'nowrap',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.3rem'
                            }}
                          >
                            <FiCheckCircle size={14} />
                            Review
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Branch Orders (Internal Orders) Section */}
            <div style={{
              background: '#F9F9F9',
              borderRadius: '8px',
              border: '1px solid #E5E5E5',
              padding: '1rem',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '600px',
              gridColumn: '1 / -1'
            }}>
              <div style={{ marginBottom: '1rem', paddingBottom: '0.5rem', borderBottom: '1px solid #E5E5E5' }}>
                <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.3rem 0', color: '#1A1A1A', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <FiShoppingCart size={14} /> Branch Orders Awaiting Approval
                </h3>
                <p style={{ fontSize: '0.75rem', color: '#4B4B4B', margin: 0 }}>
                  {internalOrdersPending.length} order{internalOrdersPending.length !== 1 ? 's' : ''} pending
                </p>
              </div>
              <div style={{ flex: 1, overflowY: 'auto' }}>
                {internalOrdersPending.length === 0 ? (
                  <div style={{ padding: '2rem', textAlign: 'center' }}>
                    <FiShoppingCart size={32} color="#cbd5e1" style={{ margin: '0 auto 0.5rem' }} />
                    <p style={{ fontSize: '0.85rem', color: '#4B4B4B', margin: 0 }}>No branch orders pending</p>
                  </div>
                ) : (
                  <div className="tier1-approval-cards-grid">
                    {internalOrdersPending.map((io) => (
                      <div
                        key={io.id}
                        style={{
                          padding: '0.75rem',
                          background: 'white',
                          borderRadius: '6px',
                          border: '1px solid #E5E5E5',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.3rem', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1A1A1A' }}>
                                {io.order_number || io.id?.substring(0, 8)}
                              </span>
                              <span style={{ fontSize: '0.65rem', padding: '0.2rem 0.4rem', borderRadius: '4px', fontWeight: 700, background: '#FEE2E2', color: '#991B1B' }}>
                                Pending Approval
                              </span>
                              <span style={{ fontSize: '0.65rem', padding: '0.2rem 0.4rem', borderRadius: '4px', fontWeight: 600, background: '#DBEAFE', color: '#1E40AF' }}>
                                Branch Order
                              </span>
                            </div>
                            <div style={{ fontSize: '0.75rem', color: '#4B4B4B', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                              <div><strong>From:</strong> {io.requesting_location?.name || 'N/A'}</div>
                              <div><strong>To Warehouse:</strong> {io.fulfilling_location?.name || 'N/A'}</div>
                              <div><strong>Items:</strong> {io.internal_order_items?.length || 0} item{(io.internal_order_items?.length || 0) !== 1 ? 's' : ''}</div>
                              <div><strong>Total:</strong> {formatCurrency(io.total_amount)}</div>
                              {io.priority && io.priority !== 'normal' && (
                                <div><strong>Priority:</strong> <span style={{ color: io.priority === 'urgent' ? '#DC2626' : '#D97706', fontWeight: 600 }}>{io.priority}</span></div>
                              )}
                            </div>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                            <button
                              onClick={() => approveInternalOrderTier1a(io.id)}
                              disabled={!!submittingIds.io[io.id]}
                              style={{
                                background: '#10B981',
                                color: 'white',
                                border: 'none',
                                padding: '0.5rem 0.75rem',
                                borderRadius: '6px',
                                fontWeight: 600,
                                fontSize: '0.75rem',
                                cursor: submittingIds.io[io.id] ? 'not-allowed' : 'pointer',
                                opacity: submittingIds.io[io.id] ? 0.6 : 1,
                                whiteSpace: 'nowrap',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.3rem'
                              }}
                            >
                              <FiCheckCircle size={14} />
                              Approve
                            </button>
                            <button
                              onClick={() => openApprovalModal('internal_order', io)}
                              style={{
                                background: 'white',
                                color: '#4B4B4B',
                                border: '1px solid #E5E5E5',
                                padding: '0.4rem 0.6rem',
                                borderRadius: '6px',
                                fontWeight: 600,
                                fontSize: '0.7rem',
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.3rem'
                              }}
                            >
                              <FiEye size={12} />
                              Details
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* SKU Price/Discount Approvals (Priority Items) */}
        <div style={{ marginTop: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: '#1A1A1A' }}>
              SKU Price/Discount Approvals
            </h3>
            <span style={{ fontSize: '12px', color: '#6B7280' }}>
              {skuApprovalsPending.length} pending
            </span>
          </div>
          <div style={{ background: '#fff', border: '1px solid #E5E5E5', borderRadius: '8px', overflow: 'hidden' }}>
            {skuApprovalsPending.length === 0 ? (
              <div style={{ padding: '24px', textAlign: 'center', color: '#6B7280', fontSize: '14px' }}>
                No pending SKU price/discount changes
              </div>
            ) : (
              <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {skuApprovalsPending.map((a) => (
                  <div key={a.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px', background: '#F9FAFB', borderRadius: '6px', border: '1px solid #E5E5E5' }}>
                    <div>
                      <div style={{ fontWeight: 600, color: '#1A1A1A' }}>{(a.skus || {}).code || ''}  {(a.skus || {}).name || ''}</div>
                      <div style={{ fontSize: '12px', color: '#6B7280', marginTop: '4px' }}>
                        {a.field_changed === 'cost' ? 'Cost' : 'Discount'} change: {a.field_changed === 'cost' ? formatMoney(a.old_value || 0) : `${Number(a.old_value || 0)}%`} {a.field_changed === 'cost' ? formatMoney(a.new_value || 0) : `${Number(a.new_value || 0)}%`}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button onClick={() => approveSkuPriceDiscount(a.id)} disabled={!!submittingIds.sku[a.id]} style={{ background: '#10B981', color: 'white', border: 'none', padding: '6px 12px', borderRadius: '6px', fontWeight: 600, fontSize: '12px', cursor: 'pointer' }}>
                        {submittingIds.sku[a.id] ? '...' : 'Approve'}
                      </button>
                      <button onClick={() => { const r = window.prompt('Rejection reason (optional):'); if (r !== null) rejectSkuPriceDiscount(a.id, r); }} disabled={!!submittingIds.sku[a.id]} style={{ background: 'white', color: '#DC2626', border: '1px solid #DC2626', padding: '6px 12px', borderRadius: '6px', fontWeight: 600, fontSize: '12px', cursor: 'pointer' }}>
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const getStatusBadgeStyle = (status) => {
    const baseStyle = {
      padding: "4px 8px",
      borderRadius: "12px",
      fontSize: "11px",
      fontWeight: 700,
      textTransform: "uppercase"
    };

    const statusLower = status?.toLowerCase();
    switch (statusLower) {
      case 'draft':
        return { ...baseStyle, background: "#f3f4f6", color: "#6b7280" };
      case 'pending':
        return { ...baseStyle, background: "#fef3c7", color: "#d97706" };
      case 'approved':
      case 'sent':
        return { ...baseStyle, background: "#dcfce7", color: "#166534" };
      case 'completed':
      case 'received':
        return { ...baseStyle, background: "#dbeafe", color: "#1e40af" };
      case 'cancelled':
        return { ...baseStyle, background: "#fee2e2", color: "#991b1b" };
      case 'partial':
        return { ...baseStyle, background: "#fef3c7", color: "#92400e" };
      default:
        return { ...baseStyle, background: "#f3f4f6", color: "#374151" };
    }
  };

  const perUnitMeasurementType =
    getPerUnitMeasurementType(skuFormData.per_unit_uom) ||
    (!skuFormData.per_unit_uom ? inferPerUnitMeasurementType(skuFormData) : null);

  return (
    <div className="inventory-new-container">
      {/* Compact Header Section - Matching Staff Page */}
      <div className="header-container">
        <div className="header-content">
          <div className="header-text">
            <h1 className="header-title">Inventory Management</h1>
            <p className="header-subtitle">Manage SKUs, stock levels, purchase orders and transfers</p>
          </div>
          <div className="header-stats">
            <div className="header-stat-card">
              <div className="header-stat-icon">
                <FiPackage size={12} />
              </div>
              <div className="header-stat-info">
                <span className="header-stat-value" style={skusLoading ? { opacity: 0.45 } : undefined}>
                  {skusLoading ? "" : skus.length}
                </span>
                <span className="header-stat-label">Total SKUs</span>
              </div>
            </div>
            <div className="header-stat-card warning">
              <div className="header-stat-icon">
                <FiAlertCircle size={12} />
              </div>
              <div className="header-stat-info">
                <span className="header-stat-value">{lowStockAlerts.length}</span>
                <span className="header-stat-label">Low Stock</span>
              </div>
            </div>
            {isTier1A && (
              <button
                onClick={() => {
                  setActiveTab('approvals');
                  fetchPendingApprovals();
                }}
                className="btn-primary"
              >
                Review Approvals (Tier 1A)
              </button>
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
            ...(activeTab === 'purchase-orders' ? styles.activeTab : {})
          }}
          onClick={() => setActiveTab('purchase-orders')}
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
        {isTier1A && (
          <button
            style={{
              ...styles.tab,
              ...(activeTab === 'approvals' ? styles.activeTab : {})
            }}
            onClick={() => setActiveTab('approvals')}
          >
            <FiCheckCircle size={14} />
            Approvals
          </button>
        )}
      </div>

      <div style={styles.content}>
        {activeTab === 'skus' && renderSKUsTab()}
        {activeTab === 'stock' && renderStockTab()}
        {activeTab === 'purchase-orders' && renderPurchaseOrdersTab()}
        {activeTab === 'transfers' && renderTransfersTab()}
        {activeTab === 'approvals' && isTier1A && renderApprovalsTab()}
      </div>

      {/* SKU View Modal */}
      <SkuViewModal
        open={showSkuViewModal}
        sku={viewingSKU}
        onClose={() => { setShowSkuViewModal(false); setViewingSKU(null); }}
        formatMoney={formatMoney}
        showCost={showSkuCost}
      />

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
          openViewModal("po", { id: t.id });
        }}
        onClose={() => {
          setShowStockHistoryModal(false);
          setSelectedStockItem(null);
          setStockHistory([]);
        }}
      />

      {/* SKU Modal */}
      {showSKUModal && (
        <div style={styles.modalOverlay}>
          <div className="crm-modal-panel" style={{ ...styles.modalPanel, ...responsiveModalSize, maxHeight: '88vh' }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <FiPackage size={18} />
                <h2>{editingSKU ? 'Edit SKU' : 'Add New SKU'}</h2>
              </div>
              <button
                type="button"
                className="crm-modal-close"
                onClick={() => { setShowSKUModal(false); resetSKUForm(); }}
                aria-label="Close"
              >
                <FiX />
              </button>
            </div>

            {/* Tabs Section - Matching Inventory Page Style */}
            {!editingSKU && (
              <div style={{
                ...styles.tabs,
                padding: '0 24px',
                marginBottom: 0,
                borderBottom: '1px solid #E5E5E5',
                flexShrink: 0
              }}>
                <button
                  type="button"
                  onClick={() => setSkuModalMode("multiple")}
                  style={{
                    ...styles.tab,
                    ...(skuModalMode === "multiple" ? styles.activeTab : {})
                  }}
                >
                  Add SKUs
                </button>
                <button
                  type="button"
                  onClick={() => setSkuModalMode("upload")}
                  style={{
                    ...styles.tab,
                    ...(skuModalMode === "upload" ? styles.activeTab : {})
                  }}
                >
                  Upload File
                </button>
              </div>
            )}

            {/* Scrollable Content Area */}
            <div className="crm-modal-body-pad" style={{ flex: 1, minHeight: 0 }}>

              {skuModalMode === "multiple" && !editingSKU ? (
                <form id="bulk-sku-form" onSubmit={handleBulkSKUSubmit} style={styles.form}>
                  <div style={{ marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label style={{ ...styles.label, margin: 0 }}>
                      SKUs to Add ({bulkSkus.length})
                    </label>
                    <button
                      type="button"
                      onClick={addBulkSKU}
                      style={{
                        ...styles.addButton,
                        padding: "6px 12px",
                        fontSize: "12px"
                      }}
                    >
                      <FiPlus size={14} style={{ marginRight: "4px" }} />
                      Add Row
                    </button>
                  </div>

                  {bulkSkus.length === 0 ? (
                    <div style={{
                      padding: '40px 20px',
                      textAlign: 'center',
                      color: '#4B4B4B',
                      fontSize: '13px',
                      background: '#F9F9F9',
                      borderRadius: '8px',
                      border: '2px dashed #E5E5E5'
                    }}>
                      <FiPackage size={32} color="#D1D5DB" style={{ marginBottom: '8px' }} />
                      <div>Click "Add Row" to add SKUs</div>
                    </div>
                  ) : (
                    <BulkSkuRowsTable
                      bulkSkus={bulkSkus}
                      styles={styles}
                      updateBulkSKU={updateBulkSKU}
                      removeBulkSKU={removeBulkSKU}
                      validCategories={validCategories}
                      allServices={allServices}
                      servicesDropdownRow={servicesDropdownRow}
                      setServicesDropdownRow={setServicesDropdownRow}
                      servicesSearchTerm={servicesSearchTerm}
                      setServicesSearchTerm={setServicesSearchTerm}
                      bulkServicesTriggerRef={bulkServicesTriggerRef}
                      bulkServicesDropdownRect={bulkServicesDropdownRect}
                      categoryDropdownRow={categoryDropdownRow}
                      setCategoryDropdownRow={setCategoryDropdownRow}
                      categoryBulkSearchTerm={categoryBulkSearchTerm}
                      setCategoryBulkSearchTerm={setCategoryBulkSearchTerm}
                      bulkCategoryTriggerRef={bulkCategoryTriggerRef}
                      bulkCategoryDropdownRect={bulkCategoryDropdownRect}
                      taxRates={taxRates}
                      showCost={showSkuCost}
                    />
                  )}

                </form>
              ) : editingSKU ? (
                <form id="edit-sku-form" onSubmit={handleSKUSubmit} style={styles.form}>
                  <SkuImageUploadField
                    skuId={editingSKU?.id}
                    existingImageFileName={existingImageFileName}
                    imageFile={imageFile}
                    setImageFile={setImageFile}
                    localPreviewUrl={localPreviewUrl}
                    setLocalPreviewUrl={setLocalPreviewUrl}
                    removeImage={removeImage}
                    setRemoveImage={setRemoveImage}
                  />
                  <div style={styles.formGrid}>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>SKU Code</label>
                      <input
                        type="text"
                        value={skuFormData.code}
                        onChange={(e) => setSKUFormData({ ...skuFormData, code: e.target.value })}
                        placeholder="Auto (e.g. SKU-CH-100) or enter custom code"
                        style={styles.input}
                      />
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Name *</label>
                      <input
                        type="text"
                        required
                        value={skuFormData.name}
                        onChange={(e) => setSKUFormData({ ...skuFormData, name: e.target.value })}
                        placeholder="Enter product name"
                        style={styles.input}
                      />
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Category *</label>
                      <div style={{ position: 'relative' }}>
                        <input
                          type="text"
                          required
                          value={skuFormData.category}
                          onChange={(e) => {
                            setSKUFormData({ ...skuFormData, category: e.target.value });
                            setCategorySearchTerm(e.target.value);
                            setCategoryDropdownOpen(true);
                          }}
                          onFocus={() => {
                            setCategoryDropdownOpen(true);
                            setCategorySearchTerm(skuFormData.category);
                          }}
                          onBlur={() => {
                            setTimeout(() => setCategoryDropdownOpen(false), 200);
                          }}
                          placeholder="Type or select a category"
                          style={styles.input}
                        />
                        {categoryDropdownOpen && (
                          <div style={{
                            position: 'absolute',
                            top: '100%',
                            left: 0,
                            right: 0,
                            background: '#fff',
                            border: '1px solid #E5E5E5',
                            borderRadius: '6px',
                            maxHeight: '200px',
                            overflowY: 'auto',
                            zIndex: 1000,
                            boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                            marginTop: '4px'
                          }}>
                            {validCategories
                              .filter(cat => !categorySearchTerm || cat.toLowerCase().includes(categorySearchTerm.toLowerCase()))
                              .map((cat, idx) => (
                                <div
                                  key={idx}
                                  onClick={() => {
                                    setSKUFormData({ ...skuFormData, category: cat });
                                    setCategorySearchTerm(cat);
                                    setCategoryDropdownOpen(false);
                                  }}
                                  style={{
                                    padding: '10px 12px',
                                    cursor: 'pointer',
                                    borderBottom: '1px solid #f3f4f6',
                                    fontSize: '13px',
                                    color: '#1A1A1A',
                                    textTransform: 'capitalize'
                                  }}
                                  onMouseEnter={(e) => e.target.style.background = '#f9f9f9'}
                                  onMouseLeave={(e) => e.target.style.background = '#fff'}
                                >
                                  {cat}
                                </div>
                              ))}
                            {categorySearchTerm && !validCategories.some(cat => cat.toLowerCase() === categorySearchTerm.toLowerCase()) && (
                              <div
                                onClick={() => {
                                  setSKUFormData({ ...skuFormData, category: categorySearchTerm });
                                  setCategoryDropdownOpen(false);
                                }}
                                style={{
                                  padding: '10px 12px',
                                  cursor: 'pointer',
                                  borderTop: '1px solid #E5E5E5',
                                  fontSize: '13px',
                                  color: '#FF7A00',
                                  fontWeight: 600,
                                  background: '#FFF5EB'
                                }}
                                onMouseEnter={(e) => e.target.style.background = '#FFE5CC'}
                                onMouseLeave={(e) => e.target.style.background = '#FFF5EB'}
                              >
                                + Create "{categorySearchTerm}"
                              </div>
                            )}
                            {!categorySearchTerm && validCategories.length === 0 && (
                              <div style={{
                                padding: '10px 12px',
                                fontSize: '13px',
                                color: '#999',
                                textAlign: 'center'
                              }}>
                                Type to create a new category
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Brand</label>
                      <input
                        type="text"
                        value={skuFormData.brand}
                        onChange={(e) => setSKUFormData({ ...skuFormData, brand: e.target.value })}
                        placeholder="Enter brand name (optional)"
                        style={styles.input}
                      />
                    </div>
                    <div style={{ ...styles.inputGroup, gridColumn: '1 / -1' }}>
                      <label style={styles.label}>Description</label>
                      <textarea
                        value={skuFormData.description || ""}
                        onChange={(e) => setSKUFormData({ ...skuFormData, description: e.target.value })}
                        placeholder="Enter product description (optional)"
                        rows={3}
                        style={{ ...styles.input, resize: 'vertical', minHeight: '72px' }}
                      />
                    </div>
                    {showSkuCost && (
                      <div style={styles.inputGroup}>
                        <label style={styles.label}>Cost</label>
                        <input
                          type="number"
                          {...moneyNumericProps}
                          min="0"
                          step="0.01"
                          value={skuFormData.cost || ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSKUFormData({ ...skuFormData, cost: val === "" ? 0 : parseFloat(val) || 0 });
                          }}
                          placeholder="0.00"
                          style={styles.input}
                        />
                      </div>
                    )}
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Reorder Point</label>
                      <input
                        type="number"
                        min="0"
                        value={skuFormData.reorder_point || ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSKUFormData({ ...skuFormData, reorder_point: val === "" ? 0 : parseInt(val) || 0 });
                        }}
                        placeholder="0"
                        style={styles.input}
                      />
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Min Qty Order</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={skuFormData.min_quantity_ordered ?? ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSKUFormData({ ...skuFormData, min_quantity_ordered: val === "" ? null : (parseFloat(val) || 0) });
                        }}
                        placeholder=""
                        title="If any warehouse order line has qty >= this value, Tier 1A approval is required"
                        style={styles.input}
                      />
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Priority Item</label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={!!skuFormData.is_priority_item}
                          onChange={(e) => setSKUFormData({ ...skuFormData, is_priority_item: e.target.checked })}
                        />
                        <span style={{ fontSize: 13, color: '#4B4B4B' }}>Price/discount changes require Tier 1A approval</span>
                      </label>
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Consumption</label>
                      <select
                        value={skuFormData.consumption || "absolute"}
                        onChange={(e) => setSKUFormData({ ...skuFormData, consumption: e.target.value })}
                        style={styles.input}
                      >
                        <option value="absolute">Absolute (deduct from inventory)</option>
                        <option value="partial">Partial (no deduction)</option>
                      </select>
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Unit of Procurement</label>
                      <select
                        value={skuFormData.unit_of_procurement || "pieces"}
                        onChange={(e) => setSKUFormData({ ...skuFormData, unit_of_procurement: e.target.value })}
                        style={styles.input}
                      >
                        {UNITS_OF_PROCUREMENT.map((u) => (
                          <option key={u.value} value={u.value}>{u.label}</option>
                        ))}
                      </select>
                    </div>
                    <div style={{ ...styles.inputGroup, gridColumn: "1 / -1" }}>
                      <label style={styles.label}>Per-Unit Measurement</label>
                      <div style={{ ...styles.formGrid, marginTop: 8 }}>
                        <div style={styles.inputGroup}>
                          <label style={{ ...styles.label, fontSize: 11 }}>Per-Unit UoM</label>
                          <select value={skuFormData.per_unit_uom || ""} onChange={(e) => setSKUFormData(applyPerUnitUomChange(skuFormData, e.target.value))} style={styles.input}>
                            <option value="">— Select —</option>
                            {PER_UNIT_UOMS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                          </select>
                        </div>
                        {perUnitMeasurementType === 'volume' && (
                          <div style={styles.inputGroup}>
                            <label style={{ ...styles.label, fontSize: 11 }}>Volume Per Unit</label>
                            <input type="number" min="0" step="0.01" value={skuFormData.volume_per_unit ?? ""} onChange={(e) => setSKUFormData({ ...skuFormData, volume_per_unit: e.target.value === "" ? null : parseFloat(e.target.value) || 0 })} placeholder="e.g. 0.5" style={styles.input} />
                          </div>
                        )}
                        {perUnitMeasurementType === 'weight' && (
                          <div style={styles.inputGroup}>
                            <label style={{ ...styles.label, fontSize: 11 }}>Weight Per Unit</label>
                            <input type="number" min="0" step="0.01" value={skuFormData.weight_per_unit ?? ""} onChange={(e) => setSKUFormData({ ...skuFormData, weight_per_unit: e.target.value === "" ? null : parseFloat(e.target.value) || 0 })} placeholder="e.g. 2.5" style={styles.input} />
                          </div>
                        )}
                        {perUnitMeasurementType === 'length' && (
                          <div style={styles.inputGroup}>
                            <label style={{ ...styles.label, fontSize: 11 }}>Length Per Unit</label>
                            <input type="number" min="0" step="0.01" value={skuFormData.length_per_unit ?? ""} onChange={(e) => setSKUFormData({ ...skuFormData, length_per_unit: e.target.value === "" ? null : parseFloat(e.target.value) || 0 })} placeholder="e.g. 3" style={styles.input} />
                          </div>
                        )}
                      </div>
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Tax Type (Default)</label>
                      <select
                        value={skuFormData.tax_type_id || ""}
                        onChange={(e) => {
                          const value = e.target.value;
                          const selectedTax = taxRates.find(t => String(t.id) === value);
                          setSKUFormData({
                            ...skuFormData,
                            tax_type_id: value || "",
                            tax_rate: selectedTax ? selectedTax.rate : 0
                          });
                        }}
                        style={styles.input}
                      >
                        <option value=""> No Tax </option>
                        {taxRates.map(tax => (
                          <option key={tax.id} value={String(tax.id)}>{tax.name} ({tax.rate}%)</option>
                        ))}
                      </select>
                      {skuFormData.tax_type_id && (
                        <div style={{ marginTop: '4px', fontSize: '11px', color: '#FF7A00' }}>
                          Tax rate: {skuFormData.tax_rate}%
                        </div>
                      )}
                    </div>

                    <label style={styles.label}>Services (used in)</label>
                    <div
                      ref={servicesTriggerRef}
                      style={{ position: 'relative' }}
                    >
                      <div
                        role="combobox"
                        aria-expanded={servicesDropdownOpen}
                        aria-haspopup="listbox"
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '6px',
                          alignItems: 'center',
                          minHeight: '36px',
                          padding: '6px 10px 6px 12px',
                          border: '1px solid #E5E5E5',
                          borderRadius: '6px',
                          background: '#fff',
                          cursor: 'text',
                          alignContent: 'center'
                        }}
                      >
                        {(skuFormData.service_ids || []).map(id => {
                          const svc = allServices.find(s => s.id === id);
                          return svc ? (
                            <span
                              key={id}
                              style={{
                                padding: '2px 8px',
                                background: '#FF7A00',
                                color: '#fff',
                                borderRadius: '4px',
                                fontSize: '12px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              {svc.name}
                              <FiX
                                size={12}
                                style={{ cursor: 'pointer' }}
                                onClick={(e) => {
                                  e.stopPropagation(); setSKUFormData({
                                    ...skuFormData,
                                    service_ids: (skuFormData.service_ids || []).filter(x => x !== id)
                                  });
                                }}
                              />
                            </span>
                          ) : null;
                        })}
                        <input
                          type="text"
                          value={servicesDropdownOpen ? servicesSearchTerm : ''}
                          onChange={(e) => {
                            setServicesSearchTerm(e.target.value);
                            setServicesDropdownOpen(true);
                          }}
                          onFocus={() => { setServicesSearchTerm(''); setServicesDropdownOpen(true); }}
                          onBlur={() => setTimeout(() => setServicesDropdownOpen(false), 220)}
                          placeholder="Search and select services..."
                          style={{
                            border: 'none',
                            outline: 'none',
                            flex: 1,
                            minWidth: '120px',
                            fontSize: '13px',
                            background: 'transparent'
                          }}
                        />
                        <button
                          type="button"
                          tabIndex={-1}
                          onMouseDown={(e) => { e.preventDefault(); setServicesDropdownOpen(v => !v); if (!servicesDropdownOpen) setServicesSearchTerm(''); }}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            cursor: 'pointer',
                            padding: '4px',
                            display: 'flex',
                            alignItems: 'center',
                            color: '#4B4B4B',
                            marginLeft: '4px'
                          }}
                          aria-label="Open services list"
                        >
                          <FiChevronDown size={18} style={{ transform: servicesDropdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                        </button>
                      </div>
                      {servicesDropdownOpen && servicesDropdownRect && ReactDOM.createPortal(
                        <div
                          role="listbox"
                          style={{
                            position: 'fixed',
                            top: servicesDropdownRect.top,
                            left: servicesDropdownRect.left,
                            width: servicesDropdownRect.width,
                            maxHeight: '220px',
                            overflowY: 'auto',
                            background: '#fff',
                            border: '1px solid #E5E5E5',
                            borderRadius: '6px',
                            boxShadow: '0 6px 16px rgba(0,0,0,0.12)',
                            zIndex: 100000
                          }}
                        >
                          {allServices
                            .filter(s => !(skuFormData.service_ids || []).includes(s.id))
                            .filter(s => !servicesSearchTerm || (s.name || '').toLowerCase().includes(servicesSearchTerm.toLowerCase()))
                            .map(s => (
                              <div
                                key={s.id}
                                role="option"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  setSKUFormData({
                                    ...skuFormData,
                                    service_ids: [...(skuFormData.service_ids || []), s.id]
                                  });
                                  setServicesSearchTerm('');
                                }}
                                style={{
                                  padding: '10px 12px',
                                  cursor: 'pointer',
                                  borderBottom: '1px solid #f3f4f6',
                                  fontSize: '13px',
                                  color: '#1A1A1A'
                                }}
                                onMouseEnter={e => { e.currentTarget.style.background = '#f9f9f9'; }}
                                onMouseLeave={e => { e.currentTarget.style.background = '#fff'; }}
                              >
                                {s.name}
                              </div>
                            ))}
                          {allServices.filter(s => !(skuFormData.service_ids || []).includes(s.id)).filter(s => !servicesSearchTerm || (s.name || '').toLowerCase().includes(servicesSearchTerm.toLowerCase())).length === 0 && (
                            <div style={{ padding: '10px 12px', fontSize: '13px', color: '#999' }}>
                              {servicesSearchTerm ? 'No matching services' : 'All services selected'}
                            </div>
                          )}
                        </div>,
                        document.body
                      )}
                    </div>
                  </div>
                </form>
              ) : null}
          </div>
            <div className="crm-modal-footer" style={{ flexShrink: 0 }}>
              <button
                type="button"
                className="crm-modal-btn crm-modal-btn-cancel"
                onClick={() => { setShowSKUModal(false); resetSKUForm(); }}
              >
                Cancel
              </button>
              {skuModalMode === "multiple" && !editingSKU && (
                <button
                  type="submit"
                  form="bulk-sku-form"
                  className="crm-modal-btn crm-modal-btn-primary"
                  disabled={uploadingSkus || bulkSkus.length === 0}
                >
                  {uploadingSkus ? 'Creating...' : `Create ${bulkSkus.length} SKU(s)`}
                </button>
              )}
              {skuModalMode === "upload" && !editingSKU && (
                <button
                  type="submit"
                  form="bulk-sku-form"
                  className="crm-modal-btn crm-modal-btn-primary"
                  disabled={uploadingSkus || bulkSkus.length === 0}
                >
                  {uploadingSkus ? 'Creating...' : `Create ${bulkSkus.length} SKU(s)`}
                </button>
              )}
              {editingSKU && (
                <button
                  type="submit"
                  form="edit-sku-form"
                  className="crm-modal-btn crm-modal-btn-primary"
                >
                  Update SKU
                </button>
              )}
            </div>
        </div>
        </div>
      )}

      {/* Stock Update Modal */}
      {showMonthlyUpdateModal && (
    <div style={styles.modalOverlay}>
      <div style={{
        background: "#fff",
        borderRadius: "8px",
        width: "90%",
        maxWidth: "900px",
        maxHeight: "90vh",
        display: "flex",
        flexDirection: "column",
        boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
        overflow: "hidden"
      }}>
        {/* Fixed Header */}
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "20px 24px",
          background: "#fff",
          borderBottom: "1px solid #E5E5E5",
          position: "sticky",
          top: 0,
          zIndex: 10,
          flexShrink: 0
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flex: 1 }}>
            <h2 style={{
              margin: 0,
              color: "#FF7A00",
              fontSize: "20px",
              fontWeight: 700
            }}>
              Stock Update
            </h2>
            <div style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              flex: 1,
              maxWidth: '300px'
            }}>
              <FiSearch
                size={14}
                style={{
                  position: 'absolute',
                  left: '12px',
                  color: '#4B4B4B',
                  pointerEvents: 'none'
                }}
              />
              <input
                type="text"
                placeholder="Search SKUs..."
                value={monthlyUpdateSearchTerm}
                onChange={(e) => setMonthlyUpdateSearchTerm(e.target.value)}
                style={{
                  ...styles.input,
                  paddingLeft: '36px',
                  width: '100%',
                  height: '36px',
                  fontSize: '12px'
                }}
              />
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button
              onClick={() => {
                setShowMonthlyUpdateModal(false);
                setMonthlyUpdateSearchTerm("");
              }}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "4px",
                padding: "8px 16px",
                background: "#FFFFFF",
                color: "#344054",
                border: "1px solid #D0D5DD",
                borderRadius: "6px",
                cursor: "pointer",
                fontSize: "13px",
                fontWeight: 500,
                height: "36px",
                transition: "all 0.2s ease"
              }}
            >
              Cancel
            </button>
            <button
              onClick={handleMonthlyUpdateSubmit}
              disabled={monthlyUpdateSubmitting}
              style={{
                background: "#FF7A00",
                color: "#FFFFFF",
                padding: "8px 16px",
                borderRadius: "6px",
                border: "none",
                fontWeight: 600,
                cursor: monthlyUpdateSubmitting ? "not-allowed" : "pointer",
                fontSize: "13px",
                display: "flex",
                alignItems: "center",
                gap: "6px",
                height: "36px",
                opacity: monthlyUpdateSubmitting ? 0.7 : 1,
                transition: "all 0.2s ease"
              }}
            >
              <FiCheckCircle size={14} style={{ animation: monthlyUpdateSubmitting ? "spin 1s linear infinite" : "none" }} />
              {monthlyUpdateSubmitting ? "Submitting..." : "Submit Update"}
            </button>
            <button
              onClick={() => {
                setShowMonthlyUpdateModal(false);
                setMonthlyUpdateSearchTerm("");
              }}
              style={{
                border: "none",
                background: "transparent",
                cursor: "pointer",
                color: "#4B4B4B",
                fontSize: "24px",
                lineHeight: "1",
                padding: "0",
                width: "32px",
                height: "32px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: "4px",
                transition: "background 0.2s ease"
              }}
              onMouseEnter={(e) => e.target.style.background = "#f3f4f6"}
              onMouseLeave={(e) => e.target.style.background = "transparent"}
            >
              <FiX size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Table Area */}
        <div style={{
          flex: 1,
          overflowY: "auto",
          overflowX: "auto",
          padding: "0"
        }}>
          <div style={{
            padding: "20px 24px",
            minHeight: "100%"
          }}>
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
                  {monthlyUpdateData
                    .filter(item => {
                      if (!monthlyUpdateSearchTerm.trim()) return true;
                      const searchLower = monthlyUpdateSearchTerm.toLowerCase();
                      return (
                        (item.sku_code && item.sku_code.toLowerCase().includes(searchLower)) ||
                        (item.sku_name && item.sku_name.toLowerCase().includes(searchLower))
                      );
                    })
                    .map((item, index) => {
                      const diff = item.new_on_hand - item.current_on_hand;
                      return (
                        <tr key={item.sku_id} style={styles.tr}>
                          <td style={styles.td}><strong>{item.sku_code}</strong></td>
                          <td style={styles.td}>{item.sku_name}</td>
                          <td style={styles.td}>{item.current_on_hand}</td>
                          <td style={styles.td}>
                            <input
                              type="number"
                              min="0"
                              value={item.new_on_hand}
                              onChange={(e) => {
                                const updated = [...monthlyUpdateData];
                                updated[index].new_on_hand = parseDecimalQty(e.target.value, 0);
                                setMonthlyUpdateData(updated);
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
                                fontWeight: 500
                              }}
                            />
                          </td>
                          <td style={{
                            ...styles.td,
                            color: diff > 0 ? '#15803d' : diff < 0 ? '#dc2626' : '#4B4B4B',
                            fontWeight: 600
                          }}>
                            {diff > 0 ? '+' : ''}{diff}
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
    </div>
      )}

      {/* Stock Addon Modal (Tier 1, 1A, and 2) */}
      {showStockAddonModal && canUseStockAddon && (
        <div style={styles.modalOverlay}>
          <div style={{
            background: "#fff",
            borderRadius: "8px",
            width: "90%",
            maxWidth: "720px",
            maxHeight: "90vh",
            display: "flex",
            flexDirection: "column",
            boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
            overflow: "hidden"
          }}>
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "20px 24px",
              borderBottom: "1px solid #E5E5E5",
              flexShrink: 0
            }}>
              <h2 style={{ margin: 0, color: "#FF7A00", fontSize: "20px", fontWeight: 700 }}>
                Stock Addon
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowStockAddonModal(false);
                  setStockAddonData([]);
                  setStockAddonLocationId("");
                  setStockAddonUploadFileName("");
                }}
                style={{
                  border: "none",
                  background: "transparent",
                  cursor: "pointer",
                  color: "#4B4B4B",
                  padding: 0,
                  display: "flex",
                  alignItems: "center"
                }}
                aria-label="Close"
              >
                <FiX size={18} />
              </button>
            </div>

            <div style={{ padding: "20px 24px", overflowY: "auto", flex: 1 }}>
              <p style={{ margin: "0 0 16px", color: "#4B4B4B", fontSize: "13px", lineHeight: 1.5 }}>
                Download the Excel template with all company SKUs, fill in the quantities to add, upload the file, then select the target location and apply. Rows that do not match an existing SKU code or name will be created as new SKUs with default values (cost, reorder point, etc. set to 0).
              </p>

              <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", marginBottom: "20px" }}>
                <button
                  type="button"
                  onClick={downloadStockAddonTemplate}
                  disabled={stockAddonDownloading}
                  style={{ ...styles.secondaryButton, opacity: stockAddonDownloading ? 0.65 : 1 }}
                >
                  <FiDownload size={12} style={{ marginRight: "4px" }} />
                  {stockAddonDownloading ? "Preparing..." : "Download Excel Template"}
                </button>
                <input
                  ref={stockAddonFileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleStockAddonFileUpload}
                  style={{ display: "none" }}
                />
                <button
                  type="button"
                  onClick={() => stockAddonFileInputRef.current?.click()}
                  style={styles.secondaryButton}
                >
                  <FiUpload size={12} style={{ marginRight: "4px" }} />
                  Upload Excel
                </button>
              </div>

              {stockAddonUploadFileName && (
                <div style={{
                  padding: "10px 12px",
                  background: "#F0FDF4",
                  border: "1px solid #BBF7D0",
                  borderRadius: "6px",
                  marginBottom: "16px",
                  fontSize: "13px",
                  color: "#166534"
                }}>
                  <FiFile size={14} style={{ marginRight: "6px", verticalAlign: "middle" }} />
                  Loaded: {stockAddonUploadFileName} — {stockAddonResolvedRows.length} SKU(s) with quantity &gt; 0
                  {stockAddonNewSkuRows.length > 0 && (
                    <span style={{ marginLeft: "8px", color: "#B45309", fontWeight: 600 }}>
                      ({stockAddonNewSkuRows.length} new SKU(s) to be created)
                    </span>
                  )}
                </div>
              )}

              <div style={styles.inputGroup}>
                <label style={styles.label}>Location *</label>
                <select
                  value={stockAddonLocationId}
                  onChange={(e) => setStockAddonLocationId(e.target.value)}
                  style={{ ...styles.locationSelect, width: "100%" }}
                >
                  <option value="">Select location</option>
                  {(isTier1A ? locations : stockLocationOptions).map((loc) => (
                    <option key={loc.id} value={loc.id}>{loc.name}</option>
                  ))}
                </select>
              </div>

              {stockAddonNewSkuRows.length > 0 && (
                <div style={{ marginBottom: "16px" }}>
                  <div style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    marginBottom: "8px"
                  }}>
                    <span style={{
                      padding: "2px 8px",
                      borderRadius: "4px",
                      fontSize: "11px",
                      fontWeight: 700,
                      background: "#FEF3C7",
                      color: "#92400E"
                    }}>
                      NEW
                    </span>
                    <h3 style={{ margin: 0, fontSize: "14px", fontWeight: 600, color: "#92400E" }}>
                      New SKUs to be created ({stockAddonNewSkuRows.length})
                    </h3>
                  </div>
                  <p style={{ margin: "0 0 8px", fontSize: "12px", color: "#6B7280" }}>
                    These rows do not match any existing SKU code or name. They will be added to company SKUs with default fields set to 0.
                  </p>
                  <div style={{ ...styles.tableContainer, maxHeight: "220px", overflowY: "auto", border: "1px solid #FDE68A" }}>
                    <table style={styles.table}>
                      <thead>
                        <tr style={styles.tableHeader}>
                          <th style={styles.th}>SKU Code</th>
                          <th style={styles.th}>Name</th>
                          <th style={styles.th}>Quantity to Add</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stockAddonNewSkuRows.slice(0, 50).map((item) => (
                          <tr key={`new-${item.sku_code}`} style={{ ...styles.tr, background: "#FFFBEB" }}>
                            <td style={styles.td}><strong>{item.sku_code}</strong></td>
                            <td style={styles.td}>{item.sku_name || item.sku_code}</td>
                            <td style={styles.td}>{item.quantity}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {stockAddonNewSkuRows.length > 50 && (
                      <p style={{ margin: "8px 0 0", fontSize: "12px", color: "#6B7280" }}>
                        Showing first 50 of {stockAddonNewSkuRows.length} new SKU rows
                      </p>
                    )}
                  </div>
                </div>
              )}

              {stockAddonExistingSkuRows.length > 0 && (
                <div style={{ marginBottom: "16px" }}>
                  <h3 style={{ margin: "0 0 8px", fontSize: "14px", fontWeight: 600, color: "#1A1A1A" }}>
                    Existing SKUs to update ({stockAddonExistingSkuRows.length})
                  </h3>
                  <div style={{ ...styles.tableContainer, maxHeight: "220px", overflowY: "auto" }}>
                    <table style={styles.table}>
                      <thead>
                        <tr style={styles.tableHeader}>
                          <th style={styles.th}>SKU Code</th>
                          <th style={styles.th}>Name</th>
                          <th style={styles.th}>Matched By</th>
                          <th style={styles.th}>Quantity to Add</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stockAddonExistingSkuRows.slice(0, 50).map((item) => (
                          <tr key={`existing-${item.matchedSku?.id || item.sku_code}`} style={styles.tr}>
                            <td style={styles.td}><strong>{item.matchedSku?.code || item.sku_code}</strong></td>
                            <td style={styles.td}>{item.matchedSku?.name || item.sku_name || "-"}</td>
                            <td style={styles.td}>
                              <span style={{
                                padding: "2px 8px",
                                borderRadius: "4px",
                                fontSize: "11px",
                                fontWeight: 600,
                                background: "#DCFCE7",
                                color: "#166534",
                                textTransform: "capitalize"
                              }}>
                                {item.matchedBy || "—"}
                              </span>
                            </td>
                            <td style={styles.td}>{item.quantity}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {stockAddonExistingSkuRows.length > 50 && (
                      <p style={{ margin: "8px 0 0", fontSize: "12px", color: "#6B7280" }}>
                        Showing first 50 of {stockAddonExistingSkuRows.length} existing SKU rows
                      </p>
                    )}
                  </div>
                </div>
              )}

              {stockAddonResolvedRows.length === 0 && stockAddonUploadFileName && (
                <div style={{
                  padding: "12px",
                  background: "#FEF2F2",
                  border: "1px solid #FECACA",
                  borderRadius: "6px",
                  fontSize: "13px",
                  color: "#991B1B"
                }}>
                  No rows with quantity greater than 0 were found in the uploaded file.
                </div>
              )}
            </div>

            <div style={{
              padding: "16px 24px",
              borderTop: "1px solid #E5E5E5",
              display: "flex",
              justifyContent: "flex-end",
              gap: "12px",
              flexShrink: 0
            }}>
              <button
                type="button"
                onClick={() => {
                  setShowStockAddonModal(false);
                  setStockAddonData([]);
                  setStockAddonLocationId("");
                  setStockAddonUploadFileName("");
                }}
                style={{
                  padding: "8px 16px",
                  background: "#FFFFFF",
                  color: "#344054",
                  border: "1px solid #D0D5DD",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontSize: "13px",
                  fontWeight: 500
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleStockAddonSubmit}
                disabled={stockAddonSubmitting || !stockAddonLocationId || stockAddonResolvedRows.length === 0}
                style={{
                  ...styles.addButton,
                  opacity: stockAddonSubmitting || !stockAddonLocationId || stockAddonResolvedRows.length === 0 ? 0.65 : 1
                }}
              >
                <FiCheckCircle size={14} style={{ marginRight: "4px" }} />
                {stockAddonSubmitting ? "Applying..." : "Apply Stock Addon"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Purchase Order (Warehouse Order) Modal */}
      {showPOModal && (
    <div style={styles.modalOverlay}>
      <div className="crm-modal-panel" style={{ ...styles.modal, maxWidth: '800px', padding: 0, overflow: 'hidden' }}>
        <div className="crm-modal-header">
          <div className="crm-modal-header-center">
            <h2>Order from Warehouse</h2>
          </div>
          <button type="button" className="crm-modal-close" onClick={() => { setShowPOModal(false); resetPOForm(); }} aria-label="Close">
            <FiX />
          </button>
        </div>
        <form onSubmit={handlePOSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, margin: 0 }}>
          <div className="crm-modal-body-pad" style={{ flex: 1, minHeight: 0 }}>
          <div style={styles.formGrid}>
            <div style={styles.inputGroup}>
              <label style={styles.label}>Requesting Location *</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  required
                  value={poLocationSearchTerm || locations.filter(l => !l.is_warehouse).find(l => l.id === poFormData.requesting_location_id)?.name || ""}
                  onChange={(e) => {
                    const searchValue = e.target.value;
                    setPOLocationSearchTerm(searchValue);
                    setPOLocationDropdownOpen(true);
                    const matched = locations.filter(l => !l.is_warehouse).find(l =>
                      l.name.toLowerCase() === searchValue.toLowerCase()
                    );
                    if (matched) {
                      setPOFormData({ ...poFormData, requesting_location_id: matched.id });
                    } else {
                      setPOFormData({ ...poFormData, requesting_location_id: "" });
                    }
                  }}
                  onFocus={() => {
                    setPOLocationDropdownOpen(true);
                    setPOLocationSearchTerm(locations.filter(l => !l.is_warehouse).find(l => l.id === poFormData.requesting_location_id)?.name || "");
                  }}
                  onBlur={() => {
                    setTimeout(() => setPOLocationDropdownOpen(false), 200);
                  }}
                  placeholder="Search or select location"
                  style={styles.input}
                />
                {poLocationDropdownOpen && (
                  <div style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    background: '#fff',
                    border: '1px solid #E5E5E5',
                    borderRadius: '6px',
                    maxHeight: '200px',
                    overflowY: 'auto',
                    zIndex: 1000,
                    boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                    marginTop: '4px'
                  }}>
                    {locations
                      .filter(l => !l.is_warehouse)
                      .filter(l => !poLocationSearchTerm || l.name.toLowerCase().includes(poLocationSearchTerm.toLowerCase()))
                      .map((loc) => (
                        <div
                          key={loc.id}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setPOFormData({ ...poFormData, requesting_location_id: loc.id });
                            setPOLocationSearchTerm(loc.name);
                            setPOLocationDropdownOpen(false);
                          }}
                          style={{
                            padding: '10px 12px',
                            cursor: 'pointer',
                            borderBottom: '1px solid #f3f4f6',
                            fontSize: '13px',
                            color: '#1A1A1A'
                          }}
                          onMouseEnter={(e) => e.target.style.background = '#f9f9f9'}
                          onMouseLeave={(e) => e.target.style.background = '#fff'}
                        >
                          {loc.name}
                        </div>
                      ))}
                    {locations.filter(l => !l.is_warehouse).length === 0 && (
                      <div style={{ padding: '10px 12px', fontSize: '13px', color: '#4B4B4B', textAlign: 'center' }}>
                        No locations found
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div style={styles.inputGroup}>
              <label style={styles.label}>Warehouse *</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  required
                  value={poWarehouseSearchTerm || warehouses.find(w => w.id === poFormData.warehouse_id)?.name || ""}
                  onChange={(e) => {
                    const searchValue = e.target.value;
                    setPOWarehouseSearchTerm(searchValue);
                    setPOWarehouseDropdownOpen(true);
                    const matched = warehouses.find(w =>
                      w.name.toLowerCase() === searchValue.toLowerCase()
                    );
                    if (matched) {
                      setPOFormData({ ...poFormData, warehouse_id: matched.id });
                      fetchPriorityPricing(matched.id);
                    } else {
                      setPOFormData({ ...poFormData, warehouse_id: "" });
                      setPriorityPricingOptions([]);
                      setSelectedPriorityPricing(null);
                    }
                  }}
                  onFocus={() => {
                    setPOWarehouseDropdownOpen(true);
                    setPOWarehouseSearchTerm(warehouses.find(w => w.id === poFormData.warehouse_id)?.name || "");
                  }}
                  onBlur={() => {
                    setTimeout(() => setPOWarehouseDropdownOpen(false), 200);
                  }}
                  placeholder="Search or select warehouse"
                  style={styles.input}
                />
                {poWarehouseDropdownOpen && (
                  <div style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    background: '#fff',
                    border: '1px solid #E5E5E5',
                    borderRadius: '6px',
                    maxHeight: '200px',
                    overflowY: 'auto',
                    zIndex: 1000,
                    boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                    marginTop: '4px'
                  }}>
                    {warehouses
                      .filter(w => !poWarehouseSearchTerm || w.name.toLowerCase().includes(poWarehouseSearchTerm.toLowerCase()))
                      .map((wh) => (
                        <div
                          key={wh.id}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setPOFormData({ ...poFormData, warehouse_id: wh.id });
                            setPOWarehouseSearchTerm(wh.name);
                            setPOWarehouseDropdownOpen(false);
                            fetchPriorityPricing(wh.id);
                          }}
                          style={{
                            padding: '10px 12px',
                            cursor: 'pointer',
                            borderBottom: '1px solid #f3f4f6',
                            fontSize: '13px',
                            color: '#1A1A1A'
                          }}
                          onMouseEnter={(e) => e.target.style.background = '#f9f9f9'}
                          onMouseLeave={(e) => e.target.style.background = '#fff'}
                        >
                          {wh.name}
                        </div>
                      ))}
                    {warehouses.length === 0 && (
                      <div style={{ padding: '10px 12px', fontSize: '13px', color: '#4B4B4B', textAlign: 'center' }}>
                        No warehouses found
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div style={styles.inputGroup}>
              <label style={styles.label}>Expected Date</label>
              <input
                type="date"
                value={poFormData.expected_date}
                onChange={(e) => setPOFormData({ ...poFormData, expected_date: e.target.value })}
                placeholder="Select expected delivery date"
                style={styles.input}
              />
            </div>
            <div style={styles.inputGroup}>
              <label style={styles.label}>Priority</label>
              {priorityPricingOptions.length > 0 ? (
                <select
                  value={poFormData.priority}
                  onChange={(e) => {
                    const key = e.target.value;
                    setPOFormData({ ...poFormData, priority: key });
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
                  {poFormData.warehouse_id ? 'No priority options defined by warehouse' : 'Select a warehouse first'}
                </div>
              )}
              {selectedPriorityPricing && Number(selectedPriorityPricing.extra_charge) > 0 && (
                <div style={{ fontSize: 11, color: '#D97706', marginTop: 4, fontWeight: 500 }}>
                  {selectedPriorityPricing.description || `Extra charge: ${selectedPriorityPricing.charge_type === 'percent' ? selectedPriorityPricing.extra_charge + '%' : formatMoney(selectedPriorityPricing.extra_charge)}`}
                </div>
              )}
            </div>
          </div>

          <div style={{ marginTop: '20px', marginBottom: '16px' }}>
            <div style={{ marginBottom: '8px' }}>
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
                  value={poSkuSearchTerm.search || ''}
                  onChange={(e) => {
                    setPOSkuSearchTerm({ ...poSkuSearchTerm, search: e.target.value });
                    setPOSkuDropdownOpen({ ...poSkuDropdownOpen, search: true });
                  }}
                  onFocus={() => setPOSkuDropdownOpen({ ...poSkuDropdownOpen, search: true })}
                  onBlur={() => setTimeout(() => setPOSkuDropdownOpen({ ...poSkuDropdownOpen, search: false }), 180)}
                  className="iod-wh-form-sku-search-input"
                  autoComplete="off"
                />
                {poSkuSearchTerm.search && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setPOSkuSearchTerm({ ...poSkuSearchTerm, search: '' });
                      setPOSkuDropdownOpen({ ...poSkuDropdownOpen, search: false });
                    }}
                    className="iod-wh-form-sku-search-clear"
                    aria-label="Clear SKU search"
                  >
                    <FiX size={14} />
                  </button>
                )}
                {poSkuDropdownOpen.search && (poSkuSearchTerm.search || '').trim() && (
                  <div className="iod-wh-form-sku-search-dropdown">
                    {(() => {
                      const searchLower = (poSkuSearchTerm.search || '').toLowerCase().trim();
                      const matches = skus
                        .filter((sku) =>
                          (sku.code || '').toLowerCase().includes(searchLower) ||
                          (sku.name || '').toLowerCase().includes(searchLower)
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
                          onClick={() => {
                            if (poFormData.items.some((it) => String(it.sku_id) === String(sku.id))) {
                              showError("Validation Error", "This SKU is already on the order");
                              return;
                            }
                            const newItem = {
                              sku_id: sku.id,
                              qty: 1,
                              unit_price: sku.cost != null && sku.cost !== "" ? sku.cost : 0,
                              tax_rate: parseFloat(sku.tax_rate) || 0,
                              ...getPerUnitPayload(sku),
                            };
                            setPOFormData({ ...poFormData, items: [...poFormData.items, newItem] });
                            setPOSkuSearchTerm({ ...poSkuSearchTerm, search: '' });
                            setPOSkuDropdownOpen({ ...poSkuDropdownOpen, search: false });
                          }}
                        >
                          <span className="iod-wh-form-sku-search-option-name">{sku.name}</span>
                          <span className="iod-wh-form-sku-search-option-meta">
                            {sku.code} · {formatMoney(sku.cost || 0)}
                          </span>
                        </button>
                      ));
                    })()}
                  </div>
                )}
              </div>
              <p className="iod-wh-form-sku-search-hint">
                Type to search and select an item to add to the order
              </p>
            </div>

            {poFormData.items.length === 0 ? (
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
                      <th style={{ width: '10%' }}>SKU</th>
                      <th style={{ width: '22%' }}>Item</th>
                      <th className="iod-wh-form-th-num" style={{ width: '10%' }}>Qty</th>
                      <th className="iod-wh-form-th-num" style={{ width: '12%' }}>{`Unit Price (${getCurrSym()})`}</th>
                      <th className="iod-wh-form-th-num" style={{ width: '8%' }}>Tax %</th>
                      <th className="iod-wh-form-th-num" style={{ width: '12%' }}>Line Total</th>
                      <th className="iod-wh-form-th-action"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {poFormData.items.map((item, index) => {
                      const currentSKU = skus.find(s => s.id === item.sku_id);
                      const taxRate = item.tax_rate ?? currentSKU?.tax_rate ?? 0;
                      const qty = parseDecimalQty(item.qty, 0);
                      const unitPrice = parseFloat(item.unit_price) || 0;
                      const cost = qty * unitPrice;
                      const lineTax = cost * (parseFloat(taxRate) || 0) / 100;
                      const lineTotal = cost + lineTax;
                      return (
                        <tr key={index}>
                          <td style={{ fontWeight: 600, color: '#FF7A00' }}>
                            {currentSKU?.code || 'N/A'}
                          </td>
                          <td>
                            <span style={{ display: 'block', color: '#1A1A1A' }}>{currentSKU?.name || 'Unknown SKU'}</span>
                            {currentSKU && formatPerUnitConversionLine(currentSKU, item.qty) && (
                              <div style={{ fontSize: '0.65rem', color: '#6B7280', marginTop: 2 }}>{formatPerUnitConversionLine(currentSKU, item.qty)}</div>
                            )}
                          </td>
                          <td className="iod-wh-form-td-num">
                            <input
                              type="text"
                              inputMode="decimal"
                              required
                              value={item.qty ?? ''}
                              onChange={(e) => updatePOItem(index, 'qty', sanitizeNumericString(e.target.value, { allowDecimal: true }))}
                              placeholder="0"
                              className="iod-wh-form-num-input"
                              aria-label={`Quantity for ${currentSKU?.code || 'item'}`}
                              {...poNumericDecimal}
                            />
                          </td>
                          <td className="iod-wh-form-td-num">
                            <input
                              type="text"
                              inputMode="decimal"
                              required
                              value={item.unit_price ?? ''}
                              onChange={(e) => updatePOItem(index, 'unit_price', sanitizeNumericString(e.target.value, { allowDecimal: true }))}
                              placeholder="0.00"
                              className="iod-wh-form-num-input"
                              aria-label={`Unit price for ${currentSKU?.code || 'item'}`}
                              {...poNumericDecimal}
                            />
                          </td>
                          <td className="iod-wh-form-td-num">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={item.tax_rate != null && item.tax_rate !== '' ? item.tax_rate : numberInputDisplay(taxRate)}
                              onChange={(e) => updatePOItem(index, 'tax_rate', sanitizeNumericString(e.target.value, { allowDecimal: true }))}
                              placeholder="0"
                              className="iod-wh-form-num-input"
                              style={{ maxWidth: '64px' }}
                              aria-label={`Tax percent for ${currentSKU?.code || 'item'}`}
                              {...poNumericDecimal}
                            />
                          </td>
                          <td className="iod-wh-form-td-num" style={{ fontWeight: 700 }}>
                            {formatMoney(lineTotal)}
                          </td>
                          <td className="iod-wh-form-td-action">
                            <button type="button" onClick={() => removePOItem(index)} className="iod-wh-form-remove-btn" title="Remove item" aria-label="Remove item">
                              <FiX size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    {(() => {
                      const subtotalCost = poFormData.items.reduce((sum, it) => sum + (parseDecimalQty(it.qty, 0) * (parseFloat(it.unit_price) || 0)), 0);
                      const taxTotal = poFormData.items.reduce((sum, it) => {
                        const currentSKU = skus.find(s => s.id === it.sku_id);
                        const taxRate = it.tax_rate ?? currentSKU?.tax_rate ?? 0;
                        const cost = parseDecimalQty(it.qty, 0) * (parseFloat(it.unit_price) || 0);
                        return sum + (cost * (parseFloat(taxRate) || 0) / 100);
                      }, 0);
                      let priorityChargeAmt = 0;
                      if (selectedPriorityPricing && Number(selectedPriorityPricing.extra_charge) > 0) {
                        priorityChargeAmt = selectedPriorityPricing.charge_type === 'percent'
                          ? (subtotalCost * Number(selectedPriorityPricing.extra_charge) / 100)
                          : Number(selectedPriorityPricing.extra_charge);
                      }
                      const grandTotal = subtotalCost + taxTotal + priorityChargeAmt;
                      return (
                        <>
                          <tr style={{ background: '#F9FAFB' }}>
                            <td colSpan={5} className="iod-wh-form-td-num" style={{ fontWeight: 600, color: '#4B4B4B' }}>Subtotal (cost)</td>
                            <td colSpan={2} className="iod-wh-form-td-num" style={{ fontWeight: 600 }}>{formatMoney(subtotalCost)}</td>
                          </tr>
                          <tr style={{ background: '#F9FAFB' }}>
                            <td colSpan={5} className="iod-wh-form-td-num" style={{ color: '#4B4B4B' }}>Tax</td>
                            <td colSpan={2} className="iod-wh-form-td-num">{formatMoney(taxTotal)}</td>
                          </tr>
                          {priorityChargeAmt > 0 && (
                            <tr style={{ background: '#FEF3C7' }}>
                              <td colSpan={5} className="iod-wh-form-td-num" style={{ fontWeight: 600, color: '#D97706' }}>
                                Priority charge ({selectedPriorityPricing?.label})
                              </td>
                              <td colSpan={2} className="iod-wh-form-td-num" style={{ fontWeight: 600, color: '#D97706' }}>+{formatMoney(priorityChargeAmt)}</td>
                            </tr>
                          )}
                          <tr style={{ background: '#FFF5EB', borderTop: '2px solid #FF7A00' }}>
                            <td colSpan={5} className="iod-wh-form-td-num" style={{ fontWeight: 700, fontSize: '0.85rem' }}>Grand total</td>
                            <td colSpan={2} className="iod-wh-form-td-num" style={{ fontWeight: 700, fontSize: '0.9rem', color: '#FF7A00' }}>{formatMoney(grandTotal)}</td>
                          </tr>
                        </>
                      );
                    })()}
                  </tfoot>
                </table>
              </div>
            )}
          </div>
          </div>

          <div className="crm-modal-footer">
            <button type="button" className="crm-modal-btn crm-modal-btn-cancel" onClick={() => { setShowPOModal(false); resetPOForm(); }}>
              Cancel
            </button>
            <button type="submit" className="crm-modal-btn crm-modal-btn-primary">
              Create Warehouse Order
            </button>
          </div>
        </form>
      </div>
    </div>
      )}

      {/* Stock Transfer Modal */}
      {showTransferModal && (
    <div style={styles.modalOverlay}>
      <div className="crm-modal-panel" style={{ ...styles.modal, maxWidth: '800px', padding: 0, overflow: 'hidden' }}>
        <div className="crm-modal-header">
          <div className="crm-modal-header-center">
            <h2>Create Stock Transfer</h2>
          </div>
          <button type="button" className="crm-modal-close" onClick={() => { setShowTransferModal(false); resetTransferForm(); }} aria-label="Close">
            <FiX />
          </button>
        </div>
        <form onSubmit={handleTransferSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, margin: 0 }}>
          <div className="crm-modal-body-pad" style={{ flex: 1, minHeight: 0 }}>
          <div style={styles.formGrid}>
            <div style={styles.inputGroup}>
              <label style={styles.label}>From Location *</label>
              <select
                required
                value={transferFormData.from_location_id}
                onChange={(e) => setTransferFormData({ ...transferFormData, from_location_id: e.target.value })}
                style={styles.input}
              >
                <option value="">Select source location</option>
                {locations.map(loc => (
                  <option key={loc.id} value={loc.id}>{loc.name}</option>
                ))}
              </select>
            </div>
            <div style={styles.inputGroup}>
              <label style={styles.label}>To Location *</label>
              <select
                required
                value={transferFormData.to_location_id}
                onChange={(e) => setTransferFormData({ ...transferFormData, to_location_id: e.target.value })}
                style={styles.input}
              >
                <option value="">Select destination location</option>
                {locations.map(loc => (
                  <option key={loc.id} value={loc.id}>{loc.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ marginTop: '20px', marginBottom: '16px' }}>
            <div style={{ marginBottom: '8px' }}>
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
                <FiPackage size={32} color="#FFB366" style={{ marginBottom: '8px' }} />
                <div style={{ fontWeight: 700, color: '#6B7280', marginBottom: 4 }}>No items added yet</div>
                <div>Search and select an SKU above to add items to your transfer.</div>
              </div>
            ) : (
              <div className={`iod-items-table-wrap iod-warehouse-order-form-table ${TIER1_TABLE_SCROLL}`}>
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: '45%' }}>SKU</th>
                      <th className="iod-wh-form-th-num" style={{ width: '25%' }}>Quantity</th>
                      <th className="iod-wh-form-th-action"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {transferFormData.items.map((item, index) => {
                      const currentSKU = skus.find((s) => String(s.id) === String(item.sku_id));
                      return (
                        <tr key={item.sku_id || index}>
                          <td>
                            <div style={{ fontWeight: 700, color: '#1A1A1A' }}>{currentSKU?.code || '—'}</div>
                            <div style={{ fontSize: '0.72rem', color: '#6B7280', marginTop: 2 }}>{currentSKU?.name || ''}</div>
                          </td>
                          <td className="iod-wh-form-td-num">
                            <input
                              type="number"
                              min="0.01"
                              step="0.01"
                              required
                              value={item.qty}
                              onChange={(e) => updateTransferItem(index, 'qty', parseDecimalQty(e.target.value, 0))}
                              placeholder="Qty"
                              className="iod-wh-form-num-input"
                              aria-label={`Quantity for ${currentSKU?.code || 'item'}`}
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

          <div style={{ ...styles.inputGroup, gridColumn: '1 / -1', marginTop: '16px' }}>
            <label style={styles.label}>Notes</label>
            <textarea
              value={transferFormData.notes}
              onChange={(e) => setTransferFormData({ ...transferFormData, notes: e.target.value })}
              style={{
                ...styles.input,
                minHeight: '80px',
                resize: 'vertical',
                fontFamily: 'inherit'
              }}
              placeholder="Optional notes about this transfer..."
            />
          </div>
          </div>
          <div className="crm-modal-footer">
            <button type="button" className="crm-modal-btn crm-modal-btn-cancel" onClick={() => { setShowTransferModal(false); resetTransferForm(); }}>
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

      {/* Approval Details Modal (Tier 1A) */}
      {showApprovalModal && selectedApproval && isTier1A && (
    <div style={styles.modalOverlay}>
      <div
        className={selectedApproval.type === 'internal_order' ? 'iod-modal-warehouse-order' : undefined}
        style={{
          ...(selectedApproval.type === 'internal_order' ? {} : styles.modal),
          maxWidth: selectedApproval.type === 'internal_order' ? undefined : '90vw',
          width: selectedApproval.type === 'internal_order' ? undefined : '800px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          boxSizing: 'border-box',
          overflow: selectedApproval.type === 'internal_order' ? 'hidden' : undefined,
        }}
      >
        <div className="crm-modal-header">
          <div className="crm-modal-header-center">
            <h2>{selectedApproval.type === 'po' ? 'Purchase Order Details' : selectedApproval.type === 'internal_order' ? 'Branch Order Details' : 'Stock Transfer Details'}</h2>
          </div>
          <button type="button" className="crm-modal-close" onClick={closeApprovalModal} aria-label="Close">
            <FiX />
          </button>
        </div>

        <div
          className={selectedApproval.type === 'internal_order' ? 'iod-modal-warehouse-order-body' : undefined}
          style={selectedApproval.type !== 'internal_order' ? { flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '20px 24px', minWidth: 0 } : undefined}
        >
          {selectedApproval.type === 'po' ? (
            <div>
              <div style={{ marginBottom: '1.5rem' }}>
                <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: '#1A1A1A' }}>
                  Purchase Order Information
                </h3>
                <div style={{ background: '#F9F9F9', padding: '1rem', borderRadius: '6px', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>PO ID</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {selectedApproval.data.id?.substring(0, 8) || selectedApproval.data.id}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Warehouse</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {selectedApproval.data.fulfilling_location?.name || selectedApproval.data.vendors?.name || 'N/A'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Total Amount</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {formatCurrency(selectedApproval.data.total_amount || selectedApproval.data.total)}
                    </div>
                  </div>
                  {selectedApproval.data.expected_date && (
                    <div>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Expected Date</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                        {formatDate(selectedApproval.data.expected_date)}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div>
                {(() => {
                  const items = selectedApproval.data.internal_order_items || selectedApproval.data.po_items;
                  return (
                    <>
                      <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: '#1A1A1A' }}>
                        Items ({items?.length || 0})
                      </h3>
                      <div style={{ background: '#F9F9F9', padding: '1rem', borderRadius: '6px', maxHeight: '300px', overflowY: 'auto' }}>
                        {items && items.length > 0 ? (
                          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                            <thead>
                              <tr style={{ borderBottom: '1px solid #E5E5E5' }}>
                                <th style={{ textAlign: 'left', padding: '0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#4B4B4B' }}>SKU</th>
                                <th style={{ textAlign: 'left', padding: '0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#4B4B4B' }}>Name</th>
                                <th style={{ textAlign: 'right', padding: '0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#4B4B4B' }}>Quantity</th>
                                <th style={{ textAlign: 'right', padding: '0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#4B4B4B' }}>Unit Cost</th>
                                <th style={{ textAlign: 'right', padding: '0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#4B4B4B' }}>Total</th>
                              </tr>
                            </thead>
                            <tbody>
                              {items.map((item, idx) => {
                                const unitCost = item.unit_cost || 0;
                                const quantity = item.requested_qty || item.qty || 0;
                                const totalCost = quantity * unitCost;
                                return (
                                  <tr key={idx} style={{ borderBottom: '1px solid #F3F4F6' }}>
                                    <td style={{ padding: '0.5rem', fontSize: '0.75rem', color: '#1A1A1A' }}>{item.skus?.code || 'N/A'}</td>
                                    <td style={{ padding: '0.5rem', fontSize: '0.75rem', color: '#1A1A1A' }}>{item.skus?.name || 'N/A'}</td>
                                    <td style={{ padding: '0.5rem', fontSize: '0.75rem', color: '#1A1A1A', textAlign: 'right' }}>{quantity}</td>
                                    <td style={{ padding: '0.5rem', fontSize: '0.75rem', color: '#1A1A1A', textAlign: 'right' }}>{formatCurrency(unitCost)}</td>
                                    <td style={{ padding: '0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#1A1A1A', textAlign: 'right' }}>{formatCurrency(totalCost)}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        ) : (
                          <p style={{ fontSize: '0.85rem', color: '#4B4B4B', margin: 0 }}>No items found</p>
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          ) : selectedApproval.type === 'internal_order' ? (
            <div>
              <div style={{ marginBottom: '1.5rem' }}>
                <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: '#1A1A1A' }}>
                  Branch Order Information
                </h3>
                <div style={{ background: '#F9F9F9', padding: '1rem', borderRadius: '6px', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Order Number</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>{selectedApproval.data.order_number || selectedApproval.data.id?.substring(0, 8)}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Status</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#D97706' }}>Pending Approval</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Requesting Location</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>{selectedApproval.data.requesting_location?.name || 'N/A'}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Fulfilling Warehouse</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>{selectedApproval.data.fulfilling_location?.name || 'N/A'}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Priority</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: selectedApproval.data.priority === 'urgent' ? '#DC2626' : '#1A1A1A' }}>{selectedApproval.data.priority || 'Normal'}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Total Amount</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>{formatCurrency(selectedApproval.data.total_amount)}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Submitted</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>{formatDate(selectedApproval.data.created_at)}</div>
                  </div>
                  {selectedApproval.data.requested_delivery_date && (
                    <div>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Requested Delivery</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>{formatDate(selectedApproval.data.requested_delivery_date)}</div>
                    </div>
                  )}
                  {selectedApproval.data.shipped_at ? (
                    <div>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Shipped</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>{formatDate(selectedApproval.data.shipped_at)}</div>
                    </div>
                  ) : null}
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Shipping tracking ID</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {(() => {
                        const tr = describeInternalOrderTrackingId(selectedApproval.data);
                        return tr.isSet ? (
                          <span style={{ fontFamily: 'ui-monospace, monospace', wordBreak: 'break-all' }}>{tr.text}</span>
                        ) : (
                          <span style={{ color: '#6B7280', fontWeight: 500 }}>{tr.text}</span>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              </div>
              {selectedApproval.data.notes && (
                <div style={{ marginBottom: '1.5rem' }}>
                  <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: '#1A1A1A' }}>Notes</h3>
                  <p style={{ background: '#F9F9F9', padding: '0.75rem', borderRadius: '6px', fontSize: '0.85rem', color: '#4B4B4B', margin: 0 }}>{selectedApproval.data.notes}</p>
                </div>
              )}
              <div
                className={
                  warehouseOrderHasSidebarContent(selectedApproval.data)
                    ? 'iod-order-details-main-layout'
                    : 'iod-order-details-main-layout iod-order-details-main-layout--single'
                }
              >
                <div className="iod-order-details-col-items">
                  <div className="iod-order-items-section">
                    <h3 className="iod-order-items-section-title">Order Items</h3>
                    <InternalOrderItemsReadOnlyTable
                      order={selectedApproval.data}
                      formatCurrency={formatCurrency}
                      theme="neutral"
                      showFinancialColumns={showWarehouseOrderFinancials}
                    />
                  </div>
                </div>
                {warehouseOrderHasSidebarContent(selectedApproval.data) && (
                  <aside className="iod-order-details-col-side" aria-label="Order activity and line changes">
                    <InternalOrderActivityAndChangeSections order={selectedApproval.data} accentColor="#FF7A00" embeddedInSidebar />
                  </aside>
                )}
              </div>
            </div>
          ) : (
            <div>
              <div style={{ marginBottom: '1.5rem' }}>
                <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: '#1A1A1A' }}>
                  Stock Transfer Information
                </h3>
                <div style={{ background: '#F9F9F9', padding: '1rem', borderRadius: '6px', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Transfer ID</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {selectedApproval.data.id?.substring(0, 8) || selectedApproval.data.id}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>SKU</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {selectedApproval.data.skus?.code || selectedApproval.data.sku_id} - {selectedApproval.data.skus?.name || 'N/A'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Quantity</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {selectedApproval.data.qty}
                    </div>
                  </div>
                  {selectedApproval.data.created_at && (
                    <div>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Created Date</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                        {formatDate(selectedApproval.data.created_at)}
                      </div>
                    </div>
                  )}
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Route</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {selectedApproval.data.from_location?.name || selectedApproval.data.from_location_id} {selectedApproval.data.to_location?.name || selectedApproval.data.to_location_id}
                    </div>
                  </div>
                  {selectedApproval.data.notes && (
                    <div style={{ gridColumn: '1 / -1' }}>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Notes</div>
                      <div style={{ fontSize: '0.85rem', color: '#1A1A1A' }}>
                        {selectedApproval.data.notes}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <div style={{ marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid #E5E5E5' }}>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A', marginBottom: '0.5rem' }}>
              Rejection Reason (if rejecting)
            </label>
            <textarea
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Enter reason for rejection (required if rejecting)"
              style={{
                width: '100%',
                minHeight: '80px',
                padding: '0.75rem',
                border: '1px solid #E5E5E5',
                borderRadius: '6px',
                fontSize: '0.85rem',
                fontFamily: 'inherit',
                resize: 'vertical'
              }}
            />
          </div>
        </div>

        <div className="crm-modal-footer" style={{ padding: '20px 24px', borderTop: '1px solid #E5E5E5', display: 'flex', justifyContent: 'center', gap: '0.5rem' }}>
          <button
            onClick={closeApprovalModal}
            style={styles.secondaryButton}
          >
            Cancel
          </button>
          <button
            onClick={() => {
              if (selectedApproval.type === 'po') {
                rejectPO(selectedApproval.data.id, rejectionReason);
              } else if (selectedApproval.type === 'internal_order') {
                rejectInternalOrderTier1a(selectedApproval.data.id, rejectionReason);
              } else {
                rejectTransfer(selectedApproval.data.id, rejectionReason);
              }
            }}
            disabled={!!(submittingIds[selectedApproval.type === 'po' ? 'po' : selectedApproval.type === 'internal_order' ? 'io' : 'tr'][selectedApproval.data.id]) || !rejectionReason.trim()}
            style={{
              background: '#EF4444',
              color: 'white',
              border: 'none',
              padding: '8px 16px',
              borderRadius: '6px',
              fontWeight: 600,
              fontSize: '13px',
              cursor: (!rejectionReason.trim() || submittingIds[selectedApproval.type === 'po' ? 'po' : selectedApproval.type === 'internal_order' ? 'io' : 'tr'][selectedApproval.data.id]) ? 'not-allowed' : 'pointer',
              opacity: (!rejectionReason.trim() || submittingIds[selectedApproval.type === 'po' ? 'po' : selectedApproval.type === 'internal_order' ? 'io' : 'tr'][selectedApproval.data.id]) ? 0.6 : 1,
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              transition: 'all 0.2s ease'
            }}
          >
            <FiXCircle size={14} />
            Reject
          </button>
          <button
            onClick={() => {
              if (selectedApproval.type === 'po') {
                finalizePO(selectedApproval.data.id);
              } else if (selectedApproval.type === 'internal_order') {
                approveInternalOrderTier1a(selectedApproval.data.id);
              } else {
                finalizeTransfer(selectedApproval.data.id);
              }
            }}
            disabled={!!(submittingIds[selectedApproval.type === 'po' ? 'po' : selectedApproval.type === 'internal_order' ? 'io' : 'tr'][selectedApproval.data.id])}
            style={styles.primaryButton}
          >
            <FiCheckCircle size={14} />
            {submittingIds[selectedApproval.type === 'po' ? 'po' : selectedApproval.type === 'internal_order' ? 'io' : 'tr'][selectedApproval.data.id] ? 'Processing...' : selectedApproval.type === 'internal_order' ? 'Approve' : 'Finalize'}
          </button>
        </div>
      </div>
    </div>
  )
}

{/* Review Details Modal (Tier 1) */ }
{
  showReviewModal && selectedReview && (
    <div style={styles.modalOverlay}>
      <div
        className={selectedReview.type === 'po' ? `iod-modal-warehouse-order${showWarehouseOrderFinancials ? '' : ' iod-modal-warehouse-order--compact'}` : undefined}
        style={{
          ...(selectedReview.type === 'po' ? {} : styles.modal),
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          overflow: 'hidden',
          ...(selectedReview.type === 'po' ? {} : { maxWidth: '95vw', width: 'min(95vw, 800px)', minWidth: 0 }),
        }}
      >
        <div className="crm-modal-header">
          <div className="crm-modal-header-center">
            <h2>{selectedReview.type === 'po' ? 'Warehouse Order Details' : 'Stock Transfer Details'}</h2>
          </div>
          <button type="button" className="crm-modal-close" onClick={closeReviewModal} aria-label="Close">
            <FiX />
          </button>
        </div>

        <div
          className={selectedReview.type === 'po' ? 'iod-modal-warehouse-order-body' : undefined}
          style={selectedReview.type !== 'po' ? { flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '20px 24px', minWidth: 0 } : undefined}
        >
          {!isEditingReview ? (
            // View Mode
            selectedReview.type === 'po' ? (
              <div>
                <div style={{ marginBottom: '1.5rem' }}>
                  <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: '#1A1A1A' }}>
                    Purchase Order Information
                  </h3>
                  <div className={showWarehouseOrderFinancials ? undefined : 'iod-order-summary-grid--compact'} style={{
                    background: '#F9F9F9',
                    padding: showWarehouseOrderFinancials ? '1rem' : '0.75rem',
                    borderRadius: '6px',
                    display: 'grid',
                    gridTemplateColumns: showWarehouseOrderFinancials ? 'repeat(2, 1fr)' : 'repeat(4, minmax(0, 1fr))',
                    columnGap: showWarehouseOrderFinancials ? '1rem' : '0.35rem',
                    rowGap: showWarehouseOrderFinancials ? '1rem' : '0.5rem',
                  }}>
                    <div style={!showWarehouseOrderFinancials ? { order: 1, minWidth: 0 } : undefined}>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Order #</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                        {selectedReview.data.id?.substring(0, 8) || selectedReview.data.id}
                      </div>
                    </div>
                    <div style={!showWarehouseOrderFinancials ? { order: 2, minWidth: 0 } : undefined}>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Priority</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A', textTransform: 'capitalize' }}>
                        {selectedReview.data.priority || 'N/A'}
                      </div>
                    </div>
                    <div style={!showWarehouseOrderFinancials ? { order: 5, minWidth: 0 } : undefined}>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Warehouse</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                        {selectedReview.data.fulfilling_location?.name || selectedReview.data.vendors?.name || 'N/A'}
                      </div>
                    </div>
                    {showWarehouseOrderFinancials && (
                      <div>
                        <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Total Amount</div>
                        <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                          {formatCurrency(selectedReview.data.total_amount || selectedReview.data.total)}
                        </div>
                      </div>
                    )}
                    {showWarehouseOrderFinancials && selectedReview.data.expected_date && (
                      <div>
                        <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Expected Date</div>
                        <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                          {formatDate(selectedReview.data.expected_date)}
                        </div>
                      </div>
                    )}
                    <div style={!showWarehouseOrderFinancials ? { order: 3, minWidth: 0 } : undefined}>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Status</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                        <span style={getStatusBadgeStyle(selectedReview.data.status)}>{formatStatusLabel(selectedReview.data.status)}</span>
                      </div>
                    </div>
                    <div style={!showWarehouseOrderFinancials ? { order: 4, minWidth: 0 } : undefined}>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Date Created</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                        {formatDate(selectedReview.data.created_at)}
                      </div>
                    </div>
                    {selectedReview.data.requesting_location ? (
                      <>
                        <div style={!showWarehouseOrderFinancials ? { order: 6, minWidth: 0 } : undefined}>
                          <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Requesting branch</div>
                          <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                            {selectedReview.data.requesting_location?.name || 'N/A'}
                          </div>
                          {selectedReview.data.requesting_location?.store_owner_email ? (
                            <div style={{ fontSize: '0.75rem', color: '#6B7280', marginTop: 4 }}>
                              {selectedReview.data.requesting_location.store_owner_email}
                            </div>
                          ) : null}
                        </div>
                        {(!showWarehouseOrderFinancials || selectedReview.data.shipped_at) ? (
                          <div style={!showWarehouseOrderFinancials ? { order: 7, minWidth: 0 } : undefined}>
                            <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Shipped</div>
                            <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                              {selectedReview.data.shipped_at ? formatDate(selectedReview.data.shipped_at) : 'N/A'}
                            </div>
                          </div>
                        ) : null}
                        <div style={!showWarehouseOrderFinancials ? { order: 8, minWidth: 0 } : undefined}>
                          <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Shipping tracking ID</div>
                          <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                            {(() => {
                              const tr = describeInternalOrderTrackingId(selectedReview.data);
                              return tr.isSet ? (
                                <span style={{ fontFamily: 'ui-monospace, monospace', wordBreak: 'break-all' }}>{tr.text}</span>
                              ) : (
                                <span style={{ color: '#6B7280', fontWeight: 500 }}>{tr.text}</span>
                              );
                            })()}
                          </div>
                        </div>
                      </>
                    ) : null}
                  </div>
                </div>

                {!showWarehouseOrderFinancials && warehouseOrderHasSidebarContent(selectedReview.data) && (
                  <div className="iod-order-changes-above--compact">
                    <InternalOrderActivityAndChangeSections
                      order={selectedReview.data}
                      accentColor="#FF7A00"
                      compact
                      section="changes"
                    />
                  </div>
                )}

                {warehouseOrderHasSidebarContent(selectedReview.data) ? (
                  <div className={`iod-order-details-main-layout${showWarehouseOrderFinancials ? '' : ' iod-order-details-main-layout--compact'}`}>
                    <div className="iod-order-details-col-items">
                      <div className="iod-order-items-section">
                        <h3 className="iod-order-items-section-title">
                          Items ({(selectedReview.data.internal_order_items || selectedReview.data.po_items)?.length || 0})
                        </h3>
                        <InternalOrderItemsReadOnlyTable
                          order={selectedReview.data}
                          formatCurrency={formatCurrency}
                          theme="neutral"
                          showFinancialColumns={showWarehouseOrderFinancials}
                        />
                      </div>
                    </div>
                    <aside className="iod-order-details-col-side" aria-label="Order activity and line changes">
                      <InternalOrderActivityAndChangeSections
                        order={selectedReview.data}
                        accentColor="#FF7A00"
                        embeddedInSidebar
                        compact={!showWarehouseOrderFinancials}
                        section={showWarehouseOrderFinancials ? "all" : "timeline"}
                      />
                    </aside>
                  </div>
                ) : (
                  <div className="iod-order-items-section">
                    <h3 className="iod-order-items-section-title">
                      Items ({(selectedReview.data.internal_order_items || selectedReview.data.po_items)?.length || 0})
                    </h3>
                    <InternalOrderItemsReadOnlyTable
                      order={selectedReview.data}
                      formatCurrency={formatCurrency}
                      theme="neutral"
                      showFinancialColumns={showWarehouseOrderFinancials}
                    />
                  </div>
                )}
              </div>
            ) : (
              <div>
                <div style={{ marginBottom: '1.5rem' }}>
                  <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: '#1A1A1A' }}>
                    Stock Transfer Information
                  </h3>
                  <div style={{ background: '#F9F9F9', padding: '1rem', borderRadius: '6px', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                    <div>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Transfer ID</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                        {selectedReview.data.id?.substring(0, 8) || selectedReview.data.id}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>SKU</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                        {selectedReview.data.skus?.code || selectedReview.data.sku_id} - {selectedReview.data.skus?.name || 'N/A'}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Quantity</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                        {selectedReview.data.qty}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Status</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                        <span style={getStatusBadgeStyle(selectedReview.data.status)}>{formatStatusLabel(selectedReview.data.status)}</span>
                      </div>
                    </div>
                    {selectedReview.data.created_at && (
                      <div>
                        <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Created Date</div>
                        <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                          {formatDate(selectedReview.data.created_at)}
                        </div>
                      </div>
                    )}
                    <div style={{ gridColumn: '1 / -1' }}>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Route</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                        {selectedReview.data.from_location?.name || selectedReview.data.from_location_id} {selectedReview.data.to_location?.name || selectedReview.data.to_location_id}
                      </div>
                    </div>
                    {selectedReview.data.notes && (
                      <div style={{ gridColumn: '1 / -1' }}>
                        <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem' }}>Notes</div>
                        <div style={{ fontSize: '0.85rem', color: '#1A1A1A' }}>
                          {selectedReview.data.notes}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          ) : (
            // Edit Mode
            selectedReview.type === 'po' ? (
              <div>
                <div style={{ marginBottom: '1rem' }}>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.5rem' }}>Warehouse</label>
                  <select
                    value={editPOData?.warehouse_id || ''}
                    onChange={(e) => setEditPOData({ ...editPOData, warehouse_id: e.target.value })}
                    style={styles.input}
                  >
                    <option value="">Select Warehouse</option>
                    {warehouses.map(w => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </div>
                <div style={{ marginBottom: '1rem' }}>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.5rem' }}>Expected Date</label>
                  <input
                    type="date"
                    value={editPOData?.expected_date || ''}
                    onChange={(e) => setEditPOData({ ...editPOData, expected_date: e.target.value })}
                    style={styles.input}
                  />
                </div>
                <div style={{ marginBottom: '1rem' }}>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.5rem' }}>Items</label>

                  {/* Search bar to add new items */}
                  <div style={{ position: 'relative', marginBottom: '1rem' }}>
                    <FiSearch
                      size={14}
                      style={{
                        position: 'absolute',
                        left: '12px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: '#FF7A00',
                        pointerEvents: 'none',
                        zIndex: 1
                      }}
                    />
                    <input
                      type="text"
                      placeholder="Search to add more SKUs..."
                      value={editPOSkuSearchTerm['search'] || ''}
                      onChange={(e) => {
                        setEditPOSkuSearchTerm({ ...editPOSkuSearchTerm, search: e.target.value });
                        setEditPOSkuDropdownOpen({ ...editPOSkuDropdownOpen, search: true });
                      }}
                      onFocus={(e) => {
                        e.target.style.borderColor = '#FF7A00';
                        setEditPOSkuDropdownOpen({ ...editPOSkuDropdownOpen, search: true });
                      }}
                      onBlur={(e) => {
                        e.target.style.borderColor = '#E5E5E5';
                        setTimeout(() => setEditPOSkuDropdownOpen({ ...editPOSkuDropdownOpen, search: false }), 200);
                      }}
                      style={{
                        width: '100%',
                        padding: '10px 12px 10px 38px',
                        borderRadius: '6px',
                        border: '2px solid #E5E5E5',
                        fontSize: '13px',
                        fontWeight: 500,
                        background: '#FFFFFF',
                        transition: 'border-color 0.2s ease',
                        outline: 'none'
                      }}
                    />
                    {editPOSkuDropdownOpen['search'] && editPOSkuSearchTerm['search'] && (
                      <div style={{
                        position: 'absolute',
                        top: '100%',
                        left: 0,
                        right: 0,
                        background: '#fff',
                        border: '2px solid #FF7A00',
                        borderRadius: '6px',
                        maxHeight: '200px',
                        overflowY: 'auto',
                        zIndex: 1000,
                        boxShadow: '0 4px 12px rgba(255, 122, 0, 0.15)',
                        marginTop: '4px'
                      }}>
                        {skus
                          .filter(sku => {
                            const searchLower = editPOSkuSearchTerm['search'].toLowerCase();
                            return (
                              sku.code.toLowerCase().includes(searchLower) ||
                              sku.name.toLowerCase().includes(searchLower)
                            );
                          })
                          .slice(0, 10)
                          .map((sku) => (
                            <div
                              key={sku.id}
                              onMouseDown={(e) => {
                                e.preventDefault();
                                const newItem = {
                                  sku_id: sku.id,
                                  qty: 1,
                                  unit_cost: sku.cost || 0,
                                  skus: sku // Preserve SKU data for display
                                };
                                setEditPOData({ ...editPOData, items: [...(editPOData.items || []), newItem] });
                                setEditPOSkuSearchTerm({ ...editPOSkuSearchTerm, search: '' });
                                setEditPOSkuDropdownOpen({ ...editPOSkuDropdownOpen, search: false });
                              }}
                              style={{
                                padding: '10px 12px',
                                cursor: 'pointer',
                                borderBottom: '1px solid #f3f4f6',
                                fontSize: '13px',
                                color: '#1A1A1A',
                                transition: 'background 0.15s ease'
                              }}
                              onMouseEnter={(e) => e.target.style.background = '#FFF5EB'}
                              onMouseLeave={(e) => e.target.style.background = '#fff'}
                            >
                              <div style={{ fontWeight: 600 }}>{sku.name}</div>
                              <div style={{ fontSize: '11px', color: '#4B4B4B' }}>SKU: {sku.code}  Cost: {formatMoney(sku.cost || 0)}</div>
                            </div>
                          ))}
                        {skus.filter(sku => {
                          const searchLower = editPOSkuSearchTerm['search'].toLowerCase();
                          return (
                            sku.code.toLowerCase().includes(searchLower) ||
                            sku.name.toLowerCase().includes(searchLower)
                          );
                        }).length === 0 && (
                            <div style={{ padding: '10px 12px', fontSize: '13px', color: '#4B4B4B', textAlign: 'center' }}>
                              No SKUs found
                            </div>
                          )}
                      </div>
                    )}
                  </div>

                  {/* Selected items - clean display without search */}
                  {editPOData?.items?.map((item, idx) => {
                    // Use the preserved SKU data from the item, or fall back to finding it in the skus array
                    const currentSKU = item.skus || skus.find(s => s.id === item.sku_id);
                    return (
                      <div key={idx} style={{
                        display: 'flex',
                        gap: '0.5rem',
                        marginBottom: '0.75rem',
                        alignItems: 'center',
                        padding: '10px',
                        background: '#F9F9F9',
                        borderRadius: '6px',
                        border: '1px solid #E5E5E5'
                      }}>
                        <div style={{
                          flex: 2,
                          padding: '8px 12px',
                          background: '#FFF5EB',
                          borderRadius: '6px',
                          border: '1px solid #FFE5CC'
                        }}>
                          <div style={{ fontSize: '13px', fontWeight: 600, color: '#1A1A1A', marginBottom: '2px' }}>
                            {currentSKU ? currentSKU.name : 'Unknown SKU'}
                          </div>
                          <div style={{ fontSize: '11px', fontWeight: 500, color: '#FF7A00' }}>
                            SKU: {currentSKU ? currentSKU.code : 'N/A'}
                          </div>
                        </div>
                        <input
                          type="number"
                          placeholder="Qty"
                          value={item.qty || ''}
                          onChange={(e) => {
                            const updated = [...editPOData.items];
                            updated[idx] = { ...updated[idx], qty: parseFloat(e.target.value) || 0 };
                            setEditPOData({ ...editPOData, items: updated });
                          }}
                          style={{
                            ...styles.input,
                            flex: 1,
                            textAlign: 'center',
                            fontWeight: 600
                          }}
                        />
                        <input
                          type="number"
                          placeholder="Unit Cost"
                          value={item.unit_cost || ''}
                          onChange={(e) => {
                            const updated = [...editPOData.items];
                            updated[idx] = { ...updated[idx], unit_cost: parseFloat(e.target.value) || 0 };
                            setEditPOData({ ...editPOData, items: updated });
                          }}
                          style={{
                            ...styles.input,
                            flex: 1,
                            textAlign: 'center',
                            fontWeight: 600
                          }}
                        />
                        <button
                          onClick={() => {
                            const updated = editPOData.items.filter((_, i) => i !== idx);
                            setEditPOData({ ...editPOData, items: updated });
                          }}
                          style={{
                            background: '#FEE2E2',
                            border: '1px solid #FECACA',
                            padding: '8px',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            color: '#DC2626',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            transition: 'all 0.2s ease'
                          }}
                          onMouseEnter={(e) => e.target.style.background = '#FECACA'}
                          onMouseLeave={(e) => e.target.style.background = '#FEE2E2'}
                          title="Remove item"
                        >
                          <FiX size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div>
                <div style={{ marginBottom: '1rem' }}>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.5rem' }}>From Location</label>
                  <select
                    value={editTransferData?.from_location_id || ''}
                    onChange={(e) => setEditTransferData({ ...editTransferData, from_location_id: e.target.value })}
                    style={styles.input}
                  >
                    <option value="">Select Location</option>
                    {locations.map(loc => (
                      <option key={loc.id} value={loc.id}>{loc.name}</option>
                    ))}
                  </select>
                </div>
                <div style={{ marginBottom: '1rem' }}>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.5rem' }}>To Location</label>
                  <select
                    value={editTransferData?.to_location_id || ''}
                    onChange={(e) => setEditTransferData({ ...editTransferData, to_location_id: e.target.value })}
                    style={styles.input}
                  >
                    <option value="">Select Location</option>
                    {locations.map(loc => (
                      <option key={loc.id} value={loc.id}>{loc.name}</option>
                    ))}
                  </select>
                </div>
                <div style={{ marginBottom: '1rem' }}>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.5rem' }}>Items</label>

                  {/* Search bar to add new items */}
                  <div style={{ position: 'relative', marginBottom: '1rem' }}>
                    <FiSearch
                      size={14}
                      style={{
                        position: 'absolute',
                        left: '12px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: '#FF7A00',
                        pointerEvents: 'none',
                        zIndex: 1
                      }}
                    />
                    <input
                      type="text"
                      placeholder="Search to add more SKUs..."
                      value={editTransferSkuSearchTerm['search'] || ''}
                      onChange={(e) => {
                        setEditTransferSkuSearchTerm({ ...editTransferSkuSearchTerm, search: e.target.value });
                        setEditTransferSkuDropdownOpen({ ...editTransferSkuDropdownOpen, search: true });
                      }}
                      onFocus={(e) => {
                        e.target.style.borderColor = '#FF7A00';
                        setEditTransferSkuDropdownOpen({ ...editTransferSkuDropdownOpen, search: true });
                      }}
                      onBlur={(e) => {
                        e.target.style.borderColor = '#E5E5E5';
                        setTimeout(() => setEditTransferSkuDropdownOpen({ ...editTransferSkuDropdownOpen, search: false }), 200);
                      }}
                      style={{
                        width: '100%',
                        padding: '10px 12px 10px 38px',
                        borderRadius: '6px',
                        border: '2px solid #E5E5E5',
                        fontSize: '13px',
                        fontWeight: 500,
                        background: '#FFFFFF',
                        transition: 'border-color 0.2s ease',
                        outline: 'none'
                      }}
                    />
                    {editTransferSkuDropdownOpen['search'] && editTransferSkuSearchTerm['search'] && (
                      <div style={{
                        position: 'absolute',
                        top: '100%',
                        left: 0,
                        right: 0,
                        background: '#fff',
                        border: '2px solid #FF7A00',
                        borderRadius: '6px',
                        maxHeight: '200px',
                        overflowY: 'auto',
                        zIndex: 1000,
                        boxShadow: '0 4px 12px rgba(255, 122, 0, 0.15)',
                        marginTop: '4px'
                      }}>
                        {skus
                          .filter(sku => {
                            const searchLower = editTransferSkuSearchTerm['search'].toLowerCase();
                            return (
                              sku.code.toLowerCase().includes(searchLower) ||
                              sku.name.toLowerCase().includes(searchLower)
                            );
                          })
                          .slice(0, 10)
                          .map((sku) => (
                            <div
                              key={sku.id}
                              onMouseDown={(e) => {
                                e.preventDefault();
                                const newItem = {
                                  sku_id: sku.id,
                                  qty: 1,
                                  skus: sku // Preserve SKU data for display
                                };
                                setEditTransferData({ ...editTransferData, items: [...(editTransferData.items || []), newItem] });
                                setEditTransferSkuSearchTerm({ ...editTransferSkuSearchTerm, search: '' });
                                setEditTransferSkuDropdownOpen({ ...editTransferSkuDropdownOpen, search: false });
                              }}
                              style={{
                                padding: '10px 12px',
                                cursor: 'pointer',
                                borderBottom: '1px solid #f3f4f6',
                                fontSize: '13px',
                                color: '#1A1A1A',
                                transition: 'background 0.15s ease'
                              }}
                              onMouseEnter={(e) => e.target.style.background = '#FFF5EB'}
                              onMouseLeave={(e) => e.target.style.background = '#fff'}
                            >
                              <div style={{ fontWeight: 600 }}>{sku.name}</div>
                              <div style={{ fontSize: '11px', color: '#4B4B4B' }}>SKU: {sku.code}</div>
                            </div>
                          ))}
                        {skus.filter(sku => {
                          const searchLower = editTransferSkuSearchTerm['search'].toLowerCase();
                          return (
                            sku.code.toLowerCase().includes(searchLower) ||
                            sku.name.toLowerCase().includes(searchLower)
                          );
                        }).length === 0 && (
                            <div style={{ padding: '10px 12px', fontSize: '13px', color: '#4B4B4B', textAlign: 'center' }}>
                              No SKUs found
                            </div>
                          )}
                      </div>
                    )}
                  </div>

                  {/* Selected items - clean display without search */}
                  {editTransferData?.items?.map((item, idx) => {
                    // Use the preserved SKU data from the item, or fall back to finding it in the skus array
                    const currentSKU = item.skus || skus.find(s => s.id === item.sku_id);
                    return (
                      <div key={idx} style={{
                        display: 'flex',
                        gap: '0.5rem',
                        marginBottom: '0.75rem',
                        alignItems: 'center',
                        padding: '10px',
                        background: '#F9F9F9',
                        borderRadius: '6px',
                        border: '1px solid #E5E5E5'
                      }}>
                        <div style={{
                          flex: 2,
                          padding: '8px 12px',
                          background: '#FFF5EB',
                          borderRadius: '6px',
                          border: '1px solid #FFE5CC'
                        }}>
                          <div style={{ fontSize: '13px', fontWeight: 600, color: '#1A1A1A', marginBottom: '2px' }}>
                            {currentSKU ? currentSKU.name : 'Unknown SKU'}
                          </div>
                          <div style={{ fontSize: '11px', fontWeight: 500, color: '#FF7A00' }}>
                            SKU: {currentSKU ? currentSKU.code : 'N/A'}
                          </div>
                        </div>
                        <input
                          type="number"
                          placeholder="Quantity"
                          value={item.qty || ''}
                          onChange={(e) => {
                            const updated = [...editTransferData.items];
                            updated[idx] = { ...updated[idx], qty: parseFloat(e.target.value) || 0 };
                            setEditTransferData({ ...editTransferData, items: updated });
                          }}
                          style={{
                            ...styles.input,
                            flex: 1,
                            textAlign: 'center',
                            fontWeight: 600
                          }}
                        />
                        <button
                          onClick={() => {
                            const updated = editTransferData.items.filter((_, i) => i !== idx);
                            setEditTransferData({ ...editTransferData, items: updated });
                          }}
                          style={{
                            background: '#FEE2E2',
                            border: '1px solid #FECACA',
                            padding: '8px',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            color: '#DC2626',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            transition: 'all 0.2s ease'
                          }}
                          onMouseEnter={(e) => e.target.style.background = '#FECACA'}
                          onMouseLeave={(e) => e.target.style.background = '#FEE2E2'}
                          title="Remove item"
                        >
                          <FiX size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div style={{ marginBottom: '1rem' }}>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.5rem' }}>Notes</label>
                  <textarea
                    value={editTransferData?.notes || ''}
                    onChange={(e) => setEditTransferData({ ...editTransferData, notes: e.target.value })}
                    style={{ ...styles.input, minHeight: '80px' }}
                  />
                </div>
              </div>
            )
          )}
        </div>

        <div className="crm-modal-footer" style={{ padding: '20px 24px', borderTop: '1px solid #E5E5E5', display: 'flex', justifyContent: 'center', gap: '0.5rem' }}>
          {!isEditingReview ? (
            <>
              <button
                onClick={closeReviewModal}
                style={styles.secondaryButton}
              >
                Close
              </button>
              <button
                onClick={handleEditReview}
                style={styles.primaryButton}
              >
                <FiEdit size={14} />
                Edit
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setIsEditingReview(false)}
                style={styles.secondaryButton}
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEdit}
                style={styles.primaryButton}
              >
                <FiCheckCircle size={14} />
                Save & Resubmit
              </button>
            </>
          )}
        </div>
      </div>
    </div>
      )}

      {/* Receive Goods Modal */}
      {showReceiveGoodsModal && selectedPOForReceipt && (
    <div style={styles.modalOverlay}>
      <div style={{ ...styles.modal, maxWidth: '800px' }}>
        <div className="crm-modal-header">
          <div className="crm-modal-header-center">
            <h2>Receive Goods</h2>
          </div>
          <button type="button" className="crm-modal-close" onClick={closeReceiveGoodsModal} aria-label="Close">
            <FiX />
          </button>
        </div>
        <form onSubmit={handleReceiveGoodsSubmit} style={styles.form}>
          <div style={{ marginBottom: '20px' }}>
            <div style={{
              background: '#F9F9F9',
              padding: '16px',
              borderRadius: '8px',
              marginBottom: '16px'
            }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px', fontSize: '13px' }}>
                <div>
                  <div style={{ color: '#4B4B4B', fontSize: '12px', marginBottom: '4px' }}>PO ID</div>
                  <div style={{ fontWeight: 600, color: '#1A1A1A' }}>
                    {selectedPOForReceipt.id?.substring(0, 8) || selectedPOForReceipt.id}
                  </div>
                </div>
                <div>
                  <div style={{ color: '#4B4B4B', fontSize: '12px', marginBottom: '4px' }}>Vendor</div>
                  <div style={{ fontWeight: 600, color: '#1A1A1A' }}>
                    {selectedPOForReceipt.vendors?.name || 'N/A'}
                  </div>
                </div>
                <div>
                  <div style={{ color: '#4B4B4B', fontSize: '12px', marginBottom: '4px' }}>Total Amount</div>
                  <div style={{ fontWeight: 600, color: '#1A1A1A' }}>
                    {formatCurrency(selectedPOForReceipt.total)}
                  </div>
                </div>
                {selectedPOForReceipt.expected_date && (
                  <div>
                    <div style={{ color: '#4B4B4B', fontSize: '12px', marginBottom: '4px' }}>Expected Date</div>
                    <div style={{ fontWeight: 600, color: '#1A1A1A' }}>
                      {formatDate(selectedPOForReceipt.expected_date)}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div style={styles.inputGroup}>
              <label style={styles.label}>Receiving Location *</label>
              <select
                required
                value={receiveGoodsLocation}
                onChange={(e) => setReceiveGoodsLocation(e.target.value)}
                style={styles.input}
              >
                <option value="">Select location</option>
                {locations.map(loc => (
                  <option key={loc.id} value={loc.id}>{loc.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ marginBottom: '20px' }}>
            <label style={{ ...styles.label, marginBottom: '12px', display: 'block' }}>
              Items to Receive ({receiveGoodsItems.length})
            </label>
            <div style={{
              border: '1px solid #E5E5E5',
              borderRadius: '8px',
              overflow: 'hidden'
            }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#F9F9F9', borderBottom: '1px solid #E5E5E5' }}>
                    <th style={{ textAlign: 'left', padding: '12px 16px', fontSize: '12px', color: '#4B4B4B', fontWeight: 600 }}>SKU</th>
                    <th style={{ textAlign: 'left', padding: '12px 16px', fontSize: '12px', color: '#4B4B4B', fontWeight: 600 }}>Name</th>
                    <th style={{ textAlign: 'center', padding: '12px 16px', fontSize: '12px', color: '#4B4B4B', fontWeight: 600, width: '120px' }}>Ordered</th>
                    <th style={{ textAlign: 'center', padding: '12px 16px', fontSize: '12px', color: '#4B4B4B', fontWeight: 600, width: '140px' }}>Received *</th>
                  </tr>
                </thead>
                <tbody>
                  {receiveGoodsItems.map((item, index) => {
                    const sku = item.sku || {};
                    const difference = item.qty_received - item.qty_ordered;
                    return (
                      <tr key={index} style={{ borderBottom: '1px solid #F3F4F6' }}>
                        <td style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                          <div style={{
                            padding: '8px 12px',
                            background: '#FFF5EB',
                            borderRadius: '6px',
                            border: '1px solid #FFE5CC',
                            display: 'inline-block'
                          }}>
                            <div style={{ fontSize: '13px', fontWeight: 600, color: '#FF7A00' }}>
                              {sku.code || 'N/A'}
                            </div>
                          </div>
                        </td>
                        <td style={{ padding: '12px 16px', verticalAlign: 'middle', fontSize: '13px', color: '#1A1A1A' }}>
                          {sku.name || 'Unknown SKU'}
                        </td>
                        <td style={{ padding: '12px 16px', textAlign: 'center', verticalAlign: 'middle', fontSize: '13px', color: '#4B4B4B' }}>
                          {item.qty_ordered}
                        </td>
                        <td style={{ padding: '12px 16px', textAlign: 'center', verticalAlign: 'middle' }}>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            required
                            value={item.qty_received || ''}
                            onChange={(e) => updateReceivedQuantity(index, e.target.value)}
                            placeholder="0"
                            style={{
                              width: '100%',
                              maxWidth: '100px',
                              padding: '8px 12px',
                              borderRadius: '6px',
                              border: difference !== 0 ? '2px solid #F59E0B' : '1px solid #E5E5E5',
                              fontSize: '13px',
                              textAlign: 'center',
                              fontWeight: 600,
                              background: difference !== 0 ? '#FEF3C7' : '#FFFFFF'
                            }}
                          />
                          {difference !== 0 && (
                            <div style={{
                              fontSize: '11px',
                              color: difference > 0 ? '#15803d' : '#dc2626',
                              marginTop: '4px',
                              fontWeight: 600
                            }}>
                              {difference < 0 ? (
                                <>Receiving fewer than ordered ({difference.toFixed(2)})</>
                              ) : (
                                <>Over-received (+{difference.toFixed(2)})</>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div style={styles.inputGroup}>
            <label style={styles.label}>Notes (Optional)</label>
            <textarea
              value={receiveGoodsNotes}
              onChange={(e) => setReceiveGoodsNotes(e.target.value)}
              placeholder="Add any notes about this receipt..."
              style={{
                ...styles.input,
                minHeight: '80px',
                resize: 'vertical',
                fontFamily: 'inherit'
              }}
            />
          </div>

          <div className="crm-modal-footer" style={styles.formActions}>
            <button
              type="button"
              onClick={closeReceiveGoodsModal}
              style={styles.secondaryButton}
              disabled={receivingGoods}
            >
              Cancel
            </button>
            <button
              type="submit"
              style={styles.primaryButton}
              disabled={receivingGoods}
            >
              {receivingGoods ? 'Receiving...' : 'Receive Goods'}
            </button>
          </div>
        </form>
      </div>
    </div>
      )}

      {/* View Details Modal (Read-only) */}
      {showViewModal && (
    <div style={styles.modalOverlay}>
      <div
        className={viewModalData?.type === 'po' ? `iod-modal-warehouse-order${showWarehouseOrderFinancials ? '' : ' iod-modal-warehouse-order--compact'}` : undefined}
        style={{
          ...(viewModalData?.type === 'po' ? {} : styles.modal),
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          overflow: 'hidden',
          ...(viewModalData?.type === 'transfer'
            ? { maxWidth: '95vw', width: 'min(95vw, 700px)', minWidth: 0 }
            : viewModalData?.type === 'po'
              ? {}
              : { maxWidth: '95vw', width: 'min(95vw, 700px)', minWidth: 0 }),
        }}
      >
        <div className="crm-modal-header">
          <div className="crm-modal-header-center">
            <h2>{viewModalData?.type === 'po' ? 'Warehouse Order Details' : 'Stock Transfer Details'}</h2>
          </div>
          <button type="button" className="crm-modal-close" onClick={closeViewModal} aria-label="Close">
            <FiX />
          </button>
        </div>
        <div
          className={viewModalData?.type === 'po' ? 'iod-modal-warehouse-order-body' : undefined}
          style={viewModalData?.type !== 'po' ? { flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '20px 24px', minWidth: 0 } : undefined}
        >
          {viewModalLoading ? (
            <CrmSkeleton name="tier1-inventory-view-modal" loading layout="tier1-modal-large">
              <div style={{ minHeight: 200, width: "100%" }} />
            </CrmSkeleton>
          ) : viewModalData?.type === 'po' ? (
            <div>
              {/* Warehouse Order Information */}
              <div style={{ marginBottom: '1.5rem' }}>
                <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.75rem 0', color: '#1A1A1A', borderBottom: '2px solid #FF7A00', paddingBottom: '0.5rem', textAlign: showWarehouseOrderFinancials ? 'left' : 'center' }}>
                  Warehouse Order Information
                </h3>
                <div className={showWarehouseOrderFinancials ? undefined : 'iod-order-summary-grid--compact'} style={{
                  display: 'grid',
                  gridTemplateColumns: showWarehouseOrderFinancials ? 'repeat(auto-fit, minmax(150px, 1fr))' : 'repeat(4, minmax(0, 1fr))',
                  columnGap: showWarehouseOrderFinancials ? '1rem' : '0.35rem',
                  rowGap: showWarehouseOrderFinancials ? '1rem' : '0.5rem',
                }}>
                  <div style={!showWarehouseOrderFinancials ? { order: 1, minWidth: 0 } : undefined}>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>Order #</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {viewModalData?.data?.order_number || viewModalData?.data?.id?.substring(0, 8) || viewModalData?.data?.id}
                    </div>
                  </div>
                  <div style={!showWarehouseOrderFinancials ? { order: 2, minWidth: 0 } : undefined}>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>Priority</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A', textTransform: 'capitalize' }}>
                      {viewModalData?.data?.priority || 'N/A'}
                    </div>
                  </div>
                  <div style={!showWarehouseOrderFinancials ? { order: 5, minWidth: 0 } : undefined}>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>Warehouse</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {viewModalData?.data?.fulfilling_location?.name || 'N/A'}
                    </div>
                  </div>
                  {showWarehouseOrderFinancials && (
                    <div>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>Total Amount</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#FF7A00' }}>
                        {(() => {
                          const { discountedTotal, hasDiscount } = getOrderDiscountedTotal(viewModalData?.data);
                          return (
                            <span>
                              {formatCurrency(discountedTotal)}
                              {hasDiscount && (
                                <span style={{ display: 'inline-block', marginLeft: 6, fontSize: '0.7rem', color: '#059669', fontWeight: 600 }}>Discounted</span>
                              )}
                            </span>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                  <div style={!showWarehouseOrderFinancials ? { order: 3, minWidth: 0 } : undefined}>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>Status</div>
                    <span style={getStatusBadgeStyle(viewModalData?.data?.status)}>{formatStatusLabel(viewModalData?.data?.status)}</span>
                  </div>
                  <div style={!showWarehouseOrderFinancials ? { order: 4, minWidth: 0 } : undefined}>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>Date Created</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {formatDate(viewModalData?.data?.created_at)}
                    </div>
                  </div>
                  <div style={!showWarehouseOrderFinancials ? { order: 6, minWidth: 0 } : undefined}>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>Requesting branch</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {viewModalData?.data?.requesting_location?.name || 'N/A'}
                    </div>
                    {viewModalData?.data?.requesting_location?.store_owner_email ? (
                      <div style={{ fontSize: '0.75rem', color: '#6B7280', marginTop: 4 }}>
                        {viewModalData.data.requesting_location.store_owner_email}
                      </div>
                    ) : null}
                  </div>
                  {(!showWarehouseOrderFinancials || viewModalData?.data?.shipped_at) ? (
                    <div style={!showWarehouseOrderFinancials ? { order: 7, minWidth: 0 } : undefined}>
                      <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>Shipped</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                        {viewModalData.data.shipped_at ? formatDate(viewModalData.data.shipped_at) : 'N/A'}
                      </div>
                    </div>
                  ) : null}
                  <div style={!showWarehouseOrderFinancials ? { order: 8, minWidth: 0 } : undefined}>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>Shipping tracking ID</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {(() => {
                        const tr = describeInternalOrderTrackingId(viewModalData?.data);
                        return tr.isSet ? (
                          <span style={{ fontFamily: 'ui-monospace, monospace', wordBreak: 'break-all' }}>{tr.text}</span>
                        ) : (
                          <span style={{ color: '#6B7280', fontWeight: 500 }}>{tr.text}</span>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              </div>

              {!showWarehouseOrderFinancials && warehouseOrderHasSidebarContent(viewModalData?.data) && (
                <div className="iod-order-changes-above--compact">
                  <InternalOrderActivityAndChangeSections
                    order={viewModalData?.data}
                    accentColor="#FF7A00"
                    compact
                    section="changes"
                  />
                </div>
              )}

              <div
                className={
                  warehouseOrderHasSidebarContent(viewModalData?.data)
                    ? `iod-order-details-main-layout${showWarehouseOrderFinancials ? '' : ' iod-order-details-main-layout--compact'}`
                    : 'iod-order-details-main-layout iod-order-details-main-layout--single'
                }
              >
                <div className="iod-order-details-col-items">
              <div className="iod-order-items-section">
                <h3 className="iod-order-items-section-title iod-order-items-section-title--accent">
                  Items ({viewModalData?.data?.internal_order_items?.length || 0})
                </h3>
                <InternalOrderItemsReadOnlyTable
                  order={viewModalData?.data}
                  formatCurrency={formatCurrency}
                  theme="orange"
                  showFinancialColumns={showWarehouseOrderFinancials}
                />
              </div>
                </div>
                {warehouseOrderHasSidebarContent(viewModalData?.data) && (
                  <aside className="iod-order-details-col-side" aria-label="Order activity and line changes">
                    <InternalOrderActivityAndChangeSections
                      order={viewModalData?.data}
                      accentColor="#FF7A00"
                      embeddedInSidebar
                      compact={!showWarehouseOrderFinancials}
                      section={showWarehouseOrderFinancials ? "all" : "timeline"}
                    />
                  </aside>
                )}
              </div>
            </div>
          ) : viewModalData?.type === 'transfer' ? (
            <div>
              {/* Transfer Information */}
              <div style={{ marginBottom: '1.5rem' }}>
                <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.75rem 0', color: '#1A1A1A', borderBottom: '2px solid #FF7A00', paddingBottom: '0.5rem' }}>
                  Stock Transfer Information
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '1rem' }}>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>Transfer ID</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {viewModalData?.data?.id?.substring(0, 8) || viewModalData?.data?.id}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>Status</div>
                    <span style={getStatusBadgeStyle(viewModalData?.data?.status)}>{formatStatusLabel(viewModalData?.data?.status)}</span>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>Created Date</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1A1A1A' }}>
                      {formatDate(viewModalData?.data?.created_at)}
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
                      {viewModalData?.data?.from_location?.name || viewModalData?.data?.from_location_id || 'N/A'}
                    </div>
                  </div>
                  <div style={{ fontSize: '1.5rem', color: '#FF7A00' }}></div>
                  <div style={{ flex: 1, textAlign: 'center' }}>
                    <div style={{ fontSize: '0.75rem', color: '#4B4B4B', marginBottom: '0.25rem', fontWeight: 600 }}>To Location</div>
                    <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1A1A1A' }}>
                      {viewModalData?.data?.to_location?.name || viewModalData?.data?.to_location_id || 'N/A'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Transfer Items */}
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
                        <td style={{ padding: '0.75rem', fontSize: '0.8rem', fontWeight: 600, color: '#FF7A00' }}>{viewModalData?.data?.skus?.code || 'N/A'}</td>
                        <td style={{ padding: '0.75rem', fontSize: '0.8rem', color: '#1A1A1A' }}>{viewModalData?.data?.skus?.name || 'N/A'}</td>
                        <td style={{ padding: '0.75rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 700, color: '#FF7A00' }}>{viewModalData?.data?.qty || 0}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Notes */}
              {viewModalData?.data?.notes && (
                <div>
                  <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.75rem 0', color: '#1A1A1A', borderBottom: '2px solid #FF7A00', paddingBottom: '0.5rem' }}>
                    Notes
                  </h3>
                  <div style={{ background: '#FFF5EB', padding: '1rem', borderRadius: '8px', border: '1px solid #FFD4A8', fontSize: '0.85rem', color: '#1A1A1A' }}>
                    {viewModalData?.data?.notes}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
        <div className="crm-modal-footer" style={{ borderTop: '1px solid #E5E5E5', padding: '16px 24px', display: 'flex', justifyContent: 'center' }}>
          <button
            onClick={closeViewModal}
            style={styles.secondaryButton}
          >
            Close
          </button>
        </div>
      </div>
    </div>
      )}

      {/* Bill / Receipt Modal */}
      {showBillModal && (
  <div style={styles.modalOverlay}>
    <div style={{ ...styles.modal, maxWidth: '95vw', width: 'min(95vw, 720px)', minWidth: 0, maxHeight: '90vh', display: 'flex', flexDirection: 'column', padding: 0 }}>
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
          <CrmSkeleton name="tier1-inventory-bill-modal" loading layout="tier1-modal-form">
            <div style={{ minHeight: 200, width: "100%" }} />
          </CrmSkeleton>
        ) : billError ? (
          <div style={{ padding: '1rem', color: '#DC2626', textAlign: 'center' }}>{billError}</div>
        ) : billData ? (
          <InternalOrderBillModalContent
            billData={billData}
            internalOrder={billInternalOrder}
            formatMoney={formatCurrency}
            palette={{ primary: "#FF7A00", textSecondary: "#4B4B4B", textPrimary: "#1A1A1A", success: "#059669" }}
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

<ConfirmationModal
  isOpen={confirmationModal.isOpen}
  onClose={closeConfirmation}
  onConfirm={handleConfirmationAction}
  title={confirmationModal.title}
  message={confirmationModal.message}
  type={confirmationModal.type}
/>
    </div >
  );
}

// Ultra-compact premium styles matching Staff.jsx
const styles = {
  container: {
    fontFamily: "'Inter', sans-serif",
    padding: "12px",
    background: "#FFFFFF",
    minHeight: "100vh",
    boxSizing: "border-box",
    scrollbarWidth: "none",
    msOverflowStyle: "none",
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
  headerActions: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
    alignItems: "center"
  },
  statsCard: {
    background: "#FFFFFF",
    padding: "12px",
    borderRadius: "8px",
    border: "1px solid #E5E5E5",
    transition: "all 0.2s ease",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    gap: "10px"
  },
  statsIcon: {
    width: "32px",
    height: "32px",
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
    fontSize: "16px",
    fontWeight: 800,
    color: "#FF7A00",
    lineHeight: 1,
    marginBottom: "2px"
  },
  statsLabel: {
    fontSize: "11px",
    color: "#4B4B4B",
    fontWeight: 600,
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
    transition: "all 0.2s ease",
    height: "34px"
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
    transition: "all 0.2s ease",
    height: "34px",
    textDecoration: "none"
  },
  tabs: {
    display: "flex",
    gap: "0.5rem",
    marginBottom: "12px",
    borderBottom: "1px solid #E5E5E5"
  },
  tab: {
    padding: "0.5rem 1rem",
    background: "none",
    border: "none",
    borderBottom: "2px solid transparent",
    fontWeight: 600,
    color: "#4B4B4B",
    cursor: "pointer",
    transition: "all 0.2s",
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    fontSize: "13px"
  },
  activeTab: {
    color: "#FF7A00",
    borderBottom: "2px solid #FF7A00"
  },
  content: {
    background: "#FFFFFF",
    borderRadius: "8px",
    border: "1px solid #E5E5E5",
    overflow: "hidden"
  },
  section: {
    minHeight: "400px"
  },
  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "8px",
    padding: "16px 20px",
    background: "#f9f9f9",
    borderBottom: "1px solid #E5E5E5"
  },
  sectionTitle: {
    fontSize: "16px",
    color: "#1A1A1A",
    margin: 0,
    fontWeight: 700
  },
  locationSelect: {
    padding: "6px 12px",
    borderRadius: "6px",
    border: "1px solid #E5E5E5",
    fontSize: "12px",
    background: "#FFFFFF",
    height: "34px",
    minWidth: "140px"
  },
  secondaryButton: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    padding: "6px 12px",
    background: "#FFFFFF",
    color: "#344054",
    border: "1px solid #D0D5DD",
    borderRadius: "6px",
    cursor: "pointer",
    fontSize: "12px",
    fontWeight: 500,
    height: "34px",
    transition: "all 0.2s ease"
  },
  alert: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "12px 20px",
    background: "#FEF3C7",
    color: "#D97706",
    fontSize: "13px",
    fontWeight: 500,
    borderBottom: "1px solid #FDE68A"
  },
  tableContainer: {
    overflowX: "auto",
    background: "#FFFFFF",
    position: "relative",
    scrollbarWidth: "none",
    msOverflowStyle: "none",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    minWidth: "800px"
  },
  tableHeader: {
    background: "#f9f9f9",
    position: "sticky",
    top: 0,
    zIndex: 1
  },
  th: {
    textAlign: "left",
    padding: "12px 16px",
    fontSize: "13px",
    color: "#4B4B4B",
    fontWeight: 600,
    borderBottom: "1px solid #E5E5E5"
  },
  tr: {
    borderBottom: "1px solid #E5E5E5",
    transition: "background 0.15s ease"
  },
  td: {
    padding: "12px 16px",
    fontSize: "13px",
    color: "#1A1A1A",
    verticalAlign: "middle"
  },
  rowWarning: {
    background: "#FEF3C7"
  },
  badgeSuccess: {
    padding: "4px 8px",
    borderRadius: "12px",
    fontSize: "11px",
    fontWeight: 700,
    background: "#dcfce7",
    color: "#166534",
    textTransform: "uppercase"
  },
  badgeWarning: {
    padding: "4px 8px",
    borderRadius: "12px",
    fontSize: "11px",
    fontWeight: 700,
    background: "#fef3c7",
    color: "#d97706",
    textTransform: "uppercase"
  },
  actionButtons: {
    display: "flex",
    gap: "6px"
  },
  editButton: {
    background: "#f9f9f9",
    border: "1px solid #E5E5E5",
    padding: "6px 8px",
    borderRadius: "4px",
    cursor: "pointer",
    color: "#4B4B4B"
  },
  deleteButton: {
    background: "#f9f9f9",
    border: "1px solid #E5E5E5",
    padding: "6px 8px",
    borderRadius: "4px",
    cursor: "pointer",
    color: "#4B4B4B"
  },
  smallSuccessButton: {
    padding: "4px 8px",
    background: "#dcfce7",
    color: "#166534",
    border: "1px solid #bbf7d0",
    borderRadius: "4px",
    cursor: "pointer",
    fontSize: "11px",
    fontWeight: 600
  },
  smallPrimaryButton: {
    padding: "4px 8px",
    background: "#dbeafe",
    color: "#1e40af",
    border: "1px solid #bfdbfe",
    borderRadius: "4px",
    cursor: "pointer",
    fontSize: "11px",
    fontWeight: 600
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
  noData: {
    padding: "40px",
    textAlign: "center",
    color: "#4B4B4B",
    fontSize: "14px",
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
  modalPanel: {
    background: "#fff",
    borderRadius: "8px",
    padding: 0,
    width: "90%",
    maxWidth: "600px",
    maxHeight: "90vh",
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
    boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
    boxSizing: "border-box",
  },
  modal: {
    background: "#fff",
    borderRadius: "8px",
    padding: "20px",
    width: "90%",
    maxWidth: "600px",
    maxHeight: "90vh",
    overflowY: "auto",
    boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
    scrollbarWidth: "none",
    msOverflowStyle: "none",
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
    fontSize: "18px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "4px",
  },
  modalBody: {
    marginBottom: "16px"
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "16px"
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
    fontSize: "13px",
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
    background: "#f9f9f9",
    height: "36px"
  },
  smallInput: {
    padding: "4px 8px",
    borderRadius: "4px",
    border: "1px solid #E5E5E5",
    fontSize: "13px",
    width: "80px",
    background: "#f9f9f9"
  },
  formActions: {
    display: "flex",
    gap: "8px",
    justifyContent: 'center',
    marginTop: "16px"
  },
  primaryButton: {
    background: "#FF7A00",
    color: "#FFFFFF",
    padding: "8px 16px",
    borderRadius: "6px",
    border: "none",
    fontWeight: 600,
    cursor: "pointer",
    fontSize: "13px",
    display: "flex",
    alignItems: "center",
    gap: "4px"
  }
};

// Apply invisible scrollbars globally
const globalStyles = `
  ::-webkit-scrollbar {
    display: none;
  }
  * {
    scrollbar-width: none;
    -ms-overflow-style: none;
  }
`;

// Inject global styles
const styleSheet = document.createElement("style");
styleSheet.innerText = globalStyles;
document.head.appendChild(styleSheet);
