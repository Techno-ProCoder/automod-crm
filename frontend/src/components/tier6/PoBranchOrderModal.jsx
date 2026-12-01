import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  FiAlertTriangle,
  FiCheckCircle,
  FiSave,
  FiX,
} from "react-icons/fi";
import api from "../../services/api";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import {
  calcLinePricingWithDiscount,
  resolveLineDiscountFromSources,
} from "../../utils/lineDiscountPricing";
import T6LineDiscountInput from "./T6LineDiscountInput";
import IoLineTaxCombobox from "../inventory/IoLineTaxCombobox";
import {
  numberInputDisplay,
  numericInputProps,
  sanitizeNumericString,
} from "../../utils/numberInput";
import { formatPerUnitConversionLine, getPerUnitPayload, parseDecimalQty } from "../../utils/skuUom";
import "../../components/internalOrders/InternalOrderDetailsModalLayout.css";

const ioNumericQty = numericInputProps({ allowDecimal: true });
const ioNumericDecimal = numericInputProps({ allowDecimal: true });

function lineDiscountFromPoItem(item) {
  return resolveLineDiscountFromSources({
    discountType: item.discount_type,
    discountValue: item.discount_value,
    discountPercent: item.discount_percent,
    skuDiscountPercent: item.sku?.discount_percent,
  });
}

