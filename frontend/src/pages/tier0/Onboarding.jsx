import React, { useState, useRef, useCallback, useEffect } from "react";
import { useTabFromUrl } from "../../hooks/useTabFromUrl";
import {
  Upload,
  Download,
  Eye,
  X,
  CheckCircle,
  AlertTriangle,
  FileSpreadsheet,
  Building2,
  MapPin,
  Users,
  Wrench,
  Box,
  Award,
  Loader2,
  Trash2,
  ChevronDown,
  ChevronUp,
  Rocket,
} from "lucide-react";
import { onboardingAPI, tier0API } from "../../services/api";
import CrmSkeleton from "../../components/shared/CrmSkeleton";

const TAB_ORDER = ["company", "locations", "staff", "sku", "expertise", "services"];

const TAB_LABELS = {
  company: "Company",
  locations: "Locations",
  staff: "Staff",
  sku: "SKU",
  expertise: "Expertise",
  services: "Services",
};

const FILE_TYPES = [
  {
    key: "company",
    label: "Company",
    icon: Building2,
    color: "#6366f1",
    required: true,
    description: "Company name, subdomain, country & currency",
  },
  {
    key: "locations",
    label: "Locations",
    icon: MapPin,
    color: "#10b981",
    required: false,
    description: "Stores, branches, warehouses with addresses",
  },
  {
    key: "staff",
    label: "Staff",
    icon: Users,
    color: "#f59e0b",
    required: false,
    description: "Employees with roles, tiers & wage info",
  },
  {
    key: "sku",
    label: "SKUs",
    icon: Box,
    color: "#ec4899",
    required: false,
    description: "Products/materials with codes & pricing",
  },
  {
    key: "expertise",
    label: "Expertise",
    icon: Award,
    color: "#8b5cf6",
    required: false,
    description: "Skill categories for staff assignment",
  },
  {
    key: "services",
    label: "Services",
    icon: Wrench,
    color: "#14b8a6",
    required: false,
    description: "Service offerings with pricing & duration",
  },
];

const fileTypeForTab = (tab) => FILE_TYPES.find((f) => f.key === tab);

const needsCompany = (tab) => tab !== "company";

function downloadBlob(blob, filename) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

