const { query, queryOne, queryMaybeOne, insert, updateOne } = require("../../utils/pg");
const { notifyStaffScheduleChange } = require("../../utils/notificationHelper");
const { emailSchedulesForDate, carryForwardSchedulesForDate } = require("../../utils/scheduleEmail");

function nextDayYmd() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const STAFF_SCHEDULE_FROM = `
  FROM staff_schedules ss
  LEFT JOIN staff s ON s.id = ss.staff_id
  LEFT JOIN locations l ON l.id = ss.location_id`;

function staffScheduleSelect(withUserId = false) {
  const staffJson = withUserId
    ? `json_build_object('id', s.id, 'first_name', s.first_name, 'last_name', s.last_name, 'role', s.role, 'tier_level', s.tier_level, 'user_id', s.user_id)`
    : `json_build_object('id', s.id, 'first_name', s.first_name, 'last_name', s.last_name, 'role', s.role, 'tier_level', s.tier_level)`;
  return `ss.*, ${staffJson} AS staff, json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations`;
}

const BOOKING_EMBED_SQL = `
  b.*,
  json_build_object('id', c.id, 'name', c.name, 'email', c.email, 'phone', c.phone) AS customers,
  json_build_object('id', v.id, 'plate', v.plate, 'model', v.model, 'year', v.year, 'color', v.color) AS vehicles,
  json_build_object('id', loc.id, 'name', loc.name) AS locations`;

const BOOKING_FROM = `
  FROM bookings b
  LEFT JOIN customers c ON c.id = b.contact_id
  LEFT JOIN vehicles v ON v.id = b.vehicle_id
  LEFT JOIN locations loc ON loc.id = b.location_id`;

async function fetchScheduleWithEmbeds(id, companyId, withUserId = false) {
  return queryOne(
    `SELECT ${staffScheduleSelect(withUserId)} ${STAFF_SCHEDULE_FROM}
     WHERE ss.id = $1 AND ss.company_id = $2`,
    [id, companyId]
  );
}

async function enrichBookingWithServiceNames(booking, companyId) {
  let serviceNames = [];
  if (booking.services && booking.services.length > 0) {
    const { data: services, error: servicesError } = await query(
      `SELECT name FROM services WHERE id = ANY($1::uuid[]) AND company_id = $2`,
      [booking.services, companyId]
    );
    if (!servicesError && services) {
      serviceNames = services.map((s) => s.name);
    }
  }
  return {
    ...booking,
    service_names: serviceNames,
    customers: booking.customers || null,
    vehicles: booking.vehicles || null,
    locations: booking.locations || null,
  };
}

function scheduleEntryFromRow(row) {
  return {
    schedule_date: row.schedule_date,
    check_in_time: row.check_in_time,
    check_out_time: row.check_out_time,
    grace_period_minutes: row.grace_period_minutes,
    location_name: row.locations?.name || row.locations?.branch_code || null,
  };
}

async function resolveStaffUserId(companyId, staffId) {
  const { data } = await queryMaybeOne(
    `SELECT id, user_id, location_id FROM staff WHERE id = $1 AND company_id = $2`,
    [staffId, companyId]
  );
  return data || null;
}

async function notifyScheduleRows(companyId, updatedByName, rows, action) {
  if (!rows?.length) return;
  const byStaff = new Map();
  for (const row of rows) {
    const sid = row.staff_id;
    if (!byStaff.has(sid)) byStaff.set(sid, []);
    byStaff.get(sid).push(row);
  }
  for (const [staffId, staffRows] of byStaff.entries()) {
    try {
      const staffRow = await resolveStaffUserId(companyId, staffId);
      if (!staffRow?.user_id) continue;
      const entries = staffRows.map((r) =>
        action === "cleared"
          ? { schedule_date: r.schedule_date, cleared: true }
          : scheduleEntryFromRow(r)
      );
      await notifyStaffScheduleChange({
        companyId,
        locationId: staffRows[0]?.location_id || staffRow.location_id || null,
        staffUserId: staffRow.user_id,
        updatedByName,
        action,
        entries,
      });
    } catch (err) {
      console.error("notifyScheduleRows failed for staff", staffId, err.message || err);
    }
  }
}

