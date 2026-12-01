import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  formatGroupOptionDropdownLabel,
  groupMatchesSearchQuery,
} from "../../utils/staffAssignmentLabels";
import FloatingSelectMenu, { useDismissFloatingMenu } from "./FloatingSelectMenu";
import { GroupOptionLabel } from "./GroupOptionLabel";
import SearchableSelectTrigger from "./SearchableSelectTrigger";

/** Shared group dropdown for job step assignment (inactive count styled red + bold). */
export default function GroupAssignmentSelect({
  value,
  onChange,
  groups = [],
  staffList = [],
  placeholder = "— Select Group —",
  emptyExpertiseMessage = null,
  style = {},
  selectStyle = {},
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const anchorRef = useRef(null);
  const menuRef = useRef(null);
  const blurTimerRef = useRef(null);

  const selectedGroup = (groups || []).find(
    (g) => value != null && value !== "" && String(value) === `group_${g.id}`
  );

  const selectedPlainText = selectedGroup
    ? formatGroupOptionDropdownLabel(selectedGroup, staffList)
    : "";

  useEffect(() => {
    if (!open) {
      setQuery(selectedPlainText);
    }
  }, [open, selectedPlainText]);

  useDismissFloatingMenu(open, setOpen, anchorRef, menuRef);

  const filteredGroups = useMemo(
    () => (groups || []).filter((g) => groupMatchesSearchQuery(g, staffList, query)),
    [groups, staffList, query]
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

  return (
    <div ref={anchorRef} style={{ flex: 1, minWidth: 0, ...style }}>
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
        hasSelection={!!selectedGroup}
        style={selectStyle}
        onBlur={handleBlur}
      />

      <FloatingSelectMenu open={open} anchorRef={anchorRef} menuRef={menuRef} minWidth={220}>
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

        {emptyExpertiseMessage && groups.length === 0 && (
          <div style={{ padding: "8px 10px", fontSize: 11, color: "#9CA3AF" }}>
            {emptyExpertiseMessage}
          </div>
        )}

        {groups.length > 0 && filteredGroups.length === 0 && query.trim() && (
          <div style={{ padding: "8px 10px", fontSize: 11, color: "#9CA3AF" }}>
            No groups match your search
          </div>
        )}

        {filteredGroups.map((g) => {
          const optionValue = `group_${g.id}`;
          const isSelected = String(value) === optionValue;
          return (
            <button
              key={g.id}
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
              <GroupOptionLabel group={g} staffList={staffList} />
            </button>
          );
        })}
      </FloatingSelectMenu>
    </div>
  );
}