const Onboarding = () => {
  const [activeTab, setActiveTab] = useState("company");
  useTabFromUrl(setActiveTab, TAB_ORDER);
  const [files, setFiles] = useState({});
  const [previews, setPreviews] = useState({});
  const [activePreview, setActivePreview] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState(null);
  const [expandedErrors, setExpandedErrors] = useState(false);
  const fileInputRefs = useRef({});

  const [companies, setCompanies] = useState([]);
  const [loadingCompanies, setLoadingCompanies] = useState(true);
  const [selectedCompanyId, setSelectedCompanyId] = useState(null);

  const [locations, setLocations] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [skuList, setSkuList] = useState([]);
  const [expertiseList, setExpertiseList] = useState([]);
  const [servicesList, setServicesList] = useState([]);
  const [loadingTable, setLoadingTable] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalFile, setModalFile] = useState(null);
  const modalInputRef = useRef(null);

  const loadCompanies = useCallback(async () => {
    setLoadingCompanies(true);
    try {
      const res = await tier0API.getAllCompanies();
      const list = res?.data || [];
      setCompanies(list);
      setSelectedCompanyId((prev) => {
        if (prev && !list.some((c) => c.id === prev)) return null;
        return prev;
      });
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingCompanies(false);
    }
  }, []);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  const loadContextForCompany = useCallback(async (companyId) => {
    if (!companyId) {
      setLocations([]);
      setStaffList([]);
      setSkuList([]);
      setExpertiseList([]);
      setServicesList([]);
      return;
    }
    setLoadingTable(true);
    try {
      const [locRes, staffRes, skuRes, expRes, svcRes] = await Promise.allSettled([
        tier0API.getAllLocations({ company_id: companyId }),
        tier0API.getAllStaff({ company_id: companyId }),
        onboardingAPI.listData("sku", companyId),
        onboardingAPI.listData("expertise", companyId),
        onboardingAPI.listData("services", companyId),
      ]);

      setLocations(
        locRes.status === "fulfilled" ? (locRes.value?.data || []) : []
      );
      setStaffList(
        staffRes.status === "fulfilled" ? (staffRes.value?.data || []) : []
      );
      setSkuList(
        skuRes.status === "fulfilled" ? (skuRes.value?.data || []) : []
      );
      setExpertiseList(
        expRes.status === "fulfilled" ? (expRes.value?.data || []) : []
      );
      setServicesList(
        svcRes.status === "fulfilled" ? (svcRes.value?.data || []) : []
      );

      [locRes, staffRes, skuRes, expRes, svcRes].forEach((r) => {
        if (r.status === "rejected") {
          console.error("Onboarding context fetch failed:", r.reason);
        }
      });
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingTable(false);
    }
  }, []);

  useEffect(() => {
    loadContextForCompany(selectedCompanyId);
  }, [selectedCompanyId, loadContextForCompany]);

  const handleDownloadTemplate = useCallback(async (type) => {
    try {
      const blob = await onboardingAPI.downloadTemplate(type);
      downloadBlob(blob, `onboarding_${type}_template.xlsx`);
    } catch (err) {
      console.error("Download failed:", err);
      alert("Failed to download template. Please try again.");
    }
  }, []);

  const handleExport = useCallback(
    async (type) => {
      try {
        if (type !== "companies" && !selectedCompanyId) {
          alert("Select a company first (click a row in the companies table).");
          return;
        }
        const blob = await onboardingAPI.exportData(
          type,
          type === "companies" ? undefined : selectedCompanyId
        );
        const names = {
          companies: "onboarding_export_companies.xlsx",
          locations: "onboarding_export_locations.xlsx",
          staff: "onboarding_export_staff.xlsx",
          sku: "onboarding_export_skus.xlsx",
          expertise: "onboarding_export_expertise.xlsx",
          services: "onboarding_export_services.xlsx",
        };
        downloadBlob(blob, names[type] || "export.xlsx");
      } catch (err) {
        console.error(err);
        const msg =
          err.response?.data?.error ||
          (typeof err.response?.data === "string" ? err.response.data : null) ||
          "Export failed.";
        alert(msg);
      }
    },
    [selectedCompanyId]
  );

  const handleFileSelect = useCallback((key, file) => {
    if (!file) return;
    setFiles((prev) => ({ ...prev, [key]: file }));
    setPreviews((prev) => {
      const u = { ...prev };
      delete u[key];
      return u;
    });
  }, []);

  const handleRemoveFile = useCallback((key) => {
    setFiles((prev) => {
      const u = { ...prev };
      delete u[key];
      return u;
    });
    setPreviews((prev) => {
      const u = { ...prev };
      delete u[key];
      return u;
    });
    if (fileInputRefs.current[key]) fileInputRefs.current[key].value = "";
  }, []);

  const handlePreview = useCallback(
    async (key) => {
      const file = files[key];
      if (!file) return;
      if (previews[key]) {
        setActivePreview(key);
        return;
      }
      try {
        const data = await onboardingAPI.previewFile(file);
        setPreviews((prev) => ({ ...prev, [key]: data }));
        setActivePreview(key);
      } catch (err) {
        console.error("Preview failed:", err);
        alert(
          err.response?.data?.error || "Failed to preview file. Please check the file format."
        );
      }
    },
    [files, previews]
  );

  const stepNameForTab = (tab) => {
    if (tab === "locations") return "locations";
    if (tab === "staff") return "staff";
    if (tab === "sku") return "sku";
    if (tab === "expertise") return "expertise";
    if (tab === "services") return "services";
    return "";
  };

  const runCompanyImport = async (file) => {
    setProcessing(true);
    setResult(null);
    try {
      const data = await onboardingAPI.processCompanyOnly(file);
      setResult({
        success: true,
        message: data.message,
        counts: { company: 1 },
      });
      await loadCompanies();
      if (data.company?.id) {
        setSelectedCompanyId(data.company.id);
        setActiveTab("locations");
      }
    } catch (err) {
      setResult({
        success: false,
        error:
          err.response?.data?.error ||
          err.message ||
          "Could not create company.",
      });
    } finally {
      setProcessing(false);
    }
  };

  const handleModalSubmit = async () => {
    if (!modalFile) {
      alert("Choose a Company Excel file.");
      return;
    }
    setModalOpen(false);
    await runCompanyImport(modalFile);
    setModalFile(null);
    if (modalInputRef.current) modalInputRef.current.value = "";
  };

  const handleTabImport = async () => {
    const tab = activeTab;
    const ft = fileTypeForTab(tab);
    if (!ft) return;
    const file = files[ft.key];
    if (!file) {
      alert("Select a file first.");
      return;
    }
    if (tab === "company") {
      await runCompanyImport(file);
      return;
    }
    if (!selectedCompanyId) {
      alert("Select a company from the table below.");
      return;
    }
    setProcessing(true);
    setResult(null);
    try {
      const data = await onboardingAPI.processStep(selectedCompanyId, stepNameForTab(tab), file);
      setResult({
        success: true,
        message: data.message,
        counts: data.counts,
        errors: data.errors,
      });
      await loadCompanies();
      await loadContextForCompany(selectedCompanyId);
    } catch (err) {
      setResult({
        success: false,
        error: err.response?.data?.error || err.message || "Import failed.",
        details: err.response?.data?.details,
        errors: err.response?.data?.errors,
      });
    } finally {
      setProcessing(false);
    }
  };

  const handleReset = useCallback(() => {
    setFiles({});
    setPreviews({});
    setActivePreview(null);
    setResult(null);
    setExpandedErrors(false);
    Object.values(fileInputRefs.current).forEach((ref) => {
      if (ref) ref.value = "";
    });
  }, []);

  const ft = fileTypeForTab(activeTab);
  const uploadedCount = Object.keys(files).length;
  const selectedCompany = companies.find((c) => c.id === selectedCompanyId);

  return (
    <div className="tier0-page-container">
      <div className="tier0-page-header">
        <div className="tier0-page-header-content">
          <div className="tier0-page-title">
            <div style={{ background: "linear-gradient(135deg, #6366f1, #8b5cf6)" }}>
              <Rocket className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1>Company Onboarding</h1>
              <p>
                Set up a new company with locations, staff, services & inventory
              </p>
            </div>
          </div>
          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="tier0-btn tier0-btn-primary"
              disabled={processing}
            >
              <Rocket size={16} />
              Start onboarding
            </button>
            {result?.success && (
              <button type="button" onClick={handleReset} className="tier0-btn tier0-btn-secondary">
                Clear result
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="tier0-page-content">
        {result && (
          <div className={`tier0-result-banner ${result.success ? "success" : "error"}`}>
            {result.success ? (
              <CheckCircle size={22} style={{ flexShrink: 0, marginTop: 2 }} />
            ) : (
              <AlertTriangle size={22} style={{ flexShrink: 0, marginTop: 2 }} />
            )}
            <div style={{ flex: 1 }}>
              <h3>
                {result.success ? "Success" : "Import failed"}
              </h3>
              <p>{result.message || result.error}</p>
              {result.counts && (
                <div className="tier0-result-counts">
                  {Object.entries(result.counts).map(([key, count]) => (
                    <div key={key} className="tier0-result-count">
                      <span style={{ textTransform: "capitalize" }}>{key}</span>: {count}
                    </div>
                  ))}
                </div>
              )}
              {result.errors && result.errors.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setExpandedErrors(!expandedErrors)}
                    className="tier0-errors-toggle"
                  >
                    <AlertTriangle size={14} />
                    {result.errors.length} warning(s)
                    {expandedErrors ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                  {expandedErrors && (
                    <ul className="tier0-errors-list">
                      {result.errors.map((err, idx) => (
                        <li key={idx}>{err}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="tier0-info-banner">
          <FileSpreadsheet size={20} style={{ color: "#2563eb", flexShrink: 0 }} />
          <p>
            Download the Excel templates, fill in your data, then upload them. Use the tabs to import each type for an
            existing company. Staff accounts use default password <code>Crm@1234</code>. Export reference data for branch
            codes and company IDs.
          </p>
        </div>

        <div className="tier0-onboarding-tabs" role="tablist">
          {TAB_ORDER.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={activeTab === t}
              className={`tier0-onboarding-tab ${activeTab === t ? "is-active" : ""}`}
              onClick={() => setActiveTab(t)}
            >
              {TAB_LABELS[t]}
            </button>
          ))}
        </div>

        {needsCompany(activeTab) && (
          <div className="tier0-onboarding-context">
            <span className="tier0-onboarding-context-label">Working company</span>
            <select
              className="tier0-onboarding-select"
              value={selectedCompanyId || ""}
              onChange={(e) => setSelectedCompanyId(e.target.value || null)}
            >
              <option value="">— Select company —</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.subdomain ? ` (${c.subdomain})` : ""}
                </option>
              ))}
            </select>
            {selectedCompany && (
              <span className="tier0-onboarding-context-id" title="Company ID for templates">
                ID: {selectedCompany.id}
              </span>
            )}
          </div>
        )}

        <h2 className="tier0-section-title">{ft?.label || "Upload"}</h2>
        <div className="tier0-onboarding-grid">
          {ft && (
            <div
              className={`tier0-onboarding-card ${files[ft.key] ? "has-file" : ""}`}
              style={
                files[ft.key]
                  ? { borderColor: ft.color, boxShadow: `0 4px 12px ${ft.color}33` }
                  : undefined
              }
            >
              <div className="tier0-onboarding-card-header">
                <div className="tier0-onboarding-card-title-wrap">
                  <div
                    className="tier0-onboarding-card-icon"
                    style={{ background: `${ft.color}20`, color: ft.color }}
                  >
                    <ft.icon size={18} />
                  </div>
                  <div>
                    <h3 className="tier0-onboarding-card-title">
                      {ft.label}
                      {ft.required && activeTab === "company" && (
                        <span style={{ color: "#ef4444", marginLeft: 4 }}>*</span>
                      )}
                    </h3>
                    <p className="tier0-onboarding-card-desc">{ft.description}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate(ft.key)}
                  className="tier0-btn tier0-btn-secondary"
                  style={{ padding: "0.4rem 0.75rem", fontSize: "0.75rem" }}
                >
                  <Download size={13} />
                  Template
                </button>
              </div>
              <div className="tier0-onboarding-card-body">
                {files[ft.key] ? (
                  <div className="tier0-onboarding-file-row">
                    <div className="tier0-onboarding-file-info">
                      <CheckCircle size={16} style={{ color: "#16a34a", flexShrink: 0 }} />
                      <span className="tier0-onboarding-file-name">{files[ft.key].name}</span>
                      <span className="tier0-onboarding-file-size">
                        ({(files[ft.key].size / 1024).toFixed(1)} KB)
                      </span>
                    </div>
                    <div className="tier0-onboarding-file-actions">
                      <button
                        type="button"
                        onClick={() => handlePreview(ft.key)}
                        className="tier0-btn tier0-btn-secondary"
                        style={{
                          padding: "0.35rem 0.65rem",
                          fontSize: "0.72rem",
                          background: `${ft.color}15`,
                          borderColor: `${ft.color}50`,
                          color: ft.color,
                        }}
                      >
                        <Eye size={12} />
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveFile(ft.key)}
                        className="tier0-btn tier0-btn-secondary"
                        style={{
                          padding: "0.35rem",
                          background: "#fef2f2",
                          borderColor: "#fecaca",
                          color: "#dc2626",
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <label
                    className="tier0-upload-zone"
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.currentTarget.classList.add("drag-over");
                    }}
                    onDragLeave={(e) => e.currentTarget.classList.remove("drag-over")}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.currentTarget.classList.remove("drag-over");
                      const droppedFile = e.dataTransfer.files[0];
                      if (droppedFile) handleFileSelect(ft.key, droppedFile);
                    }}
                  >
                    <Upload size={20} style={{ color: "var(--t0-text-muted)", marginBottom: "0.5rem" }} />
                    <span>
                      Drop .xlsx file or <span className="browse" style={{ color: ft.color }}>browse</span>
                    </span>
                    <input
                      ref={(el) => (fileInputRefs.current[ft.key] = el)}
                      type="file"
                      accept=".xlsx,.xls"
                      style={{ display: "none" }}
                      onChange={(e) => handleFileSelect(ft.key, e.target.files[0])}
                    />
                  </label>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="tier0-submit-bar">
          <div>
            <p>
              {activeTab === "company"
                ? uploadedCount === 0
                  ? "Upload a Company file to create a company"
                  : `${uploadedCount} file(s) staged (per-tab)`
                : !selectedCompanyId
                  ? "Select a company above to import for this tab"
                  : files[ft?.key]
                    ? "Ready to import for the selected company"
                    : "Upload an Excel file for this tab"}
            </p>
            {uploadedCount > 0 && <p className="files-list">{Object.keys(files).join(", ")}</p>}
          </div>
          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
            {uploadedCount > 0 && (
              <button type="button" onClick={handleReset} disabled={processing} className="tier0-btn tier0-btn-secondary">
                Reset uploads
              </button>
            )}
            <button
              type="button"
              onClick={handleTabImport}
              disabled={
                processing ||
                !files[ft?.key] ||
                (needsCompany(activeTab) && !selectedCompanyId)
              }
              className="tier0-btn tier0-btn-primary"
              style={{ padding: "0.625rem 1.5rem" }}
            >
              {processing ? (
                <>
                  <Loader2 size={16} className="tier0-spinner-icon" />
                  Processing…
                </>
              ) : (
                <>
                  <Upload size={16} />
                  {activeTab === "company" ? "Create company from file" : "Import for selected company"}
                </>
              )}
            </button>
          </div>
        </div>

        <h2 className="tier0-section-title">Reference data</h2>
        <p className="tier0-onboarding-card-desc" style={{ marginBottom: "1rem" }}>
          Click a company row to set the selection. Export lists to CSV/Excel for filling templates (branch codes, IDs).
        </p>

        {activeTab === "company" && (
          <div className="tier0-onboarding-table-wrap">
            <div className="tier0-onboarding-table-actions">
              <button
                type="button"
                className="tier0-btn tier0-btn-secondary"
                onClick={() => handleExport("companies")}
                disabled={loadingCompanies}
              >
                <Download size={14} /> Export companies
              </button>
            </div>
            <div className="tier0-preview-table-wrap">
              <table className="tier0-preview-table">
                <thead>
                  <tr>
                    <th />
                    <th>Name</th>
                    <th>Subdomain</th>
                    <th>Country</th>
                    <th>Currency</th>
                    <th>Locations</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingCompanies ? (
                    <tr>
                      <td colSpan={6} style={{ padding: 0 }}>
                        <CrmSkeleton name="tier0-onboarding-companies" loading layout="tier0-onboarding-companies">
                          <div style={{ minHeight: 200, width: "100%" }} />
                        </CrmSkeleton>
                      </td>
                    </tr>
                  ) : companies.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: "center", color: "var(--t0-text-muted)" }}>
                        No companies yet — use Start onboarding or the Company tab.
                      </td>
                    </tr>
                  ) : (
                    companies.map((c) => (
                      <tr
                        key={c.id}
                        onClick={() => setSelectedCompanyId(c.id)}
                        className={selectedCompanyId === c.id ? "is-selected" : ""}
                        style={{ cursor: "pointer" }}
                      >
                        <td>
                          <input
                            type="radio"
                            checked={selectedCompanyId === c.id}
                            onChange={() => setSelectedCompanyId(c.id)}
                            aria-label={`Select ${c.name}`}
                          />
                        </td>
                        <td>{c.name}</td>
                        <td>{c.subdomain || "—"}</td>
                        <td>{c.country_code || "—"}</td>
                        <td>{c.currency || "—"}</td>
                        <td>{c.locations_count ?? "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "locations" && selectedCompanyId && (
          <div className="tier0-onboarding-table-wrap">
            <div className="tier0-onboarding-table-actions">
              <button
                type="button"
                className="tier0-btn tier0-btn-secondary"
                onClick={() => handleExport("locations")}
                disabled={!selectedCompanyId}
              >
                <Download size={14} /> Export locations
              </button>
            </div>
            <div className="tier0-preview-table-wrap">
              <table className="tier0-preview-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Branch code</th>
                    <th>City</th>
                    <th>State</th>
                    <th>Country</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingTable ? (
                    <tr>
                      <td colSpan={5} style={{ padding: "12px", verticalAlign: "top" }}>
                        <CrmSkeleton name="tier0-onboarding-locations" loading layout="tier0-onboarding-locations">
                          <div style={{ minHeight: 120, width: "100%" }} />
                        </CrmSkeleton>
                      </td>
                    </tr>
                  ) : locations.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: "center", color: "var(--t0-text-muted)" }}>
                        No locations yet — import locations for this company.
                      </td>
                    </tr>
                  ) : (
                    locations.map((loc) => (
                      <tr key={loc.id}>
                        <td>{loc.name}</td>
                        <td>
                          <code>{loc.branch_code || "—"}</code>
                        </td>
                        <td>{loc.city || "—"}</td>
                        <td>{loc.state || "—"}</td>
                        <td>{loc.country || "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "locations" && !selectedCompanyId && (
          <p className="tier0-onboarding-card-desc">Select a company to see locations and export branch codes.</p>
        )}

        {activeTab === "staff" && selectedCompanyId && (
          <div className="tier0-onboarding-table-wrap">
            <div className="tier0-onboarding-table-actions">
              <button type="button" className="tier0-btn tier0-btn-secondary" onClick={() => handleExport("staff")}>
                <Download size={14} /> Export staff
              </button>
            </div>
            <div className="tier0-preview-table-wrap">
              <table className="tier0-preview-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Location</th>
                    <th>Tier</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingTable ? (
                    <tr>
                      <td colSpan={5} style={{ padding: "12px", verticalAlign: "top" }}>
                        <CrmSkeleton name="tier0-onboarding-staff" loading layout="tier0-onboarding-staff">
                          <div style={{ minHeight: 120, width: "100%" }} />
                        </CrmSkeleton>
                      </td>
                    </tr>
                  ) : staffList.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: "center", color: "var(--t0-text-muted)" }}>
                        No staff yet.
                      </td>
                    </tr>
                  ) : (
                    staffList.map((s) => (
                      <tr key={s.id}>
                        <td>
                          {s.first_name} {s.last_name}
                        </td>
                        <td>{s.email}</td>
                        <td>{s.role || "—"}</td>
                        <td>{s.location?.name || s.location?.branch_code || "—"}</td>
                        <td>{s.tier_level}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "staff" && !selectedCompanyId && (
          <p className="tier0-onboarding-card-desc">Select a company to see staff and export.</p>
        )}

        {activeTab === "sku" && selectedCompanyId && (
          <div className="tier0-onboarding-table-wrap">
            <div className="tier0-onboarding-table-actions">
              <button type="button" className="tier0-btn tier0-btn-secondary" onClick={() => handleExport("sku")}>
                <Download size={14} /> Export SKUs
              </button>
            </div>
            <div className="tier0-preview-table-wrap">
              <table className="tier0-preview-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Name</th>
                    <th>Brand</th>
                    <th>Category</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingTable ? (
                    <tr>
                      <td colSpan={4} style={{ padding: "12px", verticalAlign: "top" }}>
                        <CrmSkeleton name="tier0-onboarding-sku" loading layout="tier0-onboarding-sku">
                          <div style={{ minHeight: 120, width: "100%" }} />
                        </CrmSkeleton>
                      </td>
                    </tr>
                  ) : skuList.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ textAlign: "center", color: "var(--t0-text-muted)" }}>
                        No SKUs yet.
                      </td>
                    </tr>
                  ) : (
                    skuList.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <code>{r.code}</code>
                        </td>
                        <td>{r.name}</td>
                        <td>{r.brand || "—"}</td>
                        <td>{r.category || "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "sku" && !selectedCompanyId && (
          <p className="tier0-onboarding-card-desc">Select a company for SKU import and export.</p>
        )}

        {activeTab === "expertise" && selectedCompanyId && (
          <div className="tier0-onboarding-table-wrap">
            <div className="tier0-onboarding-table-actions">
              <button
                type="button"
                className="tier0-btn tier0-btn-secondary"
                onClick={() => handleExport("expertise")}
              >
                <Download size={14} /> Export expertise
              </button>
            </div>
            <div className="tier0-preview-table-wrap">
              <table className="tier0-preview-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Category</th>
                    <th>Description</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingTable ? (
                    <tr>
                      <td colSpan={3} style={{ padding: "12px", verticalAlign: "top" }}>
                        <CrmSkeleton name="tier0-onboarding-expertise" loading layout="tier0-onboarding-expertise">
                          <div style={{ minHeight: 120, width: "100%" }} />
                        </CrmSkeleton>
                      </td>
                    </tr>
                  ) : expertiseList.length === 0 ? (
                    <tr>
                      <td colSpan={3} style={{ textAlign: "center", color: "var(--t0-text-muted)" }}>
                        No expertise rows yet.
                      </td>
                    </tr>
                  ) : (
                    expertiseList.map((r) => (
                      <tr key={r.id}>
                        <td>{r.name}</td>
                        <td>{r.category || "—"}</td>
                        <td>{r.description ? String(r.description).slice(0, 80) : "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "expertise" && !selectedCompanyId && (
          <p className="tier0-onboarding-card-desc">Select a company for expertise import and export.</p>
        )}

        {activeTab === "services" && selectedCompanyId && (
          <div className="tier0-onboarding-table-wrap">
            <div className="tier0-onboarding-table-actions">
              <button
                type="button"
                className="tier0-btn tier0-btn-secondary"
                onClick={() => handleExport("services")}
              >
                <Download size={14} /> Export services
              </button>
            </div>
            <div className="tier0-preview-table-wrap">
              <table className="tier0-preview-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Category</th>
                    <th>Price</th>
                    <th>Location</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingTable ? (
                    <tr>
                      <td colSpan={4} style={{ padding: "12px", verticalAlign: "top" }}>
                        <CrmSkeleton name="tier0-onboarding-services" loading layout="tier0-onboarding-services">
                          <div style={{ minHeight: 120, width: "100%" }} />
                        </CrmSkeleton>
                      </td>
                    </tr>
                  ) : servicesList.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ textAlign: "center", color: "var(--t0-text-muted)" }}>
                        No services yet.
                      </td>
                    </tr>
                  ) : (
                    servicesList.map((r) => (
                      <tr key={r.id}>
                        <td>{r.name}</td>
                        <td>{r.category || "—"}</td>
                        <td>{r.base_price ?? "—"}</td>
                        <td>
                          {r.location?.branch_code || r.location?.name || "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "services" && !selectedCompanyId && (
          <p className="tier0-onboarding-card-desc">Select a company for services import and export.</p>
        )}
      </div>

      {modalOpen && (
        <div className="tier0-modal-overlay" onClick={() => setModalOpen(false)} style={{ zIndex: 9999 }}>
          <div
            className="tier0-modal max-w-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="tier0-modal-header">
              <div>
                <h2 className="tier0-modal-title">Start onboarding</h2>
                <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--t0-text-muted)" }}>
                  Upload the Company template to create a company. You can add locations, staff, and more from the tabs.
                </p>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} className="tier0-modal-close" aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="tier0-modal-body">
              <label className="tier0-upload-zone" style={{ marginBottom: "1rem" }}>
                <Upload size={20} style={{ color: "var(--t0-text-muted)", marginBottom: "0.5rem" }} />
                <span>
                  {modalFile ? (
                    <strong>{modalFile.name}</strong>
                  ) : (
                    <>
                      Drop <strong>Company</strong> .xlsx or <span className="browse" style={{ color: "#6366f1" }}>browse</span>
                    </>
                  )}
                </span>
                <input
                  ref={modalInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  style={{ display: "none" }}
                  onChange={(e) => setModalFile(e.target.files?.[0] || null)}
                />
              </label>
              <div className="crm-modal-footer" style={{ gap: "0.5rem" }}>
                <button type="button" className="tier0-btn tier0-btn-secondary" onClick={() => handleDownloadTemplate("company")}>
                  <Download size={14} /> Download template
                </button>
              </div>
            </div>
            <div className="tier0-modal-footer">
              <button type="button" className="tier0-btn tier0-btn-secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="tier0-btn tier0-btn-primary"
                disabled={!modalFile || processing}
                onClick={handleModalSubmit}
              >
                {processing ? <Loader2 className="tier0-spinner-icon" size={16} /> : <Rocket size={16} />}
                Create company
              </button>
            </div>
          </div>
        </div>
      )}

      {activePreview && previews[activePreview] && (
        <PreviewModal
          type={activePreview}
          data={previews[activePreview]}
          fileType={FILE_TYPES.find((f) => f.key === activePreview)}
          onClose={() => setActivePreview(null)}
        />
      )}
    </div>
  );
};

const PreviewModal = ({ type, data, fileType, onClose }) => {
  const { headers, rows, totalRows } = data;
  const Icon = fileType?.icon || FileSpreadsheet;
  const color = fileType?.color || "#6366f1";

  return (
    <div className="tier0-modal-overlay" onClick={onClose} style={{ zIndex: 9999 }}>
      <div
        className="tier0-modal"
        style={{ maxWidth: "1100px", maxHeight: "85vh" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="tier0-modal-header">
          <div className="tier0-onboarding-card-title-wrap">
            <div
              className="tier0-onboarding-card-icon"
              style={{ width: "2.25rem", height: "2.25rem", background: `${color}20`, color }}
            >
              <Icon size={16} />
            </div>
            <div>
              <h2 className="tier0-modal-title" style={{ fontSize: "1.1rem" }}>
                {fileType?.label || type} Preview
              </h2>
              <p style={{ margin: 0, fontSize: "0.75rem", color: "var(--t0-text-muted)" }}>
                Showing {Math.min(rows.length, 100)} of {totalRows} row(s)
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="tier0-modal-close" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="tier0-modal-body" style={{ padding: 0, overflow: "hidden", display: "flex", flexDirection: "column" }}>
          <div className="tier0-preview-table-wrap">
            <table className="tier0-preview-table">
              <thead>
                <tr>
                  <th>#</th>
                  {headers.map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={idx}>
                    <td style={{ color: "var(--t0-text-muted)", fontWeight: 600 }}>{idx + 1}</td>
                    {headers.map((h) => (
                      <td key={h}>
                        {row[h] !== undefined && row[h] !== null ? String(row[h]) : ""}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="tier0-modal-footer">
          <button type="button" onClick={onClose} className="tier0-btn tier0-btn-secondary">
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default Onboarding;