// 📌 Get all schedules for a company
exports.getAllSchedules = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { start_date, end_date, staff_id, location_id, ensure_date } = req.query;

    // Materialize carried-forward schedules for ensure_date so the UI and
    // Publish share the same DB rows (a once-assigned time persists until edited).
    if (ensure_date) {
      let ensureLocationId = null;
      if (req.user.isScopedToLocation && req.user.locationId) {
        ensureLocationId = req.user.locationId;
      } else if (location_id) {
        ensureLocationId = location_id;
      }
      try {
        await carryForwardSchedulesForDate({
          companyId,
          locationId: ensureLocationId,
          dateYmd: String(ensure_date).slice(0, 10),
        });
      } catch (carryErr) {
        console.error("getAllSchedules ensure_date carry-forward failed:", carryErr.message || carryErr);
      }
    }

    let sql = `SELECT ${staffScheduleSelect()} ${STAFF_SCHEDULE_FROM}
      WHERE ss.company_id = $1 AND ss.is_active = true`;
    const params = [companyId];
    let idx = 2;

    if (req.user.isScopedToLocation && req.user.locationId) {
      sql += ` AND ss.location_id = $${idx++}`;
      params.push(req.user.locationId);
    } else if (location_id) {
      sql += ` AND ss.location_id = $${idx++}`;
      params.push(location_id);
    }

    if (start_date) {
      sql += ` AND ss.schedule_date >= $${idx++}`;
      params.push(start_date);
    }
    if (end_date) {
      sql += ` AND ss.schedule_date <= $${idx++}`;
      params.push(end_date);
    }
    if (staff_id) {
      sql += ` AND ss.staff_id = $${idx++}`;
      params.push(staff_id);
    }

    sql += ` ORDER BY ss.schedule_date ASC, ss.check_in_time ASC`;

    const { data, error } = await query(sql, params);
    if (error) throw error;

    res.json({
      success: true,
      count: data.length,
      schedules: data,
    });
  } catch (err) {
    console.error("Error in getAllSchedules:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch schedules",
      error: err.message,
    });
  }
};

// 📌 Get schedule by ID
exports.getScheduleById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data, error } = await fetchScheduleWithEmbeds(id, companyId);
    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Schedule not found",
      });
    }

    res.json({
      success: true,
      schedule: data,
    });
  } catch (err) {
    console.error("Error in getScheduleById:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch schedule",
      error: err.message,
    });
  }
};

// 📌 Create schedule (for up to 10 days)
exports.createSchedule = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { staff_id, schedule_date, check_in_time, check_out_time, grace_period_minutes, location_id } = req.body;

    if (!staff_id || !schedule_date || !check_in_time) {
      return res.status(400).json({
        success: false,
        message: "staff_id, schedule_date, and check_in_time are required",
      });
    }

    const { data: staff, error: staffError } = await queryOne(
      `SELECT id, tier_level, company_id, location_id, user_id FROM staff WHERE id = $1 AND company_id = $2`,
      [staff_id, companyId]
    );

    if (staffError || !staff) {
      return res.status(404).json({
        success: false,
        message: "Staff member not found",
      });
    }

    if (![3, 4, 5, 8].includes(Number(staff.tier_level))) {
      return res.status(400).json({
        success: false,
        message: "Schedules can only be created for Tier 3, 4, 5, and Tier 8 (Driver) staff",
      });
    }

    const { data: existing } = await queryMaybeOne(
      `SELECT id FROM staff_schedules
       WHERE company_id = $1 AND staff_id = $2 AND schedule_date = $3 AND is_active = true`,
      [companyId, staff_id, schedule_date]
    );

    if (existing) {
      return res.status(400).json({
        success: false,
        message: "Schedule already exists for this staff member on this date",
      });
    }

    const insertPayload = {
      company_id: companyId,
      location_id: location_id || staff.location_id,
      staff_id: staff_id,
      schedule_date: schedule_date,
      check_in_time: check_in_time,
      grace_period_minutes: grace_period_minutes || 15,
      is_active: true,
      created_by: userId,
    };
    if (check_out_time) insertPayload.check_out_time = check_out_time;

    const { data: inserted, error } = await insert("staff_schedules", insertPayload);
    if (error) throw error;

    const { data, error: fetchError } = await fetchScheduleWithEmbeds(inserted.id, companyId, true);
    if (fetchError) throw fetchError;

    try {
      if (staff.user_id) {
        await notifyStaffScheduleChange({
          companyId,
          locationId: data.location_id || staff.location_id || null,
          staffUserId: staff.user_id,
          updatedByName: req.user.name || "Administrator",
          action: "created",
          entries: [scheduleEntryFromRow(data)],
        });
      }
    } catch (notifErr) {
      console.error("createSchedule notification failed:", notifErr.message || notifErr);
    }

    res.status(201).json({
      success: true,
      message: "Schedule created successfully",
      schedule: data,
    });
  } catch (err) {
    console.error("Error in createSchedule:", err);
    res.status(500).json({
      success: false,
      message: "Failed to create schedule",
      error: err.message,
    });
  }
};

