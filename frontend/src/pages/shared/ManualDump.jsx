import React, { useState, useEffect, useRef } from "react";
import {
  FiUpload,
  FiDownload,
  FiFile,
  FiUser,
  FiX,
  FiAlertCircle,
  FiCheckCircle,
  FiBook,
  FiSearch,
  FiFileText,
  FiCalendar,
  FiEye
} from "react-icons/fi";
import axios from "axios";
import { getApiUrl } from "../../utils/apiPrefix";
import { useAuth } from "../../contexts/AuthContext";
import { TIER1_CARD_GRID } from "../../utils/tier1Responsive";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import CrmSkeleton from "../../components/shared/CrmSkeleton";

export default function ManualDump() {
  const { user } = useAuth();
  const [manuals, setManuals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [manualTitle, setManualTitle] = useState("");
  const [manualDescription, setManualDescription] = useState("");
  const [showUploadModal, setShowUploadModal] = useState(false);
  const fileInputRef = useRef(null);

  const [showViewModal, setShowViewModal] = useState(false);
  const [viewingManual, setViewingManual] = useState(null);
  const [viewUrl, setViewUrl] = useState(null);
  const [viewLoading, setViewLoading] = useState(false);

  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: null,
    type: 'danger'
  });

  const requestConfirmation = (title, message, onConfirm, type = 'danger') => {
    setConfirmationModal({
      isOpen: true,
      title,
      message,
      onConfirm,
      type
    });
  };

  const closeConfirmation = () => {
    setConfirmationModal(prev => ({ ...prev, isOpen: false }));
  };

  const handleConfirmationAction = () => {
    if (confirmationModal.onConfirm) {
      confirmationModal.onConfirm();
    }
    closeConfirmation();
  };

  // Check if user can upload (tier 1 or tier 1a - tier_level 1 or 11)
  const canUpload = user?.tierLevel === 1 || user?.tierLevel === 11;

  useEffect(() => {
    fetchManuals();
  }, []);

  const fetchManuals = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl('manuals'), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setManuals(response.data.data || []);
      }
    } catch (err) {
      console.error('Error fetching manuals:', err);
      setError('Failed to load manuals');
    } finally {
      setLoading(false);
    }
  };

  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.type !== 'application/pdf') {
        setError('Only PDF files are allowed');
        return;
      }
      if (file.size > 50 * 1024 * 1024) { // 50MB limit
        setError('File size must be less than 50MB');
        return;
      }
      setSelectedFile(file);
      setManualTitle(file.name.replace('.pdf', ''));
      setShowUploadModal(true);
    }
  };

  const handleUpload = async () => {
    if (!selectedFile || !manualTitle.trim()) {
      setError('Please provide a title and select a file');
      return;
    }

    try {
      setUploading(true);
      setError(null);

      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('title', manualTitle.trim());
      formData.append('description', manualDescription.trim());

      const token = localStorage.getItem('accessToken');
      const response = await axios.post(getApiUrl('manuals/upload'), formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'multipart/form-data'
        }
      });

      if (response.data.success) {
        setSuccess('Manual uploaded successfully!');
        setShowUploadModal(false);
        setSelectedFile(null);
        setManualTitle('');
        setManualDescription('');
        fetchManuals();
        setTimeout(() => setSuccess(null), 3000);
      }
    } catch (err) {
      console.error('Upload error:', err);
      setError(err.response?.data?.message || 'Failed to upload manual');
    } finally {
      setUploading(false);
    }
  };

  const closeViewModal = () => {
    if (viewUrl) {
      window.URL.revokeObjectURL(viewUrl);
    }
    setShowViewModal(false);
    setViewingManual(null);
    setViewUrl(null);
    setViewLoading(false);
  };

  const handleView = async (manual) => {
    try {
      setViewLoading(true);
      setViewingManual(manual);
      setShowViewModal(true);

      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl(`manuals/${manual.id}/download`), {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob'
      });

      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);

      setViewUrl((prevUrl) => {
        if (prevUrl) {
          window.URL.revokeObjectURL(prevUrl);
        }
        return url;
      });
    } catch (err) {
      console.error('View error:', err);
      if (err?.response?.status === 404) {
        setError('Manual file not found on server. Please re-upload this manual.');
      } else {
        setError('Failed to load manual for viewing');
      }
      closeViewModal();
    } finally {
      setViewLoading(false);
    }
  };

  const handleDownload = async (manual) => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl(`manuals/${manual.id}/download`), {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob'
      });

      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${manual.title}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Download error:', err);
      if (err?.response?.status === 404) {
        setError('Manual file not found on server. Please re-upload this manual.');
      } else {
        setError('Failed to download manual');
      }
    }
  };



  const filteredManuals = manuals.filter(manual =>
    manual.title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    manual.description?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const formatDate = (dateStr) => {
    if (!dateStr) return 'N/A';
    return new Date(dateStr).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const formatFileSize = (bytes) => {
    if (!bytes) return 'N/A';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  // Styles
  const containerStyle = {
    padding: "1.5rem",
    maxWidth: "1400px",
    margin: "0 auto"
  };

  const headerStyle = {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "1.5rem",
    flexWrap: "wrap",
    gap: "1rem"
  };

  const titleStyle = {
    fontSize: "1.75rem",
    fontWeight: "700",
    color: "#2E2E2E",
    display: "flex",
    alignItems: "center",
    gap: "0.75rem"
  };

  const searchContainerStyle = {
    position: "relative",
    width: "300px"
  };

  const searchInputStyle = {
    width: "100%",
    padding: "0.75rem 1rem 0.75rem 2.5rem",
    borderRadius: "8px",
    border: "1px solid #E5E5E5",
    fontSize: "0.875rem",
    outline: "none",
    transition: "border-color 0.2s ease"
  };

  const uploadButtonStyle = {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    padding: "0.75rem 1.25rem",
    backgroundColor: "#FF7A00",
    color: "#fff",
    border: "none",
    borderRadius: "8px",
    cursor: "pointer",
    fontSize: "0.875rem",
    fontWeight: "600",
    transition: "all 0.2s ease",
    boxShadow: "0 2px 4px rgba(255, 122, 0, 0.2)"
  };

  const cardGridStyle = {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
    gap: "1.25rem"
  };

  const cardStyle = {
    backgroundColor: "#fff",
    borderRadius: "12px",
    border: "1px solid #E5E5E5",
    padding: "1.25rem",
    transition: "all 0.2s ease",
    boxShadow: "0 2px 8px rgba(0, 0, 0, 0.04)"
  };

  const cardTitleStyle = {
    fontSize: "1rem",
    fontWeight: "600",
    color: "#2E2E2E",
    marginBottom: "0.5rem",
    display: "flex",
    alignItems: "flex-start",
    gap: "0.5rem"
  };

  const cardDescStyle = {
    fontSize: "0.875rem",
    color: "#6B7280",
    marginBottom: "1rem",
    lineHeight: "1.5"
  };

  const cardMetaStyle = {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    fontSize: "0.75rem",
    color: "#9CA3AF",
    marginBottom: "0.5rem"
  };

  const cardActionsStyle = {
    display: "flex",
    gap: "0.5rem",
    marginTop: "1rem",
    paddingTop: "1rem",
    borderTop: "1px solid #F3F4F6"
  };

  const actionButtonStyle = {
    flex: 1,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "0.5rem",
    padding: "0.625rem 1rem",
    borderRadius: "6px",
    border: "none",
    cursor: "pointer",
    fontSize: "0.8125rem",
    fontWeight: "500",
    transition: "all 0.2s ease"
  };

  const downloadButtonStyle = {
    ...actionButtonStyle,
    backgroundColor: "#F0FDF4",
    color: "#16A34A"
  };

  const viewButtonStyle = {
    ...actionButtonStyle,
    backgroundColor: "#EEF2FF",
    color: "#4F46E5"
  };



  const modalOverlayStyle = {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1050
  };

  const modalStyle = {
    backgroundColor: "#fff",
    borderRadius: "12px",
    width: "90%",
    maxWidth: "500px",
    padding: "1.5rem",
    boxShadow: "0 20px 40px rgba(0, 0, 0, 0.15)"
  };

  const viewModalStyle = {
    ...modalStyle,
    maxWidth: "1000px",
    width: "95%",
    height: "90vh",
    display: "flex",
    flexDirection: "column",
    padding: "1rem 1rem 0.75rem"
  };

  const viewContentStyle = {
    flex: 1,
    borderRadius: "8px",
    overflow: "hidden",
    border: "1px solid #E5E7EB",
    marginTop: "0.75rem"
  };

  const inputStyle = {
    width: "100%",
    padding: "0.75rem 1rem",
    borderRadius: "8px",
    border: "1px solid #E5E5E5",
    fontSize: "0.875rem",
    outline: "none",
    marginBottom: "1rem",
    boxSizing: "border-box"
  };

  const alertStyle = (type) => ({
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    padding: "1rem",
    borderRadius: "8px",
    marginBottom: "1rem",
    backgroundColor: type === 'error' ? "#FEF2F2" : "#F0FDF4",
    color: type === 'error' ? "#DC2626" : "#16A34A",
    fontSize: "0.875rem"
  });

  const emptyStateStyle = {
    textAlign: "center",
    padding: "4rem 2rem",
    color: "#6B7280"
  };

  return (
    <div style={containerStyle}>
      {/* Alert Messages */}
      {error && (
        <div style={alertStyle('error')}>
          <FiAlertCircle size={20} />
          <span>{error}</span>
          <button
            onClick={() => setError(null)}
            style={{ marginLeft: "auto", background: "none", border: "none", cursor: "pointer", color: "#DC2626" }}
          >
            <FiX size={18} />
          </button>
        </div>
      )}

      {success && (
        <div style={alertStyle('success')}>
          <FiCheckCircle size={20} />
          <span>{success}</span>
        </div>
      )}

      {/* Header */}
      <div style={headerStyle}>
        <h1 style={titleStyle}>
          <FiBook size={28} color="#FF7A00" />
          Ops Manuals & Rulebooks
        </h1>

        <div style={{ display: "flex", gap: "1rem", alignItems: "center" }}>
          <div style={searchContainerStyle}>
            <FiSearch
              size={18}
              style={{ position: "absolute", left: "0.75rem", top: "50%", transform: "translateY(-50%)", color: "#9CA3AF" }}
            />
            <input
              type="text"
              placeholder="Search manuals..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={searchInputStyle}
            />
          </div>

          {canUpload && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf"
                onChange={handleFileSelect}
                style={{ display: "none" }}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                style={uploadButtonStyle}
                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = "#E56B00"}
                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = "#FF7A00"}
              >
                <FiUpload size={18} />
                Upload Manual
              </button>
            </>
          )}
        </div>
      </div>

      {/* Info Banner for non-uploaders */}
      {!canUpload && (
        <div style={{
          backgroundColor: "#FFF7ED",
          border: "1px solid #FFEDD5",
          borderRadius: "8px",
          padding: "1rem 1.25rem",
          marginBottom: "1.5rem",
          display: "flex",
          alignItems: "center",
          gap: "0.75rem",
          color: "#9A3412"
        }}>
          <FiBook size={20} />
          <span>Browse and download operational manuals and rulebooks. Only administrators can upload new manuals.</span>
        </div>
      )}

      {/* Loading State */}
      {loading ? (
        <CrmSkeleton name="shared-manual-dump" loading layout="shared-manual-dump">
          <div style={{ minHeight: 240, width: "100%" }} />
        </CrmSkeleton>
      ) : filteredManuals.length === 0 ? (
        <div style={emptyStateStyle}>
          <FiFileText size={48} style={{ marginBottom: "1rem", opacity: 0.5 }} />
          <h3 style={{ fontSize: "1.125rem", fontWeight: "600", color: "#374151", marginBottom: "0.5rem" }}>
            {searchTerm ? "No manuals found" : "No manuals available"}
          </h3>
          <p style={{ color: "#9CA3AF" }}>
            {searchTerm
              ? "Try adjusting your search terms"
              : canUpload
                ? "Upload your first manual to get started"
                : "Check back later for uploaded manuals"
            }
          </p>
        </div>
      ) : (
        <div className={TIER1_CARD_GRID} style={cardGridStyle}>
          {filteredManuals.map(manual => (
            <div
              key={manual.id}
              style={cardStyle}
              onMouseEnter={(e) => {
                e.currentTarget.style.boxShadow = "0 4px 12px rgba(0, 0, 0, 0.08)";
                e.currentTarget.style.borderColor = "#FF7A00";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.boxShadow = "0 2px 8px rgba(0, 0, 0, 0.04)";
                e.currentTarget.style.borderColor = "#E5E5E5";
              }}
            >
              <div style={cardTitleStyle}>
                <FiFile size={18} color="#FF7A00" style={{ flexShrink: 0, marginTop: "2px" }} />
                <span style={{ wordBreak: "break-word" }}>{manual.title}</span>
              </div>

              {manual.description && (
                <p style={cardDescStyle}>{manual.description}</p>
              )}

              <div style={cardMetaStyle}>
                <FiCalendar size={14} />
                <span>Uploaded: {formatDate(manual.created_at)}</span>
              </div>

              <div style={cardMetaStyle}>
                <FiUser size={14} />
                <span>By: {manual.uploaded_by_name || 'Admin'}</span>
              </div>

              <div style={cardMetaStyle}>
                <FiFileText size={14} />
                <span>Size: {formatFileSize(manual.file_size)}</span>
              </div>

              <div style={cardActionsStyle}>
                <button
                  onClick={() => handleView(manual)}
                  style={viewButtonStyle}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = "#E0E7FF"}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = "#EEF2FF"}
                >
                  <FiEye size={16} />
                  View
                </button>
                <button
                  onClick={() => handleDownload(manual)}
                  style={downloadButtonStyle}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = "#DCFCE7"}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = "#F0FDF4"}
                >
                  <FiDownload size={16} />
                  Download
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload Modal */}
      {showUploadModal && (
        <div style={modalOverlayStyle} onClick={() => setShowUploadModal(false)}>
          <div style={modalStyle} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
              <h2 style={{ fontSize: "1.25rem", fontWeight: "600", color: "#2E2E2E" }}>Upload Manual</h2>
              <button
                onClick={() => setShowUploadModal(false)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#6B7280" }}
              >
                <FiX size={24} />
              </button>
            </div>

            <div style={{
              backgroundColor: "#F9FAFB",
              borderRadius: "8px",
              padding: "1rem",
              marginBottom: "1rem",
              display: "flex",
              alignItems: "center",
              gap: "0.75rem"
            }}>
              <FiFile size={24} color="#FF7A00" />
              <div>
                <p style={{ fontWeight: "500", color: "#374151", marginBottom: "0.25rem" }}>
                  {selectedFile?.name}
                </p>
                <p style={{ fontSize: "0.75rem", color: "#9CA3AF" }}>
                  {formatFileSize(selectedFile?.size)}
                </p>
              </div>
            </div>

            <label style={{ display: "block", marginBottom: "0.5rem", fontWeight: "500", color: "#374151", fontSize: "0.875rem" }}>
              Title *
            </label>
            <input
              type="text"
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              placeholder="Enter manual title"
              style={inputStyle}
            />

            <label style={{ display: "block", marginBottom: "0.5rem", fontWeight: "500", color: "#374151", fontSize: "0.875rem" }}>
              Description (optional)
            </label>
            <textarea
              value={manualDescription}
              onChange={(e) => setManualDescription(e.target.value)}
              placeholder="Enter a brief description"
              rows={3}
              style={{ ...inputStyle, resize: "vertical" }}
            />

            <div style={{ display: "flex", gap: "1rem", marginTop: "0.5rem" }}>
              <button
                onClick={() => setShowUploadModal(false)}
                style={{
                  flex: 1,
                  padding: "0.75rem",
                  borderRadius: "8px",
                  border: "1px solid #E5E5E5",
                  backgroundColor: "#fff",
                  cursor: "pointer",
                  fontWeight: "500",
                  color: "#6B7280"
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleUpload}
                disabled={uploading || !manualTitle.trim()}
                style={{
                  flex: 1,
                  padding: "0.75rem",
                  borderRadius: "8px",
                  border: "none",
                  backgroundColor: uploading ? "#D1D5DB" : "#FF7A00",
                  color: "#fff",
                  cursor: uploading ? "not-allowed" : "pointer",
                  fontWeight: "600",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "0.5rem"
                }}
              >
                {uploading ? (
                  <>
                    <div style={{
                      width: "16px",
                      height: "16px",
                      border: "2px solid #fff",
                      borderTopColor: "transparent",
                      borderRadius: "50%",
                      animation: "spin 1s linear infinite"
                    }} />
                    Uploading...
                  </>
                ) : (
                  <>
                    <FiUpload size={18} />
                    Upload
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* View Modal */}
      {showViewModal && viewingManual && (
        <div style={modalOverlayStyle} onClick={closeViewModal}>
          <div style={viewModalStyle} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h2 style={{ fontSize: "1.1rem", fontWeight: "600", color: "#111827" }}>
                  {viewingManual.title}
                </h2>
                <p style={{ fontSize: "0.75rem", color: "#6B7280", marginTop: "0.25rem" }}>
                  Uploaded {formatDate(viewingManual.created_at)} · {formatFileSize(viewingManual.file_size)}
                </p>
              </div>
              <button
                onClick={closeViewModal}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#6B7280" }}
              >
                <FiX size={24} />
              </button>
            </div>

            {viewLoading ? (
              <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem" }}>
                <div style={{
                  width: "40px",
                  height: "40px",
                  border: "3px solid #E5E7EB",
                  borderTopColor: "#FF7A00",
                  borderRadius: "50%",
                  animation: "spin 1s linear infinite"
                }} />
              </div>
            ) : viewUrl ? (
              <div style={viewContentStyle}>
                <iframe
                  title={viewingManual.title}
                  src={viewUrl}
                  style={{ width: "100%", height: "100%", border: "none" }}
                />
              </div>
            ) : (
              <p style={{ padding: "1rem", color: "#6B7280" }}>
                Unable to load manual preview.
              </p>
            )}
          </div>
        </div>
      )}
      <ConfirmationModal
        isOpen={confirmationModal.isOpen}
        onClose={closeConfirmation}
        onConfirm={handleConfirmationAction}
        title={confirmationModal.title}
        message={confirmationModal.message}
        type={confirmationModal.type}
      />
    </div>
  );
}

