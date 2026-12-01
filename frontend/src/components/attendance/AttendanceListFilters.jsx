import React, { useState } from "react";
import { FiSearch, FiX } from "react-icons/fi";
import { ATTENDANCE_TIER_FILTER_OPTIONS } from "../../utils/attendanceRecordFilters";

const filterStyles = {
  row: {
    display: "flex",
    flexWrap: "nowrap",
    alignItems: "center",
    gap: "8px",
    width: "100%",
    minWidth: 0,
    overflowX: "auto",
    overflowY: "hidden",
    scrollbarWidth: "thin",
  },
  searchContainer: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    background: "#F9F9F9",
    padding: "4px 8px",
    borderRadius: "4px",
    border: "1px solid #E5E5E5",
    flexShrink: 0,
    transition: "width 0.2s ease",
  },
  searchIcon: { color: "#4B4B4B", fontSize: "12px", flexShrink: 0 },
  searchInput: {
    border: "none",
    background: "transparent",
    fontSize: "11px",
    color: "#1A1A1A",
    outline: "none",
    width: "100%",
    minWidth: 0,
  },
  select: {
    border: "none",
    background: "transparent",
    fontSize: "11px",
    color: "#1A1A1A",
    outline: "none",
    cursor: "pointer",
    maxWidth: "140px",
  },
  controlGroup: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    background: "#F9F9F9",
    padding: "4px 8px",
    borderRadius: "4px",
    border: "1px solid #E5E5E5",
    flexShrink: 0,
    whiteSpace: "nowrap",
  },
  clearBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
    padding: "4px 8px",
    fontSize: "11px",
    fontWeight: 600,
    borderRadius: "4px",
    border: "1px solid #E5E5E5",
    background: "#FFFFFF",
    color: "#4B4B4B",
    cursor: "pointer",
    flexShrink: 0,
    whiteSpace: "nowrap",
  },
};

function getSearchWidth(searchQuery, focused) {
  if (focused || String(searchQuery || "").trim()) {
    return "clamp(160px, 18vw, 220px)";
  }
  return "clamp(120px, 14vw, 168px)";
}

export default function AttendanceListFilters({
  searchQuery,
  onSearchChange,
  filterLocation,
  onLocationChange,
  filterTier,
  onTierChange,
  locations = [],
  tierOptions = ATTENDANCE_TIER_FILTER_OPTIONS,
  onClear,
  hasActiveFilters = false,
  disabled = false,
  searchPlaceholder = "Search name, role, tier...",
  children,
}) {
  const [searchFocused, setSearchFocused] = useState(false);

  return (
    <div style={filterStyles.row} className="attendance-list-filters-row">
      <div
        style={{
          ...filterStyles.searchContainer,
          width: getSearchWidth(searchQuery, searchFocused),
        }}
        className="attendance-search-field"
      >
        <FiSearch style={filterStyles.searchIcon} aria-hidden />
        <input
          type="text"
          placeholder={searchPlaceholder}
          style={filterStyles.searchInput}
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          disabled={disabled}
          aria-label="Search attendance records"
        />
      </div>

      <div style={filterStyles.controlGroup}>
        <select
          value={filterLocation}
          onChange={(e) => onLocationChange(e.target.value)}
          style={filterStyles.select}
          disabled={disabled}
          aria-label="Filter by location"
        >
          <option value="">All locations</option>
          <option value="none">No location</option>
          {locations.map((loc) => (
            <option key={loc.id} value={loc.id}>
              {loc.name || loc.branch_code || `Location ${loc.id}`}
            </option>
          ))}
        </select>
      </div>

      <div style={filterStyles.controlGroup}>
        <select
          value={filterTier}
          onChange={(e) => onTierChange(e.target.value)}
          style={filterStyles.select}
          disabled={disabled}
          aria-label="Filter by tier"
        >
          <option value="">All tiers</option>
          {tierOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {hasActiveFilters && onClear ? (
        <button
          type="button"
          onClick={onClear}
          style={filterStyles.clearBtn}
          disabled={disabled}
          title="Clear search and filters"
        >
          <FiX size={14} />
          Clear
        </button>
      ) : null}

      {children}
    </div>
  );
}
