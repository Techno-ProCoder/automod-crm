import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  formatGroupOptionDropdownLabel,
  formatStaffOptionDropdownLabel,
  groupMatchesSearchQuery,
  staffMatchesSearchQuery,
} from "../../utils/staffAssignmentLabels";
import FloatingSelectMenu, { useDismissFloatingMenu } from "./FloatingSelectMenu";
import { GroupOptionLabel } from "./GroupOptionLabel";
import SearchableSelectTrigger from "./SearchableSelectTrigger";
import { StaffOptionLabel } from "./StaffOptionLabel";

function sectionHeader(label) {
  return (
    <div
      style={{
        padding: "6px 10px 4px",
        fontSize: 10,
        fontWeight: 700,
        color: "#6B7280",
        textTransform: "uppercase",
        letterSpacing: "0.04em",
        background: "#F9FAFB",
        borderTop: "1px solid #F3F4F6",
      }}
    >
      {label}
    </div>
  );
}

function optionButton({ isSelected, onClick, children, muted = false }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={isSelected}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      style={{
        display: "block",
        width: "100%",
        padding: "8px 10px",
        border: "none",
        background: isSelected ? "#FFF7ED" : "transparent",
        textAlign: "left",
        fontSize: 11,
        color: muted ? "#9CA3AF" : "#2E2E2E",
        cursor: muted ? "default" : "pointer",
      }}
    >
      {children}
    </button>
  );
}

