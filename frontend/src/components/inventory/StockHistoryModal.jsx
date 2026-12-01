import React from "react";
import { FiEye, FiX } from "react-icons/fi";

const overlayStyle = {
  position: "fixed",
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  background: "rgba(0,0,0,0.4)",
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  zIndex: 9999,
};

const modalStyle = {
  background: "#fff",
  borderRadius: "8px",
  width: "90%",
  maxWidth: "920px",
  maxHeight: "90vh",
  display: "flex",
  flexDirection: "column",
  boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
  overflow: "hidden",
};

const bodyStyle = {
  padding: "16px 20px",
  overflowY: "auto",
  flex: 1,
};

const tableStyle = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: "13px",
};

const thStyle = {
  textAlign: "left",
  padding: "10px 12px",
  borderBottom: "1px solid #E5E5E5",
  color: "#4B4B4B",
  fontWeight: 600,
  fontSize: "12px",
};

const tdStyle = {
  padding: "10px 12px",
  borderBottom: "1px solid #F3F4F6",
  color: "#1A1A1A",
};

const eyeBtnStyle = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: 28,
  height: 28,
  padding: 0,
  border: "1px solid #E5E5E5",
  borderRadius: 6,
  background: "#f9f9f9",
  cursor: "pointer",
  color: "#374151",
};

/** Resolve PO / internal-order link target from a stock_txns history row. */
export function getStockHistoryDetailTarget(item) {
  if (!item) return null;
  const reason = String(item.reason || "");
  const poId = item.po_id || item.meta?.po_id || null;
  if (
    poId &&
    (reason === "po_received" ||
      reason === "po_receipt" ||
      reason === "po_finalized" ||
      reason.startsWith("po_"))
  ) {
    return { kind: "po", id: poId };
  }
  if (
    item.ref_id &&
    (reason === "internal_order_shipped" || reason === "internal_order_received")
  ) {
    return { kind: "internal_order", id: item.ref_id };
  }
  return null;
}

export default function StockHistoryModal({
  open,
  skuName,
  history = [],
  loading = false,
  onClose,
  onViewDetails,
  canViewDetail,
}) {
  if (!open) return null;

  return (
    <div style={overlayStyle} onClick={onClose}>
      <div style={modalStyle} onClick={(e) => e.stopPropagation()}>
        <div className="crm-modal-header">
          <div className="crm-modal-header-center">
          <h2>Stock History: {skuName || "Item"}</h2>
        </div>
        <button
            type="button"
            className="crm-modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            <FiX />
          </button>
        </div>
        <div style={bodyStyle}>
          {loading ? (
            <div style={{ padding: "24px", textAlign: "center", color: "#4B4B4B" }}>Loading history…</div>
          ) : history.length === 0 ? (
            <div style={{ padding: "24px", textAlign: "center", color: "#4B4B4B" }}>
              No transaction history available
            </div>
          ) : (
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Date</th>
                  <th style={thStyle}>Change</th>
                  <th style={thStyle}>Reason</th>
                  <th style={thStyle}>Received By</th>
                  <th style={thStyle}>Action</th>
                </tr>
              </thead>
              <tbody>
                {history.map((item) => {
                  const target = getStockHistoryDetailTarget(item);
                  const showEye =
                    typeof onViewDetails === "function" &&
                    target &&
                    (typeof canViewDetail === "function" ? canViewDetail(target, item) : true);

                  return (
                  <tr key={item.id}>
                    <td style={tdStyle}>{new Date(item.created_at).toLocaleString()}</td>
                    <td
                      style={{
                        ...tdStyle,
                        color: Number(item.qty) >= 0 ? "#059669" : "#DC2626",
                        fontWeight: 600,
                      }}
                    >
                      {Number(item.qty) >= 0 ? "+" : ""}
                      {item.qty}
                    </td>
                    <td style={tdStyle}>{item.display_reason || item.reason || "-"}</td>
                    <td style={tdStyle}>{item.user_name || "-"}</td>
                    <td style={tdStyle}>
                      {showEye ? (
                        <button
                          type="button"
                          style={eyeBtnStyle}
                          title="View details"
                          aria-label="View details"
                          onClick={() => onViewDetails(item, target)}
                        >
                          <FiEye size={14} />
                        </button>
                      ) : (
                        "-"
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <div className="crm-modal-footer">
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "8px 16px",
              background: "#f9f9f9",
              border: "1px solid #E5E5E5",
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
