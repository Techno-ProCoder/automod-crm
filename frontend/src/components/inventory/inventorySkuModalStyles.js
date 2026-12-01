/** Shared inline styles for SKU add/edit modal (aligned with Tier 1 Inventory). */
export const skuModalStyles = {
  tabs: {
    display: "flex",
    gap: "0.5rem",
    marginBottom: "12px",
    borderBottom: "1px solid #E5E5E5"
  },
  tab: {
    padding: "8px 16px",
    fontSize: "13px",
    fontWeight: 500,
    color: "#4B4B4B",
    background: "transparent",
    border: "none",
    borderBottom: "2px solid transparent",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    gap: "6px"
  },
  activeTab: {
    color: "#FF7A00",
    borderBottom: "2px solid #FF7A00",
    fontWeight: 600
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
    padding: "20px",
    width: "90%",
    maxWidth: "600px",
    maxHeight: "90vh",
    overflowY: "auto",
    boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
    scrollbarWidth: "none",
    msOverflowStyle: "none"
  },
  modalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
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
