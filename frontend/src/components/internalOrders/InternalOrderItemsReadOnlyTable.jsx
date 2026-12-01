import React from "react";

import { isWarehouseAddedLine, WarehouseAddedLineMark } from "./WarehouseAddedLineMark";

import {
  calcInternalOrderLinePricing,
  summarizeInternalOrderPricing,
} from "../../utils/internalOrderBillDisplay";
import { formatLineDiscountLabel } from "../../utils/lineDiscountPricing";

import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";



const thBase = {

  padding: "0.4rem",

  fontSize: "0.65rem",

  fontWeight: 700,

  whiteSpace: "nowrap",

  textAlign: "left",

};



const tdBase = {

  padding: "0.45rem",

  fontSize: "0.72rem",

};



/**

 * Read-only line items table for Tier 1 / 2 / 3 warehouse order modals.

 * Layout/spacing matches InternalOrderBillModalContent (full width, compact cells).

 */

export default function InternalOrderItemsReadOnlyTable({

  order,

  formatCurrency,

  theme = "orange",

  showFooter = true,

  showFinancialColumns = true,

}) {

  const items = order?.internal_order_items || [];

  const isOrange = theme === "orange";



  if (!items.length) {

    return (

      <div style={{ textAlign: "center", padding: "1rem", color: "#4B4B4B" }}>

        No items found

      </div>

    );

  }



  const totals = summarizeInternalOrderPricing(order, items);



  const thOrange = {

    ...thBase,

    color: "#fff",

  };



  const thNeutral = {

    ...thBase,

    color: "#4B4B4B",

    fontWeight: 600,

  };



  const th = isOrange ? thOrange : thNeutral;

  const thR = (extra = {}) => ({ ...th, textAlign: "right", ...extra });



  return (

    <div className={`iod-items-table-wrap ${TIER1_TABLE_SCROLL}`}>

      <table

        className={`iod-internal-order-items-table${isOrange ? " iod-internal-order-items-table--orange" : ""}`}

      >

        <thead>

          <tr style={isOrange ? undefined : { borderBottom: "2px solid #E5E5E5", background: "#F9FAFB" }}>

            <th style={th}>SKU</th>

            <th style={th}>Item</th>

            <th style={thR()}>Requested</th>

            <th style={thR()}>Approved</th>

            {showFinancialColumns && (
              <>
                <th style={thR()}>Unit Cost</th>

                <th style={thR()}>Discount</th>

                <th style={thR()}>Discount Amt</th>

                <th style={thR()}>Tax %</th>

                <th style={thR()}>Tax Amt</th>

                <th style={thR()}>Total</th>
              </>
            )}

          </tr>

        </thead>

        <tbody>

          {items.map((item, idx) => {

            const p = calcInternalOrderLinePricing(item);

            return (

              <tr

                key={item.id || idx}

                className={isWarehouseAddedLine(item) ? "iod-line--warehouse-added" : undefined}

                style={{

                  borderBottom: isOrange ? "1px solid #FFD4A8" : "1px solid #EEE",

                  background: isWarehouseAddedLine(item) ? undefined : idx % 2 && !isOrange ? "#FAFAFA" : undefined,

                }}

              >

                <td

                  style={{

                    ...tdBase,

                    fontWeight: 600,

                    color: isOrange ? "#FF7A00" : "#1A1A1A",

                  }}

                >

                  {item.skus?.code || "N/A"}

                </td>

                <td style={{ ...tdBase, color: "#1A1A1A" }}>

                  <span style={{ display: "block" }}>{item.skus?.name || "N/A"}</span>

                  {isWarehouseAddedLine(item) ? <WarehouseAddedLineMark compact={!isOrange} /> : null}

                </td>

                <td style={{ ...tdBase, textAlign: "right", fontWeight: 600 }}>{p.qty}</td>

                <td style={{ ...tdBase, textAlign: "right" }}>{item.approved_qty ?? "—"}</td>

                {showFinancialColumns && (
                  <>
                    <td style={{ ...tdBase, textAlign: "right", color: "#4B4B4B" }}>

                      {formatCurrency(p.unitCost)}

                    </td>

                    <td style={{ ...tdBase, textAlign: "right", color: "#4B4B4B" }}>
                      {formatLineDiscountLabel(p.discountType, p.discountValue, formatCurrency)}
                    </td>

                    <td

                      style={{

                        ...tdBase,

                        textAlign: "right",

                        color: p.discountAmt > 0 ? "#059669" : "#4B4B4B",

                      }}

                    >

                      {p.discountAmt > 0 ? `-${formatCurrency(p.discountAmt)}` : "—"}

                    </td>

                    <td style={{ ...tdBase, textAlign: "right", color: "#4B4B4B" }}>

                      {p.taxRate > 0 ? `${p.taxRate}%` : "0%"}

                    </td>

                    <td style={{ ...tdBase, textAlign: "right" }}>

                      {p.taxAmt > 0 ? formatCurrency(p.taxAmt) : "—"}

                    </td>

                    <td

                      style={{

                        ...tdBase,

                        textAlign: "right",

                        fontWeight: 700,

                        color: isOrange ? "#FF7A00" : "#1A1A1A",

                      }}

                    >

                      {formatCurrency(p.lineTotal)}

                    </td>
                  </>
                )}

              </tr>

            );

          })}

        </tbody>

        {showFooter && showFinancialColumns && (

          <tfoot>

            <tr style={{ borderTop: isOrange ? "1px solid #FFD4A8" : "1px solid #E5E5E5" }}>

              <td colSpan={5} style={{ ...tdBase, fontWeight: 600, textAlign: "right" }}>

                Subtotal

              </td>

              <td colSpan={5} style={{ ...tdBase, fontWeight: 600, textAlign: "right" }}>

                {formatCurrency(totals.subtotalBefore)}

              </td>

            </tr>

            {totals.totalDiscount > 0 && (

              <tr style={!isOrange ? { background: "#F0FDF4" } : undefined}>

                <td

                  colSpan={5}

                  style={{ ...tdBase, fontWeight: 600, textAlign: "right", color: "#059669" }}

                >

                  Total discount

                </td>

                <td

                  colSpan={5}

                  style={{ ...tdBase, fontWeight: 600, textAlign: "right", color: "#059669" }}

                >

                  -{formatCurrency(totals.totalDiscount)}

                </td>

              </tr>

            )}

            {totals.totalTax > 0 && (

              <tr>

                <td

                  colSpan={5}

                  style={{ ...tdBase, fontWeight: 600, textAlign: "right", color: "#4B4B4B" }}

                >

                  Total tax

                </td>

                <td

                  colSpan={5}

                  style={{ ...tdBase, fontWeight: 600, textAlign: "right", color: "#4B4B4B" }}

                >

                  {formatCurrency(totals.totalTax)}

                </td>

              </tr>

            )}

            {(totals.shipping > 0 || totals.other > 0) && (

              <tr>

                <td colSpan={5} style={{ ...tdBase, textAlign: "right", color: "#4B4B4B" }}>

                  Shipping / Other

                </td>

                <td colSpan={5} style={{ ...tdBase, textAlign: "right", color: "#4B4B4B" }}>

                  {formatCurrency(totals.shipping + totals.other)}

                </td>

              </tr>

            )}

            {totals.priorityCharge > 0 && (

              <tr style={{ background: "#FEF3C7" }}>

                <td

                  colSpan={5}

                  style={{ ...tdBase, fontWeight: 600, textAlign: "right", color: "#D97706" }}

                >

                  Priority charge

                </td>

                <td

                  colSpan={5}

                  style={{ ...tdBase, fontWeight: 600, textAlign: "right", color: "#D97706" }}

                >

                  +{formatCurrency(totals.priorityCharge)}

                </td>

              </tr>

            )}

            <tr style={{ borderTop: "2px solid #FF7A00" }}>

              <td colSpan={5} style={{ ...tdBase, fontWeight: 700, textAlign: "right" }}>

                Grand total

              </td>

              <td

                colSpan={5}

                style={{ ...tdBase, fontWeight: 700, textAlign: "right", color: "#FF7A00", fontSize: "0.8rem" }}

              >

                {formatCurrency(order?.total_amount ?? totals.grandTotal)}

              </td>

            </tr>

          </tfoot>

        )}

      </table>

    </div>

  );

}
