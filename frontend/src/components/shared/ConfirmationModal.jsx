import React from "react";
import { createPortal } from "react-dom";
import { FiAlertTriangle, FiCheckCircle, FiInfo } from "react-icons/fi";
import ModalHeader from "./ModalHeader";
import ModalFooter from "./ModalFooter";

const SPIN_KEYFRAMES = "crm-confirmation-modal-spin";

const ConfirmationModal = ({
  isOpen,
  onClose,
  onConfirm,
  title = "Confirm Action",
  message = "Are you sure you want to proceed?",
  confirmText = "Confirm",
  cancelText = "Cancel",
  hideCancel = false,
  type = "warning",
  loading = false,
  children,
}) => {
  if (!isOpen) return null;

  const getTheme = () => {
    switch (type) {
      case "danger":
        return {
          icon: <FiAlertTriangle size={24} />,
          iconColor: "#DC2626",
          iconBg: "#FEE2E2",
          confirmBg: "#DC2626",
          confirmHover: "#B91C1C",
        };
      case "success":
        return {
          icon: <FiCheckCircle size={24} />,
          iconColor: "#16A34A",
          iconBg: "#DCFCE7",
          confirmBg: "#16A34A",
          confirmHover: "#15803D",
        };
      case "info":
        return {
          icon: <FiInfo size={24} />,
          iconColor: "#2563EB",
          iconBg: "#DBEAFE",
          confirmBg: "#2563EB",
          confirmHover: "#1D4ED8",
        };
      case "warning":
      default:
        return {
          icon: <FiAlertTriangle size={24} />,
          iconColor: "#D97706",
          iconBg: "#FEF3C7",
          confirmBg: "#FF7A00",
          confirmHover: "#E56B00",
        };
    }
  };

  const theme = getTheme();

  const overlay = (
    <div
      role="presentation"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.5)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 20000,
        backdropFilter: "blur(2px)",
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="crm-confirmation-modal-title"
        className="crm-confirmation-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <ModalHeader
          onClose={!loading ? onClose : undefined}
          title={title}
          disabled={loading}
          titleStyle={{ fontSize: 17 }}
        />

        <div className="crm-confirmation-modal-body">
          <div
            style={{
              backgroundColor: theme.iconBg,
              borderRadius: "50%",
              padding: "12px",
              marginBottom: "16px",
              color: theme.iconColor,
            }}
          >
            {theme.icon}
          </div>

          <span
            id="crm-confirmation-modal-title"
            style={{
              position: "absolute",
              width: 1,
              height: 1,
              padding: 0,
              margin: -1,
              overflow: "hidden",
              clip: "rect(0,0,0,0)",
              whiteSpace: "nowrap",
              border: 0,
            }}
          >
            {title}
          </span>

          {children ? (
            children
          ) : (
            <p
              style={{
                fontSize: "14px",
                color: "#6B7280",
                marginBottom: "8px",
                marginTop: 0,
                lineHeight: "1.5",
              }}
            >
              {message}
            </p>
          )}
        </div>

        <ModalFooter>
          {!hideCancel && (
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              style={{
                padding: "10px 16px",
                borderRadius: "6px",
                border: "1px solid #D1D5DB",
                backgroundColor: "white",
                color: "#374151",
                fontSize: "14px",
                fontWeight: "500",
                cursor: loading ? "not-allowed" : "pointer",
                transition: "all 0.2s",
                opacity: loading ? 0.7 : 1,
                minWidth: 120,
              }}
            >
              {cancelText}
            </button>
          )}
          <button
            type="button"
            onClick={onConfirm || onClose}
            disabled={loading}
            style={{
              padding: "10px 16px",
              borderRadius: "6px",
              border: "none",
              backgroundColor: theme.confirmBg,
              color: "white",
              fontSize: "14px",
              fontWeight: "500",
              cursor: loading ? "not-allowed" : "pointer",
              transition: "all 0.2s",
              opacity: loading ? 0.7 : 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              minWidth: 120,
            }}
          >
            {loading && (
              <div
                style={{
                  width: "16px",
                  height: "16px",
                  border: "2px solid rgba(255,255,255,0.3)",
                  borderTopColor: "white",
                  borderRadius: "50%",
                  animation: `${SPIN_KEYFRAMES} 1s linear infinite`,
                }}
              />
            )}
            {confirmText}
          </button>
        </ModalFooter>
        <style>{`@keyframes ${SPIN_KEYFRAMES} { to { transform: rotate(360deg); } }`}</style>
      </div>
    </div>
  );

  if (typeof document === "undefined" || !document.body) {
    return overlay;
  }

  return createPortal(overlay, document.body);
};

export default ConfirmationModal;
