import React from "react";
import { FiX, FiPackage } from "react-icons/fi";
import { formatUnitLabel, resolveSkuPerUnitConversion } from "../../utils/skuUom";
import { SkuImagePreview } from "./SkuImageThumbnail";

const labelStyle = {
  fontSize: "11px",
  fontWeight: 600,
  color: "#6B7280",
  textTransform: "uppercase",
  letterSpacing: "0.03em",
  marginBottom: "4px",
};

const valueStyle = {
  fontSize: "14px",
  color: "#1A1A1A",
  wordBreak: "break-word",
};

function DetailField({ label, children }) {
  return (
    <div>
      <div style={labelStyle}>{label}</div>
      <div style={valueStyle}>{children ?? "—"}</div>
    </div>
  );
}

export default function SkuViewModal({ open, sku, onClose, formatMoney, showCost = true }) {
  if (!open || !sku) return null;

  const fmt = formatMoney || ((v) => `$${Number(v || 0).toFixed(2)}`);
  const services = (sku.services || []).map((s) => s.name).filter(Boolean);
  const consumption = sku.consumption || "absolute";
  const perUnit = resolveSkuPerUnitConversion(sku);

  return (
    <div className="sku-form-modal-overlay" onClick={onClose}>
      <div
        className="sku-form-modal-panel"
        style={{ maxWidth: "640px", width: "100%", padding: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sku-form-modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <FiPackage size={20} color="#FF7A00" />
            <h2>SKU Details</h2>
          </div>
          <button type="button" className="crm-modal-close" onClick={onClose} aria-label="Close">
            <FiX size={18} />
          </button>
        </div>

        <div className="sku-form-modal-body" style={{ padding: "20px 24px" }}>
          {sku.image_file_name && (
            <div style={{ marginBottom: 20, display: "flex", justifyContent: "center" }}>
              <SkuImagePreview
                skuId={sku.id}
                imageFileName={sku.image_file_name}
                maxHeight={220}
                alt={sku.name || "SKU image"}
              />
            </div>
          )}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
              gap: "16px 24px",
            }}
          >
            <DetailField label="SKU Code">
              <code className="inventory-sku-code">{sku.code || "—"}</code>
            </DetailField>
            <DetailField label="Name">{sku.name || "—"}</DetailField>
            <DetailField label="Category">{sku.category || "—"}</DetailField>
            <DetailField label="Brand">{sku.brand || "—"}</DetailField>
            {showCost && <DetailField label="Cost">{fmt(sku.cost || 0)}</DetailField>}
            <DetailField label="Tax Rate">
              {sku.tax_rate > 0 ? `${sku.tax_rate}%` : "—"}
            </DetailField>
            <DetailField label="Reorder Point">{sku.reorder_point ?? 0}</DetailField>
            <DetailField label="Min Qty Order">
              {sku.min_quantity_ordered != null ? sku.min_quantity_ordered : "—"}
            </DetailField>
            <DetailField label="Priority">
              {sku.is_priority_item ? (
                <span style={{ padding: "2px 8px", borderRadius: "4px", fontSize: "11px", fontWeight: 600, background: "#FEE2E2", color: "#991B1B" }}>
                  Priority
                </span>
              ) : (
                "—"
              )}
            </DetailField>
            <DetailField label="Consumption">
              <span
                style={{
                  padding: "2px 8px",
                  borderRadius: "4px",
                  fontSize: "11px",
                  fontWeight: 600,
                  background: consumption === "absolute" ? "#DCFCE7" : "#FEF3C7",
                  color: consumption === "absolute" ? "#166534" : "#92400E",
                }}
              >
                {consumption === "absolute" ? "Absolute" : "Partial"}
              </span>
            </DetailField>
            <DetailField label="Unit of Procurement">
              {formatUnitLabel(sku.unit_of_procurement || "pieces")}
            </DetailField>
            {sku.volume_per_unit != null && (
              <DetailField label="Volume Per Unit">{sku.volume_per_unit}</DetailField>
            )}
            {sku.weight_per_unit != null && (
              <DetailField label="Weight Per Unit">{sku.weight_per_unit}</DetailField>
            )}
            {sku.length_per_unit != null && (
              <DetailField label="Length Per Unit">{sku.length_per_unit}</DetailField>
            )}
            {perUnit && (
              <DetailField label="Per-Unit UoM">
                {formatUnitLabel(sku.per_unit_uom || perUnit.uom)}
              </DetailField>
            )}
            {sku.discount_percent != null && (
              <DetailField label="Discount %">{Number(sku.discount_percent)}%</DetailField>
            )}
            <DetailField label="Services">
              {services.length > 0 ? services.join(", ") : "—"}
            </DetailField>
          </div>

          {sku.description ? (
            <div style={{ marginTop: "20px" }}>
              <div style={labelStyle}>Description</div>
              <div
                style={{
                  ...valueStyle,
                  marginTop: "6px",
                  padding: "12px",
                  background: "#F9FAFB",
                  borderRadius: "8px",
                  border: "1px solid #E5E7EB",
                  whiteSpace: "pre-wrap",
                  lineHeight: 1.5,
                }}
              >
                {sku.description}
              </div>
            </div>
          ) : (
            <div style={{ marginTop: "20px" }}>
              <div style={labelStyle}>Description</div>
              <div style={{ ...valueStyle, marginTop: "6px" }}>—</div>
            </div>
          )}
        </div>

        <div className="sku-form-modal-footer">
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "8px 16px",
              background: "#FFFFFF",
              color: "#344054",
              border: "1px solid #D0D5DD",
              borderRadius: "6px",
              cursor: "pointer",
              fontSize: "13px",
              fontWeight: 500,
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