// 📌 Bulk create / upsert schedules (manage-schedule table saves)
exports.bulkCreateSchedules = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { schedules = [], cleared = [], upsert: allowUpsert = true } = req.body;
    const updatedByName = req.user.name || "Administrator";

    const hasSchedules = Array.isArray(schedules) && schedules.length > 0;
    const hasCleared = Array.isArray(cleared) && cleared.length > 0;

    if (!hasSchedules && !hasCleared) {
      return res.status(400).json({
        success: false,
        message: "schedules or cleared array is required",
      });
    }

    if ((schedules?.length || 0) + (cleared?.length || 0) > 200) {
      return res.status(400).json({
        success: false,
        message: "Cannot save more than 200 schedule operations at once",
      });
    }

    const created = [];
    const updated = [];
    const clearedRows = [];
    const errors = [];

    for (const clearItem of hasCleared ? cleared : []) {
      const { staff_id, schedule_date, id: scheduleId } = clearItem || {};
      let existing = null;
      if (scheduleId) {
        const { data } = await queryMaybeOne(
          `SELECT id, staff_id, schedule_date, location_id, check_in_time, check_out_time, grace_period_minutes
           FROM staff_schedules
           WHERE id = $1 AND company_id = $2 AND is_active = true`,
          [scheduleId, companyId]
        );
        existing = data;
      } else if (staff_id && schedule_date) {
        const { data } = await queryMaybeOne(
          `SELECT id, staff_id, schedule_date, location_id, check_in_time, check_out_time, grace_period_minutes
           FROM staff_schedules
           WHERE company_id = $1 AND staff_id = $2 AND schedule_date = $3 AND is_active = true`,
          [companyId, staff_id, schedule_date]
        );
        existing = data;
      }
      if (!existing) continue;

      const { data, error } = await updateOne(
        "staff_schedules",
        { is_active: false, updated_at: new Date().toISOString() },
        "id = $1 AND company_id = $2",
        [existing.id, companyId],
        "id, staff_id, schedule_date, location_id, check_in_time, check_out_time, grace_period_minutes"
      );
      if (error) {
        errors.push(`Failed to clear schedule ${existing.id}: ${error.message}`);
        continue;
      }
      clearedRows.push(data || existing);
    }

    for (const schedule of hasSchedules ? schedules : []) {
      const {
        staff_id,
        schedule_date,
        check_in_time,
        check_out_time,
        grace_period_minutes,
        location_id,
        id: scheduleId,
      } = schedule;

      if (!staff_id || !schedule_date || !check_in_time) {
        errors.push(`Schedule missing required fields: ${JSON.stringify(schedule)}`);
        continue;
      }

      const { data: staff } = await queryOne(
        `SELECT id, tier_level, location_id, user_id FROM staff WHERE id = $1 AND company_id = $2`,
        [staff_id, companyId]
      );

      if (!staff || ![3, 4, 5, 8].includes(Number(staff.tier_level))) {
        errors.push(`Invalid staff member (must be Tier 3, 4, 5, or 8): ${staff_id}`);
        continue;
      }

      const payload = {
        location_id: location_id || staff.location_id || null,
        check_in_time,
        check_out_time: check_out_time || null,
        grace_period_minutes: grace_period_minutes || 15,
        updated_at: new Date().toISOString(),
      };

      let existing = null;
      if (scheduleId) {
        const { data } = await queryMaybeOne(
          `SELECT id FROM staff_schedules WHERE id = $1 AND company_id = $2 AND is_active = true`,
          [scheduleId, companyId]
        );
        existing = data;
      }
      if (!existing) {
        const { data } = await queryMaybeOne(
          `SELECT id FROM staff_schedules
           WHERE company_id = $1 AND staff_id = $2 AND schedule_date = $3 AND is_active = true`,
          [companyId, staff_id, schedule_date]
        );
        existing = data;
      }

      if (existing) {
        if (!allowUpsert) {
          errors.push(`Schedule already exists for staff ${staff_id} on ${schedule_date}`);
          continue;
        }
        const { error } = await updateOne(
          "staff_schedules",
          payload,
          "id = $1 AND company_id = $2",
          [existing.id, companyId]
        );
        if (error) {
          errors.push(`Failed to update staff ${staff_id} on ${schedule_date}: ${error.message}`);
          continue;
        }
        const { data, error: fetchError } = await fetchScheduleWithEmbeds(existing.id, companyId, true);
        if (fetchError) {
          errors.push(`Failed to fetch updated schedule for staff ${staff_id} on ${schedule_date}: ${fetchError.message}`);
          continue;
        }
        updated.push(data);
        continue;
      }

      const row = {
        company_id: companyId,
        location_id: payload.location_id,
        staff_id,
        schedule_date,
        check_in_time,
        grace_period_minutes: payload.grace_period_minutes,
        is_active: true,
        created_by: userId,
      };
      if (check_out_time) row.check_out_time = check_out_time;

      const { data: inserted, error } = await insert("staff_schedules", row);
      if (error) {
        errors.push(`Failed to create staff ${staff_id} on ${schedule_date}: ${error.message}`);
        continue;
      }
      const { data, error: fetchError } = await fetchScheduleWithEmbeds(inserted.id, companyId, true);
      if (fetchError) {
        errors.push(`Failed to fetch created schedule for staff ${staff_id} on ${schedule_date}: ${fetchError.message}`);
        continue;
      }
      created.push(data);
    }

    if (created.length === 0 && updated.length === 0 && clearedRows.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid schedules to save",
        errors,
      });
    }

    const byStaffSaved = new Map();
    for (const row of created) {
      const sid = row.staff_id;
      if (!byStaffSaved.has(sid)) byStaffSaved.set(sid, { created: [], updated: [] });
      byStaffSaved.get(sid).created.push(row);
    }
    for (const row of updated) {
      const sid = row.staff_id;
      if (!byStaffSaved.has(sid)) byStaffSaved.set(sid, { created: [], updated: [] });
      byStaffSaved.get(sid).updated.push(row);
    }
    for (const [, groups] of byStaffSaved.entries()) {
      const rows = [...groups.created, ...groups.updated];
      const action =
        groups.created.length > 0 && groups.updated.length === 0
          ? "created"
          : groups.updated.length > 0 && groups.created.length === 0
            ? "updated"
            : "saved";
      await notifyScheduleRows(companyId, updatedByName, rows, action);
    }
    await notifyScheduleRows(companyId, updatedByName, clearedRows, "cleared");

    res.status(201).json({
      success: true,
      message: `${created.length + updated.length + clearedRows.length} schedule(s) processed (${created.length} created, ${updated.length} updated, ${clearedRows.length} cleared)`,
      schedules: [...created, ...updated],
      created_count: created.length,
      updated_count: updated.length,
      cleared_count: clearedRows.length,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (err) {
    console.error("Error in bulkCreateSchedules:", err);
    res.status(500).json({
      success: false,
      message: "Failed to create schedules",
      error: err.message,
    });
  }
};

// 📌 Publish schedule emails immediately (manual "Publish" button)
// Emails the next day's schedule to all in-scope staff, even if unchanged.
exports.publishSchedules = async (req, res) => {
  try {
    const { companyId } = req.user;
    const scheduleDate = req.body?.schedule_date || nextDayYmd();

    let locationId = null;
    if (req.user.isScopedToLocation && req.user.locationId) {
      locationId = req.user.locationId;
    } else if (req.body?.location_id) {
      locationId = req.body.location_id;
    }

    // Persist each staff's latest schedule to the target day so unchanged
    // schedules carry forward and can be published even without an explicit row.
    await carryForwardSchedulesForDate({
      companyId,
      locationId,
      dateYmd: scheduleDate,
    });

    const result = await emailSchedulesForDate({
      companyId,
      locationId,
      dateYmd: scheduleDate,
      forceAll: true,
    });

    if (result.total === 0) {
      return res.json({
        success: true,
        message: `No staff have a schedule for ${scheduleDate} to publish.`,
        ...result,
        schedule_date: scheduleDate,
      });
    }

    res.json({
      success: true,
      message: `Published schedule for ${scheduleDate}: ${result.sent} email(s) sent${result.failed ? `, ${result.failed} failed` : ""}.`,
      ...result,
      schedule_date: scheduleDate,
    });
  } catch (err) {
    console.error("Error in publishSchedules:", err);
    res.status(500).json({
      success: false,
      message: "Failed to publish schedule emails",
      error: err.message,
    });
  }
};

// 📌 Update schedule
exports.updateSchedule = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;
    const updates = req.body;

    const { data: updated, error } = await updateOne(
      "staff_schedules",
      { ...updates, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );
    if (error) throw error;

    if (!updated) {
      return res.status(404).json({
        success: false,
        message: "Schedule not found",
      });
    }

    const { data, error: fetchError } = await fetchScheduleWithEmbeds(id, companyId, true);
    if (fetchError) throw fetchError;

    try {
      const staffUserId = data.staff?.user_id;
      if (staffUserId) {
        await notifyStaffScheduleChange({
          companyId,
          locationId: data.location_id || null,
          staffUserId,
          updatedByName: req.user.name || "Administrator",
          action: "updated",
          entries: [scheduleEntryFromRow(data)],
        });
      }
    } catch (notifErr) {
      console.error("updateSchedule notification failed:", notifErr.message || notifErr);
    }

    res.json({
      success: true,
      message: "Schedule updated successfully",
      schedule: data,
    });
  } catch (err) {
    console.error("Error in updateSchedule:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update schedule",
      error: err.message,
    });
  }
};

