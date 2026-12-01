import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  formatStaffOptionDropdownLabel,
  staffMatchesSearchQuery,
} from "../../utils/staffAssignmentLabels";
import FloatingSelectMenu, { useDismissFloatingMenu } from "./FloatingSelectMenu";
import SearchableSelectTrigger from "./SearchableSelectTrigger";
import { StaffOptionLabel } from "./StaffOptionLabel";

/** Staff dropdown for job step assignment (busy-on-job styled yellow + bold). */
export default function StaffAssignmentSelect({
  value,
  onChange,
  freeStaff = [],
  busyStaff = [],
  placeholder = "— Select Staff —",
  emptyExpertiseMessage = null,
  variant = "free-busy",
  style = {},
  selectStyle = {},
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const anchorRef = useRef(null);
  const menuRef = useRef(null);
  const blurTimerRef = useRef(null);

  const allStaff = [...(freeStaff || []), ...(busyStaff || [])];
  const selectedStaff = allStaff.find(
    (s) => value != null && value !== "" && String(s.id) === String(value)
  );

  const selectedPlainText = selectedStaff
    ? formatStaffOptionDropdownLabel(selectedStaff, variant)
    : "";

  useEffect(() => {
    if (!open) {
      setQuery(selectedPlainText);
    }
  }, [open, selectedPlainText]);

  useDismissFloatingMenu(open, setOpen, anchorRef, menuRef);

  const filteredFreeStaff = useMemo(
    () => (freeStaff || []).filter((s) => staffMatchesSearchQuery(s, query, variant)),
    [freeStaff, query, variant]
  );
  const filteredBusyStaff = useMemo(
    () => (busyStaff || []).filter((s) => staffMatchesSearchQuery(s, query, variant)),
    [busyStaff, query, variant]
  );

  const pick = (nextValue) => {
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    onChange?.({ target: { value: nextValue } });
    setOpen(false);
  };

  const handleBlur = () => {
    blurTimerRef.current = setTimeout(() => {
      setOpen(false);
      setQuery(selectedPlainText);
    }, 180);
  };

  const hasOptions = allStaff.length > 0;
  const hasFilteredOptions = filteredFreeStaff.length > 0 || filteredBusyStaff.length > 0;
  const triggerWrapStyle = { flex: 1, minWidth: 0, ...style };

  return (
    <div ref={anchorRef} style={triggerWrapStyle}>
      <SearchableSelectTrigger
        open={open}
        onOpenChange={setOpen}
        query={query}
        onQueryChange={(text) => {
          setQuery(text);
          if (value && text !== selectedPlainText) {
            onChange?.({ target: { value: "" } });
          }
        }}
        placeholder={placeholder}
        selectedPlainText={selectedPlainText}
        hasSelection={!!selectedStaff}
        style={selectStyle}
        onBlur={handleBlur}
      />

      <FloatingSelectMenu open={open} anchorRef={anchorRef} menuRef={menuRef}>
        <button
          type="button"
          role="option"
          aria-selected={!value}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => pick("")}
          style={{
            display: "block",
            width: "100%",
            padding: "8px 10px",
            border: "none",
            background: !value ? "#FFF7ED" : "transparent",
            textAlign: "left",
            fontSize: 11,
            color: "#9CA3AF",
            cursor: "pointer",
          }}
        >
          {placeholder}
        </button>

        {emptyExpertiseMessage && !hasOptions && (
          <div style={{ padding: "8px 10px", fontSize: 11, color: "#9CA3AF" }}>
            {emptyExpertiseMessage}
          </div>
        )}

        {hasOptions && !hasFilteredOptions && query.trim() && (
          <div style={{ padding: "8px 10px", fontSize: 11, color: "#9CA3AF" }}>
            No staff match your search
          </div>
        )}

        {filteredFreeStaff.map((s) => {
          const optionValue = String(s.id);
          const isSelected = String(value) === optionValue;
          return (
            <button
              key={`free-${s.id}`}
              type="button"
              role="option"
              aria-selected={isSelected}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(optionValue)}
              style={{
                display: "block",
                width: "100%",
                padding: "8px 10px",
                border: "none",
                borderTop: "1px solid #F3F4F6",
                background: isSelected ? "#FFF7ED" : "transparent",
                textAlign: "left",
                fontSize: 11,
                color: "#2E2E2E",
                cursor: "pointer",
              }}
            >
              <StaffOptionLabel staff={s} variant={variant} />
            </button>
          );
        })}

        {filteredBusyStaff.map((s) => {
          const optionValue = String(s.id);
          const isSelected = String(value) === optionValue;
          return (
            <button
              key={`busy-${s.id}`}
              type="button"
              role="option"
              aria-selected={isSelected}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(optionValue)}
              style={{
                display: "block",
                width: "100%",
                padding: "8px 10px",
                border: "none",
                borderTop: "1px solid #F3F4F6",
                background: isSelected ? "#FFF7ED" : "transparent",
                textAlign: "left",
                fontSize: 11,
                color: "#2E2E2E",
                cursor: "pointer",
              }}
            >
              <StaffOptionLabel staff={s} variant={variant} />
            </button>
          );
        })}
      </FloatingSelectMenu>
    </div>
  );
}
