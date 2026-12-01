export const ATTENDANCE_TIER_FILTER_OPTIONS = [
  { value: "1", label: "Tier 1" },
  { value: "11", label: "Tier 1A" },
  { value: "2", label: "Tier 2 - Area Manager" },
  { value: "3", label: "Tier 3 - Store Manager" },
  { value: "4", label: "Tier 4 - Sales Rep" },
  { value: "5", label: "Tier 5 - Operations Staff" },
  { value: "6", label: "Tier 6 - Store Owner / Warehouse Manager" },
  { value: "7", label: "Tier 7 - Command Station" },
  { value: "8", label: "Tier 8 - Driver / SKH" },
];

export function getAttendanceRecordLocationId(record) {
  return record?.location_id ?? record?.locations?.id ?? "";
}

export function getAttendanceRecordLocationName(record) {
  return String(record?.locations?.name || record?.location_name || "").trim();
}

export function getAttendanceRecordTierLevel(record) {
  const tier = record?.staff?.tier_level ?? record?.tier_level;
  return tier == null || tier === "" ? "" : String(tier);
}

export function matchesAttendanceSearch(record, searchQuery) {
  const q = String(searchQuery || "").trim().toLowerCase();
  if (!q) return true;

  const first = String(record?.staff?.first_name ?? "").toLowerCase();
  const last = String(record?.staff?.last_name ?? "").toLowerCase();
  const fullName = `${first} ${last}`.trim();
  const role = String(record?.staff?.role ?? "").toLowerCase();
  const location = getAttendanceRecordLocationName(record).toLowerCase();
  const tier = getAttendanceRecordTierLevel(record);
  const tierLabel = tier ? `tier ${tier}`.toLowerCase() : "";
  const status = String(record?.status ?? "").replace(/_/g, " ").toLowerCase();
  const notes = String(record?.notes ?? "").toLowerCase();

  return (
    fullName.includes(q) ||
    first.includes(q) ||
    last.includes(q) ||
    role.includes(q) ||
    location.includes(q) ||
    status.includes(q) ||
    notes.includes(q) ||
    (tier && tier === q) ||
    (tierLabel && tierLabel.includes(q))
  );
}

export function filterAttendanceRecords(records, filters = {}) {
  const list = Array.isArray(records) ? records : [];
  const { searchQuery = "", filterLocation = "", filterTier = "" } = filters;

  return list.filter((record) => {
    if (filterTier && getAttendanceRecordTierLevel(record) !== String(filterTier)) {
      return false;
    }

    if (filterLocation) {
      const locationId = getAttendanceRecordLocationId(record);
      if (filterLocation === "none") {
        if (locationId) return false;
      } else if (String(locationId) !== String(filterLocation)) {
        return false;
      }
    }

    return matchesAttendanceSearch(record, searchQuery);
  });
}

export function hasAttendanceListFilters(filters = {}) {
  const { searchQuery = "", filterLocation = "", filterTier = "" } = filters;
  return Boolean(String(searchQuery).trim() || filterLocation || filterTier);
}
