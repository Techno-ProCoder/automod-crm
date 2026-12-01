import React from "react";
import { getGroupOptionLabelParts } from "../../utils/staffAssignmentLabels";
import { ASSIGNMENT_LABEL_STYLES } from "./StaffOptionLabel";

/** Group name + members; inactive in red bold, busy-on-job in yellow bold. */
export function GroupOptionLabel({ group, staffList, style }) {
  const { name, membersText, inactiveText, busyParts } = getGroupOptionLabelParts(
    group,
    staffList
  );

  return (
    <span style={style}>
      {name} ({membersText}
      {inactiveText ? (
        <span style={ASSIGNMENT_LABEL_STYLES.inactive}>{inactiveText}</span>
      ) : null}
      )
      {busyParts?.isBusy && busyParts.suffix ? (
        <span style={ASSIGNMENT_LABEL_STYLES.busyOnJob}>{busyParts.suffix}</span>
      ) : null}
    </span>
  );
}

export { ASSIGNMENT_LABEL_STYLES as groupInactiveLabelStyle };
