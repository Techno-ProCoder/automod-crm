import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import { FiUpload, FiFile, FiTrash2, FiPlus, FiX, FiFileText, FiImage, FiPackage, FiDownload, FiEye, FiLoader } from "react-icons/fi";
import CrmSkeleton from "./CrmSkeleton";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

/**
 * Fetches a document via axios (Authorization header) and displays as blob URL.
 * Works for images and PDFs without Cross-Origin-Resource-Policy issues.
 */
function BlobDocViewer({ url, mimeType, alt, imageStyle, iframeStyle }) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    setBlobUrl(null);

    const token = localStorage.getItem("accessToken");
    const cleanUrl = url.replace(/[?&]token=[^&]*/g, "").replace(/\?$/, "");
    axios.get(cleanUrl, {
      headers: { Authorization: `Bearer ${token}` },
      responseType: "blob",
    }).then((res) => {
      if (!cancelled) {
        const u = URL.createObjectURL(res.data);
        setBlobUrl(u);
        setLoading(false);
      }
    }).catch(() => {
      if (!cancelled) { setFailed(true); setLoading(false); }
    });

    return () => { cancelled = true; };
  }, [url]);

  useEffect(() => {
    return () => { if (blobUrl) URL.revokeObjectURL(blobUrl); };
  }, [blobUrl]);

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", minHeight: "200px", color: "#6B7280" }}>
        <FiLoader size={24} style={{ animation: "spin 1s linear infinite" }} />
      </div>
    );
  }

  if (failed || !blobUrl) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", minHeight: "200px", color: "#6B7280", fontSize: "13px" }}>
        Failed to load document
      </div>
    );
  }

  if (mimeType?.startsWith("image/")) {
    return <img src={blobUrl} alt={alt || ""} style={imageStyle} />;
  }
  if (mimeType === "application/pdf") {
    return <iframe src={blobUrl} title={alt || "PDF"} style={iframeStyle} />;
  }
  return null;
}

const DOCUMENT_TYPES = [
  { value: "id_proof", label: "ID Proof" },
  { value: "address_proof", label: "Address Proof" },
  { value: "resume", label: "Resume / CV" },
  { value: "certificate", label: "Certificate" },
  { value: "contract", label: "Employment Contract" },
  { value: "tax_form", label: "Tax Form" },
  { value: "medical", label: "Medical Record" },
  { value: "drivers_license", label: "Driver's License" },
  { value: "passport", label: "Passport" },
  { value: "work_permit", label: "Work Permit" },
  { value: "general", label: "Other" },
];

