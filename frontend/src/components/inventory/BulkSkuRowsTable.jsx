import React from "react";
import ReactDOM from "react-dom";
import { FiChevronDown, FiX } from "react-icons/fi";
import BulkCategorySelect from "./BulkCategorySelect";
import { UNITS_OF_PROCUREMENT } from "../../utils/skuUom";
import { moneyNumericProps } from "../../utils/numberInput";

const fieldLabel = {
  fontSize: "10px",
  fontWeight: 600,
  color: "#6B7280",
  marginBottom: "3px",
  textTransform: "uppercase",
  letterSpacing: "0.4px",
  display: "block",
};

const inp = {
  height: "32px",
  fontSize: "12px",
  padding: "5px 8px",
  width: "100%",
  boxSizing: "border-box",
  border: "1px solid #E5E5E5",
  borderRadius: "6px",
  background: "#fff",
  outline: "none",
};

const cardStyle = {
  border: "1px solid #E5E5E5",
  borderRadius: "8px",
  padding: "12px 14px 10px",
  marginBottom: "8px",
  background: "#FAFAFA",
  position: "relative",
};

const row1Grid = {
  display: "grid",
  gridTemplateColumns: "100px 1fr 150px 150px 170px 30px",
  gap: "8px",
  alignItems: "start",
  marginBottom: "8px",
};

const row2Grid = {
  display: "grid",
  gridTemplateColumns: "80px 90px 90px 60px 140px 120px 1fr",
  gap: "8px",
  alignItems: "start",
};