/** Staff + group picker for job stage edit (group inactive segment styled red + bold). */
export default function StageAssignmentSelect({
  value,
  onChange,
  staffList = [],
  filteredStaff = [],
  filteredGroups = [],
  fallbackStaff = [],
  hasExpertiseFilter = false,
  filteredByExpertiseEmpty = false,
  placeholder = "Unassigned",
  minWidth = 140,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const anchorRef = useRef(null);
  const menuRef = useRef(null);
  const blurTimerRef = useRef(null);

  const selectedGroup = useMemo(
    () =>
      (filteredGroups || []).find(
        (g) => value != null && value !== "" && String(value) === `group_${g.id}`
      ) || null,
    [filteredGroups, value]
  );

  const selectedStaff = useMemo(() => {
    if (value == null || value === "" || String(value).startsWith("group_")) return null;
    const id = Number(value);
    const pools = [filteredStaff, fallbackStaff, staffList];
    for (const pool of pools) {
      const hit = (pool || []).find((s) => Number(s.id) === id);
      if (hit) return hit;
    }
    return null;
  }, [value, filteredStaff, fallbackStaff, staffList]);

  const selectedPlainText = selectedGroup
    ? formatGroupOptionDropdownLabel(selectedGroup, staffList)
    : selectedStaff
      ? formatStaffOptionDropdownLabel(selectedStaff, "plain")
      : "";

  useEffect(() => {
    if (!open) {
      setQuery(selectedPlainText);
    }
  }, [open, selectedPlainText]);

  useDismissFloatingMenu(open, setOpen, anchorRef, menuRef);

  const visibleFilteredStaff = useMemo(
    () =>
      (filteredStaff || []).filter((s) => staffMatchesSearchQuery(s, query, "plain")),
    [filteredStaff, query]
  );
  const visibleFilteredGroups = useMemo(
    () =>
      (filteredGroups || []).filter((g) => groupMatchesSearchQuery(g, staffList, query)),
    [filteredGroups, staffList, query]
  );
  const visibleFallbackStaff = useMemo(
    () =>
      (fallbackStaff || []).filter((s) => staffMatchesSearchQuery(s, query, "plain")),
    [fallbackStaff, query]
  );

  const pick = (next) => {
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    onChange?.(next);
    setOpen(false);
  };

  const handleBlur = () => {
    blurTimerRef.current = setTimeout(() => {
      setOpen(false);
      setQuery(selectedPlainText);
    }, 180);
  };

  const staffSectionLabel = hasExpertiseFilter
    ? "Staff (Matching Expertise)"
    : "Staff Members";
  const groupSectionLabel = hasExpertiseFilter
    ? "Groups (Matching Expertise)"
    : "Groups";
  const fallbackSectionLabel = filteredByExpertiseEmpty
    ? "All Staff (No Expertise Match)"
    : "All staff (allowed tiers)";

  const showStaffSection =
    visibleFilteredStaff.length > 0 ||
    (filteredStaff.length === 0 && !query.trim());
  const showGroupsSection =
    visibleFilteredGroups.length > 0 ||
    (filteredGroups.length === 0 && !query.trim()) ||
    !hasExpertiseFilter;
  const showFallbackSection =
    hasExpertiseFilter &&
    filteredStaff.length === 0 &&
    (visibleFallbackStaff.length > 0 || (!query.trim() && fallbackStaff.length > 0));

  const hasAnyMatch =
    visibleFilteredStaff.length > 0 ||
    visibleFilteredGroups.length > 0 ||
    visibleFallbackStaff.length > 0;

  return (
    <div ref={anchorRef} style={{ minWidth }}>
      <SearchableSelectTrigger
        open={open}
        onOpenChange={setOpen}
        query={query}
        onQueryChange={(text) => {
          setQuery(text);
          // Only clear an existing selection when the user edits resolved label text.
          // Avoid clearing while the label is still loading (value set, plain text empty).
          if (value && selectedPlainText && text !== selectedPlainText) {
            onChange?.("");
          }
        }}
        placeholder={placeholder}
        selectedPlainText={selectedPlainText}
        hasSelection={
          !!(selectedGroup || selectedStaff || (value != null && value !== ""))
        }
        onBlur={handleBlur}
      />

      <FloatingSelectMenu
        open={open}
        anchorRef={anchorRef}
        menuRef={menuRef}
        minWidth={Math.max(minWidth, 240)}
        maxHeight={280}
      >
        {optionButton({
          isSelected: !value,
          onClick: () => pick(""),
          children: placeholder,
          muted: true,
        })}

        {query.trim() && !hasAnyMatch && (
          <div style={{ padding: "8px 10px", fontSize: 11, color: "#9CA3AF" }}>
            No staff or groups match your search
          </div>
        )}

        {showStaffSection && (
          <>
            {sectionHeader(staffSectionLabel)}
            {filteredStaff.length === 0 && !query.trim()
              ? optionButton({
                  isSelected: false,
                  onClick: () => {},
                  muted: true,
                  children: hasExpertiseFilter
                    ? (filteredByExpertiseEmpty
                      ? "No staff with required expertise"
                      : "No staff in allowed tiers match this expertise")
                    : "No tier 4/5 staff at this job location",
                })
              : visibleFilteredStaff.map((s) => (
                  <React.Fragment key={`staff-${s.id}`}>
                    {optionButton({
                      isSelected: String(value) === String(s.id),
                      onClick: () => pick(String(s.id)),
                      children: <StaffOptionLabel staff={s} variant="plain" />,
                    })}
                  </React.Fragment>
                ))}
          </>
        )}

        {showGroupsSection && (
          <>
            {sectionHeader(groupSectionLabel)}
            {filteredGroups.length === 0 && !query.trim()
              ? optionButton({
                  isSelected: false,
                  onClick: () => {},
                  muted: true,
                  children: hasExpertiseFilter
                    ? "No groups with required expertise"
                    : "No groups at this job location",
                })
              : visibleFilteredGroups.map((g) => (
                  <React.Fragment key={`group-${g.id}`}>
                    {optionButton({
                      isSelected: String(value) === `group_${g.id}`,
                      onClick: () => pick(`group_${g.id}`),
                      children: <GroupOptionLabel group={g} staffList={staffList} />,
                    })}
                  </React.Fragment>
                ))}
          </>
        )}

        {showFallbackSection && (
          <>
            {sectionHeader(fallbackSectionLabel)}
            {visibleFallbackStaff.map((s) => (
              <React.Fragment key={`all-staff-${s.id}`}>
                {optionButton({
                  isSelected: String(value) === String(s.id),
                  onClick: () => pick(String(s.id)),
                  children: <StaffOptionLabel staff={s} variant="plain" />,
                })}
              </React.Fragment>
            ))}
          </>
        )}
      </FloatingSelectMenu>
    </div>
  );
}
