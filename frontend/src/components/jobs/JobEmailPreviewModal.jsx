import React, { useEffect, useState } from "react";
import { FiX, FiSend, FiRefreshCw } from "react-icons/fi";
import { customerConnectAPI } from "../../services/api";
import { showSuccess, showError } from "../shared/NotificationContainer";
import CrmSkeleton from "../shared/CrmSkeleton";

const theme = {
  primary: "#FF7A00",
  primaryHover: "#E56B00",
  textPrimary: "#1A1A1A",
  textSecondary: "#4B4B4B",
  border: "#E5E5E5",
};

export default function JobEmailPreviewModal({ job, onClose, onSent }) {
  const [emailPreview, setEmailPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [sendingJobEmail, setSendingJobEmail] = useState(false);

  useEffect(() => {
    if (!job?.id) return;

    let cancelled = false;

    (async () => {
      try {
        setPreviewLoading(true);
        setEmailPreview(null);
        const response = await customerConnectAPI.previewJobEmail(job.id);
        if (cancelled) return;
        if (response.success) {
          setEmailPreview(response.preview);
        } else {
          showError("Email Preview", response.message || "Failed to generate preview");
          onClose?.();
        }
      } catch (error) {
        if (cancelled) return;
        console.error("Error previewing email:", error);
        showError("Email Preview", error.response?.data?.message || "Failed to generate email preview");
        onClose?.();
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [job?.id]);

  const handleSendJobEmail = async () => {
    if (!job?.id) return;

    try {
      setSendingJobEmail(true);
      const response = await customerConnectAPI.sendJobEmail(job.id);

      if (response.success) {
        showSuccess("Email Sent", `Email sent successfully to ${response.to}`);
        onSent?.();
        onClose?.();
      } else {
        showError("Send Email", response.message || "Failed to send email");
      }
    } catch (error) {
      console.error("Error sending email:", error);
      showError("Send Email", error.response?.data?.message || "Failed to send email");
    } finally {
      setSendingJobEmail(false);
    }
  };

  if (!job) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.5)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 10000,
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "#fff",
          borderRadius: 12,
          maxWidth: 800,
          width: "100%",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          boxShadow: "0 20px 60px rgba(0,0,0,0.2)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="crm-modal-header">
          <div className="crm-modal-header-center">
            <div>
              <h2>Email Preview</h2>
              <p className="crm-modal-header-subtitle">
                Job: {job.job_id || job.job_code || job.human_code || `JOB-${job.id}`}
                {emailPreview && (
                  <span style={{ display: "block", marginTop: 2 }}>
                    To: {emailPreview.to || "No email available"}
                  </span>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="crm-modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            <FiX size={20} />
          </button>
        </div>

        <div style={{ flex: 1, overflow: "auto", minHeight: 400 }}>
          {previewLoading ? (
            <div style={{ padding: 16 }}>
              <CrmSkeleton name="job-email-preview" loading layout="tier1-preview">
                <div style={{ minHeight: 400, width: "100%" }} />
              </CrmSkeleton>
            </div>
          ) : emailPreview ? (
            <iframe
              srcDoc={emailPreview.html}
              title="Email Preview"
              style={{ width: "100%", height: "100%", minHeight: 450, border: "none" }}
            />
          ) : null}
        </div>

        <div className="crm-modal-footer">
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "8px 16px",
              background: "#fff",
              border: `1px solid ${theme.border}`,
              borderRadius: 6,
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 600,
              color: theme.textSecondary,
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSendJobEmail}
            disabled={!emailPreview?.to || sendingJobEmail}
            style={{
              padding: "8px 16px",
              background: emailPreview?.to ? theme.primary : "#E5E7EB",
              color: emailPreview?.to ? "#fff" : "#9CA3AF",
              border: "none",
              borderRadius: 6,
              cursor: emailPreview?.to ? "pointer" : "not-allowed",
              fontSize: 13,
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            {sendingJobEmail ? (
              <>
                <FiRefreshCw size={12} style={{ animation: "spin 1s linear infinite" }} />
                Sending...
              </>
            ) : (
              <>
                <FiSend size={12} />
                Send Email
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