function formatFileSize(bytes) {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

function getFileIcon(mimeType) {
  if (mimeType?.startsWith("image/")) return <FiImage size={16} />;
  return <FiFileText size={16} />;
}

function createEmptyEntry() {
  return { id: Date.now() + Math.random(), file: null, typeMode: "select", typeValue: "general", customType: "" };
}

export default function StaffDocumentUpload({ tier }) {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [entries, setEntries] = useState([createEmptyEntry()]);
  const [error, setError] = useState(null);
  const fileRefs = useRef({});

  const apiBase = `${API_URL}/${tier}/staff-documents`;

  useEffect(() => { fetchDocuments(); }, []);

  const fetchDocuments = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("accessToken");
      const response = await axios.get(`${apiBase}/my-documents`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.data.success) setDocuments(response.data.documents || []);
    } catch (err) {
      console.error("Error fetching documents:", err);
    } finally {
      setLoading(false);
    }
  };

  const updateEntry = (id, updates) => {
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...updates } : e)));
  };

  const removeEntry = (id) => {
    setEntries((prev) => {
      const next = prev.filter((e) => e.id !== id);
      return next.length === 0 ? [createEmptyEntry()] : next;
    });
  };

  const addEntry = () => {
    setEntries((prev) => [...prev, createEmptyEntry()]);
  };

  const handleFileSelect = (entryId, e) => {
    const file = e.target.files?.[0];
    if (file) {
      updateEntry(entryId, { file });
      setError(null);
    }
  };

  const getDocType = (entry) => {
    if (entry.typeMode === "custom" && entry.customType.trim()) return entry.customType.trim();
    return entry.typeValue;
  };

  const handleUpload = async () => {
    const validEntries = entries.filter((e) => e.file);
    if (validEntries.length === 0) {
      setError("Please select at least one file to upload");
      return;
    }

    try {
      setUploading(true);
      setUploadProgress(0);
      setError(null);
      const token = localStorage.getItem("accessToken");
      const formData = new FormData();

      const docTypes = [];
      validEntries.forEach((entry) => {
        formData.append("documents", entry.file);
        docTypes.push(getDocType(entry));
      });
      formData.append("document_types", JSON.stringify(docTypes));

      const response = await axios.post(`${apiBase}/my-documents/upload`, formData, {
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "multipart/form-data" },
        onUploadProgress: (progressEvent) => {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          setUploadProgress(percent);
        },
      });

      if (response.data.success) {
        setEntries([createEmptyEntry()]);
        fileRefs.current = {};
        fetchDocuments();
      }
    } catch (err) {
      console.error("Error uploading:", err);
      setError(err.response?.data?.message || "Upload failed");
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleDelete = async (docId) => {
    if (!window.confirm("Are you sure you want to delete this document?")) return;
    try {
      const token = localStorage.getItem("accessToken");
      await axios.delete(`${apiBase}/my-documents/${docId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      fetchDocuments();
    } catch (err) {
      console.error("Error deleting document:", err);
      setError(err.response?.data?.message || "Delete failed");
    }
  };

  const [downloading, setDownloading] = useState(false);

  const handleDownloadAll = async () => {
    try {
      setDownloading(true);
      const token = localStorage.getItem("accessToken");
      const response = await axios.get(`${apiBase}/my-documents/download-zip`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: "blob",
      });

      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      const disposition = response.headers["content-disposition"];
      const match = disposition?.match(/filename="?(.+?)"?$/);
      link.download = match?.[1] || "my_documents.zip";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Error downloading documents:", err);
      setError(err.response?.status === 404 ? "No documents to download" : "Download failed");
    } finally {
      setDownloading(false);
    }
  };

  const [previewDoc, setPreviewDoc] = useState(null);

  const isViewable = (mimeType) => {
    if (!mimeType) return false;
    return mimeType.startsWith("image/") || mimeType === "application/pdf";
  };

  const getDocViewUrl = (doc) => {
    const token = localStorage.getItem("accessToken");
    return `${apiBase}/my-documents/${doc.id}/view?token=${token}`;
  };

  const validCount = entries.filter((e) => e.file).length;

  return (
    <div style={s.card}>
      <div style={s.cardHeader}>
        <div style={s.headerLeft}>
          <div style={s.headerIcon}><FiUpload size={16} /></div>
          <div>
            <h3 style={s.headerTitle}>My Documents</h3>
            <p style={s.headerSubtitle}>Upload your documents (ID proof, certificates, etc.) — stored compressed</p>
          </div>
        </div>
        {documents.length > 0 && (
          <button
            onClick={handleDownloadAll}
            disabled={downloading}
            style={s.downloadAllBtn}
            title="Download all documents as ZIP"
          >
            <FiDownload size={14} />
            {downloading ? "Downloading..." : "Download All"}
          </button>
        )}
      </div>

      <div style={s.cardBody}>
        {/* Upload Entries */}
        <div style={s.entriesSection}>
          {entries.map((entry, idx) => (
            <div key={entry.id} style={s.entryRow}>
              <span style={s.entryNum}>{idx + 1}</span>

              {/* File picker */}
              <div style={s.entryFileCol}>
                <input
                  ref={(el) => { fileRefs.current[entry.id] = el; }}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.doc,.docx,.xls,.xlsx"
                  onChange={(e) => handleFileSelect(entry.id, e)}
                  style={{ display: "none" }}
                />
                <button
                  onClick={() => fileRefs.current[entry.id]?.click()}
                  style={entry.file ? s.fileBtnSelected : s.fileBtn}
                  disabled={uploading}
                >
                  {entry.file ? (
                    <>
                      {getFileIcon(entry.file.type)}
                      <span style={s.fileNameText}>{entry.file.name}</span>
                      <span style={s.fileSizeText}>({formatFileSize(entry.file.size)})</span>
                    </>
                  ) : (
                    <><FiFile size={14} /> Choose File</>
                  )}
                </button>
              </div>

              {/* Document type: dropdown OR custom input */}
              <div style={s.entryTypeCol}>
                {entry.typeMode === "select" ? (
                  <div style={s.typeRow}>
                    <select
                      value={entry.typeValue}
                      onChange={(e) => {
                        if (e.target.value === "__custom__") {
                          updateEntry(entry.id, { typeMode: "custom", customType: "" });
                        } else {
                          updateEntry(entry.id, { typeValue: e.target.value });
                        }
                      }}
                      style={s.typeSelect}
                      disabled={uploading}
                    >
                      {DOCUMENT_TYPES.map((dt) => (
                        <option key={dt.value} value={dt.value}>{dt.label}</option>
                      ))}
                      <option value="__custom__">+ Custom Type...</option>
                    </select>
                  </div>
                ) : (
                  <div style={s.typeRow}>
                    <input
                      type="text"
                      value={entry.customType}
                      onChange={(e) => updateEntry(entry.id, { customType: e.target.value })}
                      placeholder="Type document name..."
                      style={s.customInput}
                      disabled={uploading}
                      autoFocus
                    />
                    <button
                      onClick={() => updateEntry(entry.id, { typeMode: "select", typeValue: "general", customType: "" })}
                      style={s.switchBtn}
                      title="Switch back to dropdown"
                    >
                      <FiX size={12} />
                    </button>
                  </div>
                )}
              </div>

              {/* Remove row */}
              <button
                onClick={() => removeEntry(entry.id)}
                style={s.removeBtn}
                disabled={uploading || entries.length === 1}
                title="Remove row"
              >
                <FiTrash2 size={13} />
              </button>
            </div>
          ))}

          {/* Add + Upload buttons */}
          <div style={s.actionRow}>
            <button onClick={addEntry} style={s.addBtn} disabled={uploading}>
              <FiPlus size={14} /> Add Document
            </button>

            <button
              onClick={handleUpload}
              disabled={uploading || validCount === 0}
              style={{ ...s.uploadBtn, opacity: uploading || validCount === 0 ? 0.6 : 1 }}
            >
              <FiUpload size={14} />
              {uploading ? `Uploading ${uploadProgress}%` : `Upload ${validCount > 0 ? `(${validCount})` : ""}`}
            </button>
          </div>

          {uploading && (
            <div style={s.progressBar}>
              <div style={{ ...s.progressFill, width: `${uploadProgress}%` }} />
            </div>
          )}

          {error && <div style={s.errorMsg}>{error}</div>}
        </div>

        {/* Uploaded Document List */}
        <div style={s.docList}>
          <h4 style={s.docListTitle}>
            <FiPackage size={14} /> Uploaded Documents {documents.length > 0 && `(${documents.length})`}
          </h4>
          {loading ? (
            <CrmSkeleton name="staff-doc-upload-list" loading layout="staff-doc-upload-list">
              <div style={{ minHeight: 80, width: "100%" }} />
            </CrmSkeleton>
          ) : documents.length === 0 ? (
            <p style={s.emptyText}>No documents uploaded yet</p>
          ) : (
            documents.map((doc) => (
              <div key={doc.id} style={s.docItem}>
                <div style={s.docInfo}>
                  <div style={s.docIcon}>{getFileIcon(doc.mime_type)}</div>
                  <div style={{ minWidth: 0 }}>
                    <p style={s.docName}>{doc.original_file_name}</p>
                    <p style={s.docMeta}>
                      {DOCUMENT_TYPES.find((t) => t.value === doc.document_type)?.label || doc.document_type}
                      {" • "}{formatFileSize(doc.file_size)}
                      {" • "}{new Date(doc.created_at).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
                  {isViewable(doc.mime_type) && (
                    <button onClick={() => setPreviewDoc(doc)} style={s.viewBtn} title="View document">
                      <FiEye size={14} />
                    </button>
                  )}
                  <button onClick={() => handleDelete(doc.id)} style={s.deleteBtn} title="Delete document">
                    <FiTrash2 size={14} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <p style={s.hint}>
          Accepted: PDF, Images (JPG, PNG, GIF, WebP), Word, Excel. Max 25MB per file, 10 files per upload.
          All documents are stored compressed (ZIP) on the server.
        </p>
      </div>

      {/* Preview Modal */}
      {previewDoc && (
        <div style={modalS.overlay} onClick={() => setPreviewDoc(null)}>
          <div style={modalS.container} onClick={(e) => e.stopPropagation()}>
            <div style={modalS.header}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3 style={modalS.title}>{previewDoc.original_file_name}</h3>
                <p style={modalS.subtitle}>
                  {DOCUMENT_TYPES.find((t) => t.value === previewDoc.document_type)?.label || previewDoc.document_type}
                  {" • "}{formatFileSize(previewDoc.file_size)}
                  {" • "}{new Date(previewDoc.created_at).toLocaleDateString()}
                </p>
              </div>
              <button onClick={() => setPreviewDoc(null)} style={modalS.closeBtn}><FiX size={20} /></button>
            </div>
            <div style={modalS.body}>
              <BlobDocViewer
                key={previewDoc.id}
                url={`${apiBase}/my-documents/${previewDoc.id}/view`}
                mimeType={previewDoc.mime_type}
                alt={previewDoc.original_file_name}
                imageStyle={modalS.image}
                iframeStyle={modalS.iframe}
              />
            </div>
            <div style={modalS.footer}>
              <button onClick={() => window.open(getDocViewUrl(previewDoc), "_blank")} style={modalS.openTabBtn}>
                Open in New Tab
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}

const s = {
  card: { borderRadius: "12px", backgroundColor: "#ffffff", border: "1px solid #E5E5E5", overflow: "hidden" },
  cardHeader: { padding: "14px 20px", borderBottom: "1px solid #E5E5E5", display: "flex", alignItems: "center", justifyContent: "space-between" },
  headerLeft: { display: "flex", alignItems: "center", gap: "12px" },
  headerIcon: { width: "36px", height: "36px", borderRadius: "8px", background: "#FFF3E6", color: "#FF7A00", display: "flex", alignItems: "center", justifyContent: "center" },
  headerTitle: { margin: 0, fontSize: "14px", fontWeight: "600", color: "#1A1A1A" },
  headerSubtitle: { margin: "2px 0 0 0", fontSize: "12px", color: "#6B7280" },
  downloadAllBtn: {
    display: "flex", alignItems: "center", gap: "6px", padding: "7px 14px",
    background: "#EFF6FF", color: "#2563EB", border: "1px solid #BFDBFE", borderRadius: "6px",
    fontSize: "12px", fontWeight: "600", cursor: "pointer", flexShrink: 0, whiteSpace: "nowrap",
  },
  cardBody: { padding: "16px 20px" },

  entriesSection: { marginBottom: "20px" },
  entryRow: {
    display: "flex", alignItems: "center", gap: "8px", padding: "8px 10px",
    background: "#FAFAFA", border: "1px solid #E5E5E5", borderRadius: "8px", marginBottom: "8px",
  },
  entryNum: { fontSize: "11px", fontWeight: "700", color: "#9CA3AF", width: "18px", textAlign: "center", flexShrink: 0 },

  entryFileCol: { flex: 1, minWidth: 0 },
  fileBtn: {
    display: "flex", alignItems: "center", gap: "6px", padding: "7px 12px", width: "100%",
    background: "white", border: "1px dashed #D1D5DB", borderRadius: "6px",
    fontSize: "12px", fontWeight: "500", cursor: "pointer", color: "#6B7280", textAlign: "left",
  },
  fileBtnSelected: {
    display: "flex", alignItems: "center", gap: "6px", padding: "7px 12px", width: "100%",
    background: "#FFF7ED", border: "1px solid #FDBA74", borderRadius: "6px",
    fontSize: "12px", fontWeight: "500", cursor: "pointer", color: "#1A1A1A", textAlign: "left",
    overflow: "hidden",
  },
  fileNameText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, minWidth: 0 },
  fileSizeText: { fontSize: "10px", color: "#9CA3AF", flexShrink: 0 },

  entryTypeCol: { width: "180px", flexShrink: 0 },
  typeRow: { display: "flex", gap: "4px", alignItems: "center" },
  typeSelect: { padding: "7px 8px", border: "1px solid #E5E5E5", borderRadius: "6px", fontSize: "12px", color: "#374151", background: "white", width: "100%", cursor: "pointer" },
  customInput: { padding: "7px 8px", border: "1px solid #FDBA74", borderRadius: "6px", fontSize: "12px", color: "#374151", background: "#FFF7ED", width: "100%", outline: "none", boxSizing: "border-box" },
  switchBtn: {
    display: "flex", alignItems: "center", justifyContent: "center", width: "24px", height: "24px",
    background: "#FEF2F2", border: "none", borderRadius: "4px", cursor: "pointer", color: "#DC2626", flexShrink: 0,
  },

  removeBtn: {
    display: "flex", alignItems: "center", justifyContent: "center", width: "28px", height: "28px",
    background: "#FEF2F2", border: "none", borderRadius: "6px", cursor: "pointer", color: "#DC2626", flexShrink: 0,
  },

  actionRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginTop: "4px" },
  addBtn: {
    display: "flex", alignItems: "center", gap: "6px", padding: "8px 14px",
    background: "white", border: "1px dashed #D1D5DB", borderRadius: "6px",
    fontSize: "13px", fontWeight: "500", cursor: "pointer", color: "#374151",
  },
  uploadBtn: {
    display: "flex", alignItems: "center", gap: "6px", padding: "8px 18px",
    background: "#FF7A00", color: "white", border: "none", borderRadius: "6px",
    fontSize: "13px", fontWeight: "600", cursor: "pointer",
  },

  progressBar: { marginTop: "10px", height: "4px", background: "#E5E5E5", borderRadius: "2px", overflow: "hidden" },
  progressFill: { height: "100%", background: "#FF7A00", borderRadius: "2px", transition: "width 0.3s ease" },
  errorMsg: { marginTop: "8px", padding: "8px 12px", background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: "6px", color: "#DC2626", fontSize: "12px" },

  docList: { display: "flex", flexDirection: "column", gap: "8px", marginBottom: "12px" },
  docListTitle: { margin: "0 0 8px 0", fontSize: "13px", fontWeight: "600", color: "#374151", display: "flex", alignItems: "center", gap: "6px" },
  docItem: {
    display: "flex", alignItems: "center", justifyContent: "space-between",
    padding: "10px 12px", background: "#F9F9F9", border: "1px solid #E5E5E5", borderRadius: "8px",
  },
  docInfo: { display: "flex", alignItems: "center", gap: "10px", flex: 1, minWidth: 0 },
  docIcon: {
    width: "32px", height: "32px", borderRadius: "6px", background: "#FFF3E6", color: "#FF7A00",
    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
  },
  docName: { margin: 0, fontSize: "13px", fontWeight: "600", color: "#1A1A1A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  docMeta: { margin: "2px 0 0 0", fontSize: "11px", color: "#6B7280" },
  viewBtn: {
    display: "flex", alignItems: "center", justifyContent: "center", width: "30px", height: "30px",
    background: "#EFF6FF", border: "none", borderRadius: "6px", cursor: "pointer", color: "#2563EB", flexShrink: 0,
  },
  deleteBtn: {
    display: "flex", alignItems: "center", justifyContent: "center", width: "30px", height: "30px",
    background: "#FEF2F2", border: "none", borderRadius: "6px", cursor: "pointer", color: "#DC2626", flexShrink: 0,
  },
  emptyText: { margin: 0, padding: "20px", textAlign: "center", color: "#6B7280", fontSize: "13px" },
  hint: { margin: 0, fontSize: "11px", color: "#9CA3AF", lineHeight: "1.5" },
};

const modalS = {
  overlay: {
    position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
    background: "rgba(0,0,0,0.5)", zIndex: 10000,
    display: "flex", alignItems: "center", justifyContent: "center",
    backdropFilter: "blur(4px)",
  },
  container: {
    background: "#ffffff", borderRadius: "14px", width: "90vw", maxWidth: "920px",
    maxHeight: "92vh", display: "flex", flexDirection: "column", overflow: "hidden",
    boxShadow: "0 24px 64px rgba(0,0,0,0.25), 0 0 0 1px rgba(0,0,0,0.06)",
  },
  header: {
    display: "flex", justifyContent: "space-between", alignItems: "flex-start",
    padding: "16px 20px", borderBottom: "1px solid #E5E5E5", flexShrink: 0, background: "#FAFAFA",
  },
  title: {
    margin: 0, fontSize: "14px", fontWeight: "600", color: "#1A1A1A",
    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
  },
  subtitle: { margin: "4px 0 0 0", fontSize: "11px", color: "#6B7280" },
  closeBtn: {
    width: "32px", height: "32px", borderRadius: "8px", background: "#F3F4F6",
    border: "none", color: "#374151", cursor: "pointer",
    display: "flex", alignItems: "center", justifyContent: "center",
  },
  body: {
    flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
    overflow: "hidden", minHeight: "350px", background: "#F9FAFB", padding: "16px",
  },
  image: { maxWidth: "100%", maxHeight: "72vh", objectFit: "contain", borderRadius: "6px" },
  iframe: { width: "100%", height: "72vh", border: "none", background: "#fff", borderRadius: "6px" },
  footer: {
    display: "flex", justifyContent: "center", padding: "12px 20px",
    borderTop: "1px solid #E5E5E5", flexShrink: 0, background: "#FAFAFA",
  },
  openTabBtn: {
    padding: "7px 18px", background: "#F3F4F6", color: "#374151",
    border: "1px solid #D1D5DB", borderRadius: "6px", fontSize: "12px",
    cursor: "pointer", fontWeight: "500",
  },
};
