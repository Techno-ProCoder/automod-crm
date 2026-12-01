// jobsController.js
const { query, queryOne, queryMaybeOne, insert, insertMany, update, updateOne, remove, pool, serializeJsonbRow } = require("../utils/pg");
const { isFranchiseScoped, appendSqlLocationScope } = require("../utils/franchiseScope");

const JOB_EMBED_SELECT = `
  j.*,
  json_build_object('phone', c.phone, 'email', c.email) AS customers`;

const JOB_EMBED_FROM = `
  FROM jobs j
  LEFT JOIN customers c ON c.id = j.customer_id`;
const {
  syncJobStepAssignmentsFromStages,
  sanitizeStagesForStorage,
} = require("../utils/syncJobStepAssignments");
const {
  assertNoInactiveStaffInJobStages,
  filterActiveStaffIds,
} = require("../utils/staffEmploymentStatus");

/** Resolve staff user_ids for job priority notifications (assigned_staff_ids + stages, including groups). */
async function collectStaffUserIdsForJob(jobRow) {
  const userIds = new Set();
  const numericStaffIds = new Set();

  const addNumeric = (v) => {
    const n = typeof v === "number" ? v : parseInt(String(v), 10);
    if (Number.isInteger(n)) numericStaffIds.add(n);
  };

  (jobRow.assigned_staff_ids || []).forEach(addNumeric);

  if (Array.isArray(jobRow.stages)) {
    for (const st of jobRow.stages) {
      const sid = st && st.staffId;
      if (sid == null) continue;
      if (typeof sid === "string" && sid.startsWith("group_")) {
        const gid = sid.replace("group_", "");
        const { data: members, error } = await query(
          `SELECT sgm.staff_id, s.user_id
           FROM staff_group_members sgm
           LEFT JOIN staff s ON s.id = sgm.staff_id
           WHERE sgm.group_id = $1`,
          [gid]
        );
        if (!error && members) {
          for (const m of members) {
            const uid = m.user_id;
            if (uid) userIds.add(uid);
          }
        }
      } else {
        addNumeric(sid);
      }
    }
  }

  if (numericStaffIds.size > 0) {
    const staffPh = [...numericStaffIds].map((_, i) => `$${i + 1}`).join(", ");
    const { data: staffRows } = await query(
      `SELECT user_id FROM staff WHERE id IN (${staffPh})`,
      [...numericStaffIds]
    );
    for (const r of staffRows || []) {
      if (r.user_id) userIds.add(r.user_id);
    }
  }

  return [...userIds];
}

/** Attach invoice/payment summary so list UIs can enable billing actions correctly */
async function enrichJobsWithBillingSummary(jobs, companyId) {
  const jobIds = jobs.map((j) => j.id).filter(Boolean);
  if (!jobIds.length) return;

  let invSql = `SELECT id, job_id, status, total FROM invoices WHERE job_id = ANY($1::int[])`;
  const invParams = [jobIds];
  if (companyId) {
    invSql += ` AND company_id = $2`;
    invParams.push(companyId);
  }

  const { data: invoices, error: invError } = await query(invSql, invParams);
  if (invError) {
    console.error("enrichJobsWithBillingSummary invoices:", invError);
    return;
  }

  const invoiceByJobId = new Map();
  for (const inv of invoices || []) {
    invoiceByJobId.set(inv.job_id, inv);
  }

  const invoiceIds = (invoices || []).map((i) => i.id);
  const totalPaidByInvoiceId = new Map();

  if (invoiceIds.length > 0) {
    let paySql = `SELECT invoice_id, amount FROM payments WHERE invoice_id = ANY($1::int[])`;
    const payParams = [invoiceIds];
    if (companyId) {
      paySql += ` AND company_id = $2`;
      payParams.push(companyId);
    }

    const { data: payments, error: payError } = await query(paySql, payParams);
    if (payError) {
      console.error("enrichJobsWithBillingSummary payments:", payError);
    } else {
      for (const p of payments || []) {
        const prev = totalPaidByInvoiceId.get(p.invoice_id) || 0;
        totalPaidByInvoiceId.set(p.invoice_id, prev + (parseFloat(p.amount) || 0));
      }
    }
  }

  for (const job of jobs) {
    const inv = invoiceByJobId.get(job.id);
    if (!inv) {
      job.has_billing = false;
      job.invoice_status = null;
      job.balance_due = null;
      job.billing_fully_paid = false;
      continue;
    }

    const totalPaid = totalPaidByInvoiceId.get(inv.id) || 0;
    const balanceDue = Math.max(0, (parseFloat(inv.total) || 0) - totalPaid);
    job.has_billing = true;
    job.invoice_status = inv.status;
    job.balance_due = balanceDue;
    job.billing_fully_paid =
      String(inv.status || "").toLowerCase() === "paid" || balanceDue <= 0;
  }
}

// 📌 Get all jobs
exports.getAllJobs = async (req, res) => {
  try {
    let sql = `SELECT ${JOB_EMBED_SELECT} ${JOB_EMBED_FROM} WHERE 1=1`;
    const params = [];
    let idx = 1;

    if (req.user.tierLevel > 0 && req.user.company_id) {
      sql += ` AND j.company_id = $${idx++}`;
      params.push(req.user.company_id);
    }

    if (req.user.isScopedToLocation && req.user.locationId) {
      sql += ` AND j.location_id = $${idx++}`;
      params.push(req.user.locationId);
    }

    sql += ` ORDER BY j.id DESC`;

    const { data, error } = await query(sql, params);

    if (error) throw error;

    // Format the response to match frontend expectations
    const formattedJobs = data.map(job => ({
      id: job.id,
      job_id: job.job_code || job.human_code || `JOB-${job.id}`,
      company_id: job.company_id,
      location_id: job.location_id,
      bay_id: job.bay_id,
      customer_id: job.customer_id,
      customer_name: job.customer_name,
      customer_phone: job.customers?.phone ?? null,
      customer_email: job.customers?.email ?? null,
      vehicle: job.vehicle, // Contains formatted vehicle string
      bay: job.bay,
      booking_id: job.booking_id, // Can trace back to vehicle_id via bookings if needed
      status: job.status,
      details: job.details,
      pre_inspection: job.pre_inspection,
      services: job.services || [],
      stages: job.stages || [],
      delays: job.delays || [],
      eta: job.eta,
      progress: job.progress || 0,
      delayed: job.delayed || false,
      delay_time: job.delay_time,
      assigned_staff_ids: job.assigned_staff_ids || [],
      is_reimage: job.is_reimage || false,
      parent_job_id: job.parent_job_id,
      reimage_description: job.reimage_description,
      tint_percent: job.tint_percent || null,
      quality_of_tint: job.quality_of_tint || null,
      additional_notes: job.additional_notes || null,
      requested_delivery_at: job.requested_delivery_at || null,
      is_refunded: job.is_refunded || false,
      refund_amount: job.refund_amount || 0,
      refund_date: job.refund_date,
      refund_reason: job.refund_reason,
      priority: job.priority || "normal",
      // Omit customer_signature from list responses (large data URL); use getById
      created_at: job.created_at,
      updated_at: job.updated_at
    }));

    // Enrich with live progress from job_step_assignments (across all staff)
    try {
        const jobIds = formattedJobs.map(j => j.id);
        if (jobIds.length > 0) {
          const { data: assignments, error: assignErr } = await query(
            `SELECT job_id, completed_at, status FROM job_step_assignments WHERE job_id = ANY($1::int[])`,
            [jobIds]
          );

        if (!assignErr && assignments) {
          const totalsByJob = new Map();
          const completedByJob = new Map();

          for (const a of assignments) {
            const jid = a.job_id;
            totalsByJob.set(jid, (totalsByJob.get(jid) || 0) + 1);
            const isCompleted = !!a.completed_at || (a.status && String(a.status).toLowerCase() === 'completed');
            if (isCompleted) {
              completedByJob.set(jid, (completedByJob.get(jid) || 0) + 1);
            }
          }

          // Apply computed percent; ensure 100% for completed jobs
          for (const job of formattedJobs) {
            const statusLc = job.status ? String(job.status).toLowerCase() : '';
            if (statusLc === 'completed' || statusLc === 'ready' || statusLc === 'done') {
              job.progress = 100;
              continue;
            }
            const total = totalsByJob.get(job.id) || 0;
            const done = completedByJob.get(job.id) || 0;
            if (total > 0) {
              job.progress = Math.max(0, Math.min(100, Math.round((done / total) * 100)));
            } else {
              // keep whatever is stored, default 0
              job.progress = job.progress || 0;
            }
          }
        }
      }
    } catch (progressErr) {
      console.error('getAllJobs - progress computation failed:', progressErr);
      // Do not fail the response; fallback to stored progress
    }

    const companyId =
      req.user.tierLevel > 0 && req.user.company_id ? req.user.company_id : null;
    await enrichJobsWithBillingSummary(formattedJobs, companyId);

    res.json(formattedJobs);
  } catch (err) {
    console.error("SUPABASE ERROR in getAllJobs:", err);
    res.status(500).json({ error: err.message });
  }
};

