import React, { useState, useEffect, useCallback, useRef } from "react";
import { FiTrendingDown, FiPlus, FiRefreshCw, FiEdit2, FiTrash2, FiX, FiUpload, FiFile } from "react-icons/fi";
import ModalHeader from "../shared/ModalHeader";
import { companyExpensesAPI } from "../../services/api";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import { showSuccess, showError } from "../shared/NotificationContainer";
import CrmSkeleton from "../shared/CrmSkeleton";
import { TIER1_TABLE_SCROLL, TIER1_CARD_GRID } from "../../utils/tier1Responsive";
import { moneyNumericProps } from "../../utils/numberInput";

const CATEGORIES = [
  { value: "utilities", label: "Utilities (electricity, water, etc.)" },
  { value: "rent", label: "Rent / lease" },
  { value: "supplies", label: "Supplies & consumables" },
  { value: "equipment", label: "Equipment & tools" },
  { value: "marketing", label: "Marketing" },
  { value: "services", label: "Professional services" },
  { value: "other", label: "Other" },
];

const PAYMENT_METHODS = ["cash", "card", "bank_transfer", "cheque", "other"];

const BILL_ACCEPT_INPUT =
  ".pdf,application/pdf,image/jpeg,image/jpg,image/png,image/webp,image/gif";
const BILL_MAX_BYTES = 15 * 1024 * 1024;

function isAllowedBillFile(file) {
  if (!file || file.size > BILL_MAX_BYTES) return false;
  const t = (file.type || "").toLowerCase();
  if (
    t === "application/pdf" ||
    t === "image/jpeg" ||
    t === "image/jpg" ||
    t === "image/png" ||
    t === "image/webp" ||
    t === "image/gif"
  ) {
    return true;
  }
  const n = (file.name || "").toLowerCase();
  return /\.(pdf|jpe?g|png|gif|webp)$/.test(n);
}

