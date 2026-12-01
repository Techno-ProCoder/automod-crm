/**
 * One-time cleanup: remove the 5 default workflow steps that were auto-added
 * when creating services (pre-job, recheck, re-image boilerplate).
 *
 * Usage (from car_crm_backend):
 *   node scripts/removeDefaultServiceSteps.js              # dry-run (preview only)
 *   node scripts/removeDefaultServiceSteps.js --execute    # apply deletions
 *
 * Optional env overrides:
 *   CLEANUP_COMPANY_ID=<uuid>
 */

require("dotenv").config();
const { query, update, updateOne, remove, pool } = require("../utils/pg");

const COMPANY_ID =
  process.env.CLEANUP_COMPANY_ID || "c7bf0993-6512-4be2-ae7c-eae213c79948";

const EXECUTE = process.argv.includes("--execute");

/** Default steps previously seeded in tier1/Services.jsx openModal() */
const DEFAULT_STEP_DEFINITIONS = [
  {
    name: "RECEIVED - Keys dropped, job created, key tag assigned.",
    step_type: "pre-job",
  },
  {
    name: "INSPECTION - (PRE AND POST) Vehicle checked, damage noted, photos taken.",
    step_type: "pre-job",
  },
  {
    name: "READY FOR PICKUP - Final clean done, customer notified.",
    step_type: "recheck",
  },
  {
    name: "PICKUP / PAYMENT - Keys handed back, payment closed.",
    step_type: "recheck",
  },
  {
    name: "RE-IMAGE - Any QC issue logged and fixed.",
    step_type: "reimage",
  },
];

const DEFAULT_STEP_NAMES = new Set(
  DEFAULT_STEP_DEFINITIONS.map((s) => s.name)
);