// 📌 Get single job
exports.getJobById = async (req, res) => {
  try {
    const { id } = req.params;

    let sql = `SELECT ${JOB_EMBED_SELECT} ${JOB_EMBED_FROM} WHERE j.id = $1`;
    const params = [id];
    let idx = 2;
    const withCompany = req.user.tierLevel > 0 && req.user.company_id;

    if (withCompany) {
      sql += ` AND j.company_id = $${idx++}`;
      params.push(req.user.company_id);
    }

    const scopeParts = [];
    appendSqlLocationScope(scopeParts, params, req.user, "location_id", "j");
    if (scopeParts.length) sql += ` AND ${scopeParts.join(" AND ")}`;

    let { data, error } = await queryOne(sql, params);

    if (!data && withCompany) {
      let fallbackSql = `SELECT ${JOB_EMBED_SELECT} ${JOB_EMBED_FROM} WHERE j.id = $1`;
      const fallbackParams = [id];
      const fbScope = [];
      appendSqlLocationScope(fbScope, fallbackParams, req.user, "location_id", "j");
      if (fbScope.length) fallbackSql += ` AND ${fbScope.join(" AND ")}`;

      const { data: unscopedData, error: unscopedError } = await queryOne(fallbackSql, fallbackParams);

      if (unscopedError || !unscopedData) {
        return res.status(404).json({ error: "Job not found" });
      }

      if (unscopedData.company_id && unscopedData.company_id !== req.user.company_id) {
        return res.status(403).json({ error: "Forbidden: Job belongs to a different company" });
      }

      data = unscopedData;
      error = null;
    } else if (error) {
      throw error;
    } else if (!data) {
      return res.status(404).json({ error: "Job not found" });
    }

    // Start with formatted job
    const formattedJob = {
      id: data.id,
      job_id: data.job_code || data.human_code || `JOB-${data.id}`,
      company_id: data.company_id,
      location_id: data.location_id,
      bay_id: data.bay_id,
      customer_id: data.customer_id,
      customer_name: data.customer_name,
      customer_phone: data.customers?.phone ?? null,
      customer_email: data.customers?.email ?? null,
      customers: data.customers
        ? { phone: data.customers.phone ?? null, email: data.customers.email ?? null }
        : null,
      vehicle: data.vehicle, // Contains formatted vehicle string
      bay: data.bay,
      booking_id: data.booking_id, // Can trace back to vehicle_id via bookings if needed
      status: data.status,
      details: data.details,
      pre_inspection: data.pre_inspection,
      services: data.services || [],
      stages: data.stages || [],
      delays: data.delays || [],
      eta: data.eta,
      progress: data.progress || 0,
      delayed: data.delayed || false,
      delay_time: data.delay_time,
      assigned_staff_ids: data.assigned_staff_ids || [],
      is_reimage: data.is_reimage || false,
      parent_job_id: data.parent_job_id,
      reimage_description: data.reimage_description,
      tint_percent: data.tint_percent || null,
      quality_of_tint: data.quality_of_tint || null,
      additional_notes: data.additional_notes || null,
      requested_delivery_at: data.requested_delivery_at || null,
      is_refunded: data.is_refunded || false,
      refund_amount: data.refund_amount || 0,
      refund_date: data.refund_date,
      refund_reason: data.refund_reason,
      priority: data.priority || "normal",
      customer_signature: data.customer_signature || null,
      created_at: data.created_at,
      updated_at: data.updated_at
    };

    // Enrich: compute live progress and stage statuses + summary totals from assignments
    try {
      // Progress
      const { data: allAssignments, error: assignmentsErr } = await query(
        `SELECT id, service_step_id, completed_at, started_at, status, duration_minutes
         FROM job_step_assignments WHERE job_id = $1`,
        [formattedJob.id]
      );

      if (!assignmentsErr && allAssignments) {
        const total = allAssignments.length;
        const completed = allAssignments.filter(a => a.completed_at || (a.status && String(a.status).toLowerCase() === 'completed'));
        if (total > 0) {
          formattedJob.progress = Math.max(0, Math.min(100, Math.round((completed.length / total) * 100)));
        }

        // Compute total duration minutes across completed assignments (fallback when no job_start wall clock)
        const sumDurationMinutes = completed.reduce((sum, a) => sum + (a.duration_minutes || 0), 0);
        let totalDurationMinutes = sumDurationMinutes;
        let buffer_time_minutes = 0;
        try {
          const {
            computeJobServiceStepBuffer,
            wallMinutesFromDetails,
          } = require('../utils/jobInterStepBuffer');
          const { bufferMinutesTotal } = await computeJobServiceStepBuffer(
            null,
            formattedJob.id,
            data.services || [],
            { now: new Date() }
          );
          buffer_time_minutes = bufferMinutesTotal || 0;
          const statusLc = (formattedJob.status || '').toLowerCase();
          const det =
            typeof data.details === 'string'
              ? (() => {
                  try {
                    return JSON.parse(data.details);
                  } catch {
                    return {};
                  }
                })()
              : data.details || {};
          const endDate =
            statusLc === 'completed' && det.completed_at
              ? new Date(det.completed_at)
              : new Date();
          const wall = wallMinutesFromDetails(data, endDate);
          if (wall != null) {
            totalDurationMinutes = Math.max(0, wall - buffer_time_minutes);
          }
        } catch (bufErr) {
          console.error('getJobById buffer calc:', bufErr);
        }
        const { getCreationToStartMinutes } = require('../utils/jobCreationTimer');
        const creation_to_start_minutes = getCreationToStartMinutes(data);
        formattedJob.summary = {
          total_steps: total,
          completed_steps: completed.length,
          pending_steps: Math.max(0, total - completed.length),
          total_duration_minutes: totalDurationMinutes,
          total_duration_hours: (totalDurationMinutes / 60).toFixed(2),
          buffer_time_minutes,
          creation_to_start_minutes
        };

        // If we have stages, try to update their status based on assignment completion
        if (Array.isArray(formattedJob.stages) && formattedJob.stages.length > 0) {
          // Fetch mapping from service_step_id -> name for matching
          // First, collect involved service_step_ids
          const stepIds = Array.from(new Set(allAssignments.map(a => a.service_step_id).filter(Boolean)));
          if (stepIds.length > 0) {
            const stepPh = stepIds.map((_, i) => `$${i + 1}`).join(", ");
            const { data: steps, error: stepsErr } = await query(
              `SELECT id, step_name FROM service_steps WHERE id IN (${stepPh})`,
              stepIds
            );
            const stepMap = new Map();
            if (!stepsErr && steps) {
              steps.forEach(s => stepMap.set(s.id, (s.step_name || '').trim().toLowerCase()));
            }
            // Helpers for fuzzy matching
            const normalize = (text = '') =>
              String(text)
                .toLowerCase()
                .normalize('NFKD')
                .replace(/[–—\-]/g, ' ') // dashes to space
                .replace(/[^a-z0-9\s]/g, '')
                .replace(/\s+/g, ' ')
                .trim();

            // Build lookup for started/completed by normalized step name
            const statusByStep = new Map(); // normName -> {started:boolean, completed:boolean}
            for (const a of allAssignments) {
              const name = stepMap.get(a.service_step_id);
              if (!name) continue;
              const key = normalize(name);
              const entry = statusByStep.get(key) || { started: false, completed: false };
              if (a.started_at || (a.status && String(a.status).toLowerCase() === 'in_progress')) {
                entry.started = true;
              }
              if (a.completed_at || (a.status && String(a.status).toLowerCase() === 'completed')) {
                entry.completed = true;
              }
              statusByStep.set(key, entry);
            }

            formattedJob.stages = formattedJob.stages.map(stage => {
              const stageName = typeof stage?.name === 'string' ? stage.name : '';
              // Stage name often uses "Service — Step"; we match by the right side (step name)
              const parts = stageName.split('—');
              const rightSide = (parts.length > 1 ? parts.slice(1).join('—') : stageName);
              const normRight = normalize(rightSide);

              // Direct match
              let entry = statusByStep.get(normRight);
              // Fallback: find first whose key is contained in the right side or vice versa
              if (!entry) {
                for (const [k, v] of statusByStep.entries()) {
                  if (normRight.includes(k) || k.includes(normRight)) {
                    entry = v; break;
                  }
                }
              }

              const newStatus = entry
                ? (entry.completed ? 'Completed' : (entry.started ? 'In Progress' : (stage.status || 'Waiting')))
                : (stage.status || 'Waiting');
              return {
                ...stage,
                status: newStatus
              };
            });
          }
        }
      }
    } catch (enrichErr) {
      console.error('getJobById - enrichment failed:', enrichErr);
    }

    try {
      const {
        fetchStepAssignmentHistoryForJob,
        formatHistoryForApi,
      } = require('../utils/jobEditStepAssignmentNotifications');
      const rawHist = await fetchStepAssignmentHistoryForJob(null, formattedJob.id);
      formattedJob.step_assignment_history = formatHistoryForApi(rawHist);
    } catch (histErr) {
      console.error('getJobById - step assignment history:', histErr);
      formattedJob.step_assignment_history = [];
    }

    if ([1, 2, 3, 11].includes(req.user.tierLevel)) {
      try {
        const { data: drs, error: drErr } = await query(
          `SELECT id, job_id, minutes, reason, reported_at, reported_by, stage_index, step_name, source,
                  approval_status, reviewed_by, reviewed_at, review_note, approval_audit
           FROM job_delays
           WHERE job_id = $1 AND company_id = $2
           ORDER BY reported_at DESC`,
          [formattedJob.id, data.company_id]
        );
        formattedJob.delay_requests = !drErr && drs ? drs : [];
      } catch (drCatch) {
        console.error("getJobById - delay_requests:", drCatch);
        formattedJob.delay_requests = [];
      }
    }

    res.json(formattedJob);
  } catch (err) {
    console.error("SUPABASE ERROR in getJobById:", err);
    res.status(500).json({ error: err.message });
  }
};