function formatFileSize(bytes) {
  if (bytes == null || Number.isNaN(bytes)) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const styles = {
  section: { marginTop: 8 },
  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 18, fontWeight: 700, color: "#1A1A1A", margin: 0 },
  sectionSubtitle: { fontSize: 12, color: "#6B7280", margin: "4px 0 0 0" },
  addButton: {
    background: "#FF7A00",
    color: "#fff",
    padding: "6px 12px",
    borderRadius: 6,
    border: "none",
    fontWeight: 600,
    display: "flex",
    alignItems: "center",
    gap: 6,
    cursor: "pointer",
    fontSize: 12,
    height: 34,
  },
  filters: { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 12 },
  select: {
    padding: "8px 10px",
    borderRadius: 6,
    border: "1px solid #E5E5E5",
    fontSize: 13,
    background: "#fff",
    minWidth: 180,
  },
  tableContainer: {
    background: "#fff",
    borderRadius: 8,
    border: "1px solid #E5E5E5",
    overflow: "auto",
  },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  th: {
    textAlign: "left",
    padding: "10px 12px",
    borderBottom: "1px solid #E5E5E5",
    color: "#6B7280",
    fontWeight: 600,
    fontSize: 11,
    textTransform: "uppercase",
    whiteSpace: "nowrap",
  },
  td: { padding: "10px 12px", borderBottom: "1px solid #F3F4F6", verticalAlign: "top" },
  tr: {},
  noData: {
    padding: 40,
    textAlign: "center",
    color: "#6B7280",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 8,
  },
  iconBtn: {
    background: "none",
    border: "none",
    cursor: "pointer",
    padding: 4,
    color: "#6B7280",
    borderRadius: 4,
  },
  modalOverlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,0.45)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10050,
    padding: 16,
  },
  modal: {
    background: "#fff",
    borderRadius: 10,
    width: "100%",
    maxWidth: 520,
    maxHeight: "90vh",
    overflow: "auto",
    boxShadow: "0 20px 40px rgba(0,0,0,0.15)",
  },
  modalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 20px",
    borderBottom: "1px solid #E5E5E5",
  },
  modalTitle: { margin: 0, fontSize: 16, fontWeight: 700 },
  modalBody: { padding: 20, display: "flex", flexDirection: "column", gap: 14 },
  label: { fontSize: 12, fontWeight: 600, color: "#374151" },
  input: {
    padding: "8px 10px",
    borderRadius: 6,
    border: "1px solid #E5E5E5",
    fontSize: 13,
    width: "100%",
    boxSizing: "border-box",
  },
  textarea: {
    padding: "8px 10px",
    borderRadius: 6,
    border: "1px solid #E5E5E5",
    fontSize: 13,
    minHeight: 72,
    width: "100%",
    boxSizing: "border-box",
    resize: "vertical",
    fontFamily: "inherit",
  },
  formActions: {
    display: "flex",
    gap: 8,
    justifyContent: 'center',
    padding: "14px 20px",
    borderTop: "1px solid #E5E5E5",
  },
  secondaryButton: {
    padding: "8px 14px",
    background: "#fff",
    color: "#6B7280",
    border: "1px solid #E5E5E5",
    borderRadius: 6,
    fontWeight: 600,
    cursor: "pointer",
    fontSize: 13,
  },
  primaryButton: {
    padding: "8px 14px",
    background: "#FF7A00",
    color: "#fff",
    border: "none",
    borderRadius: 6,
    fontWeight: 600,
    cursor: "pointer",
    fontSize: 13,
  },
  billDropZone: {
    border: "2px dashed #D0D5DD",
    borderRadius: 10,
    padding: "22px 16px 18px",
    textAlign: "center",
    background: "#FFFFFF",
    transition: "border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease",
    position: "relative",
  },
  billDropZoneActive: {
    borderColor: "#FF7A00",
    background: "#FFFBF5",
    boxShadow: "0 0 0 3px rgba(255, 122, 0, 0.12)",
  },
  billDropHint: { fontSize: 13, color: "#374151", margin: "10px 0 2px 0", fontWeight: 600 },
  billDropSub: { fontSize: 12, color: "#9CA3AF", margin: "0 0 12px 0" },
  billChooseBtn: {
    padding: "8px 18px",
    background: "#FFFFFF",
    color: "#FF7A00",
    border: "1px solid #FF7A00",
    borderRadius: 8,
    fontWeight: 600,
    fontSize: 13,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
  },
  billChosenRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 14,
    padding: "10px 12px",
    background: "#ECFDF5",
    borderRadius: 8,
    border: "1px solid #A7F3D0",
    textAlign: "left",
  },
  billChosenName: { fontSize: 13, color: "#065F46", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 },
  billChosenMeta: { fontSize: 11, color: "#059669", marginTop: 2 },
  billClearLink: {
    background: "none",
    border: "none",
    color: "#DC2626",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
    flexShrink: 0,
    padding: "4px 6px",
  },
  billEditActions: {
    display: "flex",
    flexWrap: "wrap",
    gap: 10,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
};

/**
 * @param {object} props
 * @param {string|null} props.restrictToLocationId — Tier 3: staff location UUID; backend enforces the same.
 * @param {boolean} props.showLocationFilter — Tier 1/2: show location dropdown to filter list / assign new rows.
 * @param {{ id: string, name: string, branch_code?: string }[]} props.locations — For filter & create location pick.
 * @param {string} [props.locationLabel] — Human-readable location when restricted (subtitle).
 */
