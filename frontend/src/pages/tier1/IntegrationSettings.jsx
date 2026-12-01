import React, { useState, useEffect, useRef } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { useTabFromUrl } from "../../hooks/useTabFromUrl";
import axios from "axios";
import {
  FiSettings,
  FiPlus,
  FiEdit2,
  FiCheck,
  FiX,
  FiRefreshCw,
  FiEye,
  FiEyeOff,
  FiAlertCircle,
  FiCheckCircle,
  FiClock,
  FiMapPin,
  FiShield,
  FiLink,
  FiChevronDown,
  FiUpload,
  FiImage,
  FiBriefcase,
} from "react-icons/fi";
import { getApiUrl } from "../../utils/apiPrefix";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import { TIER1_TABLE_SCROLL, TIER1_PAGE_INNER, TIER1_PAGE_HEADER, TIER1_PAGE_ACTIONS, TIER1_TABS_SCROLL } from "../../utils/tier1Responsive";
import { CRM_PAGE_HEADER_CONTAINER_STYLE } from "../../utils/pageHeaderStyles";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import CrmSkeleton from "../../components/shared/CrmSkeleton";

const theme = {
  primary: "#FF7A00",
  secondary: "#2E2E2E",
  accent: "#C3F8F2",
  background: "#FFFFFF",
  border: "#E5E5E5",
  textPrimary: "#1A1A1A",
  textSecondary: "#4B4B4B",
  error: "#EF4444",
  buttonHover: "#E56B00",
  success: "#10B981",
  warning: "#F59E0B",
  info: "#3B82F6",
  meta: "#1877F2",
  google: "#4285F4",
};

const INTEGRATION_CONFIGS = {
  meta: {
    name: "Meta (Facebook/Instagram)",
    icon: "📘",
    color: theme.meta,
    description: "Sync leads from Facebook and Instagram ads. Tokens are encrypted (AES-256-CBC) in the database.",
    fields: [
      { key: "app_id", label: "App ID", type: "text", required: false, placeholder: "Meta app ID" },
      { key: "app_secret", label: "App Secret", type: "password", required: false, placeholder: "From developers.facebook.com" },
      { key: "user_access_token", label: "User access token", type: "password", required: false, placeholder: "Primary Graph API token" },
      { key: "access_token", label: "System access token (optional)", type: "password", required: false, placeholder: "Fallback if user token empty" },
      { key: "user_id", label: "User ID", type: "text", required: false, placeholder: "Meta user id" },
      { key: "ad_account_id", label: "Ad Account ID", type: "text", required: false, placeholder: "act_123456789" },
      { key: "page_id", label: "Page ID", type: "text", required: false, placeholder: "Required for Conversations & Form leads sync" },
      { key: "page_access_token", label: "Page access token", type: "password", required: false, placeholder: "Optional; page-level API" },
      { key: "pixel_id", label: "Pixel ID", type: "text", required: false, placeholder: "Optional" },
      { key: "verify_token", label: "Webhook verify token", type: "password", required: false, placeholder: "For /meta/webhook?company_id=..." },
    ],
  },
  google_ads: {
    name: "Google Ads",
    icon: "🔍",
    color: theme.google,
    description: "Sync leads from Google Ads campaigns",
    fields: [
      { key: "developer_token", label: "Developer Token", type: "password", required: true, placeholder: "Your developer token" },
      { key: "client_id", label: "Client ID", type: "text", required: true, placeholder: "xxxxx.apps.googleusercontent.com" },
      { key: "client_secret", label: "Client Secret", type: "password", required: true, placeholder: "Client secret" },
      { key: "refresh_token", label: "Refresh Token", type: "password", required: true, placeholder: "OAuth refresh token" },
      { key: "customer_id", label: "Customer ID", type: "text", required: true, placeholder: "123-456-7890" },
    ],
  },
  google_my_business: {
    name: "Google My Business",
    icon: "📍",
    color: "#34A853",
    description: "Manage Google Business Profile",
    fields: [
      { key: "api_key", label: "API Key", type: "password", required: true, placeholder: "Your API key" },
      { key: "location_id", label: "GMB Location ID", type: "text", required: true, placeholder: "accounts/xxx/locations/xxx" },
    ],
  },
  whatsapp_business: {
    name: "WhatsApp Business",
    icon: "💬",
    color: "#25D366",
    description: "Send messages via WhatsApp Business API",
    fields: [
      { key: "phone_number_id", label: "Phone Number ID", type: "text", required: true, placeholder: "Phone number ID" },
      { key: "access_token", label: "Access Token", type: "password", required: true, placeholder: "Access token" },
      { key: "business_account_id", label: "Business Account ID", type: "text", required: false, placeholder: "Optional" },
    ],
  },
};

