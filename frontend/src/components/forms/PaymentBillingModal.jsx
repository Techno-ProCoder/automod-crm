import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { numberInputDisplay, moneyNumericProps } from "../../utils/numberInput";
import {
  FiX,
  FiPlus,
  FiDollarSign,
  FiUser,
  FiUsers,
  FiTruck,
  FiPercent,
  FiCreditCard,
  FiAlertTriangle,
  FiCheck,
  FiGift,
  FiPackage,
  FiChevronDown,
  FiSearch,
  FiTrash2
} from "react-icons/fi";
import axios from "axios";
import { getApiUrl } from "../../utils/apiPrefix";
import ModalHeader from "../shared/ModalHeader";
import { jobBillingAPI } from "../../services/api";
import { showWarning, showError } from "../../components/shared/NotificationContainer";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CustomerOffersApplyTable from "./CustomerOffersApplyTable";
import CrmSkeleton from "../shared/CrmSkeleton";
import { useIsMobile } from "../../hooks/useWindowWidth";
import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";
import JobOptionalFieldsSection from "../jobs/JobOptionalFieldsSection";
import JobRequestedDeliverySection from "../jobs/JobRequestedDeliverySection";

const theme = {
  primary: "#FF7A00",
  primaryHover: "#E56B00",
  primarySoft: "#FFF4E8",
  textPrimary: "#1A1A1A",
  textSecondary: "#4B4B4B",
  textMuted: "#9CA3AF",
  background: "#FFFFFF",
  surface: "#F9F9F9",
  border: "#E5E5E5",
  success: "#10B981",
  warning: "#F59E0B",
  danger: "#EF4444",
  info: "#3B82F6"
};

const PAYMENT_METHODS = [
  { id: 'cash', label: 'Cash', icon: '💵' },
  { id: 'card', label: 'Card', icon: '💳' },
  { id: 'online', label: 'Online Transfer', icon: '🏦' },
  { id: 'cheque', label: 'Cheque', icon: '📝' }
];

let paymentLineCounter = 0;
function createPaymentLine(method = 'cash', amount = '', taxExempt = false) {
  paymentLineCounter += 1;
  return { id: `pay-${paymentLineCounter}`, method, amount: amount === 0 ? '0' : String(amount ?? ''), taxExempt };
}

function derivePaymentMethodFromLines(lines) {
  const active = (lines || []).filter((l) => (parseFloat(l.amount) || 0) > 0);
  if (active.length === 0) return 'cash';
  const methods = [...new Set(active.map((l) => l.method))];
  return methods.length === 1 ? methods[0] : 'mixed';
}

