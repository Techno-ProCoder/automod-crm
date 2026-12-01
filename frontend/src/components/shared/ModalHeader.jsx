import React from "react";
import { FiX } from "react-icons/fi";

/**
 * Shared modal header: light orange bar, centered title + icon, X close top-right.
 */
export default function ModalHeader({
  onClose,
  onBack,
  title,
  subtitle,
  icon = null,
  rightSlot = null,
  className = "",
  containerStyle = {},
  titleStyle = {},
  disabled = false,
  closeIconSize = 18,
  "aria-label": ariaLabel = "Close",
}) {
  const handleClose = onClose || onBack;

  return (
    <div className={`crm-modal-header ${className}`.trim()} style={containerStyle}>
      <div className="crm-modal-header-center">
        {icon ? <span className="crm-modal-header-icon">{icon}</span> : null}
        <div className="crm-modal-header-titles">
          <h2 style={titleStyle}>{title}</h2>
          {subtitle ? <p className="crm-modal-header-subtitle">{subtitle}</p> : null}
        </div>
      </div>
      {rightSlot ? <div className="crm-modal-header-right">{rightSlot}</div> : null}
      {handleClose ? (
        <button
          type="button"
          onClick={handleClose}
          disabled={disabled}
          aria-label={ariaLabel}
          className="crm-modal-close"
        >
          <FiX size={closeIconSize} />
        </button>
      ) : null}
    </div>
  );
}