export default function IntegrationSettings() {
  const [credentials, setCredentials] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingCredential, setEditingCredential] = useState(null);
  const [showPasswordFields, setShowPasswordFields] = useState({});
  const [verifying, setVerifying] = useState(null);

  // Tab state
  const [activeTab, setActiveTab] = useState("integrations");
  useTabFromUrl(setActiveTab, ["integrations", "company"]);

  // Company Logo state
  const [logoLoading, setLogoLoading] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
  const [companyLogo, setCompanyLogo] = useState(null);
  const [logoPreview, setLogoPreview] = useState(null);
  const [showLogoModal, setShowLogoModal] = useState(false);
  const [logoModalTab, setLogoModalTab] = useState("upload");
  const [logoUrlInput, setLogoUrlInput] = useState("");
  const [pendingLogoPreview, setPendingLogoPreview] = useState(null);
  const [pendingLogoFile, setPendingLogoFile] = useState(null);
  const logoInputRef = useRef(null);
  const logoBlobUrlRef = useRef(null);

  // Confirmation Modal state
  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
    type: "danger"
  });

  // Form state
  const [formData, setFormData] = useState({
    integration_type: "meta",
    location_id: "",
    credentials: {},
    is_active: true,
  });
  const [tableNotCreated, setTableNotCreated] = useState(false);

  useEffect(() => {
    fetchCredentials();
    fetchLocations();
    fetchCompanyLogo();
  }, []);

  const fetchCredentials = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      setTableNotCreated(false);
      const token = localStorage.getItem("accessToken");
      const response = await axios.get(getApiUrl("integration-settings/credentials"), {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.data.success) {
        setCredentials(response.data.credentials || []);
        // Check if table doesn't exist message
        if (response.data.message?.includes("not yet created")) {
          setTableNotCreated(true);
        }
      }
    } catch (err) {
      console.error("Error fetching credentials:", err);
      // If 500 error, likely table doesn't exist
      if (err.response?.status === 500) {
        setTableNotCreated(true);
      }
    } finally {
      setLoading(false);
    }
  };

  const fetchLocations = async () => {
    try {
      const token = localStorage.getItem("accessToken");
      const response = await axios.get(getApiUrl("locations"), {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.data.success) {
        setLocations(response.data.locations || []);
      }
    } catch (err) {
      console.error("Error fetching locations:", err);
    }
  };

  const revokeLogoBlobPreview = () => {
    if (logoBlobUrlRef.current) {
      URL.revokeObjectURL(logoBlobUrlRef.current);
      logoBlobUrlRef.current = null;
    }
  };

  const fetchCompanyLogo = async () => {
    try {
      setLogoLoading(true);
      const token = localStorage.getItem("accessToken");
      const response = await axios.get(getApiUrl("integration-settings/company-logo"), {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.data.success) {
        const data = response.data.data;
        setCompanyLogo(data);
        revokeLogoBlobPreview();
        if (data?.hasLogo) {
          if (data.logoSource === "url" && data.logoUrl) {
            setLogoPreview(data.logoUrl);
          } else {
            const imageResponse = await axios.get(
              getApiUrl("integration-settings/company-logo/file"),
              {
                headers: { Authorization: `Bearer ${token}` },
                responseType: "blob",
              }
            );
            const imageUrl = URL.createObjectURL(imageResponse.data);
            logoBlobUrlRef.current = imageUrl;
            setLogoPreview(imageUrl);
          }
        } else {
          setLogoPreview(null);
        }
      }
    } catch (err) {
      console.error("Error fetching company logo:", err);
    } finally {
      setLogoLoading(false);
    }
  };

  const openLogoModal = () => {
    setLogoModalTab(companyLogo?.logoSource === "url" ? "url" : "upload");
    setLogoUrlInput(companyLogo?.logoSource === "url" ? companyLogo.logoUrl || "" : "");
    setPendingLogoFile(null);
    setPendingLogoPreview(null);
    if (logoInputRef.current) logoInputRef.current.value = "";
    setShowLogoModal(true);
  };

  const closeLogoModal = () => {
    if (pendingLogoPreview) URL.revokeObjectURL(pendingLogoPreview);
    setPendingLogoPreview(null);
    setPendingLogoFile(null);
    setShowLogoModal(false);
    if (logoInputRef.current) logoInputRef.current.value = "";
  };

  const validateLogoFile = (file) => {
    const allowedTypes = ["image/jpeg", "image/jpg", "image/png", "image/gif", "image/webp", "image/svg+xml"];
    if (!allowedTypes.includes(file.type)) {
      showError("Invalid File Type", "Please upload an image file (JPEG, PNG, GIF, WebP, or SVG)");
      return false;
    }
    if (file.size > 5 * 1024 * 1024) {
      showError("File Too Large", "Logo file size must be less than 5MB");
      return false;
    }
    return true;
  };

  const handleLogoSelect = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!validateLogoFile(file)) return;

    if (pendingLogoPreview) URL.revokeObjectURL(pendingLogoPreview);
    setPendingLogoFile(file);
    setPendingLogoPreview(URL.createObjectURL(file));
  };

  const handleLogoUrlSave = async () => {
    const url = logoUrlInput.trim();
    if (!url) {
      showError("Validation Error", "Please enter an image URL");
      return;
    }
    try {
      new URL(url);
    } catch {
      showError("Validation Error", "Please enter a valid http or https URL");
      return;
    }
    if (!/^https?:\/\//i.test(url)) {
      showError("Validation Error", "Image URL must start with http:// or https://");
      return;
    }

    try {
      setLogoUploading(true);
      const token = localStorage.getItem("accessToken");
      const response = await axios.put(
        getApiUrl("integration-settings/company-logo/url"),
        { logoUrl: url },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.success) {
        showSuccess("Success", "Company logo link saved successfully");
        closeLogoModal();
        fetchCompanyLogo();
      }
    } catch (err) {
      console.error("Error saving logo URL:", err);
      showError("Save Failed", err.response?.data?.message || "Failed to save company logo link");
    } finally {
      setLogoUploading(false);
    }
  };

  const handleLogoModalSave = async () => {
    if (logoModalTab === "url") {
      await handleLogoUrlSave();
      return;
    }
    if (!pendingLogoFile) {
      showError("Validation Error", "Please choose an image file to upload");
      return;
    }
    await handleLogoUpload(pendingLogoFile);
  };

  const handleLogoUpload = async (file) => {
    try {
      setLogoUploading(true);
      const token = localStorage.getItem("accessToken");

      const formData = new FormData();
      formData.append("logo", file);

      const response = await axios.post(
        getApiUrl("integration-settings/company-logo"),
        formData,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "multipart/form-data",
          },
        }
      );

      if (response.data.success) {
        showSuccess("Success", "Company logo uploaded successfully");
        closeLogoModal();
        fetchCompanyLogo();
      }
    } catch (err) {
      console.error("Error uploading logo:", err);
      showError("Upload Failed", err.response?.data?.message || "Failed to upload company logo");
      // Revert preview on error
      if (companyLogo?.hasLogo) {
        fetchCompanyLogo();
      } else {
        setLogoPreview(null);
      }
    } finally {
      setLogoUploading(false);
      if (logoInputRef.current) {
        logoInputRef.current.value = "";
      }
    }
  };



  const handleSave = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("accessToken");

      // Validate required fields
      const config = INTEGRATION_CONFIGS[formData.integration_type];
      const missingFields = config.fields
        .filter((f) => f.required && !formData.credentials[f.key])
        .map((f) => f.label);

      if (missingFields.length > 0) {
        showError("Validation Error", `Please fill in required fields: ${missingFields.join(", ")}`);
        return;
      }

      const response = await axios.post(
        getApiUrl("integration-settings/credentials"),
        {
          integration_type: formData.integration_type,
          location_id: formData.location_id || null,
          credentials: formData.credentials,
          is_active: formData.is_active,
        },
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (response.data.success) {
        showSuccess("Success", response.data.message || "Credentials saved successfully");
        setShowModal(false);
        resetForm();
        fetchCredentials();
      }
    } catch (err) {
      console.error("Error saving credentials:", err);
      showError("Error", err.response?.data?.message || "Failed to save credentials");
    } finally {
      setLoading(false);
    }
  };



  const handleToggle = async (id, currentStatus) => {
    try {
      const token = localStorage.getItem("accessToken");
      const response = await axios.patch(
        getApiUrl(`integration-settings/credentials/${id}/toggle`),
        { is_active: !currentStatus },
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (response.data.success) {
        fetchCredentials();
      }
    } catch (err) {
      console.error("Error toggling credential:", err);
      showError("Error", err.response?.data?.message || "Failed to toggle credential");
    }
  };

  const handleVerify = async (id) => {
    try {
      setVerifying(id);
      const token = localStorage.getItem("accessToken");
      const response = await axios.post(
        getApiUrl(`integration-settings/credentials/${id}/verify`),
        {},
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (response.data.success) {
        const result = response.data.verification;
        if (result.valid) {
          showSuccess("Verification Successful", result.message || "Credential verified successfully");
        } else {
          showError("Verification Failed", result.message || "Credential verification failed");
        }
        fetchCredentials();
      }
    } catch (err) {
      console.error("Error verifying credential:", err);
      showError("Error", err.response?.data?.message || "Failed to verify credential");
    } finally {
      setVerifying(null);
    }
  };

  const openEditModal = async (credential) => {
    try {
      setLoading(true);
      const token = localStorage.getItem("accessToken");
      const response = await axios.get(getApiUrl(`integration-settings/credentials/${credential.id}`), {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.data.success) {
        const data = response.data.credential;
        setFormData({
          integration_type: data.integration_type,
          location_id: data.location_id || "",
          credentials: data.credentials || {},
          is_active: data.is_active,
        });
        setEditingCredential(credential);
        setShowModal(true);
      }
    } catch (err) {
      console.error("Error fetching credential details:", err);
      showError("Error", "Failed to load credential details");
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setFormData({
      integration_type: "meta",
      location_id: "",
      credentials: {},
      is_active: true,
    });
    setEditingCredential(null);
    setShowPasswordFields({});
  };

  const openAddModal = () => {
    resetForm();
    setShowModal(true);
  };

  const getStatusBadge = (status) => {
    const badges = {
      valid: { color: theme.success, icon: FiCheckCircle, text: "Verified" },
      invalid: { color: theme.error, icon: FiAlertCircle, text: "Invalid" },
      expired: { color: theme.warning, icon: FiClock, text: "Expired" },
      pending: { color: theme.textSecondary, icon: FiClock, text: "Pending" },
    };

    const badge = badges[status] || badges.pending;
    const Icon = badge.icon;

    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          padding: "3px 8px",
          borderRadius: 4,
          fontSize: 10,
          fontWeight: 600,
          backgroundColor: `${badge.color}20`,
          color: badge.color,
        }}
      >
        <Icon size={12} />
        {badge.text}
      </span>
    );
  };

  const getIntegrationIcon = (type) => {
    const config = INTEGRATION_CONFIGS[type];
    return config?.icon || "🔗";
  };

  const getIntegrationName = (type) => {
    const config = INTEGRATION_CONFIGS[type];
    return config?.name || type;
  };

  const getIntegrationColor = (type) => {
    const config = INTEGRATION_CONFIGS[type];
    return config?.color || theme.textSecondary;
  };

  useLiveRefresh(fetchCredentials);

  return (
    <div style={{ background: theme.background, minHeight: "100vh" }}>
      <ConfirmationModal
        isOpen={confirmationModal.isOpen}
        onClose={() => setConfirmationModal({ ...confirmationModal, isOpen: false })}
        title={confirmationModal.title}
        message={confirmationModal.message}
        onConfirm={confirmationModal.onConfirm}
        type={confirmationModal.type}
      />

      {showLogoModal && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
          }}
          onClick={closeLogoModal}
        >
          <div
            style={{
              backgroundColor: theme.background,
              borderRadius: 8,
              padding: "20px",
              maxWidth: "480px",
              width: "90%",
              maxHeight: "85vh",
              overflow: "auto",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 16,
              }}
            >
              <h2 style={{ fontSize: 16, fontWeight: 700, color: theme.textPrimary, margin: 0 }}>
                Company Logo
              </h2>
              <button
                onClick={closeLogoModal}
                style={{ background: "none", border: "none", cursor: "pointer", padding: 4 }}
                type="button"
              >
                <FiX size={20} color={theme.textSecondary} />
              </button>
            </div>

            <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
              <button
                type="button"
                onClick={() => setLogoModalTab("upload")}
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  borderRadius: 6,
                  border: `1px solid ${logoModalTab === "upload" ? theme.primary : theme.border}`,
                  background: logoModalTab === "upload" ? `${theme.primary}12` : theme.background,
                  color: logoModalTab === "upload" ? theme.primary : theme.textSecondary,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <FiUpload size={14} />
                Upload image
              </button>
              <button
                type="button"
                onClick={() => setLogoModalTab("url")}
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  borderRadius: 6,
                  border: `1px solid ${logoModalTab === "url" ? theme.primary : theme.border}`,
                  background: logoModalTab === "url" ? `${theme.primary}12` : theme.background,
                  color: logoModalTab === "url" ? theme.primary : theme.textSecondary,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <FiLink size={14} />
                Image link
              </button>
            </div>

            {logoModalTab === "upload" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <p style={{ fontSize: 12, color: theme.textSecondary, margin: 0 }}>
                  Choose an image from your device. JPEG, PNG, GIF, WebP, or SVG up to 5MB.
                </p>
                <div
                  style={{
                    border: `2px dashed ${theme.border}`,
                    borderRadius: 8,
                    padding: 20,
                    textAlign: "center",
                    background: "#FAFAFA",
                  }}
                >
                  {(pendingLogoPreview || logoPreview) && (
                    <img
                      src={pendingLogoPreview || logoPreview}
                      alt="Logo preview"
                      style={{
                        maxWidth: "100%",
                        maxHeight: 120,
                        objectFit: "contain",
                        marginBottom: 12,
                      }}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    disabled={logoUploading}
                    style={{
                      background: theme.primary,
                      color: "#fff",
                      padding: "8px 16px",
                      borderRadius: 6,
                      border: "none",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: logoUploading ? "not-allowed" : "pointer",
                      opacity: logoUploading ? 0.6 : 1,
                    }}
                  >
                    {pendingLogoFile ? "Change file" : "Choose file"}
                  </button>
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/gif,image/webp,image/svg+xml"
                    onChange={handleLogoSelect}
                    style={{ display: "none" }}
                  />
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <p style={{ fontSize: 12, color: theme.textSecondary, margin: 0 }}>
                  Paste a public image URL (http or https). Used on invoices, reports, and emails.
                </p>
                <label style={{ fontSize: 12, fontWeight: 600, color: theme.textPrimary }}>
                  Image URL
                </label>
                <input
                  type="url"
                  value={logoUrlInput}
                  onChange={(e) => setLogoUrlInput(e.target.value)}
                  placeholder="https://example.com/logo.png"
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: 6,
                    border: `1px solid ${theme.border}`,
                    fontSize: 13,
                    boxSizing: "border-box",
                  }}
                />
                {logoUrlInput.trim() && /^https?:\/\//i.test(logoUrlInput.trim()) && (
                  <div
                    style={{
                      padding: 12,
                      border: `1px solid ${theme.border}`,
                      borderRadius: 8,
                      background: "#FAFAFA",
                      textAlign: "center",
                    }}
                  >
                    <img
                      src={logoUrlInput.trim()}
                      alt="Logo preview"
                      style={{ maxWidth: "100%", maxHeight: 120, objectFit: "contain" }}
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            <div className="crm-modal-footer" style={{ gap: 8, marginTop: 20 }}>
              <button
                type="button"
                onClick={closeLogoModal}
                disabled={logoUploading}
                style={{
                  padding: "8px 16px",
                  borderRadius: 6,
                  border: `1px solid ${theme.border}`,
                  background: theme.background,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: logoUploading ? "not-allowed" : "pointer",
                  color: theme.textSecondary,
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleLogoModalSave}
                disabled={logoUploading}
                style={{
                  padding: "8px 16px",
                  borderRadius: 6,
                  border: "none",
                  background: theme.primary,
                  color: "#fff",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: logoUploading ? "not-allowed" : "pointer",
                  opacity: logoUploading ? 0.6 : 1,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                {logoUploading ? (
                  <>
                    <FiRefreshCw size={14} style={{ animation: "spin 1s linear infinite" }} />
                    Saving...
                  </>
                ) : (
                  "Save logo"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className={TIER1_PAGE_INNER}>
        {/* Header Section */}
        <div style={CRM_PAGE_HEADER_CONTAINER_STYLE}>
          <div
            className={TIER1_PAGE_HEADER}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "8px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
              <div className="crm-page-header__icon">
                <FiSettings size={20} />
              </div>
              <div>
                <h1 className="crm-page-header__title">Integration Settings</h1>
                <p className="crm-page-header__subtitle">Configure API credentials and company branding</p>
              </div>
            </div>

            {activeTab === "integrations" && (
              <div className={TIER1_PAGE_ACTIONS}>
                <button
                  onClick={fetchCredentials}
                  style={{
                    background: "#FFFFFF",
                    color: "#344054",
                    padding: "6px 12px",
                    borderRadius: 6,
                    border: "1px solid #D0D5DD",
                    fontWeight: 500,
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    cursor: "pointer",
                    fontSize: 12,
                    transition: "all 0.2s ease",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "#F9FAFB")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "#FFFFFF")}
                >
                  <FiRefreshCw size={12} /> Refresh
                </button>

                <button
                  onClick={openAddModal}
                  style={{
                    background: theme.primary,
                    color: "#fff",
                    padding: "6px 12px",
                    borderRadius: 6,
                    border: "none",
                    fontWeight: 500,
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    cursor: "pointer",
                    fontSize: 12,
                    transition: "all 0.2s ease",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = theme.buttonHover)}
                  onMouseLeave={(e) => (e.currentTarget.style.background = theme.primary)}
                >
                  <FiPlus size={12} /> Add Integration
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Tab Navigation */}
        <div
          className={TIER1_TABS_SCROLL}
          style={{
            display: "flex",
            gap: 0,
            marginBottom: 12,
            borderBottom: `1px solid ${theme.border}`,
          }}
        >
          <button
            onClick={() => setActiveTab("integrations")}
            style={{
              padding: "10px 20px",
              background: activeTab === "integrations" ? theme.background : "transparent",
              color: activeTab === "integrations" ? theme.primary : theme.textSecondary,
              border: "none",
              borderBottom: activeTab === "integrations" ? `2px solid ${theme.primary}` : "2px solid transparent",
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: 6,
              transition: "all 0.2s ease",
            }}
          >
            <FiLink size={14} />
            Integrations
          </button>
          <button
            onClick={() => setActiveTab("company")}
            style={{
              padding: "10px 20px",
              background: activeTab === "company" ? theme.background : "transparent",
              color: activeTab === "company" ? theme.primary : theme.textSecondary,
              border: "none",
              borderBottom: activeTab === "company" ? `2px solid ${theme.primary}` : "2px solid transparent",
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: 6,
              transition: "all 0.2s ease",
            }}
          >
            <FiBriefcase size={14} />
            Company Branding
          </button>
        </div>

        {/* Company Branding Tab Content */}
        {activeTab === "company" && (
          <div
            style={{
              background: theme.background,
              borderRadius: 8,
              border: `1px solid ${theme.border}`,
              padding: "20px",
            }}
          >
            <div style={{ maxWidth: 600 }}>
              <h2
                style={{
                  fontSize: 16,
                  fontWeight: 600,
                  color: theme.textPrimary,
                  marginTop: 0,
                  marginBottom: 4,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <FiImage size={18} />
                Company Logo
              </h2>
              <p
                style={{
                  fontSize: 12,
                  color: theme.textSecondary,
                  marginBottom: 20,
                }}
              >
                Upload a logo file or paste an image link. This logo is used on invoices, reports, emails, and other documents.
                Recommended size: 300x100 pixels. Upload formats: JPEG, PNG, GIF, WebP, SVG (max 5MB).
              </p>

              {/* Logo Preview and Upload Section */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 16,
                  padding: 24,
                  border: `2px dashed ${theme.border}`,
                  borderRadius: 8,
                  background: "#FAFAFA",
                }}
              >
                {logoLoading ? (
                  <div style={{ padding: 16, width: "100%" }}>
                    <CrmSkeleton name="tier1-integration-logo" loading layout="tier1-integration-logo">
                      <div style={{ minHeight: 120, width: "100%", maxWidth: 300, margin: "0 auto" }} />
                    </CrmSkeleton>
                  </div>
                ) : logoPreview ? (
                  <>
                    <div
                      style={{
                        width: "100%",
                        maxWidth: 300,
                        display: "flex",
                        justifyContent: "center",
                        alignItems: "center",
                        padding: 16,
                        background: "#fff",
                        borderRadius: 8,
                        border: `1px solid ${theme.border}`,
                      }}
                    >
                      <img
                        src={logoPreview}
                        alt="Company Logo"
                        style={{
                          maxWidth: "100%",
                          maxHeight: 150,
                          objectFit: "contain",
                        }}
                      />
                    </div>
                    {(companyLogo?.logoFileName || companyLogo?.logoSource === "url") && (
                      <p
                        style={{
                          fontSize: 11,
                          color: theme.textSecondary,
                          margin: 0,
                        }}
                      >
                        {companyLogo.logoSource === "url" ? "Image link" : companyLogo.logoFileName}
                        {companyLogo.logoUpdatedAt && (
                          <span style={{ marginLeft: 8 }}>
                            (Updated: {new Date(companyLogo.logoUpdatedAt).toLocaleDateString()})
                          </span>
                        )}
                      </p>
                    )}
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        onClick={openLogoModal}
                        disabled={logoUploading}
                        style={{
                          background: theme.primary,
                          color: "#fff",
                          padding: "8px 16px",
                          borderRadius: 6,
                          border: "none",
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: logoUploading ? "not-allowed" : "pointer",
                          opacity: logoUploading ? 0.6 : 1,
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        {logoUploading ? (
                          <>
                            <FiRefreshCw
                              size={14}
                              style={{ animation: "spin 1s linear infinite" }}
                            />
                            Uploading...
                          </>
                        ) : (
                          <>
                            <FiUpload size={14} />
                            Change Logo
                          </>
                        )}
                      </button>

                    </div>
                  </>
                ) : (
                  <>
                    <div
                      style={{
                        width: 80,
                        height: 80,
                        borderRadius: "50%",
                        background: `${theme.primary}15`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <FiImage size={32} color={theme.primary} />
                    </div>
                    <div style={{ textAlign: "center" }}>
                      <p
                        style={{
                          fontSize: 14,
                          fontWeight: 600,
                          color: theme.textPrimary,
                          margin: 0,
                          marginBottom: 4,
                        }}
                      >
                        No logo uploaded
                      </p>
                      <p
                        style={{
                          fontSize: 12,
                          color: theme.textSecondary,
                          margin: 0,
                        }}
                      >
                        Click below to add your company logo
                      </p>
                    </div>
                    <button
                      onClick={openLogoModal}
                      disabled={logoUploading}
                      style={{
                        background: theme.primary,
                        color: "#fff",
                        padding: "10px 24px",
                        borderRadius: 6,
                        border: "none",
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: logoUploading ? "not-allowed" : "pointer",
                        opacity: logoUploading ? 0.6 : 1,
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        transition: "all 0.2s ease",
                      }}
                      onMouseEnter={(e) => {
                        if (!logoUploading) e.currentTarget.style.background = theme.buttonHover;
                      }}
                      onMouseLeave={(e) => {
                        if (!logoUploading) e.currentTarget.style.background = theme.primary;
                      }}
                    >
                      {logoUploading ? (
                        <>
                          <FiRefreshCw
                            size={16}
                            style={{ animation: "spin 1s linear infinite" }}
                          />
                          Uploading...
                        </>
                      ) : (
                        <>
                          <FiUpload size={16} />
                          Add Logo
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>

              {/* Info Note */}
              <div
                style={{
                  marginTop: 16,
                  padding: "12px 16px",
                  background: `${theme.info}10`,
                  borderRadius: 6,
                  border: `1px solid ${theme.info}30`,
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 10,
                }}
              >
                <FiAlertCircle size={16} color={theme.info} style={{ marginTop: 2, flexShrink: 0 }} />
                <div style={{ fontSize: 11, color: theme.textSecondary }}>
                  <strong style={{ color: theme.textPrimary }}>Tip:</strong> For best results, use a logo with a
                  transparent background (PNG or SVG format). The logo will be automatically scaled to fit
                  different contexts while maintaining aspect ratio.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Integrations Tab Content */}
        {activeTab === "integrations" && (
          <>

            {/* Warning Banner - Table Not Created */}
            {tableNotCreated && (
              <div
                style={{
                  background: `${theme.warning}15`,
                  borderRadius: 8,
                  padding: "12px 16px",
                  marginBottom: 12,
                  border: `1px solid ${theme.warning}50`,
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 10,
                }}
              >
                <FiAlertCircle size={18} color={theme.warning} style={{ marginTop: 2 }} />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: theme.textPrimary, marginBottom: 4 }}>
                    Database Setup Required
                  </div>
                  <div style={{ fontSize: 12, color: theme.textSecondary, marginBottom: 8 }}>
                    The integration credentials table has not been created yet. Please run the SQL migration in your Supabase dashboard to enable this feature.
                  </div>
                  <details style={{ fontSize: 11, color: theme.textSecondary }}>
                    <summary style={{ cursor: "pointer", fontWeight: 500, color: theme.primary }}>
                      View SQL Migration
                    </summary>
                    <pre style={{
                      background: "#1a1a1a",
                      color: "#e0e0e0",
                      padding: 12,
                      borderRadius: 4,
                      marginTop: 8,
                      fontSize: 10,
                      overflow: "auto",
                      maxHeight: 200
                    }}>
                      {`CREATE TABLE IF NOT EXISTS public.integration_credentials (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  location_id uuid,
  integration_type varchar(50) NOT NULL,
  credentials_encrypted text NOT NULL,
  encryption_key_id varchar(100) NOT NULL,
  encryption_iv varchar(100) NOT NULL,
  is_active boolean DEFAULT true,
  last_verified_at timestamptz,
  verification_status varchar(20) DEFAULT 'pending',
  created_by integer,
  updated_by integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
  FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE CASCADE,
  UNIQUE (company_id, location_id, integration_type)
);`}
                    </pre>
                  </details>
                </div>
              </div>
            )}

            {/* Info Banner */}
            <div
              style={{
                background: `${theme.info}10`,
                borderRadius: 8,
                padding: "12px 16px",
                marginBottom: 12,
                border: `1px solid ${theme.info}30`,
                display: "flex",
                alignItems: "flex-start",
                gap: 10,
              }}
            >
              <FiShield size={16} color={theme.info} style={{ marginTop: 2 }} />
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: theme.textPrimary, marginBottom: 4 }}>
                  Secure Credential Storage
                </div>
                <div style={{ fontSize: 11, color: theme.textSecondary }}>
                  All API tokens and secrets are encrypted using AES-256 encryption before storage.
                  Company-wide credentials apply to all locations unless overridden with location-specific credentials.
                </div>
              </div>
            </div>

            {/* Integration Cards Grid */}
            <div className="tier1-card-grid" style={{ marginBottom: 16 }}>
              {Object.entries(INTEGRATION_CONFIGS).map(([key, config]) => {
                const configuredCreds = credentials.filter((c) => c.integration_type === key);
                const hasCompanyWide = configuredCreds.some((c) => !c.location_id);
                const locationCount = configuredCreds.filter((c) => c.location_id).length;

                return (
                  <div
                    key={key}
                    style={{
                      background: theme.background,
                      borderRadius: 8,
                      border: `1px solid ${theme.border}`,
                      overflow: "hidden",
                      transition: "all 0.2s ease",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.08)";
                      e.currentTarget.style.borderColor = config.color;
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.boxShadow = "none";
                      e.currentTarget.style.borderColor = theme.border;
                    }}
                  >
                    <div
                      style={{
                        background: `${config.color}10`,
                        padding: "12px 16px",
                        borderBottom: `1px solid ${theme.border}`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span style={{ fontSize: 24 }}>{config.icon}</span>
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 600, color: theme.textPrimary }}>
                            {config.name}
                          </div>
                          <div style={{ fontSize: 11, color: theme.textSecondary }}>{config.description}</div>
                        </div>
                      </div>
                    </div>

                    <div style={{ padding: "12px 16px" }}>
                      {configuredCreds.length === 0 ? (
                        <div style={{ textAlign: "center", padding: "16px 0" }}>
                          <FiLink size={24} color={theme.textSecondary} style={{ marginBottom: 8 }} />
                          <div style={{ fontSize: 12, color: theme.textSecondary, marginBottom: 12 }}>
                            Not configured
                          </div>
                          <button
                            onClick={() => {
                              setFormData({ ...formData, integration_type: key });
                              setShowModal(true);
                            }}
                            style={{
                              background: config.color,
                              color: "#fff",
                              padding: "6px 12px",
                              borderRadius: 6,
                              border: "none",
                              fontSize: 11,
                              fontWeight: 500,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                            }}
                          >
                            <FiPlus size={12} /> Configure
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                            <div style={{ fontSize: 11, color: theme.textSecondary }}>
                              {hasCompanyWide && (
                                <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                  <FiCheckCircle size={12} color={theme.success} />
                                  Company-wide configured
                                </span>
                              )}
                            </div>
                            {locationCount > 0 && (
                              <span
                                style={{
                                  fontSize: 10,
                                  background: `${config.color}20`,
                                  color: config.color,
                                  padding: "2px 6px",
                                  borderRadius: 4,
                                }}
                              >
                                +{locationCount} location{locationCount > 1 ? "s" : ""}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Credentials Table */}
            <div
              style={{
                background: theme.background,
                borderRadius: 8,
                border: `1px solid ${theme.border}`,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  padding: "12px 16px",
                  borderBottom: `1px solid ${theme.border}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: theme.textPrimary }}>
                  Configured Credentials
                </h2>
                <span
                  style={{
                    fontSize: 11,
                    color: theme.textSecondary,
                    background: "#F3F4F6",
                    padding: "2px 8px",
                    borderRadius: 4,
                  }}
                >
                  {credentials.length} total
                </span>
              </div>

              {loading && credentials.length === 0 ? (
                <div style={{ padding: "24px 16px" }}>
                  <CrmSkeleton name="tier1-integration-credentials" loading layout="tier1-integration-table">
                    <div style={{ minHeight: 200, width: "100%" }} />
                  </CrmSkeleton>
                </div>
              ) : credentials.length === 0 ? (
                <div style={{ padding: "40px", textAlign: "center", color: theme.textSecondary }}>
                  <FiSettings size={32} color={theme.textSecondary} />
                  <p style={{ marginTop: "12px", fontSize: 14, fontWeight: "600" }}>No credentials configured</p>
                  <p style={{ marginTop: "4px", fontSize: 12 }}>
                    Add your first integration to start syncing leads
                  </p>
                </div>
              ) : (
                <div className={TIER1_TABLE_SCROLL} style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr style={{ backgroundColor: theme.secondary, color: "#fff" }}>
                        <th style={{ padding: "10px 12px", textAlign: "left", fontSize: 12, fontWeight: 600 }}>
                          Integration
                        </th>
                        <th style={{ padding: "10px 12px", textAlign: "left", fontSize: 12, fontWeight: 600 }}>
                          Scope
                        </th>
                        <th style={{ padding: "10px 12px", textAlign: "left", fontSize: 12, fontWeight: 600 }}>
                          Status
                        </th>
                        <th style={{ padding: "10px 12px", textAlign: "left", fontSize: 12, fontWeight: 600 }}>
                          Verified
                        </th>
                        <th style={{ padding: "10px 12px", textAlign: "left", fontSize: 12, fontWeight: 600 }}>
                          Last Updated
                        </th>
                        <th style={{ padding: "10px 12px", textAlign: "center", fontSize: 12, fontWeight: 600 }}>
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {credentials.map((cred) => (
                        <tr
                          key={cred.id}
                          style={{
                            borderBottom: `1px solid ${theme.border}`,
                            transition: "background 0.2s ease",
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#F9FAFB")}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                        >
                          <td style={{ padding: "10px 12px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <span style={{ fontSize: 18 }}>{getIntegrationIcon(cred.integration_type)}</span>
                              <div>
                                <div style={{ fontSize: 12, fontWeight: 600, color: theme.textPrimary }}>
                                  {getIntegrationName(cred.integration_type)}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: "10px 12px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                              <FiMapPin size={12} color={theme.textSecondary} />
                              <span style={{ fontSize: 12, color: theme.textSecondary }}>
                                {cred.location_name || "All Locations"}
                              </span>
                            </div>
                          </td>
                          <td style={{ padding: "10px 12px" }}>
                            <button
                              onClick={() => handleToggle(cred.id, cred.is_active)}
                              style={{
                                background: cred.is_active ? `${theme.success}20` : `${theme.textSecondary}20`,
                                color: cred.is_active ? theme.success : theme.textSecondary,
                                padding: "4px 10px",
                                borderRadius: 4,
                                border: "none",
                                fontSize: 11,
                                fontWeight: 600,
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              {cred.is_active ? (
                                <>
                                  <FiCheck size={12} /> Active
                                </>
                              ) : (
                                <>
                                  <FiX size={12} /> Disabled
                                </>
                              )}
                            </button>
                          </td>
                          <td style={{ padding: "10px 12px" }}>{getStatusBadge(cred.verification_status)}</td>
                          <td style={{ padding: "10px 12px" }}>
                            <span style={{ fontSize: 11, color: theme.textSecondary }}>
                              {cred.updated_at ? new Date(cred.updated_at).toLocaleString() : "N/A"}
                            </span>
                          </td>
                          <td style={{ padding: "10px 12px", textAlign: "center" }}>
                            <div style={{ display: "flex", gap: 4, justifyContent: "center" }}>
                              <button
                                onClick={() => handleVerify(cred.id)}
                                disabled={verifying === cred.id}
                                title="Verify credentials"
                                style={{
                                  background: theme.info,
                                  color: "#fff",
                                  padding: "4px 8px",
                                  borderRadius: 4,
                                  border: "none",
                                  cursor: verifying === cred.id ? "not-allowed" : "pointer",
                                  opacity: verifying === cred.id ? 0.6 : 1,
                                }}
                              >
                                <FiRefreshCw
                                  size={12}
                                  style={{ animation: verifying === cred.id ? "spin 1s linear infinite" : "none" }}
                                />
                              </button>
                              <button
                                onClick={() => openEditModal(cred)}
                                title="Edit"
                                style={{
                                  background: theme.warning,
                                  color: "#fff",
                                  padding: "4px 8px",
                                  borderRadius: 4,
                                  border: "none",
                                  cursor: "pointer",
                                }}
                              >
                                <FiEdit2 size={12} />
                              </button>

                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Add/Edit Modal */}
      {showModal && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
          }}
          onClick={() => {
            setShowModal(false);
            resetForm();
          }}
        >
          <div
            className="crm-modal-panel"
            style={{ maxWidth: "550px", width: "90%", maxHeight: "85vh" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <FiLink size={18} />
                <h2>
                  {editingCredential ? "Edit Integration Credentials" : "Add Integration Credentials"}
                </h2>
              </div>
              <button
                type="button"
                className="crm-modal-close"
                onClick={() => {
                  setShowModal(false);
                  resetForm();
                }}
                aria-label="Close"
              >
                <FiX size={18} />
              </button>
            </div>

            <div className="crm-modal-body-pad" style={{ flex: 1, minHeight: 0 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              {/* Integration Type */}
              <div>
                <label
                  style={{
                    display: "block",
                    marginBottom: "6px",
                    fontSize: "12px",
                    fontWeight: "600",
                    color: theme.textPrimary,
                  }}
                >
                  Integration Type <span style={{ color: theme.error }}>*</span>
                </label>
                <div style={{ position: "relative" }}>
                  <select
                    value={formData.integration_type}
                    onChange={(e) =>
                      setFormData({ ...formData, integration_type: e.target.value, credentials: {} })
                    }
                    disabled={editingCredential}
                    style={{
                      width: "100%",
                      padding: "10px 32px 10px 12px",
                      borderRadius: 6,
                      border: `1px solid ${theme.border}`,
                      fontSize: 13,
                      fontWeight: 500,
                      cursor: editingCredential ? "not-allowed" : "pointer",
                      appearance: "none",
                      background: editingCredential ? "#F9FAFB" : theme.background,
                    }}
                  >
                    {Object.entries(INTEGRATION_CONFIGS).map(([key, config]) => (
                      <option key={key} value={key}>
                        {config.icon} {config.name}
                      </option>
                    ))}
                  </select>
                  <FiChevronDown
                    style={{
                      position: "absolute",
                      right: 12,
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: theme.textSecondary,
                      pointerEvents: "none",
                    }}
                  />
                </div>
              </div>

              {/* Location Scope */}
              <div>
                <label
                  style={{
                    display: "block",
                    marginBottom: "6px",
                    fontSize: "12px",
                    fontWeight: "600",
                    color: theme.textPrimary,
                  }}
                >
                  Scope
                </label>
                <div style={{ position: "relative" }}>
                  <select
                    value={formData.location_id}
                    onChange={(e) => setFormData({ ...formData, location_id: e.target.value })}
                    disabled={editingCredential}
                    style={{
                      width: "100%",
                      padding: "10px 32px 10px 12px",
                      borderRadius: 6,
                      border: `1px solid ${theme.border}`,
                      fontSize: 13,
                      fontWeight: 500,
                      cursor: editingCredential ? "not-allowed" : "pointer",
                      appearance: "none",
                      background: editingCredential ? "#F9FAFB" : theme.background,
                    }}
                  >
                    <option value="">All Locations (Company-wide)</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                  <FiChevronDown
                    style={{
                      position: "absolute",
                      right: 12,
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: theme.textSecondary,
                      pointerEvents: "none",
                    }}
                  />
                </div>
                <p style={{ margin: "4px 0 0", fontSize: 10, color: theme.textSecondary }}>
                  Location-specific credentials override company-wide settings for that location
                </p>
              </div>

              {/* Credential Fields */}
              <div
                style={{
                  background: "#F9FAFB",
                  padding: "16px",
                  borderRadius: 6,
                  border: `1px solid ${theme.border}`,
                }}
              >
                <h3 style={{ fontSize: 13, fontWeight: 600, color: theme.textPrimary, marginBottom: 12, marginTop: 0 }}>
                  {INTEGRATION_CONFIGS[formData.integration_type]?.name} Credentials
                </h3>

                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {INTEGRATION_CONFIGS[formData.integration_type]?.fields.map((field) => (
                    <div key={field.key}>
                      <label
                        style={{
                          display: "block",
                          marginBottom: "6px",
                          fontSize: "12px",
                          fontWeight: "600",
                          color: theme.textPrimary,
                        }}
                      >
                        {field.label} {field.required && <span style={{ color: theme.error }}>*</span>}
                      </label>
                      <div style={{ position: "relative" }}>
                        <input
                          type={
                            field.type === "password" && !showPasswordFields[field.key] ? "password" : "text"
                          }
                          value={formData.credentials[field.key] || ""}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              credentials: { ...formData.credentials, [field.key]: e.target.value },
                            })
                          }
                          placeholder={field.placeholder}
                          style={{
                            width: "100%",
                            padding: "10px",
                            paddingRight: field.type === "password" ? 40 : 10,
                            borderRadius: 6,
                            border: `1px solid ${theme.border}`,
                            fontSize: 12,
                            fontFamily: field.type === "password" ? "monospace" : "inherit",
                          }}
                        />
                        {field.type === "password" && (
                          <button
                            type="button"
                            onClick={() =>
                              setShowPasswordFields({
                                ...showPasswordFields,
                                [field.key]: !showPasswordFields[field.key],
                              })
                            }
                            style={{
                              position: "absolute",
                              right: 10,
                              top: "50%",
                              transform: "translateY(-50%)",
                              background: "none",
                              border: "none",
                              cursor: "pointer",
                              padding: 4,
                            }}
                          >
                            {showPasswordFields[field.key] ? (
                              <FiEyeOff size={14} color={theme.textSecondary} />
                            ) : (
                              <FiEye size={14} color={theme.textSecondary} />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Active Toggle */}
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <input
                  type="checkbox"
                  id="is_active"
                  checked={formData.is_active}
                  onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                  style={{ width: 16, height: 16, cursor: "pointer" }}
                />
                <label htmlFor="is_active" style={{ fontSize: 12, color: theme.textPrimary, cursor: "pointer" }}>
                  Enable this integration immediately
                </label>
              </div>
            </div>
            </div>

            <div className="crm-modal-footer">
              <button
                type="button"
                className="crm-modal-btn crm-modal-btn-cancel"
                onClick={() => {
                  setShowModal(false);
                  resetForm();
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="crm-modal-btn crm-modal-btn-primary"
                onClick={handleSave}
                disabled={loading}
              >
                {loading ? "Saving..." : (editingCredential ? "Update Credentials" : "Save Credentials")}
              </button>
            </div>
          </div>
        </div>
      )}

      <style>
        {`
          @keyframes spin {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
          }
        `}
      </style>
    </div>
  );
}

