// 📌 Delete schedule (soft delete by setting is_active to false)
exports.deleteSchedule = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data: existing } = await queryMaybeOne(
      `SELECT id FROM staff_schedules WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Schedule not found",
      });
    }

    const { error } = await updateOne(
      "staff_schedules",
      { is_active: false, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );
    if (error) throw error;

    const { data, error: fetchError } = await fetchScheduleWithEmbeds(id, companyId, true);
    if (fetchError) throw fetchError;

    try {
      const staffUserId = data?.staff?.user_id;
      if (staffUserId) {
        await notifyStaffScheduleChange({
          companyId,
          locationId: data.location_id || null,
          staffUserId,
          updatedByName: req.user.name || "Administrator",
          action: "cleared",
          entries: [{ schedule_date: data.schedule_date, cleared: true }],
        });
      }
    } catch (notifErr) {
      console.error("deleteSchedule notification failed:", notifErr.message || notifErr);
    }

    res.json({
      success: true,
      message: "Schedule deleted successfully",
    });
  } catch (err) {
    console.error("Error in deleteSchedule:", err);
    res.status(500).json({
      success: false,
      message: "Failed to delete schedule",
      error: err.message,
    });
  }
};

// 📌 Get bookings for company (TIER 1: All locations; franchise: own location only)
// Query: status, location_id, order=asc|desc (default asc), limit (optional positive int)
exports.getBookings = async (req, res) => {
  try {
    const { companyId } = req.user;
    let { status, location_id, order, limit } = req.query;

    if (req.user.isScopedToLocation && req.user.locationId) {
      location_id = req.user.locationId;
    }

    let sql = `SELECT ${BOOKING_EMBED_SQL} ${BOOKING_FROM} WHERE b.company_id = $1`;
    const params = [companyId];
    let idx = 2;

    if (status) {
      sql += ` AND b.status = $${idx++}`;
      params.push(status);
    }
    if (location_id) {
      sql += ` AND b.location_id = $${idx++}`;
      params.push(location_id);
    }

    const orderDesc = String(order || "").toLowerCase() === "desc";
    sql += orderDesc
      ? ` ORDER BY b.date DESC, b.time_slot DESC, b.created_at DESC`
      : ` ORDER BY b.date ASC, b.time_slot ASC`;

    const limitNum = parseInt(limit, 10);
    if (Number.isFinite(limitNum) && limitNum > 0) {
      sql += ` LIMIT $${idx++}`;
      params.push(Math.min(limitNum, 500));
    }

    const { data: bookings, error } = await query(sql, params);
    if (error) throw error;

    const processedBookings = await Promise.all(
      (bookings || []).map((booking) => enrichBookingWithServiceNames(booking, companyId))
    );

    res.json({
      success: true,
      count: processedBookings.length,
      bookings: processedBookings,
    });
  } catch (err) {
    console.error("Error in getBookings:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch bookings",
      error: err.message,
    });
  }
};

// 📌 Get waitlist for company (TIER 1: All locations; franchise: own location only)
exports.getWaitlist = async (req, res) => {
  try {
    const { companyId } = req.user;
    let { location_id } = req.query;

    if (req.user.isScopedToLocation && req.user.locationId) {
      location_id = req.user.locationId;
    }

    let sql = `SELECT ${BOOKING_EMBED_SQL} ${BOOKING_FROM}
      WHERE b.company_id = $1 AND b.status = 'waitlisted'`;
    const params = [companyId];
    let idx = 2;

    if (location_id) {
      sql += ` AND b.location_id = $${idx++}`;
      params.push(location_id);
    }

    sql += ` ORDER BY b.created_at ASC`;

    const { data: waitlist, error } = await query(sql, params);
    if (error) throw error;

    const processedWaitlist = await Promise.all(
      (waitlist || []).map((item) => enrichBookingWithServiceNames(item, companyId))
    );

    res.json({
      success: true,
      count: processedWaitlist.length,
      waitlist: processedWaitlist,
    });
  } catch (err) {
    console.error("Error in getWaitlist:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch waitlist",
      error: err.message,
    });
  }
};

// 📌 Get late check-ins
exports.getLateCheckins = async (req, res) => {
  try {
    const { companyId } = req.user;
    let { start_date, end_date, staff_id, location_id } = req.query;

    if (req.user.isScopedToLocation && req.user.locationId) {
      location_id = req.user.locationId;
    }

    let sql = `SELECT lc.*,
      json_build_object('id', s.id, 'first_name', s.first_name, 'last_name', s.last_name, 'role', s.role, 'tier_level', s.tier_level) AS staff,
      json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations,
      json_build_object('id', att.id, 'in_time', att.in_time, 'status', att.status) AS attendance,
      json_build_object('id', ss.id, 'check_in_time', ss.check_in_time, 'schedule_date', ss.schedule_date) AS staff_schedules
      FROM late_checkins lc
      LEFT JOIN staff s ON s.id = lc.staff_id
      LEFT JOIN locations l ON l.id = lc.location_id
      LEFT JOIN attendance att ON att.id = lc.attendance_id
      LEFT JOIN staff_schedules ss ON ss.id = lc.schedule_id
      WHERE lc.company_id = $1`;
    const params = [companyId];
    let idx = 2;

    if (start_date) {
      sql += ` AND lc.created_at >= $${idx++}`;
      params.push(new Date(start_date + "T00:00:00.000Z").toISOString());
    }
    if (end_date) {
      sql += ` AND lc.created_at <= $${idx++}`;
      params.push(new Date(end_date + "T23:59:59.999Z").toISOString());
    }
    if (staff_id) {
      sql += ` AND lc.staff_id = $${idx++}`;
      params.push(staff_id);
    }
    if (location_id) {
      sql += ` AND lc.location_id = $${idx++}`;
      params.push(location_id);
    }

    sql += ` ORDER BY lc.created_at DESC`;

    const { data, error } = await query(sql, params);
    if (error) throw error;

    res.json({
      success: true,
      count: data.length,
      late_checkins: data,
    });
  } catch (err) {
    console.error("Error in getLateCheckins:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch late check-ins",
      error: err.message,
    });
  }
};

// 📌 Create a new booking (TIER 1)
exports.createBooking = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { contact_id, vehicle_id, location_id, services, date, time_slot, notes, status = "booked" } = req.body;

    if (!contact_id || !vehicle_id || !location_id || !date || !time_slot) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields: contact_id, vehicle_id, location_id, date, and time_slot are required",
      });
    }

    const insertPayload = {
      company_id: companyId,
      location_id,
      contact_id,
      vehicle_id,
      services: services || [],
      date,
      time_slot,
      notes: notes || null,
      status,
      created_at: new Date().toISOString(),
    };
    if (userId) insertPayload.created_by = userId;

    const { data: inserted, error } = await insert("bookings", insertPayload);
    if (error) throw error;

    const { data, error: fetchError } = await queryOne(
      `SELECT ${BOOKING_EMBED_SQL} ${BOOKING_FROM} WHERE b.id = $1`,
      [inserted.id]
    );
    if (fetchError) throw fetchError;

    res.status(201).json({
      success: true,
      message: "Booking created successfully",
      booking: data,
    });
  } catch (err) {
    console.error("Error in createBooking (Tier 1):", err);
    res.status(500).json({
      success: false,
      message: "Failed to create booking",
      error: err.message,
    });
  }
};
