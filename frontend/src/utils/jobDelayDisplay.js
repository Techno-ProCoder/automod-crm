/**
 * Display helpers for jobs.delays[] (stage_status, duration_exceeded, etc.)
 */

export function getDelayEntryMessage(d) {
  if (!d || typeof d !== "object") return "";
  const r = d.reason != null ? String(d.reason).trim() : "";
  if (r) return r;
  if (d.source === "duration_exceeded") {
    const step = d.step_name || "Service step";
    const excess =
      d.excess_minutes != null && Number.isFinite(Number(d.excess_minutes))
        ? `+${d.excess_minutes} min over estimate`
        : "over estimate";
    const actual = d.actual_duration_minutes;
    const est = d.estimated_duration_minutes;
    const timing =
      actual != null && est != null
        ? ` (${actual}m actual vs ${est}m estimate)`
        : "";
    return `Time overrun: "${step}" ${excess}${timing}`;
  }
  return "Delay recorded";
}

export function resolveStaffNameFromList(staffId, staffRows) {
  if (staffId == null || staffId === "") return null;
  const rows = Array.isArray(staffRows) ? staffRows : [];
  const n = typeof staffId === "string" ? parseInt(staffId, 10) : Number(staffId);
  const staffMember = rows.find((s) => {
    const sid = typeof s.id === "string" ? parseInt(s.id, 10) : Number(s.id);
    return sid === n || String(s.id) === String(staffId);
  });
  if (!staffMember) return null;
  if (staffMember.name) return staffMember.name;
  const fn = staffMember.first_name || "";
  const ln = staffMember.last_name || "";
  const full = `${fn} ${ln}`.trim();
  return full || (Number.isFinite(n) ? `Staff #${n}` : `Staff #${staffId}`);
}

/** Label for "delayed by" when optional staff roster is not loaded (e.g. tier 4/5 job view). */
export function formatDelayReporterLabel(staffId, staffRows) {
  const name = resolveStaffNameFromList(staffId, staffRows);
  if (name) return name;
  if (staffId != null && staffId !== "") return `Staff ID ${staffId}`;
  return "Unknown";
}

export function sortDelaysNewestFirst(delays) {
  if (!Array.isArray(delays)) return [];
  return [...delays].sort((a, b) => {
    const ta = new Date(a?.at || 0).getTime();
    const tb = new Date(b?.at || 0).getTime();
    return tb - ta;
  });
}

function stepNamesAlign(stageName, delayStepName) {
  const a = String(stageName || "").trim();
  const b = String(delayStepName || "").trim();
  if (!a || !b) return false;
  if (a === b) return true;
  return a.includes(b) || b.includes(a);
}

/** Delays for a row in job.stages (matches stage_index; falls back to step name for legacy / auto delays). */
export function getDelaysForStage(stageIndex, stageName, delays) {
  if (!Array.isArray(delays) || stageIndex == null || stageIndex < 0) return [];
  return delays.filter((d) => {
    if (!d) return false;
    if (d.stage_index !== undefined && d.stage_index !== null && d.stage_index !== "") {
      return Number(d.stage_index) === Number(stageIndex);
    }
    return stepNamesAlign(stageName, d.step_name);
  });
}
