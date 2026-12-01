import React, { useEffect, useRef } from "react";
import { FiChevronDown } from "react-icons/fi";

const DEFAULT_TRIGGER_STYLE = {
  width: "100%",
  minHeight: 28,
  padding: "4px 24px 4px 8px",
  border: "1px solid #E5E5E5",
  borderRadius: 4,
  fontSize: 11,
  background: "#FFFFFF",
  color: "#2E2E2E",
  boxSizing: "border-box",
  fontFamily: "inherit",
};

/** Input trigger for searchable floating selects (type to filter, pick from list). */
export default function SearchableSelectTrigger({
  open,
  onOpenChange,
  query,
  onQueryChange,
  placeholder,
  selectedPlainText = "",
  hasSelection = false,
  ariaLabel,
  style = {},
  onBlur,
}) {
  const inputRef = useRef(null);

  useEffect(() => {
    if (open && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select?.();
    }
  }, [open]);

  const displayValue = open ? query : hasSelection ? selectedPlainText : query;

  return (
    <div style={{ position: "relative", width: "100%", flex: 1, minWidth: 0 }}>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-label={ariaLabel || placeholder}
        placeholder={placeholder}
        value={displayValue}
        onChange={(e) => {
          onQueryChange(e.target.value);
          onOpenChange(true);
        }}
        onFocus={() => onOpenChange(true)}
        onBlur={onBlur}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onOpenChange(false);
          }
        }}
        style={{
          ...DEFAULT_TRIGGER_STYLE,
          ...style,
          color: !open && !hasSelection && !query ? "#9CA3AF" : "#2E2E2E",
        }}
      />
      <FiChevronDown
        size={12}
        style={{
          position: "absolute",
          right: 6,
          top: "50%",
          transform: `translateY(-50%) rotate(${open ? 180 : 0}deg)`,
          color: "#6B7280",
          pointerEvents: "none",
        }}
      />
    </div>
  );
}