function resolveLineTaxRate(item) {
  if (item.tax_rate !== undefined && item.tax_rate !== null && item.tax_rate !== "") {
    const n = parseFloat(item.tax_rate);
    return Number.isFinite(n) ? n : 0;
  }
  const n = Number(item.sku?.tax_rate);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Branch order modal pre-filled from a purchase order (Tier 6).
 * PO qty is shown for reference; user enters branch requested qty.
 */
export default function PoBranchOrderModal({
  open,
  onClose,
  purchaseOrderId,
  poLabel,
  initialLines,
  onSuccess,
}) {
  const { formatMoney } = useCompanyLocale();
  const [branchLocations, setBranchLocations] = useState([]);
  const [taxRates, setTaxRates] = useState([]);
  const [priorityPricing, setPriorityPricing] = useState([]);
  const [selectedPriorityPricing, setSelectedPriorityPricing] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    requesting_location_id: "",
    priority: "normal",
    requested_delivery_date: "",
    notes: "",
  });
  const [lines, setLines] = useState([]);
  const [lineDiscounts, setLineDiscounts] = useState({});

  useEffect(() => {
    if (!open) return;
    setError("");
    setForm({
      requesting_location_id: "",
      priority: "normal",
      requested_delivery_date: "",
      notes: "",
    });
    setSelectedPriorityPricing(null);
    const mapped = (initialLines || []).map((row) => ({
      po_item_id: row.po_item_id,
      sku_id: row.sku_id,
      po_qty: Number(row.po_qty) || 0,
      po_qty_remaining: Number(row.po_qty_remaining ?? row.po_qty) || 0,
      requested_qty: "",
      unit_cost: row.unit_cost != null && row.unit_cost !== "" ? String(row.unit_cost) : "",
      discount_type: row.discount_type || "percent",
      discount_value: row.discount_value != null && row.discount_value !== ""
        ? String(row.discount_value)
        : (row.discount_percent != null ? String(row.discount_percent) : ""),
      tax_rate: row.tax_rate != null && row.tax_rate !== "" ? String(row.tax_rate) : (row.sku?.tax_rate != null ? String(row.sku.tax_rate) : ""),
      tax_type_id: row.tax_type_id || row.sku?.tax_type_id || "",
      sku: row.sku || {},
      ...(getPerUnitPayload(row.sku || {}, row) || {}),
    }));
    setLines(mapped);
    const discounts = {};
    mapped.forEach((line) => {
      if (line.sku_id) {
        const { type, value } = lineDiscountFromPoItem(line);
        discounts[line.sku_id] = { discount_type: type, discount_value: value };
      }
    });
    setLineDiscounts(discounts);
  }, [open, initialLines]);

  useEffect(() => {
    if (!open) return;
    (async () => {
      try {
        const [locRes, taxRes] = await Promise.all([
          api.get("/tier1/locations"),
          api.get("/tier6/tax-rates"),
        ]);
        if (locRes.data?.success) {
          setBranchLocations(
            (locRes.data.locations || [])
              .filter((loc) => !loc.is_warehouse)
              .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")))
          );
        }
        if (taxRes.data?.success) {
          setTaxRates((taxRes.data.tax_rates || []).filter((t) => t.is_active !== false));
        }
        const userData = JSON.parse(localStorage.getItem("userData") || "{}");
        const whId = userData.location_id || userData.locationId;
        if (whId) {
          const ppRes = await api.get(`/tier6/order-priority-pricing?warehouse_location_id=${whId}`);
          if (ppRes.data?.success) setPriorityPricing(ppRes.data.pricing || []);
        }
      } catch (err) {
        console.error("PoBranchOrderModal init:", err);
      }
    })();
  }, [open]);

  const getLineDiscount = useCallback(
    (line) => {
      const override = lineDiscounts[line.sku_id];
      if (override) {
        return resolveLineDiscountFromSources({
          discountType: override.discount_type,
          discountValue: override.discount_value,
        });
      }
      return lineDiscountFromPoItem(line);
    },
    [lineDiscounts]
  );

  const orderTotals = useMemo(() => {
    let subtotal = 0;
    let totalDiscount = 0;
    let totalTax = 0;
    lines.forEach((line) => {
      const qty = Number(line.requested_qty) || 0;
      if (qty <= 0) return;
      const { type, value } = getLineDiscount(line);
      const pricing = calcLinePricingWithDiscount({
        qty,
        unitCost: Number(line.unit_cost) || 0,
        discountType: type,
        discountValue: value,
        taxRatePct: resolveLineTaxRate(line),
      });
      subtotal += pricing.lineBefore;
      totalDiscount += pricing.discountAmt;
      totalTax += pricing.taxAmt;
    });
    const afterDiscount = subtotal - totalDiscount;
    let priorityCharge = 0;
    if (selectedPriorityPricing && Number(selectedPriorityPricing.extra_charge) > 0) {
      const raw = Number(selectedPriorityPricing.extra_charge) || 0;
      priorityCharge =
        selectedPriorityPricing.charge_type === "percent"
          ? (afterDiscount * raw) / 100
          : raw;
    }
    return {
      subtotal,
      totalDiscount,
      totalTax,
      priorityCharge,
      grandTotal: afterDiscount + totalTax + priorityCharge,
    };
  }, [lines, getLineDiscount, selectedPriorityPricing]);

  const qtyWarnings = useMemo(() => {
    return lines.map((line) => {
      const req = Number(line.requested_qty);
      if (!Number.isFinite(req) || req <= 0) return null;
      if (req > line.po_qty_remaining + 1e-9) {
        return `Exceeds remaining PO qty (${line.po_qty_remaining})`;
      }
      if (req > line.po_qty + 1e-9) {
        return `Exceeds PO line qty (${line.po_qty})`;
      }
      return null;
    });
  }, [lines]);

  const hasQtyWarnings = qtyWarnings.some(Boolean);
  const hasValidLines = lines.some((l) => {
    const q = Number(l.requested_qty);
    return l.sku_id && Number.isFinite(q) && q > 0;
  });

  const updateLine = (index, patch) => {
    setLines((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], ...patch };
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!purchaseOrderId) {
      setError("Purchase order must be saved before creating a branch order");
      return;
    }
    if (!form.requesting_location_id) {
      setError("Please select a branch");
      return;
    }
    const activeLines = lines.filter((l) => {
      const q = Number(l.requested_qty);
      return l.sku_id && Number.isFinite(q) && q > 0;
    });
    if (activeLines.length === 0) {
      setError("Enter a quantity for at least one line");
      return;
    }
    if (hasQtyWarnings) {
      setError("One or more lines exceed the available purchase order quantity");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      for (const line of activeLines) {
        const { type, value } = getLineDiscount(line);
        if (type === "percent") {
          await api.patch(`/tier6/skus/${line.sku_id}/discount`, {
            discount_percent: Math.min(100, Math.max(0, Number(value) || 0)),
          });
        }
        await api.patch(`/tier6/skus/${line.sku_id}/tax`, {
          tax_rate: resolveLineTaxRate(line),
          tax_type_id: line.tax_type_id || null,
        });
      }

      const response = await api.post("/tier6/internal-orders", {
        purchase_order_id: purchaseOrderId,
        requesting_location_id: form.requesting_location_id,
        priority: form.priority,
        requested_delivery_date: form.requested_delivery_date || null,
        notes: form.notes || "",
        total_amount: orderTotals.grandTotal,
        priority_pricing_id: selectedPriorityPricing?.id || null,
        priority_charge: orderTotals.priorityCharge,
        items: activeLines.map((line) => {
          const { type, value } = getLineDiscount(line);
          const perUnit = getPerUnitPayload(line.sku || {}, line);
          return {
            sku_id: line.sku_id,
            po_item_id: line.po_item_id,
            requested_qty: parseFloat(line.requested_qty) || 0,
            unit_cost: Number(line.unit_cost) || 0,
            discount_type: type,
            discount_value: value,
            discount_percent: type === "percent" ? value : 0,
            ...(perUnit || {}),
          };
        }),
      });

      if (response.data.success) {
        onSuccess?.(response.data.internal_order);
        onClose();
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to create branch order");
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <div className="t6-modal-overlay" onClick={() => !submitting && onClose()}>
      <div
        className="t6-modal t6-modal-create-io t6-modal-order-details iod-modal-warehouse-order"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="t6-modal-header">
          <h2>Create Branch Order from PO</h2>
          <button type="button" className="t6-modal-close" onClick={() => !submitting && onClose()} disabled={submitting}>
            <FiX size={16} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="t6-modal-body iod-modal-warehouse-order-body">
            {error && (
              <div className="t6-alert t6-alert-error" style={{ marginBottom: 12 }}>
                <FiAlertTriangle size={14} /><span>{error}</span>
              </div>
            )}

            <div className="t6-notice t6-create-notice">
              <FiAlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                Quantities entered here are allocated from purchase order{" "}
                <strong>{poLabel || purchaseOrderId?.slice(0, 8)}</strong> and subtracted from warehouse receive qty.
                Branch stock is updated when the branch confirms receipt after shipment.
              </span>
            </div>

            {hasQtyWarnings && (
              <div className="t6-notice" style={{ background: "#FEF2F2", borderColor: "#FECACA", color: "#991B1B", marginBottom: 12 }}>
                <FiAlertTriangle size={14} />
                <span>One or more requested quantities exceed the remaining PO quantity. Adjust before submitting.</span>
              </div>
            )}

            <div className="t6-form-row">
              <div className="t6-form-group">
                <label className="required">Branch</label>
                <select
                  value={form.requesting_location_id}
                  onChange={(e) => setForm((p) => ({ ...p, requesting_location_id: e.target.value }))}
                  required
                >
                  <option value="">Select branch…</option>
                  {branchLocations.map((loc) => (
                    <option key={loc.id} value={loc.id}>{loc.name}</option>
                  ))}
                </select>
              </div>
              <div className="t6-form-group">
                <label>Priority</label>
                <select
                  value={form.priority}
                  onChange={(e) => {
                    const key = e.target.value;
                    setForm((p) => ({ ...p, priority: key }));
                    const match = priorityPricing.find((p) => p.priority_key === key);
                    setSelectedPriorityPricing(match || null);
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
                  value={form.requested_delivery_date}
                  onChange={(e) => setForm((p) => ({ ...p, requested_delivery_date: e.target.value }))}
                />
              </div>
              <div className="t6-form-group">
                <label>Priority pricing</label>
                <select
                  value={selectedPriorityPricing?.id || ""}
                  onChange={(e) => {
                    const id = e.target.value;
                    const row = priorityPricing.find((p) => String(p.id) === String(id));
                    setSelectedPriorityPricing(row || null);
                    if (row?.priority_key) {
                      setForm((p) => ({ ...p, priority: row.priority_key }));
                    }
                  }}
                  disabled={priorityPricing.length === 0}
                >
                  <option value="">
                    {priorityPricing.length === 0 ? "No pricing rules defined" : "None / use priority above"}
                  </option>
                  {priorityPricing.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} ({p.charge_type === "percent" ? `${p.extra_charge}%` : formatMoney(p.extra_charge)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="t6-io-create-lines-panel iod-order-items-section">
              <h3 className="iod-order-items-section-title">Line items (from PO)</h3>
              <div className="t6-order-details-table-scroll iod-items-table-wrap">
                <table className="t6-table t6-table-order-details">
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Item</th>
                      <th>PO Qty</th>
                      <th>Remaining</th>
                      <th>Requested</th>
                      <th>Unit Cost</th>
                      <th className="t6-th-discount">Discount</th>
                      <th>Tax %</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line, index) => {
                      const { type, value } = getLineDiscount(line);
                      const discState = lineDiscounts[line.sku_id] || { discount_type: type, discount_value: value };
                      const qty = Number(line.requested_qty) || 0;
                      const pricing = qty > 0
                        ? calcLinePricingWithDiscount({
                            qty,
                            unitCost: Number(line.unit_cost) || 0,
                            discountType: discState.discount_type || type,
                            discountValue: discState.discount_value ?? value,
                            taxRatePct: resolveLineTaxRate(line),
                          })
                        : null;
                      const warn = qtyWarnings[index];
                      return (
                        <tr key={line.po_item_id || line.sku_id || index} style={warn ? { background: "#FEF2F2" } : undefined}>
                          <td>{line.sku?.code || "—"}</td>
                          <td>
                            {line.sku?.name || "—"}
                            {line.sku && formatPerUnitConversionLine(line.sku, line.requested_qty || line.po_qty) && (
                              <div style={{ fontSize: 10, color: "#6B7280", marginTop: 2 }}>
                                {formatPerUnitConversionLine(line.sku, line.requested_qty || line.po_qty)}
                              </div>
                            )}
                          </td>
                          <td style={{ fontWeight: 600, color: "#4B5563" }}>{line.po_qty}</td>
                          <td style={{ fontWeight: 600, color: "#2563EB" }}>{line.po_qty_remaining}</td>
                          <td>
                            <input
                              type="number"
                              min={0.01}
                              step={0.01}
                              className="t6-io-inline-input"
                              value={line.requested_qty}
                              placeholder="Enter qty"
                              onChange={(e) => {
                                const raw = sanitizeNumericString(e.target.value, { allowDecimal: true });
                                updateLine(index, {
                                  requested_qty: raw === "" ? "" : parseDecimalQty(raw, 0),
                                });
                              }}
                              {...ioNumericQty}
                              aria-label={`Branch quantity for ${line.sku?.code || "line"}`}
                            />
                            {warn && (
                              <div style={{ fontSize: 10, color: "#DC2626", marginTop: 2 }}>
                                <FiAlertTriangle size={10} style={{ marginRight: 2 }} />
                                {warn}
                              </div>
                            )}
                          </td>
                          <td>
                            <input
                              type="number"
                              min={0}
                              step={0.01}
                              className="t6-io-inline-input"
                              style={{ maxWidth: 96 }}
                              value={numberInputDisplay(line.unit_cost)}
                              onChange={(e) =>
                                updateLine(index, {
                                  unit_cost: sanitizeNumericString(e.target.value, { allowDecimal: true }),
                                })
                              }
                              {...ioNumericDecimal}
                            />
                          </td>
                          <td>
                            <T6LineDiscountInput
                              discountType={discState.discount_type || "percent"}
                              discountValue={discState.discount_value ?? ""}
                              onTypeChange={(t) =>
                                setLineDiscounts((prev) => ({
                                  ...prev,
                                  [line.sku_id]: { ...(prev[line.sku_id] || {}), discount_type: t },
                                }))
                              }
                              onValueChange={(val) =>
                                setLineDiscounts((prev) => ({
                                  ...prev,
                                  [line.sku_id]: { ...(prev[line.sku_id] || { discount_type: "percent" }), discount_value: val },
                                }))
                              }
                              ariaLabel={`Discount for ${line.sku?.code}`}
                            />
                          </td>
                          <td>
                            <IoLineTaxCombobox
                              taxRates={taxRates}
                              taxRate={line.tax_rate}
                              onChange={({ tax_rate, tax_type_id }) => updateLine(index, { tax_rate, tax_type_id })}
                            />
                          </td>
                          <td style={{ fontWeight: 600, whiteSpace: "nowrap" }}>
                            {pricing ? formatMoney(pricing.lineTotal) : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  {hasValidLines && (
                    <tfoot>
                      <tr style={{ borderTop: "2px solid #FF7A00", background: "#FFF5EB" }}>
                        <td colSpan={8} style={{ textAlign: "right", padding: "12px", fontWeight: 700 }}>Grand total</td>
                        <td style={{ padding: "12px", fontWeight: 700, color: "#FF7A00" }}>{formatMoney(orderTotals.grandTotal)}</td>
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
                rows={2}
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder="Internal notes for this branch order…"
              />
            </div>

            <div className="t6-notice">
              <FiCheckCircle size={14} />
              <span>Submitted for <strong>Tier 1A approval</strong>. PO warehouse receive will exclude allocated branch quantities.</span>
            </div>
          </div>
          <div className="t6-modal-footer">
            <button type="button" className="t6-btn t6-btn-secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button
              type="submit"
              className="t6-btn t6-btn-primary"
              disabled={submitting || hasQtyWarnings || !hasValidLines}
            >
              {submitting ? "Submitting…" : (<><FiSave size={14} /> Submit for approval</>)}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