function PaymentMethodDropdown({ value, onChange, disabled = false, style = {} }) {
  const [open, setOpen] = useState(false);
  const selected = PAYMENT_METHODS.find((m) => m.id === value) || PAYMENT_METHODS[0];

  return (
    <div style={{ position: 'relative', minWidth: '148px', ...style }}>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        onBlur={() => setTimeout(() => setOpen(false), 160)}
        style={{
          width: '100%',
          height: '38px',
          padding: '0 10px',
          border: `1px solid ${open ? theme.primary : theme.border}`,
          borderRadius: '6px',
          background: theme.background,
          cursor: disabled ? 'not-allowed' : 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          fontSize: '12px',
          fontWeight: '600',
          color: theme.textPrimary,
          opacity: disabled ? 0.6 : 1,
          boxSizing: 'border-box'
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
          <span style={{ fontSize: '15px', lineHeight: 1 }}>{selected.icon}</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {selected.label}
          </span>
        </span>
        <FiChevronDown
          size={16}
          style={{
            flexShrink: 0,
            color: theme.textSecondary,
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.15s ease'
          }}
        />
      </button>
      {open && (
        <div
          role="listbox"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            background: theme.background,
            border: `1px solid ${theme.border}`,
            borderRadius: '6px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
            zIndex: 120,
            overflow: 'hidden'
          }}
        >
          {PAYMENT_METHODS.map((method) => (
            <button
              key={method.id}
              type="button"
              role="option"
              aria-selected={value === method.id}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(method.id);
                setOpen(false);
              }}
              style={{
                width: '100%',
                padding: '10px 12px',
                border: 'none',
                borderBottom: `1px solid ${theme.border}`,
                background: value === method.id ? theme.primarySoft : theme.background,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '12px',
                fontWeight: value === method.id ? '600' : '500',
                color: value === method.id ? theme.primary : theme.textPrimary,
                textAlign: 'left'
              }}
            >
              <span style={{ fontSize: '16px' }}>{method.icon}</span>
              {method.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const billingNumericDecimal = moneyNumericProps;

/** Stable key so parent re-renders (e.g. jobs poll) do not re-initialize form state */
function billingFormInitKey(mode, existingBilling, services, servicesWithPrices) {
  if (mode === 'complete' && existingBilling) {
    return `complete:${existingBilling.id ?? 'none'}`;
  }
  const serviceIds = services
    .map((s) => (typeof s === 'object' ? s.id : s))
    .filter((id) => id != null && id !== '')
    .map(String)
    .sort();
  const priceIds = (servicesWithPrices || [])
    .map((s) => s.id)
    .filter((id) => id != null)
    .map(String)
    .sort();
  return `create:${serviceIds.join(',')}:${priceIds.join(',')}`;
}

export default function PaymentBillingModal({
  isOpen,
  onClose,
  onConfirm,
  customer,
  vehicle,
  services = [],
  servicesWithPrices = [], // Services from database with base_price
  mode = 'create', // 'create' or 'complete'
  existingBilling = null, // For completion mode
  tier = 'tier1',
  appliedOffers = [], // Pending or confirmed offers used on this job (invoice lines in billing payload)
  onAppliedOffersChange = null, // (list) => void — Use/Cancel pending offers before job exists (create flow)
  customerOffersForApply = [], // Rows from GET customer offers (DirectJobForm)
  loadingCustomerOffersForApply = false,
  locationId = null, // For stock deduction (absolute consumption)
  allServices = [], // Full service catalog for add-service search (create flow)
  onSelectedServicesChange = null, // (services[]) => void — sync job services when adding/removing in billing
  onBuildServiceEntry = null, // (serviceData) => { id, name, stepsAssigned } — staff steps from parent
  onOpenStaffAllocation = null, // () => void — open staff allocation modal from parent
  jobOptionalFields = null, // { tint_percent, quality_of_tint, additional_notes }
  onJobOptionalFieldsChange = null, // (patch) => void
  jobDeliveryFields = null, // { requested_delivery_local, requested_delivery_at }
  onJobDeliveryFieldsChange = null // (patch) => void
}) {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const isMobile = useIsMobile();

  // Service prices state
  const [servicePrices, setServicePrices] = useState({});
  const [serviceSearchRow, setServiceSearchRow] = useState({
    searchTerm: '',
    showDropdown: false,
    selectedService: null
  });
  const [catalogServices, setCatalogServices] = useState([]);
  const [loadingCatalogServices, setLoadingCatalogServices] = useState(false);

  // Additional expenses
  const [expenses, setExpenses] = useState([]);

  // Items used (SKUs)
  const [skuItems, setSkuItems] = useState([]);
  const [availableSkus, setAvailableSkus] = useState([]);
  const [loadingSkus, setLoadingSkus] = useState(false);
  const [skuSearchTerm, setSkuSearchTerm] = useState("");
  const [showSkuDropdown, setShowSkuDropdown] = useState(false);
  /** Per sku_id (string): on_hand, reserved, available at job location */
  const [stockBySkuId, setStockBySkuId] = useState({});
  const [locationStockLoading, setLocationStockLoading] = useState(false);

  // Taxes - service tax (flat) from dropdown; SKU items have per-item tax
  const [taxes, setTaxes] = useState([]);
  const [taxRates, setTaxRates] = useState([]);
  const [excludeTax, setExcludeTax] = useState(false);
  /** Apply one tax rate to all services, SKU items, and expenses */
  const [overallTaxTypeId, setOverallTaxTypeId] = useState('');
  /** Bill-wide discount on pre-tax subtotal (separate from per-service discounts) */
  const [overallDiscountType, setOverallDiscountType] = useState('percent');
  const [overallDiscountValue, setOverallDiscountValue] = useState('');

  // Payment details — split payments supported (e.g. half cash, half card)
  const [paymentLines, setPaymentLines] = useState(() => [createPaymentLine('cash', 0)]);
  const [paymentStatus, setPaymentStatus] = useState('paid'); // 'paid' or 'due'
  const [dueDate, setDueDate] = useState('');
  /** Gratuity (create flow); added to total after tax */
  const [tipInput, setTipInput] = useState('');
  /** Tip lines parsed from invoice (complete flow — display only) */
  const [invoiceTipFromLoad, setInvoiceTipFromLoad] = useState(0);

  // Price warnings for services below database price
  const [priceWarnings, setPriceWarnings] = useState([]);
  /** Optional note explaining the discount to Tier 1/2 / job record */
  const [belowBasePriceReason, setBelowBasePriceReason] = useState("");
  /** Confirmation dialog shown before submitting a below-base-rate bill */
  const [showBelowBaseConfirm, setShowBelowBaseConfirm] = useState(false);

  // Loading state
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Offer as reward (payment section only)
  const [offersList, setOffersList] = useState([]);
  const [loadingOffers, setLoadingOffers] = useState(false);
  const [offerToGrantId, setOfferToGrantId] = useState("");
  const [offerRewardQuantity, setOfferRewardQuantity] = useState(1);
  const [offerRewardNote, setOfferRewardNote] = useState("");

  // Discount and tax: per-line + optional overall bill discount / overall tax

  // Track whether tax resolution (matching rates→UUIDs) has been done for this billing
  const taxResolutionDone = useRef(false);
  /** Prevents re-init when parent passes new array refs (background jobs poll) */
  const formInitializedKeyRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      formInitializedKeyRef.current = null;
      setServiceSearchRow({ searchTerm: '', showDropdown: false, selectedService: null });
    } else {
      // Default payment split: Cash at $0 (allowed for free / zero-total jobs)
      setPaymentLines([createPaymentLine('cash', 0)]);
      setOverallTaxTypeId('');
      setOverallDiscountType('percent');
      setOverallDiscountValue('');
      setExcludeTax(false);
      setShowBelowBaseConfirm(false);
    }
  }, [isOpen]);

  const canManageServices = mode === 'create' && typeof onSelectedServicesChange === 'function';

  const updatePaymentLine = useCallback((id, patch) => {
    setPaymentLines((prev) => prev.map((line) => (line.id === id ? { ...line, ...patch } : line)));
  }, []);

  const addPaymentLine = useCallback(() => {
    setPaymentLines((prev) => {
      const inheritExempt = prev.length > 0 ? prev[prev.length - 1].taxExempt : false;
      return [...prev, createPaymentLine('cash', '', inheritExempt)];
    });
  }, []);

  const removePaymentLine = useCallback((id) => {
    setPaymentLines((prev) => (prev.length <= 1 ? prev : prev.filter((line) => line.id !== id)));
  }, []);

  const fillRemainingOnLine = useCallback((id, maxPayable) => {
    setPaymentLines((prev) => {
      const otherSum = prev
        .filter((line) => line.id !== id)
        .reduce((sum, line) => sum + (parseFloat(line.amount) || 0), 0);
      const remaining = Math.max(0, maxPayable - otherSum);
      return prev.map((line) =>
        line.id === id
          ? { ...line, amount: remaining > 0 ? remaining.toFixed(2) : '0' }
          : line
      );
    });
  }, []);

  const setPaidNowPaymentLines = useCallback((maxPayable) => {
    const amt = maxPayable > 0 ? maxPayable.toFixed(2) : '0';
    setPaymentLines([createPaymentLine('cash', amt)]);
  }, []);

  const toggleTaxExemptAll = useCallback((exempt) => {
    setExcludeTax(exempt);
    setPaymentLines((prev) => prev.map((line) => ({ ...line, taxExempt: exempt })));
  }, []);

  const resolvedCatalogServices = useMemo(() => {
    if (allServices.length > 0) return allServices;
    return catalogServices;
  }, [allServices, catalogServices]);

  const existingServiceIds = useMemo(
    () => new Set(Object.keys(servicePrices).map(String)),
    [servicePrices]
  );

  // Load service catalog for add-service search when parent does not pass allServices
  useEffect(() => {
    if (!isOpen || mode !== 'create' || allServices.length > 0) return;
    let cancelled = false;
    setLoadingCatalogServices(true);
    axios
      .get(getApiUrl(`${tier}/services`), {
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` },
        params: { active_only: true }
      })
      .then(({ data }) => {
        if (cancelled) return;
        const list = data?.services || data?.data || [];
        setCatalogServices(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancelled) setCatalogServices([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCatalogServices(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, mode, tier, allServices.length]);

  const getCurrentServicesList = useCallback(() => {
    return services.map((s) =>
      typeof s === 'object'
        ? s
        : { id: s, name: `Service ${s}`, stepsAssigned: [] }
    );
  }, [services]);

  const clearServiceSearchRow = () => {
    setServiceSearchRow({ searchTerm: '', showDropdown: false, selectedService: null });
  };

  const addServiceFromCatalog = (serviceData) => {
    if (!serviceData?.id) return;
    const serviceId = String(serviceData.id);
    if (existingServiceIds.has(serviceId)) {
      showWarning('Duplicate service', 'This service is already on the bill.');
      return;
    }

    const priceData = servicesWithPrices.find((s) => String(s.id) === serviceId) || serviceData;
    const bp = parseFloat(priceData.base_price) || 0;
    setServicePrices((prev) => ({
      ...prev,
      [serviceId]: {
        name: priceData.name || serviceData.name,
        price: bp > 0 ? String(bp) : '0',
        basePrice: bp,
        discountType: 'percent',
        discountValue: '',
        taxTypeId: '',
        isUpsell: true,
        addedInBilling: true
      }
    }));

    if (onSelectedServicesChange) {
      const entry =
        typeof onBuildServiceEntry === 'function'
          ? onBuildServiceEntry(serviceData)
          : { id: serviceData.id, name: serviceData.name, stepsAssigned: [] };
      onSelectedServicesChange([...getCurrentServicesList(), entry]);
    }

    clearServiceSearchRow();
  };

  const handleAddServiceFromRow = () => {
    const { searchTerm, selectedService } = serviceSearchRow;
    if (selectedService) {
      addServiceFromCatalog(selectedService);
      return;
    }

    const term = (searchTerm || '').trim();
    if (!term) {
      showWarning('Select a service', 'Search for a service, then click Add.');
      return;
    }

    const matches = filterCatalogForRow(term);
    if (matches.length === 1) {
      addServiceFromCatalog(matches[0]);
      return;
    }

    const exact = matches.find(
      (s) => (s.name || '').toLowerCase() === term.toLowerCase()
    );
    if (exact) {
      addServiceFromCatalog(exact);
      return;
    }

    showWarning('Select a service', 'Pick a service from the search results, then click Add.');
  };

  const removeBillingService = (serviceId) => {
    if (Object.keys(servicePrices).length <= 1) {
      showWarning('Validation', 'At least one service is required.');
      return;
    }
    setServicePrices((prev) => {
      const next = { ...prev };
      delete next[serviceId];
      return next;
    });
    if (onSelectedServicesChange) {
      onSelectedServicesChange(
        getCurrentServicesList().filter((s) => String(s.id) !== String(serviceId))
      );
    }
  };

  const filterCatalogForRow = useCallback(
    (searchTerm) => {
      const term = (searchTerm || '').toLowerCase().trim();
      return resolvedCatalogServices.filter((svc) => {
        if (existingServiceIds.has(String(svc.id))) return false;
        if (!term) return true;
        const name = (svc.name || '').toLowerCase();
        const category = (svc.category || svc.service_type || '').toLowerCase();
        return name.includes(term) || category.includes(term);
      });
    },
    [resolvedCatalogServices, existingServiceIds]
  );

  // Initialize service prices from services (once per modal open — avoids reset when services are added in billing)
  useEffect(() => {
    if (!isOpen) return;
    // Don't initialize if we're in complete mode and have existing billing
    if (mode === 'complete' && existingBilling) return;
    if (formInitializedKeyRef.current !== null) return;

    if (services.length > 0 && servicesWithPrices.length > 0) {
      const initialPrices = {};
      services.forEach(service => {
        const serviceData = servicesWithPrices.find(s => s.id === service.id || s.id === service);
        if (serviceData) {
          const bp = parseFloat(serviceData.base_price) || 0;
          initialPrices[serviceData.id] = {
            name: serviceData.name,
            price: bp > 0 ? String(bp) : '0',
            basePrice: bp,
            discountType: 'percent',
            discountValue: '',
            taxTypeId: '', // Per-service tax
            isUpsell: false
          };
        }
      });
      setServicePrices(initialPrices);
      formInitializedKeyRef.current = billingFormInitKey(mode, existingBilling, services, servicesWithPrices);
    }
  }, [isOpen, services, servicesWithPrices, mode, existingBilling]);

  // Initialize from existing billing for completion mode
  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'complete' && existingBilling) {
      const initKey = billingFormInitKey(mode, existingBilling, services, servicesWithPrices);
      if (formInitializedKeyRef.current === initKey) return;
      formInitializedKeyRef.current = initKey;

      // If existingBilling has servicePrices already formatted (from previous session)
      if (existingBilling.servicePrices && Object.keys(existingBilling.servicePrices).length > 0) {
        setServicePrices(existingBilling.servicePrices);
        setExpenses(existingBilling.expenses || []);
        setTaxes(existingBilling.taxes || []);
        setInvoiceTipFromLoad(0);
      } else if (existingBilling.invoice_items && Array.isArray(existingBilling.invoice_items)) {
        // Parse invoice_items from database invoice
        const parsedServicePrices = {};
        const parsedExpenses = [];
        const parsedTaxes = [];
        const parsedSkuItems = [];
        let tipFromInvoiceSum = 0;

        existingBilling.invoice_items.forEach(item => {
          const description = item.description || '';
          const price = parseFloat(item.unit_price) || 0;

          // Check if it's a tax item (description starts with "Tax:")
          if (description.toLowerCase().startsWith('tax:')) {
            const taxMatch = description.match(/\((\d+(?:\.\d+)?)%\)/);
            const percentage = taxMatch ? parseFloat(taxMatch[1]) : 0;
            parsedTaxes.push({
              id: Date.now() + parsedTaxes.length,
              name: description.replace(/^Tax:\s*/i, '').replace(/\s*\(\d+(?:\.\d+)?%\)/, '').trim(),
              percentage: percentage.toString(),
              amount: price
            });
          } else {
            const dlow = description.toLowerCase();
            if (dlow.startsWith('offer applied:') || dlow.startsWith('offer rewarded:')) return;
            if (dlow.startsWith('item:') || item.sku_id) {
              const nameMatch = description.match(/^Item:\s*(.+?)(?:\s*\((?:SKU\s*)?([^)]+)\))?$/i);
              parsedSkuItems.push({
                id: Date.now() + parsedSkuItems.length,
                sku_id: item.sku_id || null,
                sku_code: nameMatch ? nameMatch[2]?.trim() || '' : '',
                sku_name: nameMatch ? nameMatch[1]?.trim() : description.replace(/^Item:\s*/i, '').trim(),
                qty: parseFloat(item.qty) || 1,
                cost: price,
                tax_rate: parseFloat(item.tax_rate) || 0
              });
              return;
            }
            if (dlow.startsWith('tip:')) {
              tipFromInvoiceSum += price;
              return;
            }
            if (dlow.startsWith('discount: overall')) {
              const pctMatch = description.match(/\((\d+(?:\.\d+)?)\s*%\)/i);
              if (pctMatch) {
                setOverallDiscountType('percent');
                setOverallDiscountValue(pctMatch[1]);
              } else {
                setOverallDiscountType('flat');
                setOverallDiscountValue(String(Math.abs(price)));
              }
              return;
            }
            if (dlow.startsWith('charge:')) {
              parsedExpenses.push({
                id: Date.now() + parsedExpenses.length,
                name: description.replace(/^charge:\s*/i, '').trim() || description,
                amount: price.toString(),
                isUpsell: !!item.is_upsell,
                taxTypeId: ''
              });
              return;
            }
            // Check if it matches a service from servicesWithPrices
            const matchingService = servicesWithPrices.find(s =>
              s.name === description || description.includes(s.name)
            );

            if (matchingService) {
              // It's a service
              const prev = parsedServicePrices[matchingService.id];
              const upsell = !!item.is_upsell || !!(prev && prev.isUpsell);
              parsedServicePrices[matchingService.id] = {
                name: matchingService.name,
                price: price.toString(),
                basePrice: parseFloat(matchingService.base_price) || price,
                discountType: 'percent',
                discountValue: '',
                taxTypeId: '',
                isUpsell: upsell
              };
            } else {
              // It's an expense
              parsedExpenses.push({
                id: Date.now() + parsedExpenses.length,
                name: description,
                amount: price.toString(),
                isUpsell: !!item.is_upsell,
                taxTypeId: ''
              });
            }
          }
        });

        // Also populate any services that don't have invoice items yet
        if (services.length > 0 && servicesWithPrices.length > 0) {
          services.forEach(service => {
            const serviceId = typeof service === 'object' ? service.id : service;
            if (!parsedServicePrices[serviceId]) {
              const serviceData = servicesWithPrices.find(s => s.id === serviceId);
              if (serviceData) {
                parsedServicePrices[serviceId] = {
                  name: serviceData.name,
                  price: '', // Empty if not in invoice yet
                  basePrice: parseFloat(serviceData.base_price) || 0,
                  discountType: 'percent',
                  discountValue: '',
                  taxTypeId: '',
                  isUpsell: false
                };
              }
            }
          });
        }

        setServicePrices(parsedServicePrices);
        setExpenses(parsedExpenses);
        setTaxes(parsedTaxes);
        if (parsedSkuItems.length > 0) setSkuItems(parsedSkuItems);
        setInvoiceTipFromLoad(tipFromInvoiceSum);
        // Payment lines reset when modal opens — user enters new split payment here
      }
    }
  }, [isOpen, mode, existingBilling, services, servicesWithPrices]);

  useEffect(() => {
    if (isOpen && mode === "create") {
      setTipInput("");
      setInvoiceTipFromLoad(0);
    }
  }, [isOpen, mode]);

  useEffect(() => {
    if (isOpen) setBelowBasePriceReason("");
  }, [isOpen]);

  useEffect(() => {
    if (priceWarnings.length === 0) setBelowBasePriceReason("");
  }, [priceWarnings]);

  // Calculate subtotals by category
  const servicesSubtotalRaw = useMemo(() => {
    return Object.values(servicePrices).reduce((sum, item) => sum + (parseFloat(item.price) || 0), 0);
  }, [servicePrices]);
  const expensesSubtotal = useMemo(() => {
    return expenses.reduce((sum, exp) => sum + (parseFloat(exp.amount) || 0), 0);
  }, [expenses]);
  const skuItemsSubtotal = useMemo(() => {
    return skuItems.reduce((sum, item) => sum + ((parseFloat(item.qty) || 0) * (parseFloat(item.cost) || 0)), 0);
  }, [skuItems]);

  // Per-service discount amounts and total service discount
  const totalServiceDiscount = useMemo(() => {
    return Object.entries(servicePrices).reduce((sum, [, data]) => {
      const price = parseFloat(data.price) || 0;
      const dtype = data.discountType || 'percent';
      const dval = parseFloat(data.discountValue) || 0;
      const amt = dtype === 'percent' ? (price * dval / 100) : dval;
      return sum + Math.min(amt, price);
    }, 0);
  }, [servicePrices]);
  const servicesSubtotalAfterServiceDiscount = useMemo(() => Math.max(0, servicesSubtotalRaw - totalServiceDiscount), [servicesSubtotalRaw, totalServiceDiscount]);

  const subtotalBeforeOverallDiscount = useMemo(
    () => servicesSubtotalAfterServiceDiscount + expensesSubtotal + skuItemsSubtotal,
    [servicesSubtotalAfterServiceDiscount, expensesSubtotal, skuItemsSubtotal]
  );

  const overallDiscountAmount = useMemo(() => {
    const base = subtotalBeforeOverallDiscount;
    if (base <= 0) return 0;
    const dval = parseFloat(overallDiscountValue) || 0;
    if (dval <= 0) return 0;
    const dtype = overallDiscountType || 'percent';
    const raw = dtype === 'percent'
      ? base * Math.min(100, dval) / 100
      : dval;
    return Math.min(raw, base);
  }, [subtotalBeforeOverallDiscount, overallDiscountType, overallDiscountValue]);

  const subtotal = useMemo(
    () => Math.max(0, subtotalBeforeOverallDiscount - overallDiscountAmount),
    [subtotalBeforeOverallDiscount, overallDiscountAmount]
  );

  const taxBaseMultiplier = useMemo(() => {
    if (subtotalBeforeOverallDiscount <= 0 || overallDiscountAmount <= 0) return 1;
    return subtotal / subtotalBeforeOverallDiscount;
  }, [subtotalBeforeOverallDiscount, overallDiscountAmount, subtotal]);

  const amountPaid = useMemo(
    () => paymentLines.reduce((sum, line) => sum + (parseFloat(line.amount) || 0), 0),
    [paymentLines]
  );
  const paymentMethod = useMemo(
    () => derivePaymentMethodFromLines(paymentLines),
    [paymentLines]
  );
  const activePaymentLines = useMemo(
    () => paymentLines.filter((line) => (parseFloat(line.amount) || 0) > 0),
    [paymentLines]
  );
  const hasAnyPayment = useMemo(
    () => paymentLines.some((line) => (parseFloat(line.amount) || 0) > 0),
    [paymentLines]
  );
  const taxExemptPaidAmount = useMemo(
    () => paymentLines
      .filter((line) => line.taxExempt)
      .reduce((sum, line) => sum + (parseFloat(line.amount) || 0), 0),
    [paymentLines]
  );
  const taxedPaidAmount = useMemo(
    () => paymentLines
      .filter((line) => !line.taxExempt)
      .reduce((sum, line) => sum + (parseFloat(line.amount) || 0), 0),
    [paymentLines]
  );
  const hasAnyTaxExemptPayment = useMemo(
    () => paymentLines.some((line) => line.taxExempt && (parseFloat(line.amount) || 0) > 0),
    [paymentLines]
  );

  const taxExemptionRatio = useMemo(() => {
    if (taxExemptPaidAmount <= 0 || subtotal <= 0) return 0;
    return Math.min(1, taxExemptPaidAmount / subtotal);
  }, [taxExemptPaidAmount, subtotal]);

  const taxableTaxMultiplier = useMemo(
    () => 1 - taxExemptionRatio,
    [taxExemptionRatio]
  );

  const rawServicesTaxAmount = useMemo(() => {
    return Object.entries(servicePrices).reduce((sum, [, data]) => {
      const price = parseFloat(data.price) || 0;
      const dtype = data.discountType || 'percent';
      const dval = parseFloat(data.discountValue) || 0;
      const discountAmt = dtype === 'percent' ? (price * dval / 100) : dval;
      const lineAfterDiscount = Math.max(0, price - discountAmt);
      const taxTypeId = data.taxTypeId || '';
      const taxRate = taxTypeId ? (taxRates.find(t => t.id === taxTypeId)?.rate ?? 0) : 0;
      return sum + (lineAfterDiscount * (parseFloat(taxRate) || 0) / 100);
    }, 0);
  }, [servicePrices, taxRates]);
  const rawSkuItemsTaxAmount = useMemo(() => {
    return skuItems.reduce((sum, item) => {
      const lineTotal = (parseFloat(item.qty) || 0) * (parseFloat(item.cost) || 0);
      const rate = parseFloat(item.tax_rate) || 0;
      return sum + (lineTotal * rate / 100);
    }, 0);
  }, [skuItems]);
  const rawExpensesTaxAmount = useMemo(() => {
    return expenses.reduce((sum, exp) => {
      const amount = parseFloat(exp.amount) || 0;
      const taxTypeId = exp.taxTypeId || '';
      const taxRate = taxTypeId ? (taxRates.find(t => t.id === taxTypeId)?.rate ?? 0) : 0;
      return sum + (amount * (parseFloat(taxRate) || 0) / 100);
    }, 0);
  }, [expenses, taxRates]);

  const servicesTaxAmount = useMemo(() => {
    return rawServicesTaxAmount * taxBaseMultiplier * taxableTaxMultiplier;
  }, [rawServicesTaxAmount, taxBaseMultiplier, taxableTaxMultiplier]);
  const skuItemsTaxAmount = useMemo(() => {
    return rawSkuItemsTaxAmount * taxBaseMultiplier * taxableTaxMultiplier;
  }, [rawSkuItemsTaxAmount, taxBaseMultiplier, taxableTaxMultiplier]);
  const expensesTaxAmount = useMemo(() => {
    return rawExpensesTaxAmount * taxBaseMultiplier * taxableTaxMultiplier;
  }, [rawExpensesTaxAmount, taxBaseMultiplier, taxableTaxMultiplier]);
  const fullTaxBeforeExemption = useMemo(
    () => (rawServicesTaxAmount + rawSkuItemsTaxAmount + rawExpensesTaxAmount) * taxBaseMultiplier,
    [rawServicesTaxAmount, rawSkuItemsTaxAmount, rawExpensesTaxAmount, taxBaseMultiplier]
  );
  const taxExcludedAmount = useMemo(
    () => fullTaxBeforeExemption * taxExemptionRatio,
    [fullTaxBeforeExemption, taxExemptionRatio]
  );
  const taxAmount = useMemo(
    () => servicesTaxAmount + skuItemsTaxAmount + expensesTaxAmount,
    [servicesTaxAmount, skuItemsTaxAmount, expensesTaxAmount]
  );

  const tipNumeric = useMemo(() => Math.max(0, parseFloat(tipInput) || 0), [tipInput]);

  // Calculate total - use invoice total if in complete mode with existing billing, otherwise calculate
  const calculatedTotal = useMemo(
    () => subtotal + taxAmount + tipNumeric,
    [subtotal, taxAmount, tipNumeric]
  );
  const total = useMemo(() => {
    if (mode === 'complete' && existingBilling?.total) {
      // Use the total from the existing invoice
      return parseFloat(existingBilling.total) || calculatedTotal;
    }
    return calculatedTotal;
  }, [calculatedTotal, mode, existingBilling]);

  // Remaining balance before this step (total minus previously paid) – used for correct due/paid-now switching
  const existingPaid = mode === 'complete' && existingBilling ? (existingBilling.totalPaid || 0) : 0;
  const remainingBalance = useMemo(() => Math.max(0, total - existingPaid), [total, existingPaid]);
  const maxPayable = remainingBalance > 0 ? remainingBalance : total;

  // Calculate balance due (remaining after amount paid in this step)
  const balanceDue = useMemo(() => {
    return Math.max(0, total - amountPaid - existingPaid);
  }, [total, amountPaid, existingPaid]);

  // Fetch SKUs when modal opens: merge service-linked SKUs with full company catalog
  // (service-only fetch is often empty when sku_services links are not configured)
  useEffect(() => {
    if (!isOpen || mode !== 'create') return;
    let cancelled = false;
    setLoadingSkus(true);
    const serviceIds = Object.keys(servicePrices).filter(
      (id) => id != null && id !== '' && !String(id).startsWith('pending')
    );

    (async () => {
      let linked = [];
      if (serviceIds.length > 0) {
        try {
          const res = await jobBillingAPI.getSKUsByServiceIds(serviceIds);
          if (res?.success && Array.isArray(res.skus)) linked = res.skus;
        } catch {
          linked = [];
        }
      }

      let all = [];
      try {
        const { data } = await axios.get(getApiUrl('skus'), {
          headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` }
        });
        if (data?.success && Array.isArray(data.skus)) all = data.skus;
      } catch {
        // Tier/route may differ; linked-only still works
      }

      if (cancelled) return;
      const byId = new Map();
      for (const s of linked) {
        if (s?.id != null) byId.set(String(s.id), s);
      }
      for (const s of all) {
        if (s?.id != null && !byId.has(String(s.id))) byId.set(String(s.id), s);
      }
      const merged = [...byId.values()].sort((a, b) =>
        String(a.code || '').localeCompare(String(b.code || ''), undefined, { sensitivity: 'base' })
      );
      setAvailableSkus(merged);
      setLoadingSkus(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, mode, servicePrices]);

  // Stock at job location (for Items Used: out-of-stock labels & disabled rows)
  useEffect(() => {
    if (!isOpen || mode !== 'create') {
      setStockBySkuId({});
      setLocationStockLoading(false);
      return;
    }
    if (!locationId) {
      setStockBySkuId({});
      setLocationStockLoading(false);
      return;
    }
    let cancelled = false;
    setLocationStockLoading(true);
    axios
      .get(getApiUrl(`stock/location/${locationId}`), {
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` }
      })
      .then(({ data }) => {
        if (cancelled) return;
        const map = {};
        if (data?.success && Array.isArray(data.stock)) {
          for (const row of data.stock) {
            const sid = row.sku_id;
            if (sid == null) continue;
            const onHand = parseFloat(row.on_hand) || 0;
            const reserved = parseFloat(row.reserved) || 0;
            map[String(sid)] = {
              on_hand: onHand,
              reserved,
              available: onHand - reserved
            };
          }
        }
        setStockBySkuId(map);
      })
      .catch(() => {
        if (!cancelled) setStockBySkuId({});
      })
      .finally(() => {
        if (!cancelled) setLocationStockLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, mode, locationId]);

  // Fetch tax rates when modal opens (for service tax dropdown and SKU item tax)
  useEffect(() => {
    if (!isOpen) return;
    axios
      .get(getApiUrl('tax-rates?include_inactive=true'), { headers: { Authorization: `Bearer ${localStorage.getItem("accessToken")}` } })
      .then((res) => {
        if (res.data?.success && res.data?.tax_rates) {
          setTaxRates(res.data.tax_rates.filter(t => t.is_active !== false));
        } else {
          setTaxRates([]);
        }
      })
      .catch(() => setTaxRates([]));
  }, [isOpen]);

  // Reset tax resolution flag when a different invoice is loaded
  useEffect(() => {
    taxResolutionDone.current = false;
  }, [existingBilling?.id]);

  // After taxRates load, resolve tax_rate numbers to tax type UUIDs on services & SKU items
  useEffect(() => {
    if (mode !== 'complete' || !existingBilling || taxRates.length === 0 || taxResolutionDone.current) return;
    if (Object.keys(servicePrices).length === 0 && skuItems.length === 0 && expenses.length === 0) return;
    taxResolutionDone.current = true;

    // 1. Match parsed "Tax:" entries back to their services and set taxTypeId
    const remainingTaxes = [];
    const patchedPrices = { ...servicePrices };
    const patchedExpenses = expenses.map((exp) => ({ ...exp }));
    let pricesChanged = false;
    let expensesChanged = false;

    for (const tax of taxes) {
      const taxName = (tax.name || '').toLowerCase();
      const rate = parseFloat(tax.percentage) || 0;
      let matched = false;

      for (const [sId, sData] of Object.entries(patchedPrices)) {
        if (sData.taxTypeId) continue;
        const sName = (sData.name || '').toLowerCase();
        if (taxName.includes(sName)) {
          const taxType = taxRates.find(t => Math.abs(parseFloat(t.rate) - rate) < 0.01);
          if (taxType) {
            patchedPrices[sId] = { ...sData, taxTypeId: taxType.id };
            pricesChanged = true;
            matched = true;
            break;
          }
        }
      }

      if (!matched) {
        for (let i = 0; i < patchedExpenses.length; i += 1) {
          const exp = patchedExpenses[i];
          if (exp.taxTypeId) continue;
          const expName = (exp.name || '').toLowerCase();
          if (taxName.includes(expName)) {
            const taxType = taxRates.find(t => Math.abs(parseFloat(t.rate) - rate) < 0.01);
            if (taxType) {
              patchedExpenses[i] = { ...exp, taxTypeId: taxType.id };
              expensesChanged = true;
              matched = true;
              break;
            }
          }
        }
      }

      if (!matched) remainingTaxes.push(tax);
    }

    if (pricesChanged) setServicePrices(patchedPrices);
    if (expensesChanged) setExpenses(patchedExpenses);
    if (remainingTaxes.length !== taxes.length) setTaxes(remainingTaxes);

    // 2. Match SKU items' numeric tax_rate to the correct tax_type_id UUID
    setSkuItems(prev => {
      if (prev.length === 0) return prev;
      let changed = false;
      const updated = prev.map(item => {
        if (item.tax_type_id) return item;
        const rate = parseFloat(item.tax_rate) || 0;
        if (rate === 0) return item;
        const match = taxRates.find(t => Math.abs(parseFloat(t.rate) - rate) < 0.01);
        if (match) {
          changed = true;
          return { ...item, tax_type_id: match.id };
        }
        return item;
      });
      return changed ? updated : prev;
    });
  }, [mode, existingBilling, taxRates, servicePrices, skuItems, taxes, expenses]);

  const applyOverallTax = useCallback((taxTypeId) => {
    setOverallTaxTypeId(taxTypeId || '');
    const tax = taxRates.find((t) => t.id === taxTypeId);
    const rate = tax ? parseFloat(tax.rate) || 0 : 0;

    setServicePrices((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((serviceId) => {
        next[serviceId] = { ...next[serviceId], taxTypeId: taxTypeId || '' };
      });
      return next;
    });

    setExpenses((prev) =>
      prev.map((exp) => ({ ...exp, taxTypeId: taxTypeId || '' }))
    );

    setSkuItems((prev) =>
      prev.map((item) => ({
        ...item,
        tax_type_id: taxTypeId || '',
        tax_rate: rate
      }))
    );
  }, [taxRates]);

  // Fetch offers when payment modal opens (for "Offer as reward")
  useEffect(() => {
    if (!isOpen || mode !== 'create' || !customer?.id) return;
    if (!['tier1', 'tier1a', 'tier2', 'tier3', 'tier4'].includes(tier)) return;
    setLoadingOffers(true);
    setOfferToGrantId("");
    setOfferRewardNote("");
    axios
      .get(getApiUrl('offers'), { headers: { Authorization: `Bearer ${localStorage.getItem("accessToken")}` } })
      .then((res) => {
        const list = res.data?.offers ?? res.data?.data ?? (Array.isArray(res.data) ? res.data : []);
        setOffersList(Array.isArray(list) ? list.filter(o => o.is_active !== false) : []);
      })
      .catch(() => setOffersList([]))
      .finally(() => setLoadingOffers(false));
  }, [isOpen, mode, customer?.id, tier]);

  // Warn (and notify Tier 1 & 2) whenever a service is priced below its base rate.
  // $0 / free is still allowed to be submitted, but must carry a reason.
  useEffect(() => {
    const warnings = [];
    Object.entries(servicePrices).forEach(([serviceId, data]) => {
      const raw = data.price;
      if (raw === '' || raw === null || raw === undefined) return;
      const enteredPrice = parseFloat(raw);
      if (Number.isNaN(enteredPrice)) return;
      if (data.basePrice > 0 && enteredPrice < data.basePrice) {
        warnings.push({
          serviceId,
          serviceName: data.name,
          enteredPrice,
          basePrice: data.basePrice
        });
      }
    });
    setPriceWarnings(warnings);
  }, [servicePrices]);

  // Handle service price change
  const handleServicePriceChange = (serviceId, value) => {
    setServicePrices(prev => ({
      ...prev,
      [serviceId]: {
        ...prev[serviceId],
        price: value
      }
    }));
  };

  // Handle per-service discount change (type: 'percent' | 'flat', or field 'discountValue')
  const handleServiceDiscountChange = (serviceId, field, value) => {
    setServicePrices(prev => ({
      ...prev,
      [serviceId]: {
        ...prev[serviceId],
        ...(field === 'discountType' ? { discountType: value } : { discountValue: value })
      }
    }));
  };

  // Handle per-service tax change
  const handleServiceTaxChange = (serviceId, taxTypeId) => {
    setOverallTaxTypeId('');
    setServicePrices(prev => ({
      ...prev,
      [serviceId]: {
        ...prev[serviceId],
        taxTypeId: taxTypeId || ''
      }
    }));
  };

  const handleExpenseTaxChange = (expenseId, taxTypeId) => {
    setOverallTaxTypeId('');
    setExpenses((prev) =>
      prev.map((exp) =>
        exp.id === expenseId ? { ...exp, taxTypeId: taxTypeId || '' } : exp
      )
    );
  };

  const handleServiceUpsellChange = (serviceId, checked) => {
    setServicePrices(prev => ({
      ...prev,
      [serviceId]: {
        ...prev[serviceId],
        isUpsell: checked
      }
    }));
  };

  // Add expense
  const addExpense = () => {
    setExpenses(prev => [...prev, { id: Date.now(), name: '', amount: '', isUpsell: false, taxTypeId: '' }]);
  };

  // Update expense
  const updateExpense = (id, field, value) => {
    setExpenses(prev => prev.map(exp =>
      exp.id === id ? { ...exp, [field]: value } : exp
    ));
  };

  // Remove expense
  const removeExpense = (id) => {
    setExpenses(prev => prev.filter(exp => exp.id !== id));
  };

  const getSkuStockAtLocation = useCallback(
    (sku) => {
      if (!locationId || locationStockLoading) {
        return { available: null, outOfStock: false, disableSelect: false, isPartial: false };
      }
      const row = stockBySkuId[String(sku.id)];
      const onHand = row ? parseFloat(row.on_hand) || 0 : 0;
      const reserved = row ? parseFloat(row.reserved) || 0 : 0;
      const available = onHand - reserved;
      const isPartial = String(sku.consumption || '').toLowerCase() === 'partial';
      const outOfStock = available <= 0;
      const disableSelect = outOfStock && !isPartial;
      return { available, outOfStock, disableSelect, isPartial };
    },
    [locationId, locationStockLoading, stockBySkuId]
  );

  // Add SKU item (tax_rate from SKU, can override via dropdown)
  const addSkuItem = (sku) => {
    if (!sku || skuItems.some((i) => String(i.sku_id) === String(sku.id))) return;
    if (getSkuStockAtLocation(sku).disableSelect) return;
    setSkuItems(prev => [...prev, {
      id: Date.now(),
      sku_id: sku.id,
      sku_code: sku.code,
      sku_name: sku.name,
      qty: 1,
      cost: parseFloat(sku.cost) || 0,
      consumption: sku.consumption === 'partial' ? 'partial' : 'absolute',
      tax_rate: parseFloat(sku.tax_rate) || 0,
      tax_type_id: sku.tax_type_id || ""
    }]);
    setSkuSearchTerm("");
    setShowSkuDropdown(false);
  };

  // Update SKU item (supports multi-field update via object)
  const updateSkuItem = (id, fieldOrUpdates, value) => {
    if (typeof fieldOrUpdates === 'object') {
      setSkuItems(prev => prev.map(item =>
        item.id === id ? { ...item, ...fieldOrUpdates } : item
      ));
    } else {
      setSkuItems(prev => prev.map(item =>
        item.id === id ? { ...item, [fieldOrUpdates]: value } : item
      ));
    }
  };

  // Remove SKU item
  const removeSkuItem = (id) => {
    setSkuItems(prev => prev.filter(item => item.id !== id));
  };

  // Filter SKUs for search dropdown (exclude already added)
  const filteredSkusForDropdown = useMemo(() => {
    const addedIds = new Set(skuItems.map((i) => String(i.sku_id)));
    const term = (skuSearchTerm || '').toLowerCase().trim();
    return availableSkus.filter((sku) => {
      if (addedIds.has(String(sku.id))) return false;
      if (!term) return true;
      return (
        (sku.code || '').toLowerCase().includes(term) ||
        (sku.name || '').toLowerCase().includes(term)
      );
    });
  }, [availableSkus, skuItems, skuSearchTerm]);

  const SKU_DROPDOWN_PAGE = 100;
  const displaySkusForDropdown = useMemo(() => {
    if (skuSearchTerm.trim()) return filteredSkusForDropdown;
    return filteredSkusForDropdown.slice(0, SKU_DROPDOWN_PAGE);
  }, [filteredSkusForDropdown, skuSearchTerm]);

  const skuDropdownTruncated =
    !skuSearchTerm.trim() && filteredSkusForDropdown.length > SKU_DROPDOWN_PAGE;

  // Handle form submission
  const handleSubmit = async () => {
    // Prices may be $0 (free jobs). Only reject missing or negative values.
    const missingPrices = Object.entries(servicePrices).filter(([, data]) => {
      const raw = data.price;
      if (raw === '' || raw === null || raw === undefined) return true;
      const n = parseFloat(raw);
      return Number.isNaN(n) || n < 0;
    });

    if (missingPrices.length > 0) {
      showWarning('Validation', 'Please enter prices for all services (0 is allowed)');
      return;
    }

    // Validate due date if payment status is 'due'
    if (paymentStatus === 'due' && !dueDate) {
      showWarning('Validation', 'Please select a due date for the payment');
      return;
    }

    // Require "Why give offer?" when offering as reward
    if (offerToGrantId && !(offerRewardNote || "").trim()) {
      showWarning('Validation', 'Please add a reason (Why give offer?) when rewarding an offer.');
      return;
    }

    // Validate quantity when offering as reward
    if (offerToGrantId) {
      const qty = parseInt(offerRewardQuantity, 10);
      if (isNaN(qty) || qty < 1) {
        showWarning('Validation', 'Quantity must be at least 1 when rewarding an offer.');
        return;
      }
    }

    const paymentsPayload = activePaymentLines.map((line) => ({
      method: line.method,
      amount: parseFloat(line.amount) || 0,
      taxExempt: !!line.taxExempt
    }));

    // Zero payment is allowed: job/invoice can be created with balance unpaid
    // (backend sets invoice to pending/partial based on amount paid).

    if (amountPaid > maxPayable + 0.009) {
      showWarning(
        'Validation',
        `Total payment (${formatMoney(amountPaid)}) exceeds amount due (${formatMoney(maxPayable)})`
      );
      return;
    }

    // Services priced below base rate: ask for confirmation (Tier 1 & 2 will be
    // notified) instead of blocking. No reason is required to proceed.
    if (priceWarnings.length > 0) {
      setShowBelowBaseConfirm(true);
      return;
    }

    await submitBilling();
  };

  const submitBilling = async () => {
    setShowBelowBaseConfirm(false);
    setIsSubmitting(true);

    const paymentsPayload = activePaymentLines.map((line) => ({
      method: line.method,
      amount: parseFloat(line.amount) || 0,
      taxExempt: !!line.taxExempt
    }));

    try {
      const billingData = {
        servicePrices: Object.entries(servicePrices).map(([id, data]) => ({
          serviceId: id,
          serviceName: data.name,
          price: parseFloat(data.price) || 0,
          basePrice: data.basePrice,
          discountType: data.discountType || 'percent',
          discountValue: parseFloat(data.discountValue) || 0,
          isUpsell: !!data.isUpsell
        })),
        totalServiceDiscount,
        overallDiscount: overallDiscountAmount > 0 ? {
          type: overallDiscountType || 'percent',
          value: parseFloat(overallDiscountValue) || 0,
          amount: overallDiscountAmount
        } : null,
        subtotalBeforeOverallDiscount,
        sku_items: skuItems.filter(item => item.sku_id && item.qty > 0).map(item => ({
          sku_id: item.sku_id,
          sku_code: item.sku_code,
          sku_name: item.sku_name,
          qty: parseFloat(item.qty) || 1,
          cost: parseFloat(item.cost) || 0,
          tax_rate: parseFloat(item.tax_rate) || 0,
          consumption: item.consumption === 'partial' ? 'partial' : 'absolute'
        })),
        expenses: expenses.filter(exp => exp.name && exp.amount).map(exp => ({
          name: exp.name,
          amount: parseFloat(exp.amount) || 0,
          isUpsell: !!exp.isUpsell,
          taxTypeId: exp.taxTypeId || ''
        })),
        taxes: [
          ...(taxableTaxMultiplier <= 0 ? [] : Object.entries(servicePrices).flatMap(([sid, data]) => {
            const taxTypeId = data.taxTypeId || '';
            if (!taxTypeId) return [];
            const tax = taxRates.find(t => t.id === taxTypeId);
            const rate = tax ? parseFloat(tax.rate) || 0 : 0;
            if (rate <= 0) return [];
            const price = parseFloat(data.price) || 0;
            const dtype = data.discountType || 'percent';
            const dval = parseFloat(data.discountValue) || 0;
            const discountAmt = dtype === 'percent' ? (price * dval / 100) : dval;
            const lineAfterDiscount = Math.max(0, price - discountAmt);
            const amount = lineAfterDiscount * rate / 100 * taxBaseMultiplier * taxableTaxMultiplier;
            if (amount <= 0) return [];
            return [{ name: `${data.name} (${rate}%)`, percentage: rate, amount, type: 'service', serviceId: sid }];
          })),
          ...expenses.filter((exp) => exp.taxTypeId && parseFloat(exp.amount) > 0).flatMap((exp) => {
            const tax = taxRates.find((t) => t.id === exp.taxTypeId);
            const rate = tax ? parseFloat(tax.rate) || 0 : 0;
            if (rate <= 0) return [];
            const amount = (parseFloat(exp.amount) || 0) * rate / 100 * taxBaseMultiplier * taxableTaxMultiplier;
            if (amount <= 0) return [];
            return [{
              name: `${exp.name} (${rate}%)`,
              percentage: rate,
              amount,
              type: 'expense',
              expenseId: exp.id
            }];
          }),
          ...skuItems.filter(i => (parseFloat(i.tax_rate) || 0) > 0).map(item => {
            const amount = ((parseFloat(item.qty) || 0) * (parseFloat(item.cost) || 0) * (parseFloat(item.tax_rate) || 0)) / 100 * taxBaseMultiplier * taxableTaxMultiplier;
            return {
              name: `${item.sku_name} (SKU)`,
              percentage: parseFloat(item.tax_rate) || 0,
              amount,
              type: 'sku',
              sku_id: item.sku_id
            };
          }).filter((t) => t.amount > 0)
        ],
        excludeTax,
        taxExemptionRatio,
        taxExcludedAmount,
        subtotal,
        taxAmount,
        total,
        paymentMethod,
        payments: paymentsPayload,
        amountPaid,
        balanceDue,
        priceWarnings,
        belowBasePriceReason: (belowBasePriceReason || "").trim() || null,
        paymentStatus: paymentStatus, // 'paid' or 'due'
        dueDate: paymentStatus === 'due' ? dueDate : null,
        status: paymentStatus === 'due'
          ? 'pending'
          : (balanceDue <= 0 ? 'paid' : (amountPaid > 0 ? 'partial' : 'pending')),
        appliedOffers: appliedOffers || [],
        offerToGrant: offerToGrantId ? {
          offer_id: offerToGrantId,
          quantity: Math.max(1, parseInt(offerRewardQuantity, 10) || 1),
          reward_note: offerRewardNote || null,
          offer_name: offersList.find(o => o.id === offerToGrantId)?.name || ''
        } : null,
        tip: tipNumeric
      };

      await onConfirm(billingData);
    } catch (error) {
      console.error('Error submitting billing:', error);
      showError('Error', 'Failed to process billing');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
    <div style={{
      position: "fixed",
      inset: 0,
      background: "rgba(0, 0, 0, 0.6)",
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      zIndex: 2000,
      padding: "12px",
      backdropFilter: "blur(2px)"
    }}>
      <div style={{
        background: theme.background,
        borderRadius: "10px",
        width: "100%",
        maxWidth: "min(1280px, calc(100vw - 24px))",
        maxHeight: "92vh",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        boxShadow: "0 20px 50px rgba(0, 0, 0, 0.15)"
      }}>
        <ModalHeader
          onClose={onClose}
          icon={<FiDollarSign size={18} />}
          title={mode === "create" ? "Job Billing" : "Complete Payment"}
        />

        {/* Content */}
        <div style={{
          flex: 1,
          overflow: "auto",
          padding: "16px"
        }}>
          <div style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr" : "minmax(0, 1fr) minmax(0, 2fr)",
            gap: "20px",
            alignItems: "start"
          }}>
            {/* LEFT COLUMN - Customer & Vehicle Info (1/3 width) */}
            <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 0 }}>
              {/* Customer Details */}
              <div style={{
                background: theme.surface,
                borderRadius: "8px",
                padding: "12px",
                marginBottom: "12px",
                border: `1px solid ${theme.border}`
              }}>
                <h4 style={{
                  margin: "0 0 8px 0",
                  fontSize: "12px",
                  fontWeight: "700",
                  color: theme.textPrimary,
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }}>
                  <FiUser size={12} /> Customer Details
                </h4>
                <div style={{ fontSize: "11px", lineHeight: "1.6" }}>
                  <div><strong>Name:</strong> {customer?.name || 'N/A'}</div>
                  <div><strong>Phone:</strong> {customer?.phone || customer?.mobile || 'N/A'}</div>
                  {customer?.email && <div><strong>Email:</strong> {customer.email}</div>}
                  {customer?.address && <div><strong>Address:</strong> {customer.address}</div>}
                </div>
              </div>

              {/* Vehicle Details */}
              <div style={{
                background: theme.surface,
                borderRadius: "8px",
                padding: "12px",
                marginBottom: "12px",
                border: `1px solid ${theme.border}`
              }}>
                <h4 style={{
                  margin: "0 0 8px 0",
                  fontSize: "12px",
                  fontWeight: "700",
                  color: theme.textPrimary,
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }}>
                  <FiTruck size={12} /> Vehicle Details
                </h4>
                <div style={{ fontSize: "11px", lineHeight: "1.6" }}>
                  <div><strong>Model:</strong> {vehicle?.model || 'N/A'}</div>
                  <div><strong>Plate:</strong> {vehicle?.plate || 'N/A'}</div>
                  {vehicle?.year && <div><strong>Year:</strong> {vehicle.year}</div>}
                  {vehicle?.color && <div><strong>Color:</strong> {vehicle.color}</div>}
                </div>
              </div>

              {mode === "create" && typeof onJobOptionalFieldsChange === "function" && (
                <div style={{ marginTop: "12px" }}>
                  <JobOptionalFieldsSection
                    mode="edit"
                    tier={tier}
                    values={jobOptionalFields || {}}
                    onChange={onJobOptionalFieldsChange}
                    theme={theme}
                  />
                </div>
              )}

              {mode === "create" && typeof onJobDeliveryFieldsChange === "function" && (
                <div style={{ marginTop: "12px" }}>
                  <JobRequestedDeliverySection
                    mode="edit"
                    values={jobDeliveryFields || {}}
                    onChange={onJobDeliveryFieldsChange}
                    theme={theme}
                  />
                </div>
              )}

              {/* Apply customer offers — table with Use / Cancel (create + callback + tier) */}
              {mode === 'create' &&
                typeof onAppliedOffersChange === "function" &&
                customer?.id &&
                ["tier1", "tier1a", "tier2", "tier3", "tier4"].includes(tier) && (
                  <div
                    style={{
                      background: theme.surface,
                      borderRadius: "8px",
                      padding: "12px",
                      marginTop: "12px",
                      border: `1px solid ${theme.border}`,
                    }}
                  >
                    <h4
                      style={{
                        margin: "0 0 6px 0",
                        fontSize: "12px",
                        fontWeight: "700",
                        color: theme.textPrimary,
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                      }}
                    >
                      <FiGift size={12} /> Apply customer offers
                    </h4>
                    <p
                      style={{
                        margin: "0 0 10px 0",
                        fontSize: "10px",
                        color: theme.textMuted,
                        lineHeight: 1.45,
                      }}
                    >
                      <strong>Use</strong> queues an offer for this job; <strong>Cancel</strong> removes it.
                      The customer wallet updates only after you confirm and the job is created.
                    </p>
                    <CustomerOffersApplyTable
                      offers={customerOffersForApply}
                      appliedPending={appliedOffers || []}
                      onAppliedPendingChange={onAppliedOffersChange}
                      loading={loadingCustomerOffersForApply}
                      actionsDisabled={false}
                      tableTheme={{
                        border: theme.border,
                        headerBg: "#F3F4F6",
                        textPrimary: theme.textPrimary,
                        textSecondary: theme.textSecondary,
                        primary: theme.primary,
                        surface: theme.background,
                      }}
                    />
                  </div>
                )}

              {/* Applied offers (read-only) when not using interactive table */}
              {mode === "create" &&
                typeof onAppliedOffersChange !== "function" &&
                (appliedOffers || []).length >= 0 && (
                  <div
                    style={{
                      background: theme.surface,
                      borderRadius: "8px",
                      padding: "12px",
                      marginTop: "12px",
                      border: `1px solid ${theme.border}`,
                    }}
                  >
                    <h4
                      style={{
                        margin: "0 0 8px 0",
                        fontSize: "12px",
                        fontWeight: "700",
                        color: theme.textPrimary,
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                      }}
                    >
                      <FiGift size={12} /> Offer applied (from previous)
                    </h4>
                    {(appliedOffers || []).length === 0 ? (
                      <div style={{ fontSize: "11px", color: theme.textMuted }}>No offers applied on this job.</div>
                    ) : (
                      <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "11px", color: theme.textPrimary }}>
                        {(appliedOffers || []).map((a, i) => (
                          <li key={a.id || i}>{a.name}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

              {/* Offer as reward (create flow) */}
              {mode === 'create' && customer?.id && ['tier1', 'tier1a', 'tier2', 'tier3', 'tier4'].includes(tier) && (
                <div style={{
                  background: theme.surface,
                  borderRadius: "8px",
                  padding: "12px",
                  marginTop: "12px",
                  border: `1px solid ${theme.border}`
                }}>
                  <h4 style={{
                    margin: "0 0 8px 0",
                    fontSize: "12px",
                    fontWeight: "700",
                    color: theme.textPrimary,
                    display: "flex",
                    alignItems: "center",
                    gap: "6px"
                  }}>
                    <FiGift size={12} /> Offer as reward
                  </h4>
                  <p style={{
                    margin: "0 0 8px 0",
                    fontSize: "10px",
                    color: theme.textMuted,
                    lineHeight: 1.4
                  }}>
                    Tip: Consider rewarding for high-value jobs or loyal customers (e.g. many washes, high spend).
                  </p>
                  {loadingOffers ? (
                    <CrmSkeleton name="payment-billing-offers-select" loading layout="payment-billing-offers-select">
                      <div style={{ minHeight: 40, width: "100%", marginBottom: 8 }} />
                    </CrmSkeleton>
                  ) : (
                    <select
                      value={offerToGrantId}
                      onChange={(e) => setOfferToGrantId(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "8px 10px",
                        border: `1px solid ${theme.border}`,
                        borderRadius: "6px",
                        fontSize: "12px",
                        marginBottom: "8px",
                        background: theme.background,
                        color: theme.textPrimary
                      }}
                    >
                      <option value="">None</option>
                      {offersList.map((o) => (
                        <option key={o.id} value={o.id}>{o.name}</option>
                      ))}
                    </select>
                  )}
                  {offerToGrantId && (
                    <>
                      <label style={{
                        display: "block",
                        fontSize: "11px",
                        fontWeight: "600",
                        color: theme.textSecondary,
                        marginBottom: "4px"
                      }}>
                        Quantity *
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={offerRewardQuantity}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          setOfferRewardQuantity(isNaN(val) || val < 1 ? 1 : val);
                        }}
                        style={{
                          width: "100%",
                          padding: "8px 10px",
                          border: `1px solid ${theme.border}`,
                          borderRadius: "6px",
                          fontSize: "12px",
                          marginBottom: "8px",
                          background: theme.background,
                          color: theme.textPrimary,
                          boxSizing: "border-box"
                        }}
                      />
                      <label style={{
                        display: "block",
                        fontSize: "11px",
                        fontWeight: "600",
                        color: theme.textSecondary,
                        marginBottom: "4px"
                      }}>
                        Why give offer? *
                      </label>
                      <textarea
                        value={offerRewardNote}
                        onChange={(e) => setOfferRewardNote(e.target.value)}
                        placeholder="e.g. High-value job, loyal customer, many washes…"
                        rows={2}
                        style={{
                          width: "100%",
                          padding: "8px",
                          border: `1px solid ${theme.border}`,
                          borderRadius: "6px",
                          fontSize: "12px",
                          boxSizing: "border-box",
                          fontFamily: "inherit",
                          resize: "vertical",
                          background: theme.background
                        }}
                      />
                    </>
                  )}
                </div>
              )}
            </div>

            {/* RIGHT COLUMN - Services, Expenses, Taxes (2/3 width) */}
            <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 0 }}>
              {/* Services */}
              <div style={{
                background: theme.surface,
                borderRadius: "8px",
                padding: "12px",
                marginBottom: "12px",
                border: `1px solid ${theme.border}`
              }}>
                <h4 style={{
                  margin: "0 0 10px 0",
                  fontSize: "12px",
                  fontWeight: "700",
                  color: theme.textPrimary
                }}>
                  Services
                </h4>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {Object.entries(servicePrices).map(([serviceId, data]) => (
                    <div key={serviceId} style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "8px",
                      padding: "10px",
                      background: theme.background,
                      borderRadius: "6px",
                      border: `1px solid ${theme.border}`
                    }}>
                      {/* Row 1: service name + price + remove */}
                      <div style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        flexWrap: "wrap"
                      }}>
                        <div style={{
                          flex: "1 1 160px",
                          minWidth: 0,
                          fontSize: "11px",
                          fontWeight: "600",
                          color: theme.textPrimary,
                          lineHeight: 1.35
                        }}>
                          {data.name}
                          {data.basePrice > 0 && (
                            <span style={{ color: theme.textMuted, fontSize: "10px", fontWeight: "500", marginLeft: "4px" }}>
                              (Base: {formatMoney(data.basePrice)})
                            </span>
                          )}
                        </div>
                        <div style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                          flexShrink: 0
                        }}>
                          <div style={{ position: "relative", width: "96px" }}>
                            <span style={{
                              position: "absolute",
                              left: "8px",
                              top: "50%",
                              transform: "translateY(-50%)",
                              color: theme.textSecondary,
                              fontSize: "11px"
                            }}>
                              {getCurrSym()}
                            </span>
                            <input
                              type="number"
                              {...billingNumericDecimal}
                              value={data.price}
                              onChange={(e) => handleServicePriceChange(serviceId, e.target.value)}
                              placeholder="0"
                              min="0"
                              step="0.01"
                              aria-label={`Price for ${data.name}`}
                              style={{
                                width: "100%",
                                height: "30px",
                                padding: "4px 8px 4px 22px",
                                border: priceWarnings.find(w => w.serviceId === serviceId) ? `1px solid ${theme.warning}` : `1px solid ${theme.border}`,
                                borderRadius: "4px",
                                fontSize: "12px",
                                fontWeight: "500",
                                background: theme.background,
                                outline: "none",
                                boxSizing: "border-box"
                              }}
                              onFocus={(e) => { e.target.style.borderColor = theme.primary; }}
                              onBlur={(e) => {
                                e.target.style.borderColor = priceWarnings.find(w => w.serviceId === serviceId) ? theme.warning : theme.border;
                              }}
                            />
                          </div>
                          {canManageServices && Object.keys(servicePrices).length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeBillingService(serviceId)}
                              aria-label="Remove service"
                              style={{
                                padding: "4px",
                                background: "transparent",
                                border: "none",
                                color: theme.danger,
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                flexShrink: 0
                              }}
                            >
                              <FiX size={14} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Row 2: discount, tax, upsell — compact grid */}
                      <div style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))",
                        gap: "8px 12px",
                        alignItems: "center"
                      }}>
                        <div style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                          flexWrap: "wrap",
                          fontSize: "10px",
                          color: theme.textSecondary,
                          minWidth: 0
                        }}>
                          <span style={{ fontWeight: "600", flexShrink: 0 }}>Discount</span>
                          <button
                            type="button"
                            onClick={() => handleServiceDiscountChange(serviceId, 'discountType', 'percent')}
                            style={{
                              padding: "3px 7px",
                              border: (data.discountType || 'percent') === 'percent' ? `1px solid ${theme.primary}` : `1px solid ${theme.border}`,
                              borderRadius: "4px",
                              background: (data.discountType || 'percent') === 'percent' ? theme.primarySoft : theme.background,
                              color: (data.discountType || 'percent') === 'percent' ? theme.primary : theme.textSecondary,
                              fontSize: "10px",
                              cursor: "pointer"
                            }}
                          >
                            %
                          </button>
                          <button
                            type="button"
                            onClick={() => handleServiceDiscountChange(serviceId, 'discountType', 'flat')}
                            style={{
                              padding: "3px 7px",
                              border: (data.discountType || 'percent') === 'flat' ? `1px solid ${theme.primary}` : `1px solid ${theme.border}`,
                              borderRadius: "4px",
                              background: (data.discountType || 'percent') === 'flat' ? theme.primarySoft : theme.background,
                              color: (data.discountType || 'percent') === 'flat' ? theme.primary : theme.textSecondary,
                              fontSize: "10px",
                              cursor: "pointer"
                            }}
                          >
                            Flat
                          </button>
                          <input
                            type="number"
                            {...billingNumericDecimal}
                            value={numberInputDisplay(data.discountValue)}
                            onChange={(e) => handleServiceDiscountChange(serviceId, 'discountValue', e.target.value)}
                            placeholder="0"
                            min="0"
                            step="0.01"
                            aria-label={`Discount for ${data.name}`}
                            style={{
                              width: "56px",
                              height: "26px",
                              padding: "2px 6px",
                              border: `1px solid ${theme.border}`,
                              borderRadius: "4px",
                              fontSize: "11px",
                              background: theme.background,
                              boxSizing: "border-box"
                            }}
                          />
                          <span style={{ flexShrink: 0 }}>
                            {(data.discountType || 'percent') === 'percent' ? '%' : getCurrSym()}
                          </span>
                        </div>

                        <div style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                          fontSize: "10px",
                          color: theme.textSecondary,
                          minWidth: 0
                        }}>
                          <span style={{ fontWeight: "600", flexShrink: 0 }}>Tax</span>
                          <select
                            value={data.taxTypeId || ""}
                            onChange={(e) => handleServiceTaxChange(serviceId, e.target.value)}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              height: "26px",
                              padding: "2px 6px",
                              border: `1px solid ${theme.border}`,
                              borderRadius: "4px",
                              fontSize: "10px",
                              background: theme.background,
                              color: theme.textPrimary
                            }}
                            title="Tax for this service"
                          >
                            <option value="">— No tax —</option>
                            {taxRates.map(t => (
                              <option key={t.id} value={t.id}>{t.name} ({t.rate}%)</option>
                            ))}
                          </select>
                        </div>

                        <label
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                            cursor: "pointer",
                            fontSize: "10px",
                            fontWeight: 600,
                            color: theme.textSecondary,
                            userSelect: "none",
                            margin: 0,
                            justifySelf: "start"
                          }}
                          title="Toggle if you suggested this add-on service to the customer"
                        >
                          <input
                            type="checkbox"
                            checked={!!data.isUpsell}
                            onChange={(e) => handleServiceUpsellChange(serviceId, e.target.checked)}
                            style={{ accentColor: theme.primary, cursor: "pointer" }}
                          />
                          <span>Upsell</span>
                        </label>
                      </div>
                    </div>
                  ))}
                  {canManageServices && (() => {
                    const matches = filterCatalogForRow(serviceSearchRow.searchTerm);
                    const displayMatches = serviceSearchRow.searchTerm.trim()
                      ? matches
                      : matches.slice(0, 50);
                    return (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "6px",
                          padding: "8px",
                          background: theme.background,
                          borderRadius: "6px",
                          border: `1px dashed ${theme.primary}`
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
                            <FiSearch
                              size={12}
                              color={theme.textSecondary}
                              style={{
                                position: "absolute",
                                left: "8px",
                                top: "50%",
                                transform: "translateY(-50%)",
                                pointerEvents: "none"
                              }}
                            />
                            <input
                              type="text"
                              role="combobox"
                              aria-expanded={serviceSearchRow.showDropdown}
                              value={serviceSearchRow.searchTerm}
                              onChange={(e) =>
                                setServiceSearchRow({
                                  searchTerm: e.target.value,
                                  showDropdown: true,
                                  selectedService: null
                                })
                              }
                              onFocus={() =>
                                setServiceSearchRow((prev) => ({ ...prev, showDropdown: true }))
                              }
                              onBlur={() =>
                                setTimeout(
                                  () => setServiceSearchRow((prev) => ({ ...prev, showDropdown: false })),
                                  180
                                )
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddServiceFromRow();
                                }
                              }}
                              placeholder={
                                loadingCatalogServices
                                  ? "Loading services..."
                                  : "Search service name or type..."
                              }
                              disabled={loadingCatalogServices}
                              style={{
                                width: "100%",
                                height: "32px",
                                padding: "6px 8px 6px 28px",
                                border: `1px solid ${theme.border}`,
                                borderRadius: "4px",
                                fontSize: "11px",
                                background: theme.background,
                                outline: "none",
                                boxSizing: "border-box"
                              }}
                            />
                            {serviceSearchRow.showDropdown && (
                              <div
                                style={{
                                  position: "absolute",
                                  top: "100%",
                                  left: 0,
                                  right: 0,
                                  marginTop: "4px",
                                  maxHeight: "180px",
                                  overflowY: "auto",
                                  background: theme.background,
                                  border: `1px solid ${theme.border}`,
                                  borderRadius: "6px",
                                  boxShadow: "0 4px 12px rgba(0,0,0,0.1)",
                                  zIndex: 100
                                }}
                              >
                                {displayMatches.length === 0 ? (
                                  <div
                                    style={{
                                      padding: "10px",
                                      fontSize: "10px",
                                      color: theme.textMuted,
                                      textAlign: "center"
                                    }}
                                  >
                                    {serviceSearchRow.searchTerm.trim()
                                      ? "No matching services"
                                      : "Type to search services"}
                                  </div>
                                ) : (
                                  displayMatches.map((svc) => {
                                    const isSelected =
                                      serviceSearchRow.selectedService &&
                                      String(serviceSearchRow.selectedService.id) === String(svc.id);
                                    return (
                                      <button
                                        key={svc.id}
                                        type="button"
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() =>
                                          setServiceSearchRow({
                                            searchTerm: svc.name,
                                            showDropdown: false,
                                            selectedService: svc
                                          })
                                        }
                                        style={{
                                          display: "flex",
                                          flexDirection: "column",
                                          alignItems: "flex-start",
                                          width: "100%",
                                          padding: "8px 10px",
                                          border: "none",
                                          borderBottom: `1px solid ${theme.border}`,
                                          background: isSelected ? theme.primarySoft : theme.background,
                                          cursor: "pointer",
                                          textAlign: "left"
                                        }}
                                      >
                                        <span
                                          style={{
                                            fontSize: "11px",
                                            fontWeight: 600,
                                            color: theme.textPrimary
                                          }}
                                        >
                                          {svc.name}
                                        </span>
                                        {(svc.category || svc.service_type) && (
                                          <span
                                            style={{
                                              fontSize: "10px",
                                              color: theme.textMuted,
                                              marginTop: "2px"
                                            }}
                                          >
                                            {svc.category || svc.service_type}
                                          </span>
                                        )}
                                      </button>
                                    );
                                  })
                                )}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={handleAddServiceFromRow}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "4px",
                              padding: "6px 10px",
                              background: theme.primary,
                              color: "#FFFFFF",
                              border: "none",
                              borderRadius: "4px",
                              fontSize: "10px",
                              fontWeight: "600",
                              cursor: "pointer",
                              whiteSpace: "nowrap",
                              flexShrink: 0
                            }}
                          >
                            <FiPlus size={10} /> Add
                          </button>
                          <button
                            type="button"
                            onClick={clearServiceSearchRow}
                            aria-label="Clear service search"
                            style={{
                              padding: "4px",
                              background: "transparent",
                              border: "none",
                              color: theme.danger,
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              flexShrink: 0
                            }}
                          >
                            <FiX size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                  {canManageServices && typeof onOpenStaffAllocation === 'function' && Object.keys(servicePrices).length > 0 && (
                    <button
                      type="button"
                      onClick={onOpenStaffAllocation}
                      style={{
                        width: "100%",
                        minHeight: "36px",
                        padding: "8px 12px",
                        background: theme.primary,
                        color: "#FFFFFF",
                        border: "none",
                        borderRadius: "6px",
                        fontSize: "11px",
                        fontWeight: "600",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "6px",
                        marginTop: "4px"
                      }}
                    >
                      <FiUsers size={13} />
                      Staff Allocation ({Object.keys(servicePrices).length} service
                      {Object.keys(servicePrices).length > 1 ? "s" : ""})
                    </button>
                  )}
                </div>
              </div>

              {/* Items Used (SKUs) */}
              {(mode === 'create' || skuItems.length > 0) && (
                <div
                  className="items-used-sku-section"
                  style={{
                    background: theme.surface,
                    borderRadius: "8px",
                    padding: "12px",
                    marginBottom: "12px",
                    border: `1px solid ${theme.border}`
                  }}
                >
                  <div style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "10px"
                  }}>
                    <h4 style={{
                      margin: 0,
                      fontSize: "12px",
                      fontWeight: "700",
                      color: theme.textPrimary,
                      display: "flex",
                      alignItems: "center",
                      gap: "6px"
                    }}>
                      <FiPackage size={12} /> Items Used
                    </h4>
                  </div>
                  <p style={{
                    margin: "0 0 10px 0",
                    fontSize: "10px",
                    color: theme.textMuted,
                    lineHeight: 1.4
                  }}>
                    Search company SKUs (includes any linked to selected services). Add items used in this job.
                    {locationId ? (
                      <span style={{ display: "block", marginTop: "4px" }}>
                        Availability uses stock at this job&apos;s location; absolute-consumption SKUs with no available qty cannot be selected.
                      </span>
                    ) : null}
                  </p>
                  {/* Combobox: search + dropdown list */}
                  <div style={{ position: "relative", marginBottom: "10px" }}>
                    <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                      <input
                        type="text"
                        role="combobox"
                        aria-expanded={showSkuDropdown}
                        aria-autocomplete="list"
                        value={skuSearchTerm}
                        onChange={(e) => {
                          setSkuSearchTerm(e.target.value);
                          setShowSkuDropdown(true);
                        }}
                        onFocus={() => setShowSkuDropdown(true)}
                        onBlur={() => setTimeout(() => setShowSkuDropdown(false), 180)}
                        placeholder={loadingSkus ? "Loading SKUs..." : "Search SKU code or name..."}
                        disabled={loadingSkus}
                        style={{
                          width: "100%",
                          height: "36px",
                          padding: "6px 36px 6px 10px",
                          border: `1px solid ${theme.border}`,
                          borderRadius: "6px",
                          fontSize: "12px",
                          background: theme.background,
                          outline: "none",
                          boxSizing: "border-box"
                        }}
                      />
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-label="Show SKU list"
                        disabled={loadingSkus}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setShowSkuDropdown((v) => !v)}
                        style={{
                          position: "absolute",
                          right: 4,
                          top: "50%",
                          transform: "translateY(-50%)",
                          border: "none",
                          background: "transparent",
                          cursor: loadingSkus ? "not-allowed" : "pointer",
                          padding: 6,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: theme.textSecondary
                        }}
                      >
                        <FiChevronDown size={18} style={{ opacity: loadingSkus ? 0.4 : 1 }} />
                      </button>
                    </div>
                    {showSkuDropdown && !loadingSkus && (
                      <div
                        role="listbox"
                        style={{
                          position: "absolute",
                          top: "100%",
                          left: 0,
                          right: 0,
                          marginTop: "4px",
                          maxHeight: "220px",
                          overflowY: "auto",
                          background: theme.background,
                          border: `1px solid ${theme.border}`,
                          borderRadius: "6px",
                          boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
                          zIndex: 100
                        }}
                      >
                        {availableSkus.length === 0 && (
                          <div
                            style={{
                              padding: "12px",
                              fontSize: "11px",
                              color: theme.textMuted,
                              textAlign: "center"
                            }}
                          >
                            No SKUs found. Add SKUs under Inventory, then try again.
                          </div>
                        )}
                        {availableSkus.length > 0 && displaySkusForDropdown.length === 0 && (
                          <div
                            style={{
                              padding: "12px",
                              fontSize: "11px",
                              color: theme.textMuted,
                              textAlign: "center"
                            }}
                          >
                            No matching SKUs. Try a different search.
                          </div>
                        )}
                        {locationId && locationStockLoading && availableSkus.length > 0 && (
                          <div
                            style={{
                              padding: "8px 12px",
                              borderBottom: `1px solid ${theme.border}`,
                              background: theme.surface
                            }}
                          >
                            <CrmSkeleton name="payment-billing-sku-stock" loading layout="payment-billing-sku-stock">
                              <div style={{ minHeight: 28, width: "100%" }} />
                            </CrmSkeleton>
                          </div>
                        )}
                        {displaySkusForDropdown.map((sku) => {
                          const stockInfo = getSkuStockAtLocation(sku);
                          const disabled = stockInfo.disableSelect;
                          return (
                          <div
                            key={sku.id}
                            role="option"
                            aria-disabled={disabled}
                            onMouseDown={(e) => {
                              if (disabled) {
                                e.preventDefault();
                                e.stopPropagation();
                                return;
                              }
                              e.preventDefault();
                              e.stopPropagation();
                              addSkuItem(sku);
                            }}
                            style={{
                              padding: "10px 12px",
                              cursor: disabled ? "not-allowed" : "pointer",
                              fontSize: "12px",
                              borderBottom: `1px solid ${theme.border}`,
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: "8px",
                              opacity: disabled ? 0.72 : 1
                            }}
                            onMouseEnter={(e) => {
                              if (!disabled) e.currentTarget.style.background = theme.primarySoft;
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = "transparent";
                            }}
                          >
                            <span style={{ flex: 1, minWidth: 0 }}>
                              <strong>{sku.code}</strong> – {sku.name}
                              {sku.tax_rate != null && parseFloat(sku.tax_rate) > 0 && (
                                <span style={{ marginLeft: "6px", fontSize: "10px", color: theme.textMuted }}>(Tax: {parseFloat(sku.tax_rate).toFixed(0)}%)</span>
                              )}
                              {locationId && !locationStockLoading && stockInfo.available != null && stockInfo.available > 0 && (
                                <span style={{ marginLeft: "6px", fontSize: "10px", color: theme.textMuted }}>
                                  (Avail: {Number.isInteger(stockInfo.available) ? stockInfo.available : stockInfo.available.toFixed(2)})
                                </span>
                              )}
                              {locationId && !locationStockLoading && stockInfo.outOfStock && (
                                <span style={{
                                  marginLeft: "8px",
                                  fontSize: "10px",
                                  fontWeight: 700,
                                  color: theme.danger,
                                  whiteSpace: "nowrap"
                                }}>
                                  Out of stock
                                </span>
                              )}
                            </span>
                            {sku.cost != null && (
                              <span style={{ color: theme.textSecondary, flexShrink: 0 }}>{formatMoney(parseFloat(sku.cost))}</span>
                            )}
                          </div>
                          );
                        })}
                        {skuDropdownTruncated && (
                          <div
                            style={{
                              padding: "8px 12px",
                              fontSize: "10px",
                              color: theme.textMuted,
                              borderTop: `1px solid ${theme.border}`,
                              background: theme.surface
                            }}
                          >
                            Showing first {SKU_DROPDOWN_PAGE} SKUs. Type to filter the full list.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  {/* Added SKU items — table with collapsed borders (no header gaps) */}
                  <div
                    className={TIER1_TABLE_SCROLL}
                    style={{
                      overflowX: "auto",
                      border: `1px solid ${theme.border}`,
                      borderRadius: "6px",
                      background: theme.background,
                      minWidth: 0,
                      WebkitOverflowScrolling: "touch"
                    }}
                  >
                    <table
                      style={{
                        width: "100%",
                        minWidth: "520px",
                        borderCollapse: "collapse",
                        tableLayout: "fixed",
                        fontSize: "11px"
                      }}
                    >
                      <colgroup>
                        <col style={{ width: "34%" }} />
                        <col style={{ width: "10%" }} />
                        <col style={{ width: "18%" }} />
                        <col style={{ width: "18%" }} />
                        <col style={{ width: "14%" }} />
                        <col style={{ width: "40px" }} />
                      </colgroup>
                      <thead>
                        <tr style={{ background: theme.surface }}>
                          {[
                            { label: "Item", align: "left" },
                            { label: "Qty", align: "center" },
                            { label: "Price", align: "center" },
                            { label: "Tax", align: "center" },
                            { label: "Type", align: "center" },
                            { label: "", align: "center", aria: "Remove row" }
                          ].map((col) => (
                            <th
                              key={col.label || "actions"}
                              scope="col"
                              aria-label={col.aria}
                              style={{
                                padding: "8px 10px",
                                fontWeight: 700,
                                fontSize: "10px",
                                color: theme.textSecondary,
                                textTransform: "uppercase",
                                letterSpacing: "0.02em",
                                textAlign: col.align,
                                borderBottom: `1px solid ${theme.border}`,
                                verticalAlign: "middle"
                              }}
                            >
                              {col.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {skuItems.length === 0 ? (
                          <tr>
                            <td
                              colSpan={6}
                              style={{
                                padding: "14px 10px",
                                textAlign: "center",
                                fontSize: "11px",
                                color: theme.textMuted
                              }}
                            >
                              No items added
                            </td>
                          </tr>
                        ) : (
                          skuItems.map((item) => (
                            <tr key={item.id}>
                              <td
                                style={{
                                  padding: "8px 10px",
                                  fontWeight: 500,
                                  color: theme.textPrimary,
                                  wordBreak: "break-word",
                                  verticalAlign: "middle",
                                  borderBottom: `1px solid ${theme.border}`
                                }}
                              >
                                <span style={{ lineHeight: 1.35 }}>
                                  <strong>{item.sku_code}</strong>
                                  <span style={{ color: theme.textSecondary }}> – {item.sku_name}</span>
                                  {(parseFloat(item.tax_rate) || 0) > 0 && (
                                    <span style={{ marginLeft: "4px", fontSize: "10px", color: theme.textMuted, fontWeight: 400 }}>
                                      ({parseFloat(item.tax_rate).toFixed(0)}% tax)
                                    </span>
                                  )}
                                </span>
                              </td>
                              <td
                                style={{
                                  padding: "6px 8px",
                                  borderBottom: `1px solid ${theme.border}`,
                                  verticalAlign: "middle"
                                }}
                              >
                                <input
                                  type="number"
                                  {...billingNumericDecimal}
                                  min={0.01}
                                  step={0.01}
                                  value={item.qty}
                                  placeholder="Qty"
                                  onChange={(e) => updateSkuItem(item.id, 'qty', e.target.value)}
                                  style={{
                                    width: "100%",
                                    maxWidth: "72px",
                                    margin: "0 auto",
                                    display: "block",
                                    height: "28px",
                                    padding: "4px 6px",
                                    border: `1px solid ${theme.border}`,
                                    borderRadius: "4px",
                                    fontSize: "11px",
                                    background: theme.background,
                                    textAlign: "center",
                                    boxSizing: "border-box"
                                  }}
                                />
                              </td>
                              <td
                                style={{
                                  padding: "6px 8px",
                                  borderBottom: `1px solid ${theme.border}`,
                                  verticalAlign: "middle"
                                }}
                              >
                                <div style={{ position: "relative", width: "100%" }}>
                                  <span style={{
                                    position: "absolute",
                                    left: "6px",
                                    top: "50%",
                                    transform: "translateY(-50%)",
                                    fontSize: "10px",
                                    color: theme.textSecondary,
                                    pointerEvents: "none"
                                  }}>
                                    {getCurrSym()}
                                  </span>
                                  <input
                                    type="number"
                                    {...billingNumericDecimal}
                                    min={0}
                                    step={0.01}
                                    value={item.cost}
                                    onChange={(e) => updateSkuItem(item.id, 'cost', e.target.value)}
                                    style={{
                                      width: "100%",
                                      height: "28px",
                                      padding: "4px 6px 4px 18px",
                                      border: `1px solid ${theme.border}`,
                                      borderRadius: "4px",
                                      fontSize: "11px",
                                      background: theme.background,
                                      boxSizing: "border-box"
                                    }}
                                  />
                                </div>
                              </td>
                              <td
                                style={{
                                  padding: "6px 8px",
                                  borderBottom: `1px solid ${theme.border}`,
                                  verticalAlign: "middle"
                                }}
                              >
                                <select
                                  value={item.tax_type_id || ""}
                                  onChange={(e) => {
                                    setOverallTaxTypeId('');
                                    const tax = taxRates.find(t => t.id === e.target.value);
                                    updateSkuItem(item.id, { tax_type_id: e.target.value, tax_rate: tax ? tax.rate : 0 });
                                  }}
                                  style={{
                                    width: "100%",
                                    height: "28px",
                                    padding: "4px 4px",
                                    border: `1px solid ${theme.border}`,
                                    borderRadius: "4px",
                                    fontSize: "10px",
                                    background: theme.background,
                                    color: theme.textPrimary,
                                    boxSizing: "border-box"
                                  }}
                                  title="Tax type"
                                >
                                  <option value="">No tax</option>
                                  {taxRates.map(t => (
                                    <option key={t.id} value={t.id}>{t.rate}%</option>
                                  ))}
                                </select>
                              </td>
                              <td
                                style={{
                                  padding: "6px 8px",
                                  borderBottom: `1px solid ${theme.border}`,
                                  verticalAlign: "middle"
                                }}
                              >
                                <select
                                  value={item.consumption || 'absolute'}
                                  onChange={(e) => updateSkuItem(item.id, 'consumption', e.target.value)}
                                  style={{
                                    width: "100%",
                                    height: "28px",
                                    padding: "4px 4px",
                                    border: `1px solid ${theme.border}`,
                                    borderRadius: "4px",
                                    fontSize: "10px",
                                    background: theme.background,
                                    color: theme.textPrimary,
                                    boxSizing: "border-box"
                                  }}
                                  title="Absolute = deduct stock; Partial = no deduction"
                                >
                                  <option value="absolute">Absolute</option>
                                  <option value="partial">Partial</option>
                                </select>
                              </td>
                              <td
                                style={{
                                  padding: "6px 4px",
                                  borderBottom: `1px solid ${theme.border}`,
                                  textAlign: "center",
                                  verticalAlign: "middle"
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => removeSkuItem(item.id)}
                                  style={{
                                    padding: "4px",
                                    background: "transparent",
                                    border: "none",
                                    color: theme.danger,
                                    cursor: "pointer",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center"
                                  }}
                                  aria-label="Remove item"
                                >
                                  <FiX size={14} />
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  {skuItems.length > 0 && (
                    <div style={{
                      marginTop: "8px",
                      fontSize: "10px",
                      color: theme.textMuted
                    }}>
                      Absolute = deduct from inventory. Partial = no deduction.
                    </div>
                  )}
                </div>
              )}

              {/* Price Warnings */}
              {priceWarnings.length > 0 && (
                <div style={{
                  background: "#FEF3C7",
                  borderRadius: "8px",
                  padding: "10px",
                  marginBottom: "12px",
                  border: `1px solid ${theme.warning}`
                }}>
                  <div style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "16px",
                    fontSize: "11px",
                    color: "#92400E"
                  }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                        <FiAlertTriangle size={14} style={{ flexShrink: 0, marginTop: "1px" }} />
                        <div>
                          <strong>Price below base rate:</strong>
                          <ul style={{ margin: "4px 0 0", paddingLeft: "16px" }}>
                            {priceWarnings.map(w => (
                              <li key={w.serviceId}>
                                {w.serviceName}: {formatMoney(w.enteredPrice)} (Base: {formatMoney(w.basePrice)})
                              </li>
                            ))}
                          </ul>
                          <div style={{ marginTop: "4px", fontSize: "10px" }}>
                            Tier 1 & 2 will be notified of this discount.
                          </div>
                        </div>
                      </div>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <label
                        htmlFor="below-base-price-reason"
                        style={{
                          display: "block",
                          fontSize: "11px",
                          fontWeight: "600",
                          color: "#92400E"
                        }}
                      >
                        Reason for offering lower than base price (optional)
                      </label>
                      <textarea
                        id="below-base-price-reason"
                        value={belowBasePriceReason}
                        onChange={(e) => setBelowBasePriceReason(e.target.value)}
                        placeholder="e.g. Loyal customer package, competitor match, goodwill repair…"
                        rows={3}
                        style={{
                          width: "100%",
                          marginTop: "6px",
                          padding: "8px",
                          border: `1px solid ${theme.warning}`,
                          borderRadius: "6px",
                          fontSize: "12px",
                          boxSizing: "border-box",
                          fontFamily: "inherit",
                          resize: "vertical",
                          background: "#FFFBEB",
                          color: theme.textPrimary
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Additional Expenses */}
              <div style={{
                background: theme.surface,
                borderRadius: "8px",
                padding: "12px",
                marginBottom: "12px",
                border: `1px solid ${theme.border}`
              }}>
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "10px"
                }}>
                  <h4 style={{
                    margin: 0,
                    fontSize: "12px",
                    fontWeight: "700",
                    color: theme.textPrimary
                  }}>
                    Additional Expenses
                  </h4>
                  <button
                    type="button"
                    onClick={addExpense}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "4px",
                      padding: "4px 8px",
                      background: theme.primary,
                      color: "white",
                      border: "none",
                      borderRadius: "4px",
                      fontSize: "10px",
                      fontWeight: "600",
                      cursor: "pointer"
                    }}
                  >
                    <FiPlus size={10} /> Add
                  </button>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {expenses.length === 0 && (
                    <div style={{
                      fontSize: "11px",
                      color: theme.textMuted,
                      textAlign: "center",
                      padding: "8px"
                    }}>
                      No additional expenses
                    </div>
                  )}
                  {expenses.map(expense => (
                    <div
                      key={expense.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        flexWrap: "wrap",
                        rowGap: "6px",
                        minWidth: 0
                      }}
                    >
                      <input
                        type="text"
                        value={expense.name}
                        onChange={(e) => updateExpense(expense.id, 'name', e.target.value)}
                        placeholder="Expense name"
                        style={{
                          flex: "1 1 auto",
                          minWidth: 0,
                          height: "28px",
                          padding: "4px 8px",
                          border: `1px solid ${theme.border}`,
                          borderRadius: "4px",
                          fontSize: "11px",
                          background: theme.background,
                          outline: "none"
                        }}
                      />
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "row",
                          alignItems: "center",
                          gap: "12px",
                          flexShrink: 0
                        }}
                      >
                        <div style={{ position: "relative", width: "88px" }}>
                          <span style={{
                            position: "absolute",
                            left: "6px",
                            top: "50%",
                            transform: "translateY(-50%)",
                            color: theme.textSecondary,
                            fontSize: "10px",
                            pointerEvents: "none"
                          }}>{getCurrSym()}</span>
                          <input
                            type="number"
                            {...billingNumericDecimal}
                            value={expense.amount}
                            onChange={(e) => updateExpense(expense.id, 'amount', e.target.value)}
                            placeholder="0"
                            min="0"
                            step="0.01"
                            style={{
                              width: "100%",
                              height: "28px",
                              padding: "4px 6px 4px 18px",
                              border: `1px solid ${theme.border}`,
                              borderRadius: "4px",
                              fontSize: "11px",
                              background: theme.background,
                              outline: "none",
                              boxSizing: "border-box"
                            }}
                          />
                        </div>
                        <label
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "4px",
                            cursor: "pointer",
                            fontSize: "10px",
                            fontWeight: 600,
                            color: theme.textSecondary,
                            userSelect: "none",
                            margin: 0,
                            whiteSpace: "nowrap"
                          }}
                          title="Toggle if you suggested this extra charge to the customer"
                        >
                          <input
                            type="checkbox"
                            checked={!!expense.isUpsell}
                            onChange={(e) => updateExpense(expense.id, 'isUpsell', e.target.checked)}
                            style={{ accentColor: theme.primary, cursor: "pointer" }}
                          />
                          <span>Upsell</span>
                        </label>
                        <div style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "4px",
                          fontSize: "10px",
                          color: theme.textSecondary,
                          minWidth: "120px"
                        }}>
                          <span style={{ fontWeight: "600", flexShrink: 0 }}>Tax</span>
                          <select
                            value={expense.taxTypeId || ""}
                            onChange={(e) => handleExpenseTaxChange(expense.id, e.target.value)}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              height: "28px",
                              padding: "2px 6px",
                              border: `1px solid ${theme.border}`,
                              borderRadius: "4px",
                              fontSize: "10px",
                              background: theme.background,
                              color: theme.textPrimary
                            }}
                            title="Tax for this expense"
                          >
                            <option value="">— No tax —</option>
                            {taxRates.map((t) => (
                              <option key={t.id} value={t.id}>{t.name} ({t.rate}%)</option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeExpense(expense.id)}
                        style={{
                          padding: "4px",
                          background: "transparent",
                          border: "none",
                          color: theme.danger,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          flexShrink: 0
                        }}
                        aria-label="Remove expense"
                      >
                        <FiX size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Discounts & Tax */}
              <div style={{
                background: theme.surface,
                borderRadius: "8px",
                padding: "12px",
                marginBottom: "12px",
                border: `1px solid ${theme.border}`
              }}>
                <h4 style={{
                  margin: "0 0 12px 0",
                  fontSize: "12px",
                  fontWeight: "700",
                  color: theme.textPrimary,
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }}>
                  <FiPercent size={12} /> Discounts &amp; Tax
                </h4>

                <div style={{
                  display: "grid",
                  gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
                  gap: "10px",
                  marginBottom: "10px"
                }}>
                  {/* Overall discount */}
                  <div style={{
                    padding: "10px",
                    borderRadius: "8px",
                    background: theme.background,
                    border: `1px solid ${overallDiscountAmount > 0 ? theme.primary : theme.border}`
                  }}>
                    <label style={{
                      display: "block",
                      fontSize: "11px",
                      fontWeight: "600",
                      color: theme.textSecondary,
                      marginBottom: "8px"
                    }}>
                      Overall discount (pre-tax)
                    </label>
                    <div style={{ display: "flex", gap: "6px", marginBottom: "8px" }}>
                      <button
                        type="button"
                        onClick={() => setOverallDiscountType('percent')}
                        style={{
                          flex: 1,
                          height: "28px",
                          border: overallDiscountType === 'percent' ? `1px solid ${theme.primary}` : `1px solid ${theme.border}`,
                          borderRadius: "4px",
                          background: overallDiscountType === 'percent' ? theme.primarySoft : theme.background,
                          color: overallDiscountType === 'percent' ? theme.primary : theme.textSecondary,
                          fontSize: "10px",
                          fontWeight: "600",
                          cursor: "pointer"
                        }}
                      >
                        %
                      </button>
                      <button
                        type="button"
                        onClick={() => setOverallDiscountType('flat')}
                        style={{
                          flex: 1,
                          height: "28px",
                          border: overallDiscountType === 'flat' ? `1px solid ${theme.primary}` : `1px solid ${theme.border}`,
                          borderRadius: "4px",
                          background: overallDiscountType === 'flat' ? theme.primarySoft : theme.background,
                          color: overallDiscountType === 'flat' ? theme.primary : theme.textSecondary,
                          fontSize: "10px",
                          fontWeight: "600",
                          cursor: "pointer"
                        }}
                      >
                        Flat
                      </button>
                    </div>
                    <div style={{ position: "relative" }}>
                      {overallDiscountType === 'flat' && (
                        <span style={{
                          position: "absolute",
                          left: "8px",
                          top: "50%",
                          transform: "translateY(-50%)",
                          fontSize: "11px",
                          color: theme.textSecondary,
                          fontWeight: "600"
                        }}>
                          {getCurrSym()}
                        </span>
                      )}
                      <input
                        type="number"
                        {...billingNumericDecimal}
                        value={overallDiscountValue}
                        onChange={(e) => setOverallDiscountValue(e.target.value)}
                        placeholder={overallDiscountType === 'percent' ? '0' : '0.00'}
                        min="0"
                        max={overallDiscountType === 'percent' ? 100 : subtotalBeforeOverallDiscount}
                        step={overallDiscountType === 'percent' ? '1' : '0.01'}
                        style={{
                          width: "100%",
                          height: "34px",
                          padding: overallDiscountType === 'flat' ? "4px 8px 4px 22px" : "4px 10px",
                          border: `1px solid ${theme.border}`,
                          borderRadius: "6px",
                          fontSize: "12px",
                          fontWeight: "600",
                          background: theme.background,
                          boxSizing: "border-box",
                          outline: "none"
                        }}
                      />
                      {overallDiscountType === 'percent' && (
                        <span style={{
                          position: "absolute",
                          right: "10px",
                          top: "50%",
                          transform: "translateY(-50%)",
                          fontSize: "11px",
                          color: theme.textMuted,
                          fontWeight: "600"
                        }}>
                          %
                        </span>
                      )}
                    </div>
                    {overallDiscountAmount > 0 && (
                      <div style={{ marginTop: "6px", fontSize: "10px", color: theme.success, fontWeight: "600" }}>
                        Saves {formatMoney(overallDiscountAmount)} on subtotal
                      </div>
                    )}
                    <p style={{ margin: "6px 0 0", fontSize: "10px", color: theme.textMuted, lineHeight: 1.4 }}>
                      Applied to the full pre-tax bill. Separate from per-service discounts.
                    </p>
                  </div>

                  {/* Overall tax */}
                  <div style={{
                    padding: "10px",
                    borderRadius: "8px",
                    background: theme.background,
                    border: `1px solid ${overallTaxTypeId ? theme.primary : theme.border}`
                  }}>
                    <label style={{
                      display: "block",
                      fontSize: "11px",
                      fontWeight: "600",
                      color: theme.textSecondary,
                      marginBottom: "8px"
                    }}>
                      Overall tax (all lines)
                    </label>
                    <select
                      value={overallTaxTypeId}
                      onChange={(e) => applyOverallTax(e.target.value)}
                      style={{
                        width: "100%",
                        height: "34px",
                        padding: "4px 10px",
                        border: `1px solid ${overallTaxTypeId ? theme.primary : theme.border}`,
                        borderRadius: "6px",
                        fontSize: "12px",
                        fontWeight: overallTaxTypeId ? "600" : "500",
                        background: overallTaxTypeId ? theme.primarySoft : theme.background,
                        color: theme.textPrimary,
                        outline: "none"
                      }}
                    >
                      <option value="">— No overall tax —</option>
                      {taxRates.map((t) => (
                        <option key={t.id} value={t.id}>{t.name} ({t.rate}%)</option>
                      ))}
                    </select>
                    <p style={{ margin: "8px 0 0", fontSize: "10px", color: theme.textMuted, lineHeight: 1.4 }}>
                      Sets tax on every service, item, and expense. Override per line if needed.
                    </p>
                  </div>
                </div>

                <label style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "10px",
                  padding: "10px 12px",
                  marginBottom: "10px",
                  borderRadius: "8px",
                  background: excludeTax && hasAnyTaxExemptPayment ? "#F0FDF4" : theme.background,
                  border: `1px solid ${excludeTax && hasAnyTaxExemptPayment ? theme.success : theme.border}`,
                  cursor: hasAnyPayment ? "pointer" : "default",
                  fontSize: "11px",
                  color: theme.textPrimary,
                  fontWeight: "500"
                }}>
                  <input
                    type="checkbox"
                    checked={excludeTax}
                    disabled={!hasAnyPayment}
                    onChange={(e) => toggleTaxExemptAll(e.target.checked)}
                    style={{ margin: "2px 0 0", accentColor: theme.primary, flexShrink: 0 }}
                  />
                  <span>
                    <strong>Exclude tax on all payment lines</strong>
                    <span style={{ display: "block", fontSize: "10px", color: theme.textMuted, marginTop: "2px", fontWeight: "400" }}>
                      {hasAnyPayment
                        ? "Tax is waived on the pre-tax share covered by tax-exempt payment lines. Use the per-line checkbox in the Payment section for granular control."
                        : "Add a payment line with an amount in the Payment section to use this."}
                    </span>
                  </span>
                </label>

                {(servicesTaxAmount > 0 || expensesTaxAmount > 0 || skuItemsTaxAmount > 0 || taxExcludedAmount > 0) && (
                  <div style={{
                    padding: "8px 10px",
                    borderRadius: "6px",
                    background: theme.background,
                    border: `1px solid ${theme.border}`,
                    fontSize: "11px",
                    color: theme.textSecondary,
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px"
                  }}>
                    <span style={{ fontWeight: "600", color: theme.textPrimary }}>Tax breakdown</span>
                    {taxExcludedAmount > 0 && (
                      <span style={{ color: theme.success }}>
                        Waived on exempt lines ({formatMoney(taxExemptPaidAmount)}): - {formatMoney(taxExcludedAmount)}
                      </span>
                    )}
                    {taxAmount > 0 && (
                      <span style={{ fontWeight: "600", color: theme.textPrimary }}>
                        Tax applied{taxedPaidAmount > 0 && hasAnyTaxExemptPayment ? ` (taxed portion ${formatMoney(taxedPaidAmount)})` : ""}: {formatMoney(taxAmount)}
                      </span>
                    )}
                    {servicesTaxAmount > 0 && <span>Services: {formatMoney(servicesTaxAmount)}</span>}
                    {expensesTaxAmount > 0 && <span>Expenses: {formatMoney(expensesTaxAmount)}</span>}
                    {skuItemsTaxAmount > 0 && <span>Items used: {formatMoney(skuItemsTaxAmount)}</span>}
                    {overallDiscountAmount > 0 && taxBaseMultiplier < 1 && (
                      <span style={{ fontSize: "10px", color: theme.textMuted }}>
                        Tax reduced proportionally after overall discount.
                      </span>
                    )}
                  </div>
                )}
                {hasAnyTaxExemptPayment && taxAmount <= 0 && taxExcludedAmount > 0 && (
                  <div style={{
                    marginTop: "4px",
                    fontSize: "11px",
                    color: theme.success,
                    fontWeight: "600"
                  }}>
                    All tax excluded — entire bill covered by tax-exempt payments.
                  </div>
                )}
              </div>

              {/* Totals */}
              <div style={{
                background: theme.primarySoft,
                borderRadius: "8px",
                padding: "12px",
                border: `1px solid ${theme.primary}30`
              }}>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {totalServiceDiscount > 0 && (
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "12px",
                      color: theme.textSecondary
                    }}>
                      <span>Less: Service discounts</span>
                      <span>- {formatMoney(totalServiceDiscount)}</span>
                    </div>
                  )}
                  {overallDiscountAmount > 0 && (
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "12px",
                      color: theme.textSecondary
                    }}>
                      <span>
                        Less: Overall discount
                        {overallDiscountType === 'percent' && ` (${overallDiscountValue}%)`}
                      </span>
                      <span>- {formatMoney(overallDiscountAmount)}</span>
                    </div>
                  )}
                  <div style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "12px",
                    color: theme.textSecondary
                  }}>
                    <span>{overallDiscountAmount > 0 || totalServiceDiscount > 0 ? "Subtotal (pre-tax):" : "Subtotal:"}</span>
                    <span>{formatMoney(subtotal)}</span>
                  </div>
                  {taxExcludedAmount > 0 && (
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "11px",
                      color: theme.success,
                      fontWeight: "600"
                    }}>
                      <span>Tax waived (exempt lines):</span>
                      <span>- {formatMoney(taxExcludedAmount)}</span>
                    </div>
                  )}
                  {taxAmount > 0 && (
                    <>
                      <div style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: "12px",
                        color: theme.textSecondary
                      }}>
                        <span>Tax:</span>
                        <span>{formatMoney(taxAmount)}</span>
                      </div>
                      {servicesTaxAmount > 0 && (
                        <div style={{ fontSize: "11px", color: theme.textMuted, paddingLeft: "8px" }}>
                          Services: {formatMoney(servicesTaxAmount)}
                        </div>
                      )}
                      {expensesTaxAmount > 0 && (
                        <div style={{ fontSize: "11px", color: theme.textMuted, paddingLeft: "8px" }}>
                          Expenses: {formatMoney(expensesTaxAmount)}
                        </div>
                      )}
                      {skuItemsTaxAmount > 0 && (
                        <div style={{ fontSize: "11px", color: theme.textMuted, paddingLeft: "8px" }}>
                          {skuItems.filter(i => (parseFloat(i.tax_rate) || 0) > 0).map(item => {
                            const amt = ((parseFloat(item.qty) || 0) * (parseFloat(item.cost) || 0) * (parseFloat(item.tax_rate) || 0)) / 100;
                            return <div key={item.id}>{item.sku_code}: {formatMoney(amt)}</div>;
                          })}
                        </div>
                      )}
                    </>
                  )}
                  {(tipNumeric > 0 || invoiceTipFromLoad > 0) && (
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "12px",
                      color: theme.textSecondary
                    }}>
                      <span>Tip{mode === "complete" ? " (on invoice)" : ""}:</span>
                      <span>{formatMoney(mode === "create" ? tipNumeric : invoiceTipFromLoad)}</span>
                    </div>
                  )}
                  <div style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "14px",
                    fontWeight: "700",
                    color: theme.textPrimary,
                    paddingTop: "6px",
                    borderTop: `1px solid ${theme.primary}30`
                  }}>
                    <span>Total:</span>
                    <span>{formatMoney(total)}</span>
                  </div>
                  {mode === 'complete' && existingBilling?.totalPaid > 0 && (
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "12px",
                      color: theme.success,
                      paddingTop: "4px"
                    }}>
                      <span>Previously Paid:</span>
                      <span>- {formatMoney(existingBilling.totalPaid)}</span>
                    </div>
                  )}
                  {amountPaid > 0 && (
                    <>
                      <div style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: "12px",
                        color: theme.success
                      }}>
                        <span>{paymentStatus === 'due' ? 'Amount paid at this time:' : 'Amount Paid Now:'}</span>
                        <span>- {formatMoney(amountPaid)}</span>
                      </div>
                      {activePaymentLines.length > 1 && (
                        <div style={{ paddingLeft: "8px", display: "flex", flexDirection: "column", gap: "2px" }}>
                          {activePaymentLines.map((line) => {
                            const method = PAYMENT_METHODS.find((m) => m.id === line.method);
                            return (
                              <div
                                key={line.id}
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  fontSize: "10px",
                                  color: theme.textMuted
                                }}
                              >
                                <span>{method?.label || line.method}</span>
                                <span>{formatMoney(parseFloat(line.amount) || 0)}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                  {paymentStatus === 'due' && (
                    <div style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "6px",
                      fontSize: "12px",
                      fontWeight: "600",
                      color: theme.warning,
                      paddingTop: "6px"
                    }}>
                      As Due Payment {balanceDue > 0 && `– ${formatMoney(balanceDue)} due`}
                    </div>
                  )}
                  {paymentStatus !== 'due' && balanceDue > 0 && (
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "13px",
                      fontWeight: "600",
                      color: theme.danger,
                      paddingTop: "4px"
                    }}>
                      <span>Balance Due:</span>
                      <span>{formatMoney(balanceDue)}</span>
                    </div>
                  )}
                  {paymentStatus === 'paid' && balanceDue === 0 && total > 0 && (
                    <div style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "6px",
                      fontSize: "12px",
                      fontWeight: "600",
                      color: theme.success,
                      paddingTop: "6px"
                    }}>
                      <FiCheck size={14} /> Fully Paid
                    </div>
                  )}
                </div>
              </div>

              {/* Payment — status, method, amount, tip / due (single section below totals) */}
              <div style={{
                marginTop: "12px",
                background: theme.surface,
                borderRadius: "8px",
                padding: "12px",
                border: `1px solid ${theme.border}`
              }}>
                <h4 style={{
                  margin: "0 0 12px 0",
                  fontSize: "12px",
                  fontWeight: "700",
                  color: theme.textPrimary,
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }}>
                  <FiDollarSign size={12} /> Payment
                </h4>

                <label style={{
                  display: "block",
                  fontSize: "11px",
                  fontWeight: "600",
                  color: theme.textSecondary,
                  marginBottom: "6px",
                  textTransform: "uppercase",
                  letterSpacing: "0.03em"
                }}>
                  Payment status *
                </label>
                <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }}>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentStatus("paid");
                      setPaidNowPaymentLines(maxPayable);
                    }}
                    style={{
                      flex: 1,
                      padding: "10px",
                      border: paymentStatus === "paid"
                        ? `2px solid ${theme.primary}`
                        : `1px solid ${theme.border}`,
                      borderRadius: "6px",
                      background: paymentStatus === "paid" ? theme.primarySoft : theme.background,
                      color: paymentStatus === "paid" ? theme.primary : theme.textSecondary,
                      fontSize: "12px",
                      fontWeight: paymentStatus === "paid" ? "600" : "500",
                      cursor: "pointer"
                    }}
                  >
                    Paid Now
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentStatus("due");
                      setPaymentLines([createPaymentLine("cash", "")]);
                    }}
                    style={{
                      flex: 1,
                      padding: "10px",
                      border: paymentStatus === "due"
                        ? `2px solid ${theme.warning}`
                        : `1px solid ${theme.border}`,
                      borderRadius: "6px",
                      background: paymentStatus === "due" ? "#FEF3C7" : theme.background,
                      color: paymentStatus === "due" ? theme.warning : theme.textSecondary,
                      fontSize: "12px",
                      fontWeight: paymentStatus === "due" ? "600" : "500",
                      cursor: "pointer"
                    }}
                  >
                    Mark as Due
                  </button>
                </div>

                {paymentStatus === "due" && (
                  <div style={{ marginBottom: "12px" }}>
                    <label style={{
                      display: "block",
                      fontSize: "12px",
                      fontWeight: "600",
                      color: theme.textPrimary,
                      marginBottom: "6px"
                    }}>
                      Due date *
                    </label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      min={new Date().toISOString().split("T")[0]}
                      required={paymentStatus === "due"}
                      style={{
                        width: "100%",
                        height: "38px",
                        padding: "8px 10px",
                        border: `1px solid ${theme.warning}`,
                        borderRadius: "6px",
                        fontSize: "14px",
                        fontWeight: "500",
                        background: theme.background,
                        outline: "none",
                        boxSizing: "border-box"
                      }}
                    />
                  </div>
                )}

                <div style={{
                  paddingTop: "12px",
                  borderTop: `1px solid ${theme.border}`
                }}>
                  <div style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    marginBottom: "10px",
                    flexWrap: "wrap"
                  }}>
                    <label style={{
                      fontSize: "11px",
                      fontWeight: "600",
                      color: theme.textSecondary,
                      textTransform: "uppercase",
                      letterSpacing: "0.03em",
                      margin: 0
                    }}>
                      {paymentStatus === "due" ? "Partial payment (split allowed)" : "Payment splits"}
                    </label>
                    <span style={{ fontSize: "10px", color: theme.textMuted }}>
                      Mix cash, card, cheque, etc.
                    </span>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    {paymentLines.map((line, index) => (
                      <div
                        key={line.id}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "6px",
                          padding: "10px",
                          background: line.taxExempt ? "#F0FDF4" : theme.background,
                          border: `1px solid ${line.taxExempt ? theme.success + '80' : theme.border}`,
                          borderRadius: "8px",
                          transition: "background 0.15s, border-color 0.15s"
                        }}
                      >
                        <div style={{
                          display: "grid",
                          gridTemplateColumns: isMobile ? "1fr" : "minmax(148px, 1.1fr) minmax(0, 1.4fr) auto",
                          gap: "8px",
                          alignItems: "center"
                        }}>
                          <PaymentMethodDropdown
                            value={line.method}
                            onChange={(method) => updatePaymentLine(line.id, { method })}
                            style={{ width: "100%" }}
                          />
                          <div style={{ position: "relative", minWidth: 0 }}>
                            <span style={{
                              position: "absolute",
                              left: "10px",
                              top: "50%",
                              transform: "translateY(-50%)",
                              color: theme.textSecondary,
                              fontSize: "13px",
                              fontWeight: "600"
                            }}>
                              {getCurrSym()}
                            </span>
                            <input
                              type="number"
                              {...billingNumericDecimal}
                              value={numberInputDisplay(line.amount)}
                              onChange={(e) => updatePaymentLine(line.id, { amount: e.target.value })}
                              placeholder="0.00"
                              min="0"
                              step="0.01"
                              style={{
                                width: "100%",
                                height: "38px",
                                padding: "8px 10px 8px 28px",
                                border: `1px solid ${theme.border}`,
                                borderRadius: "6px",
                                fontSize: "14px",
                                fontWeight: "600",
                                background: theme.background,
                                outline: "none",
                                boxSizing: "border-box"
                              }}
                              onFocus={(e) => { e.target.style.borderColor = theme.primary; }}
                              onBlur={(e) => { e.target.style.borderColor = theme.border; }}
                            />
                          </div>
                          <div style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: isMobile ? "flex-end" : "center",
                            gap: "4px"
                          }}>
                            <button
                              type="button"
                              title="Fill remaining balance on this line"
                              onClick={() => fillRemainingOnLine(line.id, maxPayable)}
                              style={{
                                height: "32px",
                                padding: "0 8px",
                                border: `1px solid ${theme.border}`,
                                borderRadius: "6px",
                                background: theme.surface,
                                color: theme.primary,
                                fontSize: "10px",
                                fontWeight: "600",
                                cursor: "pointer",
                                whiteSpace: "nowrap"
                              }}
                            >
                              Fill rest
                            </button>
                            {paymentLines.length > 1 && (
                              <button
                                type="button"
                                title="Remove payment line"
                                onClick={() => removePaymentLine(line.id)}
                                style={{
                                  width: "32px",
                                  height: "32px",
                                  border: `1px solid ${theme.border}`,
                                  borderRadius: "6px",
                                  background: theme.background,
                                  color: theme.danger,
                                  cursor: "pointer",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center"
                                }}
                              >
                                <FiTrash2 size={14} />
                              </button>
                            )}
                          </div>
                        </div>
                        <label style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                          cursor: "pointer",
                          fontSize: "11px",
                          fontWeight: line.taxExempt ? "600" : "500",
                          color: line.taxExempt ? theme.success : theme.textMuted,
                          paddingLeft: "2px",
                          userSelect: "none"
                        }}>
                          <input
                            type="checkbox"
                            checked={line.taxExempt}
                            onChange={(e) => updatePaymentLine(line.id, { taxExempt: e.target.checked })}
                            style={{ margin: 0, accentColor: theme.success, flexShrink: 0 }}
                          />
                          Tax exempt
                          {line.taxExempt && (parseFloat(line.amount) || 0) > 0 && (
                            <span style={{ fontSize: "10px", fontWeight: "400", color: theme.textMuted }}>
                              — no tax on this {(PAYMENT_METHODS.find(m => m.id === line.method) || {}).label || line.method} portion
                            </span>
                          )}
                        </label>
                        {index === 0 && mode === "complete" && existingBilling?.totalPaid > 0 && (
                          <div style={{ fontSize: "10px", color: theme.success }}>
                            Previously paid: {formatMoney(existingBilling.totalPaid)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={addPaymentLine}
                    style={{
                      marginTop: "10px",
                      width: "100%",
                      height: "36px",
                      border: `1px dashed ${theme.primary}`,
                      borderRadius: "6px",
                      background: theme.primarySoft,
                      color: theme.primary,
                      fontSize: "12px",
                      fontWeight: "600",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "6px"
                    }}
                  >
                    <FiPlus size={14} /> Add another payment method
                  </button>

                  <div style={{
                    marginTop: "12px",
                    padding: "10px 12px",
                    borderRadius: "6px",
                    background: amountPaid > maxPayable + 0.009 ? "#FEF2F2" : theme.surface,
                    border: `1px solid ${amountPaid > maxPayable + 0.009 ? theme.danger : theme.border}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px"
                  }}>
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "12px",
                      fontWeight: "600",
                      color: theme.textPrimary
                    }}>
                      <span>Total paying now</span>
                      <span style={{ color: amountPaid > maxPayable + 0.009 ? theme.danger : theme.success }}>
                        {formatMoney(amountPaid)}
                      </span>
                    </div>
                    {activePaymentLines.length > 1 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                        {activePaymentLines.map((line) => {
                          const method = PAYMENT_METHODS.find((m) => m.id === line.method);
                          return (
                            <div
                              key={line.id}
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                fontSize: "11px",
                                color: theme.textSecondary
                              }}
                            >
                              <span>{method?.icon} {method?.label || line.method}</span>
                              <span>{formatMoney(parseFloat(line.amount) || 0)}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "11px",
                      color: paymentStatus === "due" ? theme.warning : theme.textSecondary
                    }}>
                      <span>{paymentStatus === "due" ? "Will remain due" : "Still due after this payment"}</span>
                      <span style={{ fontWeight: "600", color: theme.danger }}>
                        {formatMoney(Math.max(0, maxPayable - amountPaid))}
                      </span>
                    </div>
                    {amountPaid > maxPayable + 0.009 && (
                      <div style={{ fontSize: "10px", color: theme.danger, fontWeight: "600" }}>
                        Total exceeds amount due ({formatMoney(maxPayable)})
                      </div>
                    )}
                  </div>

                  {paymentStatus === "due" && (
                    <p style={{ margin: "10px 0 0", fontSize: "10px", color: theme.warning, lineHeight: 1.4 }}>
                      Any amount not covered above will be marked as due on the selected date.
                    </p>
                  )}

                  {paymentStatus === "paid" && mode === "create" && (
                    <div style={{ marginTop: "12px", paddingTop: "12px", borderTop: `1px solid ${theme.border}` }}>
                      <label style={{
                        display: "block",
                        fontSize: "12px",
                        fontWeight: "600",
                        color: theme.textPrimary,
                        marginBottom: "6px"
                      }}>
                        Tip (optional)
                      </label>
                      <div style={{ position: "relative" }}>
                        <span style={{
                          position: "absolute",
                          left: "10px",
                          top: "50%",
                          transform: "translateY(-50%)",
                          color: theme.textSecondary,
                          fontSize: "13px",
                          fontWeight: "600"
                        }}>
                          {getCurrSym()}
                        </span>
                        <input
                          type="number"
                          {...billingNumericDecimal}
                          value={tipInput}
                          onChange={(e) => setTipInput(e.target.value)}
                          placeholder="0.00"
                          min="0"
                          step="0.01"
                          style={{
                            width: "100%",
                            height: "38px",
                            padding: "8px 10px 8px 28px",
                            border: `1px solid ${theme.border}`,
                            borderRadius: "6px",
                            fontSize: "14px",
                            fontWeight: "600",
                            background: theme.background,
                            outline: "none",
                            boxSizing: "border-box"
                          }}
                          onFocus={(e) => { e.target.style.borderColor = theme.primary; }}
                          onBlur={(e) => { e.target.style.borderColor = theme.border; }}
                        />
                      </div>
                      <p style={{
                        margin: "6px 0 0",
                        fontSize: "10px",
                        color: theme.textMuted,
                        lineHeight: 1.4
                      }}>
                        Added after tax. Shown on the invoice as &quot;Tip: Gratuity&quot;.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className="crm-modal-footer"
          style={{
            gap: "10px",
            flexWrap: "wrap",
            padding: "14px 18px",
            borderTop: `1px solid ${theme.border}`,
            background: theme.surface,
          }}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            style={{
              height: "38px",
              padding: "0 18px",
              border: `1px solid ${theme.border}`,
              borderRadius: "6px",
              background: theme.background,
              color: theme.textSecondary,
              fontSize: "13px",
              fontWeight: "600",
              cursor: isSubmitting ? "not-allowed" : "pointer",
              opacity: isSubmitting ? 0.5 : 1
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting}
            style={{
              height: "38px",
              padding: "0 18px",
              border: "none",
              borderRadius: "6px",
              background: `linear-gradient(135deg, ${theme.primary}, ${theme.primaryHover})`,
              color: "#FFFFFF",
              fontSize: "13px",
              fontWeight: "600",
              cursor: isSubmitting ? "not-allowed" : "pointer",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              opacity: isSubmitting ? 0.7 : 1,
              boxShadow: "0 2px 8px rgba(255, 122, 0, 0.25)"
            }}
          >
            {isSubmitting ? (
              "Processing..."
            ) : (
              <>
                <FiCheck size={14} />
                {mode === 'create' ? 'Create Job with Billing' : 'Complete Payment'}
              </>
            )}
          </button>
        </div>
      </div>
    </div>

    {showBelowBaseConfirm && (
      <div
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0, 0, 0, 0.55)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 2100,
          padding: "16px",
          backdropFilter: "blur(2px)"
        }}
        onClick={() => setShowBelowBaseConfirm(false)}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            background: theme.background,
            borderRadius: "10px",
            width: "100%",
            maxWidth: "440px",
            boxShadow: "0 20px 50px rgba(0, 0, 0, 0.2)",
            overflow: "hidden"
          }}
        >
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            padding: "16px 18px",
            borderBottom: `1px solid ${theme.border}`
          }}>
            <FiAlertTriangle size={18} style={{ color: theme.warning, flexShrink: 0 }} />
            <span style={{ fontSize: "15px", fontWeight: "700", color: theme.text }}>
              Price below base rate
            </span>
          </div>

          <div style={{ padding: "16px 18px", fontSize: "13px", color: theme.text }}>
            <p style={{ margin: "0 0 10px" }}>
              The following {priceWarnings.length > 1 ? "services are" : "service is"} priced
              below the base rate. Tier 1 &amp; 2 will be notified of this discount.
            </p>
            <ul style={{ margin: "0 0 12px", paddingLeft: "18px", color: theme.textSecondary }}>
              {priceWarnings.map((w) => (
                <li key={w.serviceId} style={{ marginBottom: "2px" }}>
                  {w.serviceName}: {formatMoney(w.enteredPrice)} (Base: {formatMoney(w.basePrice)})
                </li>
              ))}
            </ul>
            {(belowBasePriceReason || "").trim() ? (
              <div style={{ fontSize: "12px", color: theme.textSecondary }}>
                <strong style={{ color: theme.text }}>Reason:</strong> {belowBasePriceReason.trim()}
              </div>
            ) : (
              <div style={{ fontSize: "12px", color: theme.textMuted }}>
                No reason provided (optional).
              </div>
            )}
          </div>

          <div style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: "10px",
            padding: "12px 18px",
            borderTop: `1px solid ${theme.border}`
          }}>
            <button
              type="button"
              onClick={() => setShowBelowBaseConfirm(false)}
              disabled={isSubmitting}
              style={{
                height: "38px",
                padding: "0 16px",
                borderRadius: "6px",
                border: `1px solid ${theme.border}`,
                background: theme.surface,
                color: theme.textSecondary,
                fontSize: "13px",
                fontWeight: "600",
                cursor: isSubmitting ? "not-allowed" : "pointer",
                opacity: isSubmitting ? 0.5 : 1
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={submitBilling}
              disabled={isSubmitting}
              style={{
                height: "38px",
                padding: "0 18px",
                border: "none",
                borderRadius: "6px",
                background: `linear-gradient(135deg, ${theme.primary}, ${theme.primaryHover})`,
                color: "#FFFFFF",
                fontSize: "13px",
                fontWeight: "600",
                cursor: isSubmitting ? "not-allowed" : "pointer",
                opacity: isSubmitting ? 0.7 : 1,
                boxShadow: "0 2px 8px rgba(255, 122, 0, 0.25)"
              }}
            >
              {isSubmitting ? "Processing..." : "Confirm & Continue"}
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}

