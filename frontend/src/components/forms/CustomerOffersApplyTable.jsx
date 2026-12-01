import React, { useMemo } from "react";
import CrmSkeleton from "../shared/CrmSkeleton";
import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";

const COLOR_DEDUCT = "#DC2626";
const COLOR_LEFT = "#16A34A";

/**
 * Small table: customer offers with Use ↔ Cancel (pending only, no API).
 * When actionsDisabled, no action buttons (pair with hideActionColumn on job form).
 * When queued: "Uses left" shows n - 1 = m (red deduction, green remainder).
 */
export default function CustomerOffersApplyTable({
  offers = [],
  appliedPending = [],
  onAppliedPendingChange,
  loading = false,
  actionsDisabled = false,
  /** Hide Action column (e.g. Add Job modal — actions only in billing modal) */
  hideActionColumn = false,
  tableTheme = {
    border: "#E5E5E5",
    headerBg: "#F3F4F6",
    textPrimary: "#1A1A1A",
    textSecondary: "#6B7280",
    primary: "#FF7A00",
    surface: "#FFFFFF",
  },
}) {
  const appliedIdSet = useMemo(
    () => new Set(appliedPending.map((a) => String(a.id))),
    [appliedPending]
  );

  const toggle = (co) => {
    if (actionsDisabled || hideActionColumn || typeof onAppliedPendingChange !== "function") return;
    const idStr = String(co.id);
    if (appliedIdSet.has(idStr)) {
      onAppliedPendingChange(appliedPending.filter((a) => String(a.id) !== idStr));
    } else {
      onAppliedPendingChange([
        ...appliedPending,
        { id: co.id, name: co.name || "Offer" },
      ]);
    }
  };

  const renderUsesLeft = (co, queued) => {
    const base = Math.max(0, Number(co.remaining ?? co.quantity ?? 1) || 0);
    if (queued) {
      const after = Math.max(0, base - 1);
      return (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
            flexWrap: "wrap",
            fontWeight: 600,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <span style={{ color: tableTheme.textPrimary }}>{base}</span>
          <span style={{ color: tableTheme.textSecondary }}> </span>
          <span style={{ color: COLOR_DEDUCT, fontWeight: 700 }}>-1</span>
          <span style={{ color: tableTheme.textSecondary }}> = </span>
          <span style={{ color: COLOR_LEFT }}>{after}</span>
        </span>
      );
    }
    return (
      <span style={{ color: COLOR_LEFT, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{base}</span>
    );
  };

  if (loading) {
    return (
      <CrmSkeleton name="customer-offers-apply-table" loading layout="customer-offers-apply-table">
        <div style={{ minHeight: 72, width: "100%" }} />
      </CrmSkeleton>
    );
  }

  if (!offers.length) {
    return (
      <div
        style={{
          fontSize: 12,
          color: tableTheme.textSecondary,
          padding: "10px 12px",
          background: tableTheme.surface,
          borderRadius: 6,
          border: `1px dashed ${tableTheme.border}`,
        }}
      >
        No unused offers on file for this customer.
      </div>
    );
  }

  const showAction = !hideActionColumn;

  return (
    <div className={TIER1_TABLE_SCROLL} style={{ overflowX: "auto", borderRadius: 8, border: `1px solid ${tableTheme.border}` }}>
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          fontSize: 12,
          background: tableTheme.surface,
        }}
      >
        <thead>
          <tr style={{ background: tableTheme.headerBg }}>
            <th
              style={{
                textAlign: "left",
                padding: "8px 10px",
                fontWeight: 700,
                color: tableTheme.textPrimary,
                borderBottom: `1px solid ${tableTheme.border}`,
              }}
            >
              Offer
            </th>
            <th
              style={{
                textAlign: "center",
                padding: "8px 10px",
                fontWeight: 700,
                color: tableTheme.textPrimary,
                borderBottom: `1px solid ${tableTheme.border}`,
                whiteSpace: "nowrap",
              }}
            >
              Uses left
            </th>
            {showAction && (
              <th
                style={{
                  textAlign: "right",
                  padding: "8px 10px",
                  fontWeight: 700,
                  color: tableTheme.textPrimary,
                  borderBottom: `1px solid ${tableTheme.border}`,
                  minWidth: 100,
                }}
              >
                Action
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {offers.map((co) => {
            const idStr = String(co.id);
            const queued = appliedIdSet.has(idStr);
            return (
              <tr key={idStr} style={{ borderBottom: `1px solid ${tableTheme.border}` }}>
                <td
                  style={{
                    padding: "8px 10px",
                    fontWeight: 600,
                    color: tableTheme.textPrimary,
                    verticalAlign: "middle",
                  }}
                >
                  {co.name || "Offer"}
                </td>
                <td
                  style={{
                    padding: "8px 10px",
                    textAlign: "center",
                    verticalAlign: "middle",
                  }}
                >
                  {renderUsesLeft(co, queued)}
                </td>
                {showAction && (
                  <td style={{ padding: "6px 10px", textAlign: "right", verticalAlign: "middle" }}>
                    {actionsDisabled ? (
                      queued ? (
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            color: tableTheme.primary,
                            background: `${tableTheme.primary}18`,
                            padding: "4px 10px",
                            borderRadius: 999,
                          }}
                        >
                          Queued
                        </span>
                      ) : (
                        <span style={{ fontSize: 11, color: tableTheme.textSecondary }}>—</span>
                      )
                    ) : queued ? (
                      <button
                        type="button"
                        onClick={() => toggle(co)}
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          padding: "6px 12px",
                          borderRadius: 6,
                          border: `1px solid ${tableTheme.border}`,
                          background: "#fff",
                          color: tableTheme.textPrimary,
                          cursor: "pointer",
                        }}
                      >
                        Cancel
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggle(co)}
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          padding: "6px 12px",
                          borderRadius: 6,
                          border: "none",
                          background: tableTheme.primary,
                          color: "#fff",
                          cursor: "pointer",
                        }}
                      >
                        Use
                      </button>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