function normalizeStepName(name) {
  return String(name || "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[–—]/g, "-");
}

function isDefaultStep(stepName, stepType) {
  const normalized = normalizeStepName(stepName);
  for (const def of DEFAULT_STEP_DEFINITIONS) {
    if (normalizeStepName(def.name) === normalized) {
      return def.step_type === (stepType || "work");
    }
  }
  return false;
}

function filterJsonbSteps(steps) {
  if (!Array.isArray(steps)) return [];
  return steps.filter((step) => {
    if (typeof step === "string") {
      return !DEFAULT_STEP_NAMES.has(normalizeStepName(step));
    }
    if (step && typeof step === "object") {
      const name = step.name || step.step_name || "";
      const type = step.step_type || "work";
      return !isDefaultStep(name, type);
    }
    return true;
  });
}

function isMissingTableError(err) {
  if (!err) return false;
  const msg = String(err.message || "");
  return (
    err.code === "PGRST205" ||
    err.code === "42P01" ||
    msg.includes("Could not find the table")
  );
}

function inClause(values, startIndex = 1) {
  const placeholders = values.map((_, i) => `$${startIndex + i}`).join(", ");
  return { placeholders, params: values };
}

async function deleteRelatedJobAssignments(serviceStepIds) {
  if (!serviceStepIds.length) return 0;

  const { placeholders, params } = inClause(serviceStepIds);
  const { data: assignments, error: fetchErr } = await query(
    `SELECT id FROM job_step_assignments WHERE service_step_id IN (${placeholders})`,
    params
  );

  if (fetchErr) {
    if (isMissingTableError(fetchErr)) {
      console.log("  (job_step_assignments table not found — skipping assignment cleanup)");
      return 0;
    }
    throw new Error(
      `Failed to fetch job_step_assignments: ${fetchErr.message}`
    );
  }

  const assignmentIds = (assignments || []).map((a) => a.id);
  if (!assignmentIds.length) return 0;

  const groupIn = inClause(assignmentIds);
  const { error: groupErr } = await remove(
    "job_step_group_assignments",
    `job_step_assignment_id IN (${groupIn.placeholders})`,
    groupIn.params
  );

  if (groupErr && !isMissingTableError(groupErr)) {
    throw new Error(
      `Failed to delete job_step_group_assignments: ${groupErr.message}`
    );
  }

  const assignIn = inClause(assignmentIds);
  const { error: assignErr } = await remove(
    "job_step_assignments",
    `id IN (${assignIn.placeholders})`,
    assignIn.params
  );

  if (assignErr) {
    throw new Error(`Failed to delete job_step_assignments: ${assignErr.message}`);
  }

  return assignmentIds.length;
}

async function reorderServiceSteps(serviceId) {
  const { data: remaining, error } = await query(
    `SELECT id, step_order
     FROM service_steps
     WHERE service_id = $1
     ORDER BY step_order ASC`,
    [serviceId]
  );

  if (error) {
    throw new Error(`Failed to fetch remaining steps: ${error.message}`);
  }

  for (let i = 0; i < (remaining || []).length; i++) {
    const step = remaining[i];
    const newOrder = i + 1;
    if (step.step_order === newOrder) continue;

    const { error: updateErr } = await updateOne(
      "service_steps",
      { step_order: newOrder },
      "id = $1",
      [step.id]
    );

    if (updateErr) {
      throw new Error(`Failed to reorder step ${step.id}: ${updateErr.message}`);
    }
  }
}

async function main() {
  console.log("Remove default service workflow steps");
  console.log(`Company ID: ${COMPANY_ID}`);
  console.log(`Mode: ${EXECUTE ? "EXECUTE (will delete)" : "DRY-RUN (preview only)"}`);
  console.log("");

  const { data: services, error: servicesErr } = await query(
    `SELECT id, name, steps FROM services WHERE company_id = $1 ORDER BY name`,
    [COMPANY_ID]
  );

  if (servicesErr) {
    throw new Error(`Failed to fetch services: ${servicesErr.message}`);
  }

  if (!services || services.length === 0) {
    console.log("No services found for this company.");
    return;
  }

  console.log(`Found ${services.length} service(s) for company.\n`);

  let servicesTouched = 0;
  let stepsRemoved = 0;
  let assignmentsRemoved = 0;
  let jsonbServicesUpdated = 0;

  for (const service of services) {
    const { data: serviceSteps, error: stepsErr } = await query(
      `SELECT id, step_name, step_type, step_order
       FROM service_steps
       WHERE service_id = $1
       ORDER BY step_order ASC`,
      [service.id]
    );

    if (stepsErr) {
      throw new Error(
        `Failed to fetch steps for service ${service.id}: ${stepsErr.message}`
      );
    }

    const defaultSteps = (serviceSteps || []).filter((step) =>
      isDefaultStep(step.step_name, step.step_type)
    );

    const filteredJsonb = filterJsonbSteps(service.steps);
    const jsonbHadDefaults =
      Array.isArray(service.steps) &&
      filteredJsonb.length < service.steps.length;

    if (defaultSteps.length === 0 && !jsonbHadDefaults) {
      continue;
    }

    servicesTouched += 1;
    console.log(`Service: ${service.name} (${service.id})`);

    if (defaultSteps.length > 0) {
      console.log(`  service_steps to remove (${defaultSteps.length}):`);
      for (const step of defaultSteps) {
        console.log(`    - [${step.step_type}] ${step.step_name}`);
      }
      stepsRemoved += defaultSteps.length;

      if (EXECUTE) {
        const stepIds = defaultSteps.map((s) => s.id);
        const removedAssignments = await deleteRelatedJobAssignments(stepIds);
        assignmentsRemoved += removedAssignments;

        const stepIn = inClause(stepIds);
        const { error: deleteErr } = await remove(
          "service_steps",
          `id IN (${stepIn.placeholders})`,
          stepIn.params
        );

        if (deleteErr) {
          throw new Error(
            `Failed to delete service_steps for ${service.id}: ${deleteErr.message}`
          );
        }

        await reorderServiceSteps(service.id);
      }
    }

    if (jsonbHadDefaults) {
      console.log(
        `  services.steps JSONB: ${service.steps.length} -> ${filteredJsonb.length} step(s)`
      );

      if (EXECUTE) {
        const { error: jsonbErr } = await update(
          "services",
          { steps: filteredJsonb },
          "id = $1",
          [service.id]
        );

        if (jsonbErr) {
          throw new Error(
            `Failed to update services.steps for ${service.id}: ${jsonbErr.message}`
          );
        }
        jsonbServicesUpdated += 1;
      }
    }

    console.log("");
  }

  console.log("Summary");
  console.log(`  Services affected: ${servicesTouched}`);
  console.log(`  Default steps to remove from service_steps: ${stepsRemoved}`);
  if (EXECUTE) {
    console.log(`  job_step_assignments removed: ${assignmentsRemoved}`);
    console.log(`  services.steps JSONB rows updated: ${jsonbServicesUpdated}`);
    console.log("Done.");
  } else {
    console.log("");
    console.log("Dry-run complete. Re-run with --execute to apply changes.");
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => pool.end());
