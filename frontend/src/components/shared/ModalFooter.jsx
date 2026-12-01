import React from "react";

/**
 * Shared modal footer — centered action buttons.
 */
export default function ModalFooter({ children, className = "", style = {} }) {
  return (
    <div className={`crm-modal-footer ${className}`.trim()} style={style}>
      {children}
    </div>
  );
}
