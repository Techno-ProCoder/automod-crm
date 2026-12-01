import React from "react";
import "../../components/internalOrders/InternalOrderDetailsModalLayout.css";
import {
  billFlowFromInternalOrder,
  buildOrderChangesSummary,
  formatInternalOrderTypeForBill,
  findRequestedApprovedForReceiptRow,
  billModalStatusStyle,
  getBillDeliveryChargesDisplay,
  getBillTaxAmountDisplay,
} from "../../utils/internalOrderBillDisplay";
import { formatStatusLabel } from "../../utils/formatStatusLabel";
import { formatLineDiscountLabel } from "../../utils/lineDiscountPricing";
import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";

const defaultPalette = {
  primary: "#FF7A00",
  textSecondary: "#4B4B4B",
  textPrimary: "#1A1A1A",
  success: "#059669",
};

/**
 * Shared body for Bill / Receipt modals (warehouse internal orders).
 * @param {object} props
 * @param {object} props.billData - order_receipts row
 * @param {object|null} props.internalOrder - internal_orders + items + locations (from GET receipt)
 * @param {(n: number) => string} props.formatMoney
 * @param {object} [props.palette] - primary, textSecondary, textPrimary, success
 * @param {(d: string|Date) => string} [props.formatOrderDate]
 */
export default function InternalOrderBillModalContent({
  billData,
  internalOrder,
  formatMoney,
  palette = defaultPalette,
  formatOrderDate,
}) {
  const p = { ...defaultPalette, ...palette };
  const flow = billFlowFromInternalOrder(internalOrder);
  const orderChanges = buildOrderChangesSummary(internalOrder);
  const typeLabel = formatInternalOrderTypeForBill(internalOrder);
  const tracking = internalOrder?.tracking_number;
  const fmtDate =
    formatOrderDate ||
    ((d) => {
      if (!d) return "—";
      try {
        return new Date(d).toLocaleDateString(undefined, {
          year: "numeric",
          month: "short",
          day: "numeric",
        });
      } catch {
        return "—";
      }
    });

  const taxAmount = getBillTaxAmountDisplay(billData, internalOrder);
  const deliveryCharges = getBillDeliveryChargesDisplay(billData, internalOrder);

  const subAfterLineDisc =
    billData?.subtotal != null ? Number(billData.subtotal) - Number(billData.discount_amount || 0) : null;

  const computedGrand =
    subAfterLineDisc != null
      ? Math.round((Math.max(0, subAfterLineDisc) + taxAmount + deliveryCharges.total) * 100) / 100
      : null;
  const storedGrand =
    internalOrder != null && internalOrder.total_amount != null && internalOrder.total_amount !== ""
      ? Number(internalOrder.total_amount)
      : Number(billData?.total_amount || 0);
  // Prefer computed so legacy receipts (tax omitted from stored total) still show correct grand total
  const displayGrand = computedGrand != null ? computedGrand : storedGrand;

  return (
    <div>
      <div style={{ marginBottom: "1rem", fontSize: "0.85rem", color: p.textSecondary, lineHeight: 1.5 }}>
        <strong>Receipt #:</strong> {billData.receipt_number}
        <br />
        {(internalOrder?.order_number || billData?.receipt_number?.replace(/^RCP-/, "")) && (
          <>
            <strong>Order #:</strong> {internalOrder?.order_number || billData?.receipt_number?.replace(/^RCP-/, "")}
            <br />
          </>
        )}
        {billData.reference_id || internalOrder?.id ? (
          <>
            <strong>Order ID:</strong>{" "}
            <span style={{ fontSize: "0.75rem", wordBreak: "break-all" }}>
              {internalOrder?.id || billData.reference_id}
            </span>
            <br />
          </>
        ) : null}
        {billData.sent_at && (
          <>
            <strong>Sent:</strong> {new Date(billData.sent_at).toLocaleString()}
            <br />
          </>
        )}
      </div>

      {internalOrder && (
        <div style={{ marginBottom: "1.25rem" }}>
          <h3
            style={{
              fontSize: "0.9rem",
              fontWeight: 700,
              margin: "0 0 0.75rem 0",
              color: p.textPrimary,
              borderBottom: `2px solid ${p.primary}`,
              paddingBottom: "0.5rem",
            }}
          >
            Order information
          </h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "1rem" }}>
            <div>
              <div style={{ fontSize: "0.75rem", color: p.textSecondary, marginBottom: "0.25rem", fontWeight: 600 }}>
                Warehouse
              </div>
              <div style={{ fontSize: "0.85rem", fontWeight: 600, color: p.textPrimary }}>
                {internalOrder.fulfilling_location?.name || "—"}
              </div>
            </div>
            <div>
              <div style={{ fontSize: "0.75rem", color: p.textSecondary, marginBottom: "0.25rem", fontWeight: 600 }}>
                Total amount
              </div>
              <div style={{ fontSize: "0.85rem", fontWeight: 700, color: p.primary }}>
                {formatMoney(displayGrand)}
              </div>
            </div>
            <div>
              <div style={{ fontSize: "0.75rem", color: p.textSecondary, marginBottom: "0.25rem", fontWeight: 600 }}>
                Status
              </div>
              <span style={billModalStatusStyle(internalOrder.status)}>
                {formatStatusLabel(internalOrder.status)}
              </span>
            </div>
            {internalOrder.priority ? (
              <div>
                <div style={{ fontSize: "0.75rem", color: p.textSecondary, marginBottom: "0.25rem", fontWeight: 600 }}>
                  Priority
                </div>
                <div
                  style={{
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    color: p.textPrimary,
                    textTransform: "capitalize",
                  }}
                >
                  {internalOrder.priority}
                </div>
              </div>
            ) : null}
            <div>
              <div style={{ fontSize: "0.75rem", color: p.textSecondary, marginBottom: "0.25rem", fontWeight: 600 }}>
                Created date
              </div>
              <div style={{ fontSize: "0.85rem", fontWeight: 600, color: p.textPrimary }}>
                {fmtDate(internalOrder.created_at)}
              </div>
            </div>
            <div>
              <div style={{ fontSize: "0.75rem", color: p.textSecondary, marginBottom: "0.25rem", fontWeight: 600 }}>
                Type
              </div>
              <div style={{ fontSize: "0.8rem", fontWeight: 600, color: p.textPrimary, lineHeight: 1.35 }}>{typeLabel}</div>
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <div style={{ fontSize: "0.75rem", color: p.textSecondary, marginBottom: "0.25rem", fontWeight: 600 }}>
                Order changes
              </div>
              <div
                style={{
                  fontSize: "0.8rem",
                  color: p.textPrimary,
                  whiteSpace: "pre-wrap",
                  lineHeight: 1.4,
                  background: "#FAFAFA",
                  border: "1px solid #E5E7EB",
                  borderRadius: 8,
                  padding: "8px 10px",
                }}
              >
                {orderChanges}
              </div>
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <div style={{ fontSize: "0.75rem", color: p.textSecondary, marginBottom: "0.25rem", fontWeight: 600 }}>
                Shipping track ID
              </div>
              <div style={{ fontSize: "0.85rem", fontWeight: 600, color: tracking ? p.primary : p.textSecondary }}>
                {tracking || "—"}
              </div>
            </div>
          </div>
        </div>
      )}

      {flow && (flow.from || flow.to) && (
        <div
          style={{
            display: "flex",
            gap: "10px",
            alignItems: "stretch",
            marginBottom: "1rem",
            flexWrap: "nowrap",
          }}
        >
          <div
            style={{
              flex: 1,
              minWidth: 0,
              background: "#F9FAFB",
              border: "1px solid #E5E7EB",
              borderRadius: 8,
              padding: "10px 12px",
            }}
          >
            <div style={{ fontSize: "0.7rem", fontWeight: 700, color: p.primary, marginBottom: 4 }}>FROM (Warehouse)</div>
            <div style={{ fontSize: "0.85rem", fontWeight: 600, color: p.textPrimary }}>{flow.from?.name || "—"}</div>
            {flow.from?.address && (
              <div style={{ fontSize: "0.75rem", color: "#6B7280", marginTop: 2 }}>{flow.from.address}</div>
            )}
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              color: p.primary,
              fontWeight: 700,
              fontSize: "0.75rem",
              flex: "0 0 auto",
              padding: "0 4px",
            }}
          >
            to
          </div>
          <div
            style={{
              flex: 1,
              minWidth: 0,
              background: "#F9FAFB",
              border: "1px solid #E5E7EB",
              borderRadius: 8,
              padding: "10px 12px",
            }}
          >
            <div style={{ fontSize: "0.7rem", fontWeight: 700, color: p.primary, marginBottom: 4 }}>
              TO (Branch / Location)
            </div>
            <div style={{ fontSize: "0.85rem", fontWeight: 600, color: p.textPrimary }}>{flow.to?.name || "—"}</div>
            {flow.to?.address && (
              <div style={{ fontSize: "0.75rem", color: "#6B7280", marginTop: 2 }}>{flow.to.address}</div>
            )}
          </div>
        </div>
      )}

      {billData.items_summary && billData.items_summary.length > 0 && (
        <div className={`iod-bill-items-table-wrap ${TIER1_TABLE_SCROLL}`} style={{ marginBottom: "1rem" }}>
          <table className="iod-bill-items-table">
            <thead>
              <tr style={{ background: p.primary, color: "#fff" }}>
                <th style={{ textAlign: "center", padding: "0.4rem", fontSize: "0.65rem", fontWeight: 700 }}>#</th>
                <th style={{ textAlign: "left", padding: "0.4rem", fontSize: "0.65rem", fontWeight: 700 }}>SKU</th>
                <th style={{ textAlign: "left", padding: "0.4rem", fontSize: "0.65rem", fontWeight: 700 }}>Item</th>
                <th style={{ textAlign: "right", padding: "0.4rem", fontSize: "0.65rem", fontWeight: 700 }}>Req.</th>
                <th style={{ textAlign: "right", padding: "0.4rem", fontSize: "0.65rem", fontWeight: 700 }}>Appr.</th>
                <th style={{ textAlign: "right", padding: "0.4rem", fontSize: "0.65rem", fontWeight: 700 }}>Qty (bill)</th>
                <th style={{ textAlign: "right", padding: "0.4rem", fontSize: "0.65rem", fontWeight: 700 }}>Rate</th>
                <th style={{ textAlign: "right", padding: "0.4rem", fontSize: "0.65rem", fontWeight: 700 }}>Discount</th>
                <th style={{ textAlign: "right", padding: "0.4rem", fontSize: "0.65rem", fontWeight: 700 }}>Before</th>
                <th style={{ textAlign: "right", padding: "0.4rem", fontSize: "0.65rem", fontWeight: 700 }}>Disc amt</th>
                <th style={{ textAlign: "right", padding: "0.4rem", fontSize: "0.65rem", fontWeight: 700 }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {billData.items_summary.map((row, idx) => {
                const qty = Number(row.qty || 0);
                const rate = Number(row.rate || 0);
                const discType = row.discount_type === "flat" ? "flat" : "percent";
                const discValue =
                  row.discount_value != null && row.discount_value !== ""
                    ? Number(row.discount_value)
                    : (row.discount_percent != null ? Number(row.discount_percent) : 0);
                const linePre = row.line_total_before != null ? Number(row.line_total_before) : qty * rate;
                const disc = row.line_discount != null ? Number(row.line_discount) : 0;
                const total = row.total != null ? Number(row.total) : linePre - disc;
                const { requested, approved } = findRequestedApprovedForReceiptRow(row, internalOrder);
                return (
                  <tr key={idx} style={{ borderBottom: "1px solid #EEE", background: idx % 2 ? "#FAFAFA" : "transparent" }}>
                    <td style={{ padding: "0.45rem", fontSize: "0.72rem", textAlign: "center" }}>{idx + 1}</td>
                    <td style={{ padding: "0.45rem", fontSize: "0.72rem", fontWeight: 600, color: p.primary }}>
                      {row.sku_code || "—"}
                    </td>
                    <td style={{ padding: "0.45rem", fontSize: "0.72rem" }}>{row.item_name || "—"}</td>
                    <td style={{ padding: "0.45rem", fontSize: "0.72rem", textAlign: "right" }}>{requested}</td>
                    <td style={{ padding: "0.45rem", fontSize: "0.72rem", textAlign: "right" }}>{approved}</td>
                    <td style={{ padding: "0.45rem", fontSize: "0.72rem", textAlign: "right" }}>{qty}</td>
                    <td style={{ padding: "0.45rem", fontSize: "0.72rem", textAlign: "right" }}>{formatMoney(rate)}</td>
                    <td style={{ padding: "0.45rem", fontSize: "0.72rem", textAlign: "right" }}>
                      {formatLineDiscountLabel(discType, discValue, formatMoney)}
                    </td>
                    <td style={{ padding: "0.45rem", fontSize: "0.72rem", textAlign: "right" }}>{formatMoney(linePre)}</td>
                    <td
                      style={{
                        padding: "0.45rem",
                        fontSize: "0.72rem",
                        textAlign: "right",
                        color: disc > 0 ? p.success : undefined,
                      }}
                    >
                      {disc > 0 ? formatMoney(disc) : "—"}
                    </td>
                    <td style={{ padding: "0.45rem", fontSize: "0.72rem", textAlign: "right", fontWeight: 600 }}>
                      {formatMoney(total)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ borderTop: "1px solid #E5E5E5", paddingTop: "0.75rem" }}>
        {billData.subtotal != null && (
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "0.25rem" }}>
            <span>Subtotal (before line discounts)</span>
            <span>{formatMoney(Number(billData.subtotal))}</span>
          </div>
        )}
        {billData.discount_amount != null && Number(billData.discount_amount) > 0 && (
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: "0.85rem",
              marginBottom: "0.25rem",
              color: p.success,
            }}
          >
            <span>Line discounts</span>
            <span>-{formatMoney(Number(billData.discount_amount))}</span>
          </div>
        )}
        {subAfterLineDisc != null && (
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "0.25rem" }}>
            <span>Subtotal after line discounts</span>
            <span>{formatMoney(Math.max(0, subAfterLineDisc))}</span>
          </div>
        )}
        {taxAmount > 0 && (
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: "0.85rem",
              marginBottom: "0.25rem",
              color: p.textPrimary,
              fontWeight: 600,
            }}
          >
            <span>Tax</span>
            <span>+{formatMoney(taxAmount)}</span>
          </div>
        )}
        {deliveryCharges.total > 0 && (
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 12,
              fontSize: "0.85rem",
              marginBottom: "0.25rem",
              padding: "8px 10px",
              background: "#FFFBEB",
              border: "1px solid #FDE68A",
              borderRadius: 6,
              color: "#92400E",
              fontWeight: 600,
            }}
          >
            <span style={{ lineHeight: 1.35 }}>
              Delivery charges
              <span
                style={{
                  display: "block",
                  fontSize: "0.7rem",
                  fontWeight: 500,
                  color: p.textSecondary,
                  marginTop: 2,
                }}
              >
                Shipping, special order fees and priority surcharge
              </span>
            </span>
            <span style={{ color: p.primary, flexShrink: 0 }}>+{formatMoney(deliveryCharges.total)}</span>
          </div>
        )}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: "1rem",
            fontWeight: 700,
            marginTop: "0.5rem",
            padding: "10px 12px",
            background: p.primary,
            color: "#fff",
            borderRadius: 6,
          }}
        >
          <span>Grand total</span>
          <span>{formatMoney(displayGrand)}</span>
        </div>
      </div>
    </div>
  );
}
