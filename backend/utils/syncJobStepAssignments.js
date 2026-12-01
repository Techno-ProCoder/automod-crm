/**
 * Keep job_step_assignments in sync when jobs.stages staff/group assignments change
 * (e.g. tier 1–3 edit a job and assign staff after creation with no assignees).
 */

const { query, queryOne, insert, update, remove } = require("./pg");
const { pickBestStepAssignment, isAssignmentCompleted, isAssignmentInProgress } = require("./jobStageStepHelpers");
const { snapshotGroupMembers } = require("./staffGroupMembership");

function sanitizeStaffId(value) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(String(value).trim());
  return Number.isInteger(parsed) ? parsed : null;
}

function cleanServiceIds(services) {
  if (!Array.isArray(services)) return [];
  return services
    .map((id) => {
      let clean = String(id).trim();
      clean = clean.replace(/^["']+/g, "").replace(/["']+$/g, "");
      clean = clean.replace(/\\"/g, "");
      return clean;
    })
    .filter(Boolean);
}

function normalizeStages(stages) {
  if (stages == null) return [];
  if (typeof stages === "string") {
    try {
      const parsed = JSON.parse(stages);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return Array.isArray(stages) ? stages : [];
}

/** Resolve staffId from a stage row (camelCase or legacy snake_case). */
function stageStaffId(stage) {
  if (!stage || typeof stage !== "object") return null;
  const raw = stage.staffId ?? stage.staff_id ?? null;
  if (raw === null || raw === undefined || raw === "") return null;
  return raw;
}

/**
 * Parse a service workflow stage ("Service — Step") into assignment metadata.
 * @returns {{ serviceStepId: string, staffId: number|null, groupId: string|null, stepOrder: number, stageIndex: number }|null}
 */
function parseServiceStageAssignment(stage, stageIndex, serviceNameToId, stepsByServiceId) {
  if (!stage || typeof stage !== "object") return null;

  const staffIdRaw = stageStaffId(stage);
  if (!staffIdRaw) return null;

  const isGroupAssignment =
    typeof staffIdRaw === "string" && staffIdRaw.startsWith("group_");

  const stageName = typeof stage.name === "string" ? stage.name : "";
  if (!stageName.includes("—")) return null;

  const [rawServiceName, ...rest] = stageName.split("—");
  const serviceName = rawServiceName ? rawServiceName.trim().toLowerCase() : "";
  const stepName = rest.join("—").trim().toLowerCase();
  if (!serviceName || !stepName) return null;

  const serviceId = serviceNameToId.get(serviceName);
  if (!serviceId) return null;

  const serviceStepsForService = stepsByServiceId.get(serviceId) || [];
  const matchedStep = serviceStepsForService.find(
    (step) => (step.step_name || "").trim().toLowerCase() === stepName
  );
  if (!matchedStep?.id) return null;

  if (isGroupAssignment) {
    const groupId = String(staffIdRaw).substring(6);
    if (!groupId) return null;
    return {
      serviceStepId: matchedStep.id,
      staffId: null,
      groupId,
      stepOrder: matchedStep.step_order || stageIndex + 1,
      stageIndex,
    };
  }

  const staffId = sanitizeStaffId(staffIdRaw);
  if (staffId === null) return null;

  return {
    serviceStepId: matchedStep.id,
    staffId,
    groupId: null,
    stepOrder: matchedStep.step_order || stageIndex + 1,
    stageIndex,
  };
}

async function loadServiceStepMaps(_db, serviceIds) {
  if (!serviceIds.length) {
    return { serviceNameToId: new Map(), stepsByServiceId: new Map() };
  }

  const ph = serviceIds.map((_, i) => `$${i + 1}`).join(", ");
  const { data: serviceRecords, error: serviceFetchError } = await query(
    `SELECT id, name FROM services WHERE id IN (${ph})`,
    serviceIds
  );

  if (serviceFetchError || !serviceRecords?.length) {
    if (serviceFetchError) {
      console.error("syncJobStepAssignments - fetch services:", serviceFetchError);
    }
    return { serviceNameToId: new Map(), stepsByServiceId: new Map() };
  }

  const serviceNameToId = new Map(
    serviceRecords
      .filter((svc) => svc?.name && svc?.id)
      .map((svc) => [svc.name.trim().toLowerCase(), svc.id])
  );

  const svcIds = serviceRecords.map((svc) => svc.id);
  const sph = svcIds.map((_, i) => `$${i + 1}`).join(", ");
  const { data: serviceSteps, error: serviceStepsError } = await query(
    `SELECT id, service_id, step_name, step_order FROM service_steps WHERE service_id IN (${sph})`,
    svcIds
  );

  if (serviceStepsError) {
    console.error("syncJobStepAssignments - fetch service_steps:", serviceStepsError);
    return { serviceNameToId, stepsByServiceId: new Map() };
  }

  const stepsByServiceId = (serviceSteps || []).reduce((acc, step) => {
    if (!step?.service_id) return acc;
    if (!acc.has(step.service_id)) acc.set(step.service_id, []);
    acc.get(step.service_id).push(step);
    return acc;
  }, new Map());

  return { serviceNameToId, stepsByServiceId };
}

function buildDesiredAssignments(stages, serviceNameToId, stepsByServiceId) {
  const desired = new Map();
  normalizeStages(stages).forEach((stage, idx) => {
    const parsed = parseServiceStageAssignment(stage, idx, serviceNameToId, stepsByServiceId);
    if (parsed) {
      desired.set(parsed.serviceStepId, parsed);
    }
  });
  return desired;
}

async function upsertGroupLinks(_db, {
  companyId,
  locationId,
  jobStepAssignmentId,
  groupId,
  nowIso,
}) {
  const { data: existingLinks, error: linkFetchErr } = await query(
    `SELECT id, staff_group_id FROM job_step_group_assignments WHERE job_step_assignment_id = $1`,
    [jobStepAssignmentId]
  );

  if (linkFetchErr) {
    console.error("syncJobStepAssignments - fetch group links:", linkFetchErr);
    return;
  }

  const alreadyLinked = (existingLinks || []).some(
    (l) => String(l.staff_group_id) === String(groupId)
  );
  if (alreadyLinked) return;

  if (existingLinks?.length) {
    await remove("job_step_group_assignments", "job_step_assignment_id = $1", [jobStepAssignmentId]);
  }

  const { data: createdLink, error: linkInsertErr } = await insert("job_step_group_assignments", {
    company_id: companyId,
    location_id: locationId,
    job_step_assignment_id: jobStepAssignmentId,
    staff_group_id: groupId,
    status: "active",
    assigned_at: nowIso,
    created_at: nowIso,
    updated_at: nowIso,
  });

  if (linkInsertErr) {
    console.error("syncJobStepAssignments - insert group link:", linkInsertErr);
    return;
  }

  if (createdLink?.id) {
    try {
      await snapshotGroupMembers({
        jobStepGroupAssignmentId: createdLink.id,
        groupId: createdLink.staff_group_id,
      });
    } catch (snapshotErr) {
      console.error("syncJobStepAssignments - snapshot group members:", snapshotErr);
    }
  }
}

/**
 * Sync job_step_assignments (and group links) from jobs.stages after create/update.
 * Safe to call on create (no existing rows) or edit (upsert / patch).
 */
async function syncJobStepAssignmentsFromStages({
  companyId,
  locationId,
  jobId,
  stages,
  services,
  assignedByUserId = null,
}) {
  if (!companyId || !locationId || jobId == null) return;
  const normalizedStages = normalizeStages(stages);
  if (!normalizedStages.length) return;

  const serviceIds = cleanServiceIds(services);
  if (!serviceIds.length) return;

  const { serviceNameToId, stepsByServiceId } = await loadServiceStepMaps(null, serviceIds);
  if (!serviceNameToId.size) return;

  const desiredByStepId = buildDesiredAssignments(
    normalizedStages,
    serviceNameToId,
    stepsByServiceId
  );
  if (!desiredByStepId.size) return;

  const { data: existingRows, error: existingErr } = await query(
    `SELECT id, service_step_id, assigned_staff_id, status, started_at, completed_at
     FROM job_step_assignments WHERE job_id = $1`,
    [jobId]
  );

  if (existingErr) {
    console.error("syncJobStepAssignments - fetch existing:", existingErr);
    return;
  }

  const existingByStepId = new Map();
  for (const row of existingRows || []) {
    if (!row?.service_step_id) continue;
    const prev = existingByStepId.get(row.service_step_id);
    existingByStepId.set(row.service_step_id, pickBestStepAssignment([prev, row].filter(Boolean)));
  }

  const nowIso = new Date().toISOString();

  for (const [serviceStepId, spec] of desiredByStepId.entries()) {
    const existing = existingByStepId.get(serviceStepId);
    const isLocked =
      existing &&
      (isAssignmentCompleted(existing) || isAssignmentInProgress(existing));

    if (existing) {
      if (isLocked) continue;

      const updatePayload = { updated_at: nowIso };

      if (spec.groupId) {
        if (existing.assigned_staff_id != null) {
          updatePayload.assigned_staff_id = null;
        }
        const { error: updErr } = await update(
          "job_step_assignments",
          updatePayload,
          "id = $1",
          [existing.id]
        );
        if (updErr) {
          console.error("syncJobStepAssignments - update group assignment:", updErr);
          continue;
        }
        await upsertGroupLinks(null, {
          companyId,
          locationId,
          jobStepAssignmentId: existing.id,
          groupId: spec.groupId,
          nowIso,
        });
      } else if (
        existing.assigned_staff_id == null ||
        Number(existing.assigned_staff_id) !== spec.staffId
      ) {
        updatePayload.assigned_staff_id = spec.staffId;
        const { error: updErr } = await update(
          "job_step_assignments",
          updatePayload,
          "id = $1",
          [existing.id]
        );
        if (updErr) {
          console.error("syncJobStepAssignments - update staff assignment:", updErr);
        }
        await remove("job_step_group_assignments", "job_step_assignment_id = $1", [existing.id]);
      }
      continue;
    }

    const insertPayload = {
      company_id: companyId,
      location_id: locationId,
      job_id: jobId,
      service_step_id: serviceStepId,
      assigned_staff_id: spec.groupId ? null : spec.staffId,
      step_order: spec.stepOrder,
      status: "assigned",
      created_at: nowIso,
      updated_at: nowIso,
      assigned_by: assignedByUserId,
    };

    const { data: created, error: insertErr } = await insert("job_step_assignments", insertPayload);

    if (insertErr) {
      if (insertErr.code === "23505") {
        const { data: existingAfterConflict } = await queryOne(
          `SELECT id, assigned_staff_id, status, started_at, completed_at
           FROM job_step_assignments WHERE job_id = $1 AND service_step_id = $2 LIMIT 1`,
          [jobId, serviceStepId]
        );

        if (existingAfterConflict?.id) {
          existingByStepId.set(serviceStepId, existingAfterConflict);
          if (spec.groupId) {
            await upsertGroupLinks(null, {
              companyId,
              locationId,
              jobStepAssignmentId: existingAfterConflict.id,
              groupId: spec.groupId,
              nowIso,
            });
          } else if (
            existingAfterConflict.assigned_staff_id == null ||
            Number(existingAfterConflict.assigned_staff_id) !== spec.staffId
          ) {
            if (
              !isAssignmentCompleted(existingAfterConflict) &&
              !isAssignmentInProgress(existingAfterConflict)
            ) {
              await update(
                "job_step_assignments",
                { assigned_staff_id: spec.staffId, updated_at: nowIso },
                "id = $1",
                [existingAfterConflict.id]
              );
            }
          }
        }
        continue;
      }
      console.error("syncJobStepAssignments - insert assignment:", insertErr);
      continue;
    }

    if (spec.groupId && created?.id) {
      await upsertGroupLinks(null, {
        companyId,
        locationId,
        jobStepAssignmentId: created.id,
        groupId: spec.groupId,
        nowIso,
      });
    }
  }
}

/** Normalize stages for DB storage (preserve staffId / group ids). */
function sanitizeStagesForStorage(stages) {
  if (!Array.isArray(stages)) return stages;
  return stages.map((stage) => {
    if (!stage || typeof stage !== "object") return stage;
    const staffId = stageStaffId(stage);
    return {
      ...stage,
      staffId: staffId ?? null,
    };
  });
}

module.exports = {
  syncJobStepAssignmentsFromStages,
  sanitizeStagesForStorage,
  normalizeStages,
  stageStaffId,
};
