import React from "react";
import {
  ASSIGNMENT_LABEL_STYLES,
  getBusyOnActiveJobLabelParts,
  getStaffDisplayName,
  getStaffTierBadgeText,
} from "../../utils/staffAssignmentLabels";

/** Staff name + tier + availability; busy-on-job segment in yellow bold. */
export function StaffOptionLabel({ staff, variant = "free-busy", style }) {
  const name = getStaffDisplayName(staff);
  const tierBadge = getStaffTierBadgeText(staff);
  const { isBusy, suffix } = getBusyOnActiveJobLabelParts(staff);

  return (
    <span style={style}>
      {name}
      {tierBadge ? (
        <span style={ASSIGNMENT_LABEL_STYLES.tier}> · {tierBadge}</span>
      ) : null}
      {isBusy ? (
        <>
          {variant !== "plain" ? " (Busy)" : null}
          {suffix ? <span style={ASSIGNMENT_LABEL_STYLES.busyOnJob}>{suffix}</span> : null}
        </>
      ) : variant === "checkmark" ? (
        " ✓"
      ) : variant === "plain" ? (
        null
      ) : (
        " (Free)"
      )}
    </span>
  );
}

export { ASSIGNMENT_LABEL_STYLES };