// 📌 Get previous jobs for a vehicle (for reimage feature)
exports.getPreviousJobsByVehicle = async (req, res) => {
  try {
    const { vehicle_id } = req.params;

    if (!vehicle_id) {
      return res.status(400).json({ error: "vehicle_id is required" });
    }

    console.log(`[getPreviousJobsByVehicle] Fetching jobs for vehicle_id: ${vehicle_id}`);

    // First, get the vehicle details to extract the plate
    const { data: vehicle, error: vehicleError } = await queryOne(
      `SELECT plate, model, customer_id FROM vehicles WHERE id = $1`,
      [vehicle_id]
    );

    if (vehicleError) {
      console.error("Error fetching vehicle:", vehicleError);
      return res.json({ jobs: [] });
    }

    if (!vehicle || !vehicle.plate) {
      console.log(`[getPreviousJobsByVehicle] No vehicle found or plate missing for vehicle_id: ${vehicle_id}`);
      return res.json({ jobs: [] });
    }

    const vehiclePlate = vehicle.plate.toUpperCase(); // Normalize to uppercase
    console.log(`[getPreviousJobsByVehicle] Vehicle plate: ${vehiclePlate}`);

    // Strategy 1: Get jobs through bookings (booking-based jobs)
    let bookingsSql = `SELECT id FROM bookings WHERE vehicle_id = $1 AND company_id = $2`;
    const bookingsParams = [vehicle_id, req.user.company_id];
    const bookingScope = [];
    appendSqlLocationScope(bookingScope, bookingsParams, req.user, "location_id");
    if (bookingScope.length) bookingsSql += ` AND ${bookingScope.join(" AND ")}`;

    const { data: bookings, error: bookingsError } = await query(bookingsSql, bookingsParams);

    let jobsFromBookings = [];
    if (!bookingsError && bookings && bookings.length > 0) {
      const bookingIds = bookings.map(b => b.id);
      console.log(`[getPreviousJobsByVehicle] Found ${bookingIds.length} bookings`);

      const bookingPh = bookingIds.map((_, i) => `$${i + 2}`).join(", ");
      let jobsFromBookingsSql = `SELECT id, job_code, customer_name, vehicle, bay, bay_id, location_id, status,
        pre_inspection, services, stages, assigned_staff_ids, created_at, is_reimage, reimage_description
        FROM jobs WHERE booking_id IN (${bookingPh}) AND company_id = $1`;
      const jfbParams = [req.user.company_id, ...bookingIds];
      const jfbScope = [];
      appendSqlLocationScope(jfbScope, jfbParams, req.user, "location_id");
      if (jfbScope.length) jobsFromBookingsSql += ` AND ${jfbScope.join(" AND ")}`;
      jobsFromBookingsSql += ` ORDER BY created_at DESC`;

      const { data, error } = await query(jobsFromBookingsSql, jfbParams);

      if (!error && data) {
        jobsFromBookings = data;
        console.log(`[getPreviousJobsByVehicle] Found ${jobsFromBookings.length} jobs from bookings`);
      }
    }

    // Strategy 2: Get direct jobs by searching vehicle string with ilike (case-insensitive)
    let vehicleSearchSql = `SELECT id, job_code, customer_name, vehicle, bay, bay_id, location_id, status,
      pre_inspection, services, stages, assigned_staff_ids, created_at, is_reimage, reimage_description
      FROM jobs WHERE company_id = $1 AND vehicle ILIKE $2`;
    const vsParams = [req.user.company_id, `%${vehiclePlate}%`];
    const vsScope = [];
    appendSqlLocationScope(vsScope, vsParams, req.user, "location_id");
    if (vsScope.length) vehicleSearchSql += ` AND ${vsScope.join(" AND ")}`;
    vehicleSearchSql += ` ORDER BY created_at DESC`;

    const { data: jobsFromVehicleSearch, error: vehicleSearchError } = await query(vehicleSearchSql, vsParams);

    let directJobs = [];
    if (!vehicleSearchError && jobsFromVehicleSearch) {
      directJobs = jobsFromVehicleSearch;
      console.log(`[getPreviousJobsByVehicle] Found ${directJobs.length} jobs from vehicle search`);
    }

    // Strategy 3: Also search by customer_id if available (same customer might have multiple jobs)
    let jobsFromCustomer = [];
    if (vehicle.customer_id) {
      const { data, error } = await query(
        `SELECT id, job_code, customer_name, vehicle, bay, bay_id, location_id, status,
                pre_inspection, services, stages, assigned_staff_ids, created_at, is_reimage, reimage_description
         FROM jobs
         WHERE company_id = $1 AND customer_id = $2 AND vehicle ILIKE $3
         ORDER BY created_at DESC`,
        [req.user.company_id, vehicle.customer_id, `%${vehiclePlate}%`]
      );

      if (!error && data) {
        jobsFromCustomer = data;
        console.log(`[getPreviousJobsByVehicle] Found ${jobsFromCustomer.length} jobs from customer`);
      }
    }

    // Combine and deduplicate jobs
    const allJobsMap = new Map();

    [...jobsFromBookings, ...directJobs, ...jobsFromCustomer].forEach(job => {
      if (!allJobsMap.has(job.id)) {
        allJobsMap.set(job.id, job);
      }
    });

    const uniqueJobs = Array.from(allJobsMap.values())
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    console.log(`[getPreviousJobsByVehicle] Total unique jobs found: ${uniqueJobs.length}`);

    // Format response
    const formattedJobs = uniqueJobs.map(job => ({
      id: job.id,
      job_code: job.job_code,
      customer_name: job.customer_name,
      vehicle: job.vehicle,
      bay: job.bay,
      bay_id: job.bay_id,
      location_id: job.location_id,
      status: job.status,
      pre_inspection: job.pre_inspection,
      services: job.services || [],
      stages: job.stages || [],
      assigned_staff_ids: job.assigned_staff_ids || [],
      created_at: job.created_at,
      is_reimage: job.is_reimage || false,
      reimage_description: job.reimage_description
    }));

    res.json({ jobs: formattedJobs });
  } catch (err) {
    console.error("Error in getPreviousJobsByVehicle:", err);
    res.status(500).json({ error: err.message });
  }
};