export default function BulkSkuRowsTable({
  bulkSkus,
  styles,
  updateBulkSKU,
  removeBulkSKU,
  validCategories,
  allServices,
  servicesDropdownRow,
  setServicesDropdownRow,
  servicesSearchTerm,
  setServicesSearchTerm,
  bulkServicesTriggerRef,
  bulkServicesDropdownRect,
  categoryDropdownRow,
  setCategoryDropdownRow,
  categoryBulkSearchTerm,
  setCategoryBulkSearchTerm,
  bulkCategoryTriggerRef,
  bulkCategoryDropdownRect,
  taxRates,
  showCost = true,
}) {
  const row2Layout = showCost
    ? row2Grid
    : { ...row2Grid, gridTemplateColumns: "90px 90px 60px 140px 120px 1fr" };

  return (
    <div style={{ maxHeight: "55vh", overflowY: "auto", marginBottom: "8px" }}>
      {bulkSkus.map((sku, index) => (
        <div key={index} style={cardStyle}>
          {/* Row number badge */}
          <span style={{
            position: "absolute", top: 6, left: 10,
            fontSize: "9px", fontWeight: 700, color: "#FF7A00",
            background: "#FFF3E6", borderRadius: "4px", padding: "1px 5px",
          }}>
            #{index + 1}
          </span>

          {/* ── Row 1: Code · Name · Category · Brand · Services · Remove ── */}
          <div style={{ ...row1Grid, marginTop: 14 }}>
            <div>
              <label style={fieldLabel}>Code</label>
              <input
                type="text"
                value={sku.code}
                onChange={(e) => updateBulkSKU(index, "code", e.target.value)}
                placeholder="Auto (e.g. SKU-CH-100)"
                style={inp}
              />
            </div>
            <div>
              <label style={fieldLabel}>Name *</label>
              <input
                type="text"
                required
                value={sku.name}
                onChange={(e) => updateBulkSKU(index, "name", e.target.value)}
                placeholder="Product Name"
                style={inp}
              />
            </div>
            <div style={{ overflow: "hidden" }}>
              <label style={fieldLabel}>Category *</label>
              <BulkCategorySelect
                index={index}
                value={sku.category}
                onChange={(val) => updateBulkSKU(index, "category", val)}
                validCategories={validCategories}
                dropdownRow={categoryDropdownRow}
                setDropdownRow={setCategoryDropdownRow}
                searchTerm={categoryBulkSearchTerm}
                setSearchTerm={setCategoryBulkSearchTerm}
                triggerRef={bulkCategoryTriggerRef}
                dropdownRect={bulkCategoryDropdownRect}
              />
            </div>
            <div>
              <label style={fieldLabel}>Brand</label>
              <input
                type="text"
                value={sku.brand || ""}
                onChange={(e) => updateBulkSKU(index, "brand", e.target.value)}
                placeholder="Optional"
                style={inp}
              />
            </div>

            {/* Services combobox */}
            <div>
              <label style={fieldLabel}>Services</label>
              <div
                ref={(el) => { bulkServicesTriggerRef.current[index] = el; }}
                style={{
                  display: "flex", flexWrap: "wrap", gap: "3px", alignItems: "center",
                  minHeight: "32px", border: "1px solid #E5E5E5", borderRadius: "6px",
                  background: "#fff", padding: "3px 6px", boxSizing: "border-box",
                  cursor: "text",
                }}
              >
                {(sku.service_ids || []).map((id) => {
                  const svc = allServices.find((s) => s.id === id);
                  return svc ? (
                    <span key={id} style={{
                      padding: "1px 5px", background: "#FF7A00", color: "#fff",
                      borderRadius: "4px", fontSize: "10px", whiteSpace: "nowrap",
                    }}>
                      {svc.name}
                      <FiX
                        size={9} style={{ marginLeft: "2px", cursor: "pointer", verticalAlign: "middle" }}
                        onClick={() => updateBulkSKU(index, "service_ids", (sku.service_ids || []).filter((x) => x !== id))}
                      />
                    </span>
                  ) : null;
                })}
                <input
                  type="text"
                  value={servicesDropdownRow === index ? servicesSearchTerm : ""}
                  onChange={(e) => { setServicesSearchTerm(e.target.value); setServicesDropdownRow(index); }}
                  onFocus={() => { setServicesDropdownRow(index); setServicesSearchTerm(""); }}
                  onBlur={() => setTimeout(() => setServicesDropdownRow(null), 220)}
                  placeholder="Search…"
                  style={{ border: "none", outline: "none", flex: 1, minWidth: "50px", fontSize: "11px", background: "transparent" }}
                />
                <button
                  type="button" tabIndex={-1}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setServicesDropdownRow(servicesDropdownRow === index ? null : index);
                    if (servicesDropdownRow !== index) setServicesSearchTerm("");
                  }}
                  style={{ border: "none", background: "transparent", cursor: "pointer", padding: "1px", display: "flex", alignItems: "center", color: "#6B7280" }}
                  aria-label="Open services list"
                >
                  <FiChevronDown size={12} style={{ transform: servicesDropdownRow === index ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
                </button>
              </div>
              {servicesDropdownRow === index && bulkServicesDropdownRect &&
                ReactDOM.createPortal(
                  <div role="listbox" style={{
                    position: "fixed",
                    top: bulkServicesDropdownRect.bottom ?? (bulkServicesDropdownRect.top + 36),
                    left: bulkServicesDropdownRect.left,
                    width: Math.max(bulkServicesDropdownRect.width, 180),
                    maxHeight: "180px", overflowY: "auto",
                    background: "#fff", border: "1px solid #E5E5E5",
                    borderRadius: "6px", boxShadow: "0 6px 16px rgba(0,0,0,0.12)", zIndex: 100000,
                  }}>
                    {allServices
                      .filter((s) => !(sku.service_ids || []).includes(s.id))
                      .filter((s) => !servicesSearchTerm || (s.name || "").toLowerCase().includes(servicesSearchTerm.toLowerCase()))
                      .map((s) => (
                        <div key={s.id} role="option"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => { updateBulkSKU(index, "service_ids", [...(sku.service_ids || []), s.id]); setServicesSearchTerm(""); }}
                          style={{ padding: "7px 10px", cursor: "pointer", fontSize: "12px", borderBottom: "1px solid #f3f4f6" }}
                          onMouseEnter={(e) => { e.currentTarget.style.background = "#f9f9f9"; }}
                          onMouseLeave={(e) => { e.currentTarget.style.background = "#fff"; }}
                        >
                          {s.name}
                        </div>
                      ))}
                    {allServices.filter((s) => !(sku.service_ids || []).includes(s.id))
                      .filter((s) => !servicesSearchTerm || (s.name || "").toLowerCase().includes(servicesSearchTerm.toLowerCase())).length === 0 && (
                      <div style={{ padding: "8px 10px", fontSize: "12px", color: "#999" }}>
                        {servicesSearchTerm ? "No matching services" : "All selected"}
                      </div>
                    )}
                  </div>,
                  document.body
                )}
            </div>

            {/* Remove button — aligned to top-right of row */}
            <div style={{ display: "flex", alignItems: "flex-end", paddingBottom: "2px" }}>
              <button
                type="button"
                onClick={() => removeBulkSKU(index)}
                title="Remove row"
                style={{
                  background: "#FEE2E2", border: "1px solid #FECACA",
                  borderRadius: "6px", cursor: "pointer", color: "#DC2626",
                  width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <FiX size={13} />
              </button>
            </div>
          </div>

          {/* ── Row 2: Cost · Reorder Pt · Min Qty · Priority · UoP · Consumption · Tax ── */}
          <div style={{
            ...row2Layout,
            paddingTop: "8px",
            borderTop: "1px dashed #EFEFEF",
          }}>
            {showCost && (
              <div>
                <label style={fieldLabel}>Cost</label>
                <input
                  type="number" min="0" step="0.01"
                  {...moneyNumericProps}
                  value={sku.cost || ""}
                  onChange={(e) => updateBulkSKU(index, "cost", parseFloat(e.target.value) || 0)}
                  placeholder="0.00"
                  style={inp}
                />
              </div>
            )}
            <div>
              <label style={fieldLabel}>Reorder Pt</label>
              <input
                type="number" min="0"
                value={sku.reorder_point || ""}
                onChange={(e) => updateBulkSKU(index, "reorder_point", parseInt(e.target.value, 10) || 0)}
                placeholder="0"
                style={inp}
              />
            </div>
            <div>
              <label style={fieldLabel}>Min Qty</label>
              <input
                type="number" min="0" step="0.01"
                value={sku.min_quantity_ordered ?? ""}
                onChange={(e) => updateBulkSKU(index, "min_quantity_ordered", e.target.value === "" ? null : parseFloat(e.target.value) || 0)}
                placeholder="—"
                style={inp}
              />
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
              <label style={{ ...fieldLabel, textAlign: "center" }}>Priority</label>
              <input
                type="checkbox"
                checked={!!sku.is_priority_item}
                onChange={(e) => updateBulkSKU(index, "is_priority_item", e.target.checked)}
                style={{ width: 16, height: 16, marginTop: 8, cursor: "pointer", accentColor: "#FF7A00" }}
                title="Mark as priority item"
              />
            </div>
            <div>
              <label style={fieldLabel}>Unit of Procurement</label>
              <select
                value={sku.unit_of_procurement || "pieces"}
                onChange={(e) => updateBulkSKU(index, "unit_of_procurement", e.target.value)}
                style={inp}
              >
                {UNITS_OF_PROCUREMENT.map((u) => (
                  <option key={u.value} value={u.value}>{u.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={fieldLabel}>Consumption</label>
              <select
                value={sku.consumption || "absolute"}
                onChange={(e) => updateBulkSKU(index, "consumption", e.target.value)}
                style={inp}
              >
                <option value="absolute">Absolute</option>
                <option value="partial">Partial</option>
              </select>
            </div>
            <div>
              <label style={fieldLabel}>Tax Type</label>
              <select
                value={sku.tax_type_id || ""}
                onChange={(e) => {
                  const value = e.target.value;
                  const selectedTax = taxRates.find((t) => String(t.id) === value);
                  updateBulkSKU(index, "tax_type_id", value);
                  updateBulkSKU(index, "tax_rate", selectedTax ? selectedTax.rate : 0);
                }}
                style={inp}
              >
                <option value="">— No Tax —</option>
                {taxRates.map((tax) => (
                  <option key={tax.id} value={String(tax.id)}>
                    {tax.name} ({tax.rate}%)
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