export default function BillingExpensesTab({
  restrictToLocationId = null,
  showLocationFilter = false,
  locations = [],
  locationLabel = "",
}) {
  const { formatMoney } = useCompanyLocale();
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterLocationId, setFilterLocationId] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({
    title: "",
    description: "",
    category: "other",
    amount: "",
    expense_date: new Date().toISOString().split("T")[0],
    payment_method: "cash",
    location_id: "",
    billHasFile: false,
  });
  const [draftBillFile, setDraftBillFile] = useState(null);
  const [uploadingBill, setUploadingBill] = useState(false);
  const [billUploadRowId, setBillUploadRowId] = useState(null);
  const [billAttachDragActive, setBillAttachDragActive] = useState(false);
  const rowBillFileInputRef = useRef(null);
  const createBillInputRef = useRef(null);
  const editBillInputRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const params = {};
      if (!restrictToLocationId && filterLocationId) params.location_id = filterLocationId;
      const res = await companyExpensesAPI.list(params);
      if (res.success) setExpenses(res.expenses || []);
      else showError("Error", res.message || "Failed to load expenses");
    } catch (e) {
      console.error(e);
      showError("Error", e.response?.data?.message || "Failed to load expenses");
    } finally {
      setLoading(false);
    }
  }, [restrictToLocationId, filterLocationId]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setBillAttachDragActive(false);
    setDraftBillFile(null);
    setEditingId(null);
    setForm({
      title: "",
      description: "",
      category: "other",
      amount: "",
      expense_date: new Date().toISOString().split("T")[0],
      payment_method: "cash",
      location_id:
        restrictToLocationId ||
        filterLocationId ||
        (locations.length === 1 ? locations[0].id : ""),
      billHasFile: false,
    });
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setBillAttachDragActive(false);
    setDraftBillFile(null);
    setEditingId(row.id);
    setForm({
      title: row.title || "",
      description: row.description || "",
      category: row.category || "other",
      amount: String(row.amount ?? ""),
      expense_date: row.expense_date || new Date().toISOString().split("T")[0],
      payment_method: row.payment_method || "cash",
      location_id: row.location_id || "",
      billHasFile: !!(row.bill_file_name || row.bill_file_path),
    });
    setModalOpen(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    const title = form.title.trim();
    const amt = parseFloat(form.amount);
    if (!title) {
      showError("Validation", "Please enter a title.");
      return;
    }
    if (Number.isNaN(amt) || amt < 0) {
      showError("Validation", "Please enter a valid amount.");
      return;
    }
    if (!form.expense_date) {
      showError("Validation", "Please select a date.");
      return;
    }
    if (!restrictToLocationId && !form.location_id) {
      showError("Validation", "Please select a location.");
      return;
    }

    const payload = {
      title,
      description: form.description.trim() || null,
      category: form.category || null,
      amount: amt,
      expense_date: form.expense_date,
      payment_method: form.payment_method || null,
    };
    if (!restrictToLocationId) payload.location_id = form.location_id;

    try {
      setSaving(true);
      if (editingId) {
        const res = await companyExpensesAPI.update(editingId, payload);
        if (res.success) {
          showSuccess("Saved", "Expense updated.");
          setModalOpen(false);
          load();
        } else showError("Error", res.message || "Update failed");
      } else {
        const res = await companyExpensesAPI.create(payload);
        if (res.success) {
          const newId = res.expense?.id;
          if (newId && draftBillFile) {
            try {
              setUploadingBill(true);
              await companyExpensesAPI.uploadBill(newId, draftBillFile);
            } catch (upErr) {
              showError(
                "Bill upload",
                upErr.response?.data?.message || "Expense saved but the bill file could not be uploaded."
              );
            } finally {
              setUploadingBill(false);
            }
          }
          setDraftBillFile(null);
          showSuccess("Saved", "Expense recorded.");
          setModalOpen(false);
          load();
        } else showError("Error", res.message || "Could not create expense");
      }
    } catch (err) {
      showError("Error", err.response?.data?.message || "Request failed");
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async (row) => {
    if (!window.confirm(`Delete expense "${row.title}"?`)) return;
    try {
      const res = await companyExpensesAPI.remove(row.id);
      if (res.success) {
        showSuccess("Deleted", "Expense removed.");
        load();
      } else showError("Error", res.message || "Delete failed");
    } catch (err) {
      showError("Error", err.response?.data?.message || "Delete failed");
    }
  };

  const viewBill = async (id) => {
    try {
      const response = await companyExpensesAPI.downloadBillFile(id);
      const type = response.headers["content-type"] || "application/octet-stream";
      const blob = new Blob([response.data], { type });
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    } catch (err) {
      const msg = err.response?.data?.message;
      if (err.response?.data instanceof Blob) {
        try {
          const t = await err.response.data.text();
          const j = JSON.parse(t);
          showError("Error", j.message || "Could not open bill");
        } catch {
          showError("Error", "Could not open bill");
        }
      } else {
        showError("Error", msg || "Could not open bill");
      }
    }
  };

  const triggerRowBillUpload = (rowId) => {
    setBillUploadRowId(rowId);
    rowBillFileInputRef.current?.click();
  };

  const onRowBillFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    const targetId = billUploadRowId;
    setBillUploadRowId(null);
    if (!file || !targetId) return;
    try {
      setUploadingBill(true);
      const up = await companyExpensesAPI.uploadBill(targetId, file);
      if (up.success) {
        showSuccess("Uploaded", "Bill saved (stored compressed on the server).");
        load();
      } else showError("Error", up.message || "Upload failed");
    } catch (err) {
      showError("Error", err.response?.data?.message || "Upload failed");
    } finally {
      setUploadingBill(false);
    }
  };

  const assignDraftBillFile = (file) => {
    if (!file) {
      setDraftBillFile(null);
      return;
    }
    if (file.size > BILL_MAX_BYTES) {
      showError("File too large", "Maximum bill size is 15MB.");
      return;
    }
    if (!isAllowedBillFile(file)) {
      showError("Invalid file", "Use a PDF or image (JPEG, PNG, WebP, GIF).");
      return;
    }
    setDraftBillFile(file);
  };

  const uploadBillForEdit = async (file) => {
    if (!file || !editingId) return;
    if (file.size > BILL_MAX_BYTES) {
      showError("File too large", "Maximum bill size is 15MB.");
      return;
    }
    if (!isAllowedBillFile(file)) {
      showError("Invalid file", "Use a PDF or image (JPEG, PNG, WebP, GIF).");
      return;
    }
    try {
      setUploadingBill(true);
      const up = await companyExpensesAPI.uploadBill(editingId, file);
      if (up.success) {
        showSuccess("Uploaded", "Bill saved (stored compressed on the server).");
        setForm((f) => ({ ...f, billHasFile: true }));
        load();
      } else showError("Error", up.message || "Upload failed");
    } catch (err) {
      showError("Error", err.response?.data?.message || "Upload failed");
    } finally {
      setUploadingBill(false);
    }
  };

  const onEditModalBillInputChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    await uploadBillForEdit(file);
  };

  const totalAmount = expenses.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);

  return (
    <div style={styles.section}>
      <input
        ref={rowBillFileInputRef}
        type="file"
        accept=".pdf,application/pdf,image/jpeg,image/png,image/webp,image/gif"
        style={{ display: "none" }}
        onChange={onRowBillFileChange}
      />
      <div style={styles.sectionHeader}>
        <div>
          <h2 style={styles.sectionTitle}>Company expenses</h2>
          <p style={styles.sectionSubtitle}>
            Record operational spend (utilities, purchases, services). These are not customer invoices.
            {locationLabel ? ` ${locationLabel}` : ""}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button type="button" onClick={load} style={{ ...styles.secondaryButton, display: "flex", alignItems: "center", gap: 6 }}>
            <FiRefreshCw size={14} /> Refresh
          </button>
          <button type="button" onClick={openCreate} style={styles.addButton}>
            <FiPlus size={14} /> Add expense
          </button>
        </div>
      </div>

          {showLocationFilter && (
        <div style={styles.filters}>
          <label style={{ ...styles.label, alignSelf: "center" }}>Location</label>
          <select
            style={styles.select}
            value={filterLocationId}
            onChange={(e) => setFilterLocationId(e.target.value)}
          >
            <option value="">All locations</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name}
                {loc.branch_code ? ` (${loc.branch_code})` : ""}
              </option>
            ))}
          </select>
          {locations.length === 0 && (
            <span style={{ fontSize: 12, color: "#B45309" }}>Loading company locations…</span>
          )}
        </div>
      )}

      <div style={{ ...styles.filters, marginBottom: 16 }}>
        <span style={{ fontSize: 13, color: "#374151" }}>
          <strong>{expenses.length}</strong> entries · Total <strong style={{ color: "#FF7A00" }}>{formatMoney(totalAmount)}</strong>
        </span>
      </div>

      <div className={TIER1_TABLE_SCROLL} style={styles.tableContainer}>
        {loading ? (
          <div style={{ padding: 24 }}>
            <CrmSkeleton name="billing-expenses" loading layout="tier1-inline-bar">
              <div style={{ minHeight: 160 }} />
            </CrmSkeleton>
          </div>
        ) : expenses.length === 0 ? (
          <div style={styles.noData}>
            <FiTrendingDown size={36} color="#D1D5DB" />
            <span>No expenses yet</span>
            <span style={{ fontSize: 12 }}>Use &quot;Add expense&quot; to log electricity, supplies, equipment, and other costs.</span>
          </div>
        ) : (
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Date</th>
                {!restrictToLocationId && <th style={styles.th}>Location</th>}
                <th style={styles.th}>Title</th>
                <th style={styles.th}>Category</th>
                <th style={styles.th}>Amount</th>
                <th style={styles.th}>Payment</th>
                <th style={styles.th}>Notes</th>
                <th style={styles.th}>Bill</th>
                <th style={styles.th} />
              </tr>
            </thead>
            <tbody>
              {expenses.map((row, i) => (
                <tr key={row.id} style={{ background: i % 2 === 0 ? "#fff" : "#F9FAFB" }}>
                  <td style={styles.td}>
                    {row.expense_date
                      ? new Date(row.expense_date + "T12:00:00").toLocaleDateString(undefined, {
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                        })
                      : "—"}
                  </td>
                  {!restrictToLocationId && (
                    <td style={styles.td}>{row.locations?.name || "—"}</td>
                  )}
                  <td style={styles.td}>
                    <strong style={{ color: "#111827" }}>{row.title}</strong>
                  </td>
                  <td style={styles.td}>
                    {CATEGORIES.find((c) => c.value === row.category)?.label || row.category || "—"}
                  </td>
                  <td style={styles.td}>
                    <strong style={{ color: "#DC2626" }}>{formatMoney(parseFloat(row.amount) || 0)}</strong>
                  </td>
                  <td style={styles.td}>{row.payment_method || "—"}</td>
                  <td style={styles.td}>
                    <div style={{ maxWidth: 220, fontSize: 12, color: "#6B7280" }}>
                      {row.description || "—"}
                    </div>
                  </td>
                  <td style={styles.td}>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
                      {row.bill_file_name ? (
                        <button
                          type="button"
                          onClick={() => viewBill(row.id)}
                          style={{
                            ...styles.secondaryButton,
                            padding: "4px 8px",
                            fontSize: 11,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          <FiFile size={12} /> View
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => triggerRowBillUpload(row.id)}
                        disabled={uploadingBill}
                        style={{
                          ...styles.secondaryButton,
                          padding: "4px 8px",
                          fontSize: 11,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          opacity: uploadingBill ? 0.6 : 1,
                        }}
                      >
                        <FiUpload size={12} /> {row.bill_file_name ? "Replace" : "Upload bill"}
                      </button>
                    </div>
                  </td>
                  <td style={styles.td}>
                    <div style={{ display: "flex", gap: 4 }}>
                      <button type="button" style={styles.iconBtn} title="Edit" onClick={() => openEdit(row)}>
                        <FiEdit2 size={16} />
                      </button>
                      <button type="button" style={{ ...styles.iconBtn, color: "#DC2626" }} title="Delete" onClick={() => onDelete(row)}>
                        <FiTrash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {modalOpen && (
        <div style={styles.modalOverlay} onMouseDown={(e) => e.target === e.currentTarget && setModalOpen(false)}>
          <div style={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
            <ModalHeader
              variant="bordered"
              title={editingId ? "Edit expense" : "Add expense"}
              onBack={() => setModalOpen(false)}
            />
            <form onSubmit={submit}>
              <div style={styles.modalBody}>
                {!restrictToLocationId && (
                  <div>
                    <label style={styles.label}>Location *</label>
                    <select
                      style={{ ...styles.input, marginTop: 6 }}
                      value={form.location_id}
                      onChange={(e) => setForm((f) => ({ ...f, location_id: e.target.value }))}
                      required
                    >
                      <option value="">Select location</option>
                      {locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name}
                          {loc.branch_code ? ` (${loc.branch_code})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label style={styles.label}>Title *</label>
                  <input
                    style={{ ...styles.input, marginTop: 6 }}
                    value={form.title}
                    onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="e.g. Electricity bill, New pressure washer"
                    maxLength={200}
                  />
                </div>
                <div>
                  <label style={styles.label}>Category</label>
                  <select
                    style={{ ...styles.input, marginTop: 6 }}
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div>
                    <label style={styles.label}>Amount *</label>
                    <input
                      style={{ ...styles.input, marginTop: 6 }}
                      type="number"
                      {...moneyNumericProps}
                      min={0}
                      step="0.01"
                      value={form.amount}
                      onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label style={styles.label}>Date *</label>
                    <input
                      style={{ ...styles.input, marginTop: 6 }}
                      type="date"
                      value={form.expense_date}
                      onChange={(e) => setForm((f) => ({ ...f, expense_date: e.target.value }))}
                    />
                  </div>
                </div>
                <div>
                  <label style={styles.label}>Payment method</label>
                  <select
                    style={{ ...styles.input, marginTop: 6 }}
                    value={form.payment_method}
                    onChange={(e) => setForm((f) => ({ ...f, payment_method: e.target.value }))}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={styles.label}>Description (optional)</label>
                  <textarea
                    style={{ ...styles.textarea, marginTop: 6 }}
                    value={form.description}
                    onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                    placeholder="Vendor, invoice #, details…"
                  />
                </div>

                <div
                  style={{
                    padding: 12,
                    background: "#F9FAFB",
                    borderRadius: 8,
                    border: "1px solid #E5E5E5",
                  }}
                >
                  <div style={styles.label}>Bill attachment (optional)</div>
                  <p style={{ fontSize: 11, color: "#6B7280", margin: "6px 0 12px 0", lineHeight: 1.45 }}>
                    PDF or photo (JPEG, PNG, WebP, GIF). Images are re-saved as compressed JPEG; PDFs are gzip-compressed on
                    disk (max 15MB).
                  </p>

                  <input
                    ref={editBillInputRef}
                    type="file"
                    accept={BILL_ACCEPT_INPUT}
                    style={{ display: "none" }}
                    disabled={uploadingBill}
                    onChange={onEditModalBillInputChange}
                  />
                  <input
                    ref={createBillInputRef}
                    type="file"
                    accept={BILL_ACCEPT_INPUT}
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      assignDraftBillFile(f || null);
                    }}
                  />

                  {editingId ? (
                    <>
                      <div
                        onDragEnter={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setBillAttachDragActive(true);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setBillAttachDragActive(true);
                        }}
                        onDragLeave={(e) => {
                          e.preventDefault();
                          if (!e.currentTarget.contains(e.relatedTarget)) {
                            setBillAttachDragActive(false);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setBillAttachDragActive(false);
                          const f = e.dataTransfer.files?.[0];
                          if (f) uploadBillForEdit(f);
                        }}
                        onClick={() => !uploadingBill && editBillInputRef.current?.click()}
                        style={{
                          ...styles.billDropZone,
                          ...(billAttachDragActive ? styles.billDropZoneActive : {}),
                          cursor: uploadingBill ? "wait" : "pointer",
                          opacity: uploadingBill ? 0.75 : 1,
                        }}
                      >
                        <FiUpload size={26} color="#FF7A00" style={{ display: "block", margin: "0 auto" }} />
                        <p style={styles.billDropHint}>{uploadingBill ? "Uploading…" : "Drop a new bill here"}</p>
                        <p style={styles.billDropSub}>or choose a file to replace the attachment</p>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!uploadingBill) editBillInputRef.current?.click();
                          }}
                          style={styles.billChooseBtn}
                          disabled={uploadingBill}
                        >
                          <FiUpload size={16} />
                          Choose file
                        </button>
                      </div>
                      <div style={styles.billEditActions}>
                        {form.billHasFile ? (
                          <button
                            type="button"
                            style={{ ...styles.secondaryButton, fontSize: 12, display: "inline-flex", alignItems: "center", gap: 6 }}
                            onClick={() => viewBill(editingId)}
                          >
                            <FiFile size={14} /> View current bill
                          </button>
                        ) : (
                          <span style={{ fontSize: 12, color: "#6B7280" }}>No bill attached yet.</span>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div
                        onDragEnter={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setBillAttachDragActive(true);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setBillAttachDragActive(true);
                        }}
                        onDragLeave={(e) => {
                          e.preventDefault();
                          if (!e.currentTarget.contains(e.relatedTarget)) {
                            setBillAttachDragActive(false);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setBillAttachDragActive(false);
                          const f = e.dataTransfer.files?.[0];
                          assignDraftBillFile(f || null);
                        }}
                        onClick={() => createBillInputRef.current?.click()}
                        style={{
                          ...styles.billDropZone,
                          ...(billAttachDragActive ? styles.billDropZoneActive : {}),
                          cursor: "pointer",
                        }}
                      >
                        <FiUpload size={26} color="#FF7A00" style={{ display: "block", margin: "0 auto" }} />
                        <p style={styles.billDropHint}>Drag & drop your bill here</p>
                        <p style={styles.billDropSub}>PDF or image · max 15MB</p>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            createBillInputRef.current?.click();
                          }}
                          style={styles.billChooseBtn}
                        >
                          <FiUpload size={16} />
                          Choose file
                        </button>
                      </div>
                      {draftBillFile ? (
                        <div style={styles.billChosenRow}>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={styles.billChosenName} title={draftBillFile.name}>
                              {draftBillFile.name}
                            </div>
                            <div style={styles.billChosenMeta}>{formatFileSize(draftBillFile.size)} · ready to upload after save</div>
                          </div>
                          <button type="button" style={styles.billClearLink} onClick={() => setDraftBillFile(null)}>
                            Remove
                          </button>
                        </div>
                      ) : null}
                      <p style={{ fontSize: 11, color: "#6B7280", margin: "12px 0 0 0", textAlign: "center" }}>
                        The bill uploads automatically right after you save this expense.
                      </p>
                    </>
                  )}
                </div>
              </div>
              <div className="crm-modal-footer" style={styles.formActions}>
                <button type="button" style={styles.secondaryButton} onClick={() => setModalOpen(false)} disabled={saving || uploadingBill}>
                  Cancel
                </button>
                <button type="submit" style={styles.primaryButton} disabled={saving || uploadingBill}>
                  {saving ? "Saving…" : editingId ? "Update" : "Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