// 📌 Create job
exports.createJob = async (req, res) => {
  try {
    const {
      customer_id,
      customer_name,
      vehicle,
      bay,
      bay_id,
      details,
      pre_inspection,
      services,
      stages,
      assigned_staff_ids,
      eta,
      status = 'not_started',
      location_id,      // Accept location_id from request (e.g., from booking)
      contact_id,       // Contact ID from booking
      vehicle_id,       // Vehicle ID from booking (to fetch vehicle details)
      booking_id,       // Booking ID to link
      is_reimage,       // Reimage flag
      parent_job_id,    // Parent job ID if this is a reimage
      reimage_description,  // Description of what went wrong
      priority: priorityBody,
      tint_percent: tintPercentBody,
      quality_of_tint: qualityOfTintBody,
      additional_notes: additionalNotesBody,
      requested_delivery_at: requestedDeliveryAtBody
    } = req.body;

    const normalizedPriority =
      String(priorityBody || "normal").toLowerCase() === "high" ? "high" : "normal";

    const tierCanSetQualityOfTint = [1, 2, 3, 11].includes(Number(req.user.tierLevel));
    const tintPercentTrim = tintPercentBody != null ? String(tintPercentBody).trim().slice(0, 32) : "";
    const qualityOfTintTrim = tierCanSetQualityOfTint && qualityOfTintBody != null
      ? String(qualityOfTintBody).trim().slice(0, 120)
      : "";
    const additionalNotesTrim = additionalNotesBody != null
      ? String(additionalNotesBody).trim().slice(0, 2000)
      : "";

    let requestedDeliveryAtIso = null;
    if (requestedDeliveryAtBody != null && String(requestedDeliveryAtBody).trim() !== "") {
      const d = new Date(requestedDeliveryAtBody);
      if (!Number.isNaN(d.getTime())) {
        requestedDeliveryAtIso = d.toISOString();
      }
    }

    // If vehicle_id is provided (from booking), fetch vehicle details
    let vehicleString = vehicle;
    if (vehicle_id) {
      const { data: vehicleData, error: vehicleError } = await queryOne(
        `SELECT model, plate, year, color FROM vehicles WHERE id = $1`,
        [vehicle_id]
      );

      if (vehicleError) {
        console.error('Error fetching vehicle:', vehicleError);
      } else if (vehicleData) {
        // Format vehicle string: "Model (Plate - Year)"
        const model = vehicleData.model || '';
        const plate = vehicleData.plate || '';
        const year = vehicleData.year || '';

        vehicleString = `${model} (${plate} - ${year})`.trim();
      }
    }

    // Validate required fields
    const missing = [];
    if (!customer_name) missing.push("customer_name");
    if (!vehicleString) missing.push("vehicle");
    // Bay is optional; do not require bay or bay_id
    if (!req.user.company_id) missing.push("company_id");

    if (missing.length > 0) {
      return res.status(400).json({
        error: `Missing required fields: ${missing.join(", ")}`
      });
    }

    // Determine location_id: franchise staff MUST use their franchise location
    // Otherwise, use from request body first, then fall back to user's location
    let finalLocationId;
    if (isFranchiseScoped(req.user)) {
      finalLocationId = req.user.locationId; // Force franchise location
    } else {
      finalLocationId = location_id || req.user.locationId || req.user.location_id || null;
    }

    if (finalLocationId) {
      const { data: locationRow, error: locationLookupError } = await queryMaybeOne(
        `SELECT id, is_warehouse FROM locations WHERE id = $1 AND company_id = $2`,
        [finalLocationId, req.user.company_id]
      );

      if (locationLookupError || !locationRow) {
        return res.status(400).json({
          error: 'Invalid location for job creation'
        });
      }
      if (locationRow.is_warehouse) {
        return res.status(400).json({
          error: 'Jobs cannot be created at a warehouse. Select a branch location.'
        });
      }
    }

    // Generate job_code in format: COMPANY_INITIALS-LOCATION_CODE-YYYYMM-001
    // Use a function to generate unique job code with retry logic to handle race conditions
    const generateUniqueJobCode = async () => {
      const now = new Date();
      const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;

      // Fetch company info
      let companyInitials = "CO";
      if (req.user.company_id) {
        const { data: companyData } = await queryOne(
          `SELECT name FROM companies WHERE id = $1`,
          [req.user.company_id]
        );

        if (companyData && companyData.name) {
          companyInitials = companyData.name
            .split(/\s+/)
            .map(word => word.charAt(0).toUpperCase())
            .join('')
            .substring(0, 4);
        }
      }

      // Fetch location code (branch_code) — required for job ID prefix
      let locationCode = "BR";
      if (finalLocationId) {
        const { data: locationData } = await queryOne(
          `SELECT branch_code FROM locations WHERE id = $1`,
          [finalLocationId]
        );

        if (locationData?.branch_code) {
          locationCode = locationData.branch_code.toUpperCase().substring(0, 4);
        }
      }

      // Build the job code prefix pattern for this month
      const prefix = `${companyInitials}-${locationCode}-${yearMonth}-`;

      // Query for the HIGHEST existing job_code with this pattern to get the max sequence number
      // This is more reliable than counting as it handles deleted jobs correctly
      const { data: existingJobs, error: queryError } = await query(
        `SELECT job_code FROM jobs
         WHERE company_id = $1 AND job_code LIKE $2
         ORDER BY job_code DESC LIMIT 1`,
        [req.user.company_id, `${prefix}%`]
      );

      let nextSeqNum = 1;

      if (!queryError && existingJobs && existingJobs.length > 0) {
        const lastJobCode = existingJobs[0].job_code;
        // Extract the sequence number from the last job code (format: XX-XX-YYYYMM-NNN)
        const lastSeqMatch = lastJobCode.match(/-(\d{3,})$/);
        if (lastSeqMatch) {
          nextSeqNum = parseInt(lastSeqMatch[1], 10) + 1;
        }
      }

      return {
        job_code: `${prefix}${nextSeqNum.toString().padStart(3, "0")}`,
        prefix,
        seqNum: nextSeqNum
      };
    };

    let job_code;
    let jobCodeInfo;

    try {
      jobCodeInfo = await generateUniqueJobCode();
      job_code = jobCodeInfo.job_code;
    } catch (err) {
      console.error('Error generating job code, using fallback:', err);
      // Use fallback format with timestamp to ensure uniqueness
      const timestamp = Date.now();
      const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      job_code = `JOB-${datePart}-${timestamp.toString().slice(-6)}`;
    }

    const sanitizeStaffId = (value) => {
      if (value === null || value === undefined) return null;
      const parsed = Number(String(value).trim());
      return Number.isInteger(parsed) ? parsed : null;
    };

    // Ensure services is a proper array of UUID strings
    let servicesArray = services || [];

    if (Array.isArray(servicesArray)) {
      // Clean up any potential double-encoded strings
      servicesArray = servicesArray.map(id => {
        let cleanId = id;

        // If it's a string, check for double encoding
        if (typeof id === 'string') {
          cleanId = id.trim();

          // Remove extra quotes if they exist
          while (cleanId.startsWith('"') && cleanId.endsWith('"')) {
            cleanId = cleanId.slice(1, -1);
          }

          // Also handle case where it might be JSON stringified
          if (cleanId.startsWith('"')) {
            try {
              cleanId = JSON.parse(cleanId);
            } catch (e) {
              // If parsing fails, keep the cleaned version
            }
          }
        } else {
          cleanId = String(id);
        }

        return cleanId;
      });
    }

    // Parse assigned staff IDs and group IDs from stages and assigned_staff_ids
    const assignedGroupIds = [];
    let sanitizedAssignedStaffIds = Array.from(
      new Set(
        (assigned_staff_ids || [])
          .map(sanitizeStaffId)
          .filter((id) => id !== null)
      )
    );

    // Also extract group IDs from stages (they're prefixed with 'group_')
    if (Array.isArray(stages)) {
      stages.forEach((stage) => {
        if (stage && stage.staffId && typeof stage.staffId === 'string' && stage.staffId.startsWith('group_')) {
          const groupId = stage.staffId.substring(6); // Remove 'group_' prefix
          if (!assignedGroupIds.includes(groupId)) {
            assignedGroupIds.push(groupId);
          }
        }
      });
    }

    const sanitizedStages = Array.isArray(stages)
      ? stages.map((stage) => {
        if (stage && typeof stage === 'object') {
          // Keep staffId as-is (can be numeric staff ID or 'group_' prefixed group ID)
          // The backend will handle both types when processing
          return {
            ...stage,
            staffId: stage.staffId // Keep the original value (numeric or group_XXX string)
          };
        }
        return stage;
      })
      : [];

    try {
      await assertNoInactiveStaffInJobStages(req.user.company_id, sanitizedStages);
      sanitizedAssignedStaffIds = await filterActiveStaffIds(
        req.user.company_id,
        sanitizedAssignedStaffIds
      );
    } catch (validationErr) {
      if (validationErr.statusCode === 400) {
        return res.status(400).json({ error: validationErr.message });
      }
      throw validationErr;
    }

    const { ensureCreationTimeInDetails } = require('../utils/jobCreationTimer');
    const { canonicalizeCreateStatus } = require('../utils/jobStatusLifecycle');
    const jobCreationTime = new Date().toISOString();
    const detailsWithCreationTime = ensureCreationTimeInDetails(details, jobCreationTime);
    const resolvedStatus = canonicalizeCreateStatus(status);

    // Prepare job data
    const jobInsertData = {
      job_code,
      human_code: job_code,
      customer_id: customer_id || null,
      customer_name: customer_name.trim(),
      vehicle: vehicleString.trim(), // Use vehicleString (either from request or fetched from vehicle_id)
      bay: bay ? bay.trim() : null, // Keep for backward compatibility
      bay_id: bay_id || bay || null, // Use bay_id first, fall back to bay
      contact_id: contact_id || null,
      // Note: vehicle_id not stored in jobs table - only 'vehicle' string field
      // The booking_id link allows us to trace back to vehicle_id via bookings table if needed
      booking_id: booking_id || null, // Link to booking
      status: resolvedStatus,
      details: detailsWithCreationTime,
      pre_inspection: pre_inspection || null,
      services: servicesArray, // Use cleaned services array
      stages: sanitizedStages,
      delays: [],
      eta: eta || null,
      progress: 0,
      delayed: false,
      delay_time: 0,
      assigned_staff_ids: sanitizedAssignedStaffIds,
      company_id: req.user.company_id, // Add company_id from authenticated user
      location_id: finalLocationId, // Use determined location_id
      // Reimage fields
      is_reimage: is_reimage || false,
      parent_job_id: parent_job_id || null,
      reimage_description: reimage_description || null,
      priority: normalizedPriority,
      tint_percent: tintPercentTrim || null,
      quality_of_tint: qualityOfTintTrim || null,
      additional_notes: additionalNotesTrim || null,
      requested_delivery_at: requestedDeliveryAtIso,
      delivery_reminder_sent_slots: []
    };

    // For JSONB columns in Supabase, we need to pass plain JavaScript objects/arrays
    // The Supabase client will handle the JSON serialization
    // However, we need to make absolutely sure our data is clean

    // Double-check services array one more time
    const cleanServices = (jobInsertData.services || []).map(uuid => {
      let clean = String(uuid).trim();

      // Remove ALL quotes (single and double) from beginning and end
      clean = clean.replace(/^["']+/g, '').replace(/["']+$/g, '');

      // Also remove any internal escaped quotes
      clean = clean.replace(/\\"/g, '');

      return clean;
    });

    // SOLUTION: Use direct PostgreSQL query to avoid Supabase JS client's JSONB double-encoding bug
    // Build the SQL query with proper JSONB casting
    const insertQuery = `
      INSERT INTO jobs (
        job_code, human_code, customer_id, customer_name, vehicle, bay, bay_id, contact_id, booking_id,
        status, details, pre_inspection, services, stages, delays, eta, progress, delayed, delay_time,
        assigned_staff_ids, company_id, location_id, is_reimage, parent_job_id, reimage_description, priority,
        tint_percent, quality_of_tint, additional_notes, requested_delivery_at, delivery_reminder_sent_slots,
        created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14::jsonb, $15::jsonb, $16, $17, $18, $19, $20::jsonb, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31::jsonb, NOW(), NOW()
      ) RETURNING *;
    `;

    const values = [
      jobInsertData.job_code,          // $1
      jobInsertData.human_code,        // $2
      jobInsertData.customer_id,       // $3
      jobInsertData.customer_name,     // $4
      jobInsertData.vehicle,           // $5
      jobInsertData.bay,               // $6
      jobInsertData.bay_id,            // $7
      jobInsertData.contact_id,        // $8
      jobInsertData.booking_id,        // $9
      jobInsertData.status,            // $10
      jobInsertData.details,           // $11
      jobInsertData.pre_inspection,    // $12
      JSON.stringify(cleanServices),   // $13 - services as JSON string, will be cast to JSONB
      JSON.stringify(jobInsertData.stages),  // $14
      JSON.stringify(jobInsertData.delays),  // $15
      jobInsertData.eta,               // $16
      jobInsertData.progress,          // $17
      jobInsertData.delayed,           // $18
      jobInsertData.delay_time,        // $19
      JSON.stringify(jobInsertData.assigned_staff_ids),  // $20
      jobInsertData.company_id,        // $21
      jobInsertData.location_id,       // $22
      is_reimage || false,             // $23
      parent_job_id || null,           // $24
      reimage_description || null,     // $25
      normalizedPriority,              // $26
      jobInsertData.tint_percent,      // $27
      jobInsertData.quality_of_tint,   // $28
      jobInsertData.additional_notes,   // $29
      jobInsertData.requested_delivery_at, // $30
      JSON.stringify(jobInsertData.delivery_reminder_sent_slots || []) // $31
    ];

    let jobData;
    const MAX_RETRY_ATTEMPTS = 5; // Maximum retries for duplicate key errors

    // Retry logic for handling race conditions in job_code generation
    for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
      try {
        const result = await pool.query(insertQuery, values);
        jobData = result.rows[0];
        break;
      } catch (insertError) {
        const errorCode = insertError.code || '';
        const errorMessage = insertError.message || '';

        // Check if this is a duplicate key error (PostgreSQL error code 23505)
        const isDuplicateKeyError = errorCode === '23505' ||
          errorMessage.includes('duplicate key value violates unique constraint') ||
          errorMessage.includes('jobs_company_id_job_code_key');

        if (isDuplicateKeyError && attempt < MAX_RETRY_ATTEMPTS) {
          // Increment the sequence number and try again
          if (jobCodeInfo && jobCodeInfo.prefix) {
            const newSeqNum = jobCodeInfo.seqNum + attempt; // Add attempt number to create new sequence
            const newJobCode = `${jobCodeInfo.prefix}${newSeqNum.toString().padStart(3, "0")}`;

            // Update job_code in insert data and values array
            jobInsertData.job_code = newJobCode;
            jobInsertData.human_code = newJobCode;
            values[0] = newJobCode; // Update $1 - job_code
            values[1] = newJobCode; // Update $2 - human_code
            jobCodeInfo.seqNum = newSeqNum; // Update for next potential retry

            continue; // Retry with new job_code
          } else {
            // Fallback: Generate a unique job_code using timestamp
            const timestamp = Date.now();
            const uniqueJobCode = `JOB-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${timestamp.toString().slice(-8)}`;

            jobInsertData.job_code = uniqueJobCode;
            jobInsertData.human_code = uniqueJobCode;
            values[0] = uniqueJobCode;
            values[1] = uniqueJobCode;

            continue; // Retry with fallback job_code
          }
        } else {
          // Not a duplicate key error or max retries exceeded
          console.error(`Insert error (attempt ${attempt}):`, insertError);
          throw new Error(`Database error: ${errorMessage}`);
        }
      }
    }

    if (!jobData) {
      throw new Error('Failed to create job after maximum retry attempts');
    }

    // Create job_staff_assignments entries for each assigned staff
    if (sanitizedAssignedStaffIds.length > 0) {
      const staffAssignments = sanitizedAssignedStaffIds.map(staffId => ({
        company_id: req.user.company_id,
        location_id: finalLocationId,
        bay_id: bay_id || null,
        job_id: jobData.id,
        staff_id: staffId,
        role_on_job: 'assigned',
        status: 'active',
        assigned_at: new Date().toISOString(),
        assigned_by: req.user.id,
        can_update_status: true
      }));

      const { error: assignmentError } = await insertMany('job_staff_assignments', staffAssignments);

      if (assignmentError) {
        console.error('Error creating job_staff_assignments:', assignmentError);
        // Don't fail the job creation, just log the error
      }
    }

    // Create job_step_assignments from stages in background so create responds quickly
    if (sanitizedStages.length > 0 && cleanServices.length > 0) {
      syncJobStepAssignmentsFromStages({
        companyId: req.user.company_id,
        locationId: finalLocationId,
        jobId: jobData.id,
        stages: sanitizedStages,
        services: cleanServices,
        assignedByUserId: req.user.id || null,
      }).catch((stepSyncErr) => {
        console.error('createJob - syncJobStepAssignmentsFromStages:', stepSyncErr);
      });
    }

    // If this job is from a booking, update booking status
    if (booking_id) {
      const { data: updateData, error: bookingUpdateError } = await update(
        'bookings',
        { status: 'confirmed', updated_at: new Date().toISOString() },
        'id = $1',
        [booking_id],
        '*'
      );

      if (bookingUpdateError) {
        console.error('Error updating booking status:', bookingUpdateError);
        // Don't fail the job creation, just log the error
      } else if (!updateData || updateData.length === 0) {
        console.warn('No booking found with ID:', booking_id, '- status not updated');
      }
    }

    // ============================================
    // SEND NOTIFICATIONS TO ASSIGNED STAFF
    // ============================================
    // Run notifications in background (don't block response) or parallelize
    (async () => {
      try {
        const notificationHelper = require('../utils/notificationHelper');
        const notificationPromises = [];

        const servicesLabel = Array.isArray(cleanServices) && cleanServices.length
          ? `${cleanServices.length} service(s)`
          : 'services';
        notificationPromises.push(
          notificationHelper.notifyJobCreated(
            req.user.company_id,
            finalLocationId,
            jobData.job_code,
            customer_name.trim(),
            servicesLabel,
            jobData.id,
            vehicleString
          )
        );

        // 1. Notify ALL assigned staff about general job assignment
        if (sanitizedAssignedStaffIds.length > 0) {
          // Fetch all staff users in one query instead of in loop
          const staffPh = sanitizedAssignedStaffIds.map((_, i) => `$${i + 1}`).join(", ");
          const { data: staffUsers } = await query(
            `SELECT id, user_id FROM staff WHERE id IN (${staffPh})`,
            sanitizedAssignedStaffIds
          );

          if (staffUsers && staffUsers.length > 0) {
            staffUsers.forEach(staff => {
              if (staff.user_id && staff.user_id !== req.user.id) {
                notificationPromises.push(
                  notificationHelper.notifyJobAssigned(
                    req.user.company_id,
                    finalLocationId,
                    staff.user_id,
                    jobData.job_code,
                    vehicleString,
                    jobData.id
                  )
                );
              }
            });
          }
        }

        // 2. Identify and notify the FIRST person/group in the workflow
        if (sanitizedStages && sanitizedStages.length > 0) {
          const firstStage = sanitizedStages.find(s => s.staffId);
          if (firstStage) {
            const stageName = firstStage.name || 'Start';
            const isGroup = typeof firstStage.staffId === 'string' && firstStage.staffId.startsWith('group_');

            if (isGroup) {
              const groupId = firstStage.staffId.replace('group_', '');
              const { data: groupData } = await queryOne(
                `SELECT id, group_name FROM staff_groups WHERE id = $1`,
                [groupId]
              );

              if (groupData) {
                notificationPromises.push(
                  notificationHelper.notifyGroupNextStepReady(
                    req.user.company_id,
                    finalLocationId,
                    groupData.id,
                    groupData.group_name,
                    jobData.job_code,
                    stageName,
                    'Start of Job',
                    'System',
                    jobData.id,
                    { isFirstWorkflowStep: true }
                  )
                );
              }
            } else {
              const staffId = sanitizeStaffId(firstStage.staffId);
              if (staffId) {
                const { data: staffData } = await queryOne(
                  `SELECT user_id FROM staff WHERE id = $1`,
                  [staffId]
                );
                if (staffData && staffData.user_id) {
                  notificationPromises.push(
                    notificationHelper.notifyNextStepReady(
                      req.user.company_id,
                      finalLocationId,
                      staffData.user_id,
                      jobData.job_code,
                      stageName,
                      'Start of Job',
                      'System',
                      jobData.id,
                      { isFirstWorkflowStep: true }
                    )
                  );
                }
              }
            }
          }

          // 3. Notify specific assignments - DISABLED to prevent spamming notifications for future steps
          // Staff should only be notified when it's their turn (via endStepTimer -> notifyNextStepReady)
          // The general "Job Assigned" notification above is sufficient for initial awareness,
          // and the "First Person" notification handles the start of the workflow.
          /* 
          // Previous loop code (disabled):
          for (const stage of sanitizedStages) {
             // ...
          }
          */
        }

        // Execute all notifications in parallel (ignoring errors from them so they don't block)
        if (normalizedPriority === "high") {
          try {
            const priorityUserIds = await collectStaffUserIdsForJob({
              ...jobData,
              stages: sanitizedStages,
              assigned_staff_ids: sanitizedAssignedStaffIds,
            });
            if (priorityUserIds.length > 0) {
              notificationPromises.push(
                notificationHelper.notifyStaffJobMarkedPriority({
                  companyId: req.user.company_id,
                  locationId: finalLocationId,
                  jobCode: jobData.job_code,
                  jobId: jobData.id,
                  vehicleInfo: vehicleString,
                  editorUserId: req.user.id,
                  targetUserIds: priorityUserIds,
                })
              );
            }
          } catch (prioErr) {
            console.error("createJob - priority notifications:", prioErr);
          }
        }

        if (notificationPromises.length > 0) {
          // We intentionally do NOT await this Promise.all if we want to return fast
          // BUT in serverless/lambda this would kill the process.
          // In persistent Express (here), it's safe to let it run, but catching errors is vital.
          Promise.allSettled(notificationPromises).then((results) => {
            // Optional: Log failures
            const rejected = results.filter(r => r.status === 'rejected');
            if (rejected.length > 0) console.error('Some notifications failed:', rejected.map(r => r.reason));
          });
        }

      } catch (notificationError) {
        console.error('Error initiating notifications:', notificationError);
      }
    })();

    // Format response
    const formattedJob = {
      id: jobData.id,
      job_id: jobData.job_code,
      customer_id: jobData.customer_id,
      customer_name: jobData.customer_name,
      vehicle: jobData.vehicle, // Contains formatted vehicle string
      bay: jobData.bay,
      booking_id: jobData.booking_id, // Can trace back to vehicle_id via bookings if needed
      status: jobData.status,
      details: jobData.details,
      pre_inspection: jobData.pre_inspection,
      services: jobData.services || [],
      stages: jobData.stages || [],
      delays: jobData.delays || [],
      eta: jobData.eta,
      progress: jobData.progress || 0,
      delayed: jobData.delayed || false,
      delay_time: jobData.delay_time,
      assigned_staff_ids: jobData.assigned_staff_ids || [],
      priority: jobData.priority || "normal",
      tint_percent: jobData.tint_percent || null,
      quality_of_tint: jobData.quality_of_tint || null,
      additional_notes: jobData.additional_notes || null,
      requested_delivery_at: jobData.requested_delivery_at || null,
      created_at: jobData.created_at,
      updated_at: jobData.updated_at
    };

    res.status(201).json({
      message: "Job created successfully",
      job: formattedJob
    });
  } catch (err) {
    console.error("SUPABASE ERROR in createJob:", err);
    res.status(500).json({ error: err.message });
  }
};

// 📌 Update job
exports.updateJob = async (req, res) => {
  try {
    const { id } = req.params;
    const updateFields = { ...req.body };

    if (![1, 2, 3, 11].includes(Number(req.user.tierLevel))) {
      delete updateFields.quality_of_tint;
    }
    if (updateFields.tint_percent !== undefined) {
      const t = updateFields.tint_percent == null ? "" : String(updateFields.tint_percent).trim().slice(0, 32);
      updateFields.tint_percent = t || null;
    }
    if (updateFields.quality_of_tint !== undefined) {
      const q = updateFields.quality_of_tint == null ? "" : String(updateFields.quality_of_tint).trim().slice(0, 120);
      updateFields.quality_of_tint = q || null;
    }
    if (updateFields.additional_notes !== undefined) {
      const n = updateFields.additional_notes == null ? "" : String(updateFields.additional_notes).trim().slice(0, 2000);
      updateFields.additional_notes = n || null;
    }
    if (updateFields.customer_signature !== undefined) {
      const sig =
        updateFields.customer_signature == null
          ? null
          : String(updateFields.customer_signature).trim();
      if (sig && (!sig.startsWith("data:image/") || sig.length > 2_000_000)) {
        return res.status(400).json({ error: "Invalid customer signature" });
      }
      updateFields.customer_signature = sig || null;
    }
    if (updateFields.requested_delivery_at !== undefined) {
      if (updateFields.requested_delivery_at == null || String(updateFields.requested_delivery_at).trim() === "") {
        updateFields.requested_delivery_at = null;
      } else {
        const d = new Date(updateFields.requested_delivery_at);
        updateFields.requested_delivery_at = Number.isNaN(d.getTime()) ? null : d.toISOString();
      }
    }

    // Check status transitions
    const {
      normalizeJobStatus,
      deriveOperationalJobStatus,
      hasJobStartTime,
      stagesShowJobStarted,
      earliestStageStartIso,
    } = require('../utils/jobStatusLifecycle');
    if (updateFields.status != null) {
      const incomingNorm = normalizeJobStatus(updateFields.status);
      // Map legacy "Waiting" for never-started jobs to not_started when client still sends Waiting
      if (incomingNorm === 'waiting' || incomingNorm === 'pending' || incomingNorm === 'not_started') {
        // Will refine after we know current job / stages; placeholder normalize casing
        updateFields.status = incomingNorm === 'waiting' ? 'waiting' : 'not_started';
      } else if (incomingNorm === 'in_progress') {
        updateFields.status = 'in_progress';
      }
    }

    const newStatus = normalizeJobStatus(updateFields.status || '');
    const isCompletingJob = newStatus === 'completed';
    const isStartingJob = newStatus === 'in_progress';

    // Fetch current job data for status transitions
    let currentJob = null;
    let jobSql = `SELECT id, status, created_at, updated_at, stages, details, services, location_id,
      job_code, human_code, priority, assigned_staff_ids, vehicle, requested_delivery_at
      FROM jobs WHERE id = $1`;
    const jobParams = [id];
    let jobIdx = 2;

    if (req.user.tierLevel > 0 && req.user.company_id) {
      jobSql += ` AND company_id = $${jobIdx++}`;
      jobParams.push(req.user.company_id);
    }

    const jobScope = [];
    appendSqlLocationScope(jobScope, jobParams, req.user, "location_id");
    if (jobScope.length) jobSql += ` AND ${jobScope.join(" AND ")}`;

    const { data: fetchedJob, error: jobFetchError } = await queryOne(jobSql, jobParams);
    if (!jobFetchError && fetchedJob) {
      currentJob = fetchedJob;
    }

    // Variables for job timing
    let jobStartTime = null;
    let totalDurationMinutes = null;
    let bufferMinutesForDetails = null;
    let shouldStoreStartTime = false;

    // If status is changing to in_progress, we need to store job_start_time
    if (isStartingJob && currentJob) {
      const currentStatus = normalizeJobStatus(currentJob.status);
      // Only store start time if transitioning from not-started states to in_progress
      if (currentStatus !== 'in_progress') {
        shouldStoreStartTime = true;
        jobStartTime = new Date();
      }
    }

    // If completing job, use stored job_start_time from details
    if (isCompletingJob && currentJob) {
      // Try to get stored job_start_time from details
      if (currentJob.details) {
        try {
          const details = typeof currentJob.details === 'string' 
            ? JSON.parse(currentJob.details) 
            : currentJob.details;
          if (details.job_start_time) {
            jobStartTime = new Date(details.job_start_time);
          }
        } catch (e) {
          // Details parsing failed
        }
      }

      // Fallback: if no stored job_start_time, use updated_at or created_at
      if (!jobStartTime) {
        if (currentJob.updated_at) {
          jobStartTime = new Date(currentJob.updated_at);
        } else if (currentJob.created_at) {
          jobStartTime = new Date(currentJob.created_at);
        } else {
          jobStartTime = new Date();
        }
      }

      // Calculate wall + net duration (inter-service idle = buffer, excluded from net)
      const completionTime = new Date();
      const wallMinutes = Math.max(0, Math.round((completionTime - jobStartTime) / 60000));
      let bufferMinutes = 0;
      try {
        const { computeJobServiceStepBuffer } = require('../utils/jobInterStepBuffer');
        const buf = await computeJobServiceStepBuffer(null, id, currentJob.services || [], {
          now: completionTime,
        });
        bufferMinutes = buf.bufferMinutesTotal || 0;
      } catch (bufErr) {
        console.error('updateJob completion buffer calc:', bufErr);
      }
      totalDurationMinutes = Math.max(0, wallMinutes - bufferMinutes);
      bufferMinutesForDetails = bufferMinutes;
    }

    // Sanitize and clean stages if provided
    let sanitizedStages = updateFields.stages;
    if (Array.isArray(sanitizedStages)) {
      sanitizedStages = sanitizeStagesForStorage(sanitizedStages);
    }

    // Clean services if provided
    let cleanedServices = updateFields.services;
    if (Array.isArray(cleanedServices)) {
      cleanedServices = cleanedServices.map(uuid => {
        let clean = String(uuid).trim();
        clean = clean.replace(/^["']+/g, '').replace(/["']+$/g, '');
        clean = clean.replace(/\\"/g, '');
        return clean;
      });
    }

    // Sanitize assigned_staff_ids if provided
    let sanitizedAssignedStaffIds = updateFields.assigned_staff_ids;
    if (Array.isArray(sanitizedAssignedStaffIds)) {
      sanitizedAssignedStaffIds = sanitizedAssignedStaffIds
        .map(id => {
          if (id === null || id === undefined) return null;
          const parsed = Number(String(id).trim());
          return Number.isInteger(parsed) ? parsed : null;
        })
        .filter(id => id !== null);
    }

    if (Array.isArray(sanitizedStages) || Array.isArray(sanitizedAssignedStaffIds)) {
      try {
        if (Array.isArray(sanitizedStages)) {
          await assertNoInactiveStaffInJobStages(req.user.company_id, sanitizedStages);
        }
        if (Array.isArray(sanitizedAssignedStaffIds)) {
          sanitizedAssignedStaffIds = await filterActiveStaffIds(
            req.user.company_id,
            sanitizedAssignedStaffIds
          );
        }
      } catch (validationErr) {
        if (validationErr.statusCode === 400) {
          return res.status(400).json({ error: validationErr.message });
        }
        throw validationErr;
      }
    }

    // Calculate progress from stages if stages are being updated (exclude optional driver relocation)
    let calculatedProgress = updateFields.progress;
    if (Array.isArray(sanitizedStages) && sanitizedStages.length > 0) {
      const { isDriverStepName } = require('../utils/driverJobSteps');
      const progressStages = sanitizedStages.filter((s) => s && !isDriverStepName(s.name));
      const totalStages = progressStages.length;
      const completedStages = progressStages.filter(s =>
        s && (s.status === 'Completed' || s.status === 'Done')
      ).length;
      calculatedProgress = totalStages > 0 ? Math.round((completedStages / totalStages) * 100) : 0;
    }

    const updateData = {
      updated_at: new Date().toISOString(),
      ...updateFields,
      ...(sanitizedStages && { stages: sanitizedStages }),
      ...(cleanedServices && { services: cleanedServices }),
      ...(sanitizedAssignedStaffIds && { assigned_staff_ids: sanitizedAssignedStaffIds }),
      ...(calculatedProgress !== undefined && { progress: calculatedProgress })
    };

    if (updateFields.requested_delivery_at !== undefined && currentJob) {
      const prev = currentJob.requested_delivery_at
        ? new Date(currentJob.requested_delivery_at).toISOString()
        : null;
      const next = updateFields.requested_delivery_at;
      if (prev !== next) {
        updateData.delivery_reminder_sent_slots = [];
      }
    }

    // If starting job, store job_start_time and creation→start wait in details
    if (shouldStoreStartTime && jobStartTime) {
      const { applyStartTimeToDetails } = require('../utils/jobCreationTimer');
      updateData.details = applyStartTimeToDetails(
        currentJob?.details,
        jobStartTime.toISOString(),
        currentJob
      );
    }

    // Keep job status aligned with step activity when stages/status are edited from upper tiers
    if (currentJob && (Array.isArray(sanitizedStages) || updateFields.status != null)) {
      const stagesForDerive = Array.isArray(sanitizedStages) ? sanitizedStages : currentJob.stages;
      const jobForDerive = {
        ...currentJob,
        status: updateData.status != null ? updateData.status : currentJob.status,
        details: updateData.details != null ? updateData.details : currentJob.details,
        stages: stagesForDerive,
      };
      // If client sent Waiting but job never started (no start time AND no stage activity) → not_started
      if (
        normalizeJobStatus(jobForDerive.status) === 'waiting' &&
        !hasJobStartTime(jobForDerive) &&
        !stagesShowJobStarted(stagesForDerive)
      ) {
        updateData.status = 'not_started';
        jobForDerive.status = 'not_started';
      }
      // Tier 1 may complete pre-job stages without flipping status to in_progress — backfill start time
      if (!hasJobStartTime(jobForDerive) && stagesShowJobStarted(stagesForDerive)) {
        const { applyStartTimeToDetails } = require('../utils/jobCreationTimer');
        const startIso = earliestStageStartIso(stagesForDerive) || new Date().toISOString();
        updateData.details = applyStartTimeToDetails(
          updateData.details != null ? updateData.details : currentJob.details,
          startIso,
          currentJob
        );
        jobForDerive.details = updateData.details;
      }
      const derived = deriveOperationalJobStatus(jobForDerive, { stages: stagesForDerive });
      // Only auto-sync among operational statuses; respect explicit Ready/Completed/etc.
      const requestedNorm = normalizeJobStatus(updateFields.status);
      const derivedIsOperational = ['not_started', 'waiting', 'in_progress'].includes(derived);
      const requestedIsManual =
        requestedNorm &&
        !['not_started', 'waiting', 'in_progress', 'pending', ''].includes(requestedNorm);
      if (derivedIsOperational && !requestedIsManual) {
        updateData.status = derived;
      }
    }

    // If completing job, update details with total duration
    if (isCompletingJob && totalDurationMinutes !== null && jobStartTime) {
      // Use currentJob.details which we already fetched
      if (currentJob && currentJob.details) {
        try {
          const details = typeof currentJob.details === 'string' 
            ? JSON.parse(currentJob.details) 
            : currentJob.details;
          details.total_duration_minutes = totalDurationMinutes;
          if (bufferMinutesForDetails != null) {
            details.buffer_time_minutes = bufferMinutesForDetails;
          }
          details.completed_at = new Date().toISOString();
          // Preserve existing job_start_time or use calculated one
          if (!details.job_start_time) {
            details.job_start_time = jobStartTime.toISOString();
          }
          updateData.details = details;
        } catch (e) {
          console.log('Could not update details with duration:', e);
          // Create new details object if parsing fails
          updateData.details = {
            total_duration_minutes: totalDurationMinutes,
            ...(bufferMinutesForDetails != null ? { buffer_time_minutes: bufferMinutesForDetails } : {}),
            completed_at: new Date().toISOString(),
            job_start_time: jobStartTime.toISOString()
          };
        }
      } else {
        // Create new details object
        updateData.details = {
          total_duration_minutes: totalDurationMinutes,
          ...(bufferMinutesForDetails != null ? { buffer_time_minutes: bufferMinutesForDetails } : {}),
          completed_at: new Date().toISOString(),
          job_start_time: jobStartTime.toISOString()
        };
      }
    }

    let updateSql = `UPDATE jobs SET `;
    // jsonb columns (stages, assigned_staff_ids, services, delays, ...) must be JSON
    // strings, not raw JS arrays, or Postgres rejects them with 22P02.
    const serializedUpdateData = await serializeJsonbRow('jobs', updateData);
    const updateKeys = Object.keys(serializedUpdateData);
    const updateValues = Object.values(serializedUpdateData);
    const setClause = updateKeys.map((k, i) => `${k} = $${i + 1}`).join(", ");
    let whereIdx = updateKeys.length + 1;
    let updateWhere = `id = $${whereIdx++}`;
    const updateParams = [...updateValues, id];

    if (req.user.tierLevel > 0 && req.user.company_id) {
      updateWhere += ` AND company_id = $${whereIdx++}`;
      updateParams.push(req.user.company_id);
    }

    const { data: updateRows, error } = await query(
      `${updateSql}${setClause} WHERE ${updateWhere} RETURNING *`,
      updateParams
    );
    const data = updateRows?.[0];

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ error: "Job not found" });
    }

    // Deduct stock for absolute-consumption SKU items when job is marked completed (first time only)
    const wasAlreadyCompleted = currentJob && (currentJob.status || '').toLowerCase() === 'completed';
    if (isCompletingJob && !wasAlreadyCompleted && req.user.company_id) {
      try {
        const { deductStockOnJobCompletion } = require('../utils/stockDeductionHelper');
        await deductStockOnJobCompletion(req.user.company_id, parseInt(id, 10));
      } catch (deductErr) {
        console.error('Error deducting stock on job completion:', deductErr);
      }
    }

    // Update job_staff_assignments if assigned_staff_ids were updated
    if (sanitizedAssignedStaffIds && sanitizedAssignedStaffIds.length > 0) {
      try {
        // First, get existing assignments
        const { data: existingAssignments } = await query(
          `SELECT staff_id FROM job_staff_assignments WHERE job_id = $1`,
          [id]
        );

        const existingStaffIds = (existingAssignments || []).map(a => a.staff_id);

        // Find new staff IDs that need assignments
        const newStaffIds = sanitizedAssignedStaffIds.filter(
          staffId => !existingStaffIds.includes(staffId)
        );

        // Create new assignments
        if (newStaffIds.length > 0) {
          const newAssignments = newStaffIds.map(staffId => ({
            company_id: req.user.company_id,
            location_id: data.location_id,
            bay_id: data.bay_id || null,
            job_id: id,
            staff_id: staffId,
            role_on_job: 'assigned',
            status: 'active',
            assigned_at: new Date().toISOString(),
            assigned_by: req.user.id,
            can_update_status: true
          }));

          await insertMany('job_staff_assignments', newAssignments);
        }

        // Remove assignments for staff no longer assigned
        const removedStaffIds = existingStaffIds.filter(
          staffId => !sanitizedAssignedStaffIds.includes(staffId)
        );

        if (removedStaffIds.length > 0) {
          const rmPh = removedStaffIds.map((_, i) => `$${i + 2}`).join(", ");
          await remove(
            'job_staff_assignments',
            `job_id = $1 AND staff_id IN (${rmPh})`,
            [id, ...removedStaffIds]
          );
        }
      } catch (assignmentError) {
        console.error('Error updating job_staff_assignments:', assignmentError);
        // Don't fail the update, just log the error
      }
    }

    if (Array.isArray(sanitizedStages) && data?.location_id && req.user.company_id) {
      try {
        await syncJobStepAssignmentsFromStages({
          companyId: req.user.company_id,
          locationId: data.location_id,
          jobId: parseInt(id, 10),
          stages: sanitizedStages,
          services: data.services || cleanedServices || [],
          assignedByUserId: req.user.id || null,
        });
      } catch (stepSyncErr) {
        console.error('updateJob - syncJobStepAssignmentsFromStages:', stepSyncErr);
      }

      const { notifyIfStagesStaffChanged } = require('../utils/jobEditStepAssignmentNotifications');
      const jobCodeDisplay = data.job_code || data.human_code || `JOB-${data.id}`;
      notifyIfStagesStaffChanged({
        companyId: req.user.company_id,
        locationId: data.location_id,
        jobId: parseInt(id, 10),
        jobCode: jobCodeDisplay,
        oldStages: currentJob?.stages,
        newStages: sanitizedStages,
        editorTierLevel: req.user.tierLevel,
        changedByUserId: req.user.id,
        changedByName: req.user.name || req.user.email || null,
      }).catch((e) => console.error('notifyIfStagesStaffChanged:', e));
    }

    const oldPriorityNorm = (currentJob?.priority || "normal").toString().toLowerCase();
    const newPriorityNorm = (data.priority || "normal").toString().toLowerCase();
    if (newPriorityNorm === "high" && oldPriorityNorm !== "high" && req.user.company_id && data) {
      (async () => {
        try {
          const notificationHelper = require("../utils/notificationHelper");
          const targetUserIds = await collectStaffUserIdsForJob(data);
          await notificationHelper.notifyStaffJobMarkedPriority({
            companyId: req.user.company_id,
            locationId: data.location_id,
            jobCode: data.job_code || data.human_code || `JOB-${data.id}`,
            jobId: data.id,
            vehicleInfo: data.vehicle,
            editorUserId: req.user.id,
            targetUserIds,
          });
        } catch (prioErr) {
          console.error("updateJob - priority notifications:", prioErr);
        }
      })();
    }

    const formattedJob = {
      id: data.id,
      job_id: data.job_code || data.human_code || `JOB-${data.id}`,
      customer_id: data.customer_id,
      customer_name: data.customer_name,
      vehicle: data.vehicle,
      bay: data.bay,
      booking_id: data.booking_id,
      status: data.status,
      details: data.details,
      pre_inspection: data.pre_inspection,
      services: data.services || [],
      stages: data.stages || [],
      delays: data.delays || [],
      eta: data.eta,
      progress: data.progress || 0,
      delayed: data.delayed || false,
      delay_time: data.delay_time,
      assigned_staff_ids: data.assigned_staff_ids || [],
      priority: data.priority || "normal",
      tint_percent: data.tint_percent || null,
      quality_of_tint: data.quality_of_tint || null,
      additional_notes: data.additional_notes || null,
      requested_delivery_at: data.requested_delivery_at || null,
      created_at: data.created_at,
      updated_at: data.updated_at
    };

    res.json({ message: "Job updated successfully", job: formattedJob });
  } catch (err) {
    console.error("SUPABASE ERROR in updateJob:", err);
    res.status(500).json({ error: err.message });
  }
};

/** Tier 1–3 / 1A: list delay reports awaiting approval (Tier 4/5 step delays). */
exports.getPendingDelayApprovals = async (req, res) => {
  try {
    if (![1, 2, 3, 11].includes(req.user.tierLevel)) {
      return res.status(403).json({ error: "Only tier 1–3 users can view delay approvals" });
    }
    const companyId = req.user.company_id;
    if (!companyId) {
      return res.status(400).json({ error: "Missing company" });
    }

    let { data, error } = await query(
      `SELECT jd.id, jd.job_id, jd.minutes, jd.reason, jd.reported_at, jd.reported_by, jd.stage_index,
              jd.step_name, jd.source, jd.approval_status,
              json_build_object(
                'id', j.id, 'location_id', j.location_id, 'job_code', j.job_code,
                'human_code', j.human_code, 'vehicle', j.vehicle, 'customer_name', j.customer_name,
                'company_id', j.company_id
              ) AS jobs
       FROM job_delays jd
       INNER JOIN jobs j ON j.id = jd.job_id
       WHERE jd.company_id = $1 AND jd.approval_status = $2
       ORDER BY jd.reported_at DESC`,
      [companyId, "pending"]
    );

    if (error) {
      console.warn("getPendingDelayApprovals embed query failed, using fallback:", error.message);
      const { data: plainDelays, error: plainErr } = await query(
        `SELECT id, job_id, minutes, reason, reported_at, reported_by, stage_index, step_name, source, approval_status
         FROM job_delays WHERE company_id = $1 AND approval_status = $2
         ORDER BY reported_at DESC`,
        [companyId, "pending"]
      );
      if (plainErr) throw plainErr;
      const jobIds = [...new Set((plainDelays || []).map((r) => r.job_id).filter(Boolean))];
      let jobMap = new Map();
      if (jobIds.length > 0) {
        const jobPh = jobIds.map((_, i) => `$${i + 2}`).join(", ");
        const { data: jobRows, error: jobErr } = await query(
          `SELECT id, location_id, job_code, human_code, vehicle, customer_name, company_id
           FROM jobs WHERE company_id = $1 AND id IN (${jobPh})`,
          [companyId, ...jobIds]
        );
        if (jobErr) throw jobErr;
        for (const j of jobRows || []) jobMap.set(j.id, j);
      }
      data = (plainDelays || [])
        .map((r) => ({ ...r, jobs: jobMap.get(r.job_id) }))
        .filter((r) => r.jobs);
      error = null;
    }

    let rows = data || [];
    if (req.user.isScopedToLocation && req.user.locationId) {
      const loc = String(req.user.locationId);
      rows = rows.filter((r) => r.jobs && String(r.jobs.location_id) === loc);
    }

    const reporterIds = [...new Set(rows.map((r) => r.reported_by).filter(Boolean))];
    const reporterMap = new Map();
    if (reporterIds.length > 0) {
      const userPh = reporterIds.map((_, i) => `$${i + 1}`).join(", ");
      const { data: users } = await query(
        `SELECT id, email, name FROM users WHERE id IN (${userPh})`,
        reporterIds
      );
      for (const u of users || []) {
        const nm = (u.name && String(u.name).trim()) || "";
        reporterMap.set(u.id, nm || u.email || `User #${u.id}`);
      }
    }

    const delay_requests = rows.map((r) => ({
      id: r.id,
      job_id: r.job_id,
      minutes: r.minutes,
      reason: r.reason,
      reported_at: r.reported_at,
      reported_by: r.reported_by,
      reporter_name: reporterMap.get(r.reported_by) || null,
      stage_index: r.stage_index,
      step_name: r.step_name,
      source: r.source,
      job_code: r.jobs?.job_code || r.jobs?.human_code,
      vehicle: r.jobs?.vehicle,
      customer_name: r.jobs?.customer_name,
      location_id: r.jobs?.location_id,
    }));

    res.json({ delay_requests });
  } catch (err) {
    console.error("getPendingDelayApprovals:", err);
    res.status(500).json({ error: err.message });
  }
};

/** Tier 1–3 / 1A: approve or deny a pending delay request; writes audit trail. */
exports.reviewJobDelayRequest = async (req, res) => {
  try {
    if (![1, 2, 3, 11].includes(req.user.tierLevel)) {
      return res.status(403).json({ error: "Only tier 1–3 users can review delay requests" });
    }
    const companyId = req.user.company_id;
    if (!companyId) {
      return res.status(400).json({ error: "Missing company" });
    }

    const { delayId } = req.params;
    const decision = String(req.body?.decision || "").toLowerCase();
    const noteRaw = req.body?.note != null ? String(req.body.note).trim() : "";
    const note = noteRaw || null;

    if (!["approved", "denied"].includes(decision)) {
      return res.status(400).json({ error: "decision must be approved or denied" });
    }

    const { data: row, error: fetchErr } = await queryOne(
      `SELECT * FROM job_delays WHERE id = $1 AND company_id = $2`,
      [delayId, companyId]
    );

    if (fetchErr || !row) {
      return res.status(404).json({ error: "Delay request not found" });
    }

    if (req.user.isScopedToLocation && req.user.locationId) {
      const { data: jobRow } = await queryMaybeOne(
        `SELECT location_id FROM jobs WHERE id = $1 AND company_id = $2`,
        [row.job_id, companyId]
      );
      if (!jobRow || String(jobRow.location_id) !== String(req.user.locationId)) {
        return res.status(403).json({ error: "Not allowed for this location" });
      }
    }

    if (row.approval_status !== "pending") {
      return res.status(400).json({ error: "This delay request is no longer pending" });
    }

    const actorId = req.user.id;
    const nowIso = new Date().toISOString();
    const prevAudit = Array.isArray(row.approval_audit) ? row.approval_audit : [];
    const approval_audit = [
      ...prevAudit,
      { at: nowIso, user_id: actorId, action: decision, note: note || "" },
    ];

    const { error: upErr } = await update(
      "job_delays",
      {
        approval_status: decision,
        reviewed_by: actorId,
        reviewed_at: nowIso,
        review_note: note,
        approval_audit,
      },
      "id = $1 AND company_id = $2",
      [delayId, companyId]
    );

    if (upErr) throw upErr;

    try {
      await insert("job_delay_approval_events", {
        company_id: companyId,
        job_delay_id: delayId,
        actor_user_id: actorId,
        action: decision,
        note,
      });
    } catch (evErr) {
      console.error("reviewJobDelayRequest event log:", evErr);
    }

    res.json({
      success: true,
      delay_request: {
        id: delayId,
        approval_status: decision,
        reviewed_by: actorId,
        reviewed_at: nowIso,
        review_note: note,
        approval_audit,
      },
    });
  } catch (err) {
    console.error("reviewJobDelayRequest:", err);
    res.status(500).json({ error: err.message });
  }
};

/**
 * Email Service Job Card PDF to the customer (PDF built client-side, same MAIL_SCRIPT as invoice).
 * Body: { pdfBase64, fileName?, customEmail? }
 */
exports.sendJobCardEmail = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;
    const { pdfBase64, fileName, customEmail } = req.body || {};

    if (!process.env.MAIL_SCRIPT) {
      return res.status(500).json({
        success: false,
        message: "Email service not configured. Please set MAIL_SCRIPT environment variable.",
      });
    }

    const rawPdf = typeof pdfBase64 === "string" ? pdfBase64.trim() : "";
    const contentBase64 = rawPdf.includes(",") ? rawPdf.split(",").pop() : rawPdf;
    if (!contentBase64 || contentBase64.length < 32) {
      return res.status(400).json({
        success: false,
        message: "Job card PDF is required",
      });
    }
    if (contentBase64.length > 8_000_000) {
      return res.status(400).json({
        success: false,
        message: "Job card PDF is too large",
      });
    }

    let jobSql = `SELECT id, job_code, human_code, customer_name, customer_id, location_id
      FROM jobs WHERE id = $1`;
    const jobParams = [id];
    let jobIdx = 2;
    if (req.user.tierLevel > 0 && companyId) {
      jobSql += ` AND company_id = $${jobIdx++}`;
      jobParams.push(companyId);
    }
    const jobScope = [];
    appendSqlLocationScope(jobScope, jobParams, req.user, "location_id");
    if (jobScope.length) jobSql += ` AND ${jobScope.join(" AND ")}`;

    const { data: job, error: jobError } = await queryMaybeOne(jobSql, jobParams);
    if (jobError || !job) {
      return res.status(404).json({ success: false, message: "Job not found" });
    }

    let recipientEmail = customEmail || null;
    if (!recipientEmail && job.customer_id) {
      const { data: cust } = await queryMaybeOne(
        `SELECT email FROM customers WHERE id = $1`,
        [job.customer_id]
      );
      recipientEmail = cust?.email || null;
    }
    if (!recipientEmail) {
      return res.status(400).json({
        success: false,
        message: "No email address found for this customer",
      });
    }

    const { data: company } = await queryMaybeOne(
      `SELECT id, name FROM companies WHERE id = $1`,
      [companyId]
    );
    const { getInvoiceStyleCompanyDisplayName } = require("../utils/companyBrandingForPdf");
    const { buildJobCardEmailHtml } = require("../utils/invoicePdfEmailTemplates");
    const { sendEmailViaGoogleScript } = require("../utils/sendMailGoogleScript");

    const companyName = getInvoiceStyleCompanyDisplayName(company);
    const jobCode = job.job_code || job.human_code || `JOB-${job.id}`;
    const emailSubject = `Service Job Card - ${jobCode}`;
    const htmlBody = buildJobCardEmailHtml({
      companyName,
      customerName: job.customer_name,
      jobCode,
      jobCardLabel: jobCode,
    });

    const safeFilename = String(fileName || `JobCard_${jobCode}`)
      .replace(/[^\w.-]+/g, "_")
      .replace(/\.pdf$/i, "");

    await sendEmailViaGoogleScript(recipientEmail, emailSubject, htmlBody, [
      {
        fileName: `${safeFilename}.pdf`,
        contentType: "application/pdf",
        contentBase64,
      },
    ]);

    try {
      await insert("email_logs", {
        company_id: companyId,
        location_id: job.location_id,
        job_id: job.id,
        customer_id: job.customer_id,
        recipient_email: recipientEmail,
        email_type: "job_card_pdf",
        subject: emailSubject,
        sent_at: new Date().toISOString(),
        sent_by: req.user.id,
      });
    } catch (logError) {
      console.log("Could not log job card email (table may not exist):", logError.message);
    }

    res.json({
      success: true,
      message: "Job card emailed successfully",
      to: recipientEmail,
    });
  } catch (err) {
    console.error("Error sending job card email:", err);
    const status = err.statusCode || 500;
    res.status(status).json({
      success: false,
      message: err.message || "Failed to send job card email",
    });
  }
};

// 📌 Delete job
exports.deleteJob = async (req, res) => {
  try {
    const { id } = req.params;

    let deleteWhere = `id = $1`;
    const deleteParams = [id];
    let delIdx = 2;

    if (req.user.tierLevel > 0 && req.user.company_id) {
      deleteWhere += ` AND company_id = $${delIdx++}`;
      deleteParams.push(req.user.company_id);
    }

    const delScope = [];
    appendSqlLocationScope(delScope, deleteParams, req.user, "location_id");
    if (delScope.length) deleteWhere += ` AND ${delScope.join(" AND ")}`;

    const { data: deletedRows, error } = await remove("jobs", deleteWhere, deleteParams, "*");
    const data = deletedRows?.[0];

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ error: "Job not found" });
    }

    res.json({ message: "Job deleted successfully" });
  } catch (err) {
    console.error("SUPABASE ERROR in deleteJob:", err);
    res.status(500).json({ error: err.message });
  }
};