const { query, queryOne, queryMaybeOne, insert, updateOne, remove } = require("../../utils/pg");
const {
  notifyNewBookingReceivingBranchManagers,
  createNotification,
  NOTIFICATION_TYPES,
  SEVERITY,
} = require("../../utils/notificationHelper");

const SCHEDULE_EMBED_SQL = `
  sch.*,
  json_build_object('id', st.id, 'first_name', st.first_name, 'last_name', st.last_name, 'role', st.role) AS staff,
  json_build_object('id', b.id, 'name', b.name, 'bay_number', b.bay_number) AS bays,
  json_build_object('id', j.id, 'job_code', j.job_code, 'status', j.status) AS jobs`;

const SCHEDULE_FROM = `
  FROM schedule sch
  LEFT JOIN staff st ON st.id = sch.staff_id
  LEFT JOIN bays b ON b.id = sch.bay_id
  LEFT JOIN jobs j ON j.id = sch.job_id`;

const BOOKING_EMBED_SQL = `
  b.*,
  json_build_object('id', c.id, 'name', c.name, 'email', c.email, 'phone', c.phone) AS customers,
  json_build_object('id', v.id, 'plate', v.plate, 'model', v.model, 'year', v.year, 'color', v.color) AS vehicles,
  json_build_object('id', l.id, 'name', l.name) AS locations`;

const BOOKING_FROM = `
  FROM bookings b
  LEFT JOIN customers c ON c.id = b.contact_id
  LEFT JOIN vehicles v ON v.id = b.vehicle_id
  LEFT JOIN locations l ON l.id = b.location_id`;

async function enrichTier3BookingRow(booking, companyId, userLocationId, userId) {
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

  const outgoing_cross_branch_booking =
    userId != null &&
    booking.created_by != null &&
    String(booking.created_by) === String(userId) &&
    String(booking.location_id) !== String(userLocationId);

  return {
    ...booking,
    service_names: serviceNames,
    customers: booking.customers || null,
    vehicles: booking.vehicles || null,
    locations: booking.locations || null,
    outgoing_cross_branch_booking,
  };
}

exports.getSchedule = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { start_date, end_date, staff_id, bay_id } = req.query;

    let sql = `SELECT ${SCHEDULE_EMBED_SQL} ${SCHEDULE_FROM}
      WHERE sch.company_id = $1 AND sch.location_id = $2`;
    const params = [companyId, locationId];
    let idx = 3;

    if (start_date) {
      sql += ` AND sch.start_time >= $${idx++}`;
      params.push(start_date);
    }
    if (end_date) {
      sql += ` AND sch.end_time <= $${idx++}`;
      params.push(end_date);
    }
    if (staff_id) {
      sql += ` AND sch.staff_id = $${idx++}`;
      params.push(staff_id);
    }
    if (bay_id) {
      sql += ` AND sch.bay_id = $${idx++}`;
      params.push(bay_id);
    }

    sql += ` ORDER BY sch.start_time ASC`;

    const { data, error } = await query(sql, params);

    if (error) throw error;

    res.json({
      success: true,
      count: data.length,
      schedule: data
    });
  } catch (err) {
    console.error("Error in getSchedule:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch schedule",
      error: err.message
    });
  }
};

exports.createSchedule = async (req, res) => {
  try {
    const { companyId, id: userId, locationId } = req.user;
    const scheduleData = req.body;

    if (scheduleData.bay_id) {
      const { data: bay } = await queryOne(
        `SELECT id, location_id FROM bays
         WHERE id = $1 AND company_id = $2 AND location_id = $3`,
        [scheduleData.bay_id, companyId, locationId]
      );

      if (!bay) {
        return res.status(403).json({
          success: false,
          message: "Bay not found in your location"
        });
      }
    }

    if (scheduleData.staff_id) {
      const { data: staff } = await queryOne(
        `SELECT id, location_id FROM staff
         WHERE id = $1 AND company_id = $2 AND location_id = $3`,
        [scheduleData.staff_id, companyId, locationId]
      );

      if (!staff) {
        return res.status(403).json({
          success: false,
          message: "Staff member not found in your location"
        });
      }
    }

    const { data, error } = await insert("schedule", {
      ...scheduleData,
      company_id: companyId,
      location_id: locationId,
      created_by: userId
    });

    if (error) throw error;

    res.status(201).json({
      success: true,
      message: "Schedule entry created successfully",
      schedule: data
    });
  } catch (err) {
    console.error("Error in createSchedule:", err);
    res.status(500).json({
      success: false,
      message: "Failed to create schedule entry",
      error: err.message
    });
  }
};

exports.updateSchedule = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { id } = req.params;
    const updates = { ...req.body };

    delete updates.location_id;

    const { data, error } = await updateOne(
      "schedule",
      { ...updates, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2 AND location_id = $3",
      [id, companyId, locationId]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Schedule entry not found"
      });
    }

    res.json({
      success: true,
      message: "Schedule entry updated successfully",
      schedule: data
    });
  } catch (err) {
    console.error("Error in updateSchedule:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update schedule entry",
      error: err.message
    });
  }
};

exports.deleteSchedule = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { id } = req.params;

    const { error } = await remove(
      "schedule",
      "id = $1 AND company_id = $2 AND location_id = $3",
      [id, companyId, locationId]
    );

    if (error) throw error;

    res.json({
      success: true,
      message: "Schedule entry deleted successfully"
    });
  } catch (err) {
    console.error("Error in deleteSchedule:", err);
    res.status(500).json({
      success: false,
      message: "Failed to delete schedule entry",
      error: err.message
    });
  }
};

exports.getBookings = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { status } = req.query;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: "Location not assigned. Please contact your administrator to assign you to a location.",
        error: "MISSING_LOCATION_ASSIGNMENT"
      });
    }

    let localSql = `SELECT ${BOOKING_EMBED_SQL} ${BOOKING_FROM}
      WHERE b.company_id = $1 AND b.location_id = $2`;
    const localParams = [companyId, locationId];
    if (status) {
      localParams.push(status);
      localSql += ` AND b.status = $${localParams.length}`;
    }
    localSql += ` ORDER BY b.date ASC, b.time_slot ASC`;

    const localPromise = query(localSql, localParams);

    let outgoingPromise = Promise.resolve({ data: [], error: null });
    if (userId != null && String(userId) !== "") {
      let outgoingSql = `SELECT ${BOOKING_EMBED_SQL} ${BOOKING_FROM}
        WHERE b.company_id = $1 AND b.created_by = $2 AND b.location_id <> $3`;
      const outgoingParams = [companyId, userId, locationId];
      if (status) {
        outgoingParams.push(status);
        outgoingSql += ` AND b.status = $${outgoingParams.length}`;
      }
      outgoingSql += ` ORDER BY b.date ASC, b.time_slot ASC`;
      outgoingPromise = query(outgoingSql, outgoingParams);
    }

    const [localResult, outgoingResult] = await Promise.all([localPromise, outgoingPromise]);

    if (localResult.error) throw localResult.error;

    let outgoingRows = [];
    if (outgoingResult.error) {
      const msg = String(outgoingResult.error.message || "").toLowerCase();
      const colMissing =
        msg.includes("created_by") &&
        (msg.includes("does not exist") || msg.includes("schema cache") || msg.includes("could not find"));
      if (colMissing) {
        console.warn(
          "[tier3 getBookings] Skipping outgoing cross-branch list (add bookings.created_by — see extra_notes/sql-free/add_bookings_created_by.sql):",
          outgoingResult.error.message
        );
      } else {
        throw outgoingResult.error;
      }
    } else {
      outgoingRows = outgoingResult.data || [];
    }

    const localRows = localResult.data || [];

    const byId = new Map();
    for (const b of localRows) byId.set(b.id, b);
    for (const b of outgoingRows || []) byId.set(b.id, b);
    const merged = [...byId.values()];

    const processedBookings = await Promise.all(
      merged.map((b) => enrichTier3BookingRow(b, companyId, locationId, userId))
    );

    res.json({
      success: true,
      count: processedBookings.length,
      bookings: processedBookings
    });
  } catch (err) {
    console.error("Error in getBookings:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch bookings",
      error: err.message
    });
  }
};

exports.getWaitlist = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: "Location not assigned. Please contact your administrator to assign you to a location.",
        error: "MISSING_LOCATION_ASSIGNMENT"
      });
    }

    const { data: waitlist, error } = await query(
      `SELECT ${BOOKING_EMBED_SQL} ${BOOKING_FROM}
       WHERE b.company_id = $1 AND b.location_id = $2 AND b.status = 'waitlisted'
       ORDER BY b.created_at ASC`,
      [companyId, locationId]
    );

    if (error) throw error;

    const processedWaitlist = await Promise.all(
      (waitlist || []).map((b) => enrichTier3BookingRow(b, companyId, locationId, null))
    );

    res.json({
      success: true,
      count: processedWaitlist.length,
      waitlist: processedWaitlist
    });
  } catch (err) {
    console.error("Error in getWaitlist:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch waitlist",
      error: err.message
    });
  }
};

exports.moveFromWaitlist = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { waitlist_id } = req.body;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: "Location not assigned. Please contact your administrator to assign you to a location.",
        error: "MISSING_LOCATION_ASSIGNMENT"
      });
    }

    if (!waitlist_id) {
      return res.status(400).json({
        success: false,
        message: "Waitlist ID is required"
      });
    }

    const { data: booking } = await queryOne(
      `SELECT id, status FROM bookings
       WHERE id = $1 AND company_id = $2 AND location_id = $3 AND status = 'waitlisted'`,
      [waitlist_id, companyId, locationId]
    );

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: "Waitlist entry not found"
      });
    }

    const { data, error } = await updateOne(
      "bookings",
      { status: "booked", updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2 AND location_id = $3",
      [waitlist_id, companyId, locationId]
    );

    if (error) throw error;

    res.json({
      success: true,
      message: "Booking moved from waitlist successfully",
      booking: data
    });
  } catch (err) {
    console.error("Error in moveFromWaitlist:", err);
    res.status(500).json({
      success: false,
      message: "Failed to move booking from waitlist",
      error: err.message
    });
  }
};

exports.createBooking = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const {
      contact_id,
      vehicle_id,
      location_id: bodyLocationId,
      services,
      date,
      time_slot,
      notes,
      bay_id,
      status = 'booked',
    } = req.body;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: "Location not assigned. Please contact your administrator to assign you to a location.",
        error: "MISSING_LOCATION_ASSIGNMENT"
      });
    }

    if (!contact_id || !vehicle_id || !date || !time_slot) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields: contact_id, vehicle_id, date, and time_slot are required"
      });
    }

    let bookingLocationId = locationId;

    const hasBodyLocation =
      bodyLocationId !== undefined &&
      bodyLocationId !== null &&
      String(bodyLocationId).trim() !== "";

    if (hasBodyLocation) {
      const rl = typeof bodyLocationId === "string" ? bodyLocationId.trim() : bodyLocationId;
      const { data: validatedLocation, error: locErr } = await queryMaybeOne(
        `SELECT id, is_active, is_warehouse FROM locations
         WHERE company_id = $1 AND id = $2`,
        [companyId, rl]
      );

      if (locErr) throw locErr;
      if (!validatedLocation || !validatedLocation.is_active) {
        return res.status(400).json({
          success: false,
          message: "Invalid or inactive branch selected.",
        });
      }
      if (validatedLocation.is_warehouse) {
        return res.status(400).json({
          success: false,
          message: "Bookings cannot be created at warehouse-only locations.",
        });
      }
      bookingLocationId = validatedLocation.id;
    }

    const insertData = {
      company_id: companyId,
      location_id: bookingLocationId,
      contact_id,
      vehicle_id,
      services: services || [],
      date,
      time_slot,
      notes: notes || null,
      status,
      created_at: new Date().toISOString(),
      created_by: userId,
    };
    if (bay_id != null && bay_id !== '') {
      insertData.bay_id = bay_id;
    }

    const enrichBooking = async (bookingId) => {
      const { data: enriched } = await queryOne(
        `SELECT ${BOOKING_EMBED_SQL} ${BOOKING_FROM} WHERE b.id = $1`,
        [bookingId]
      );
      return enriched;
    };

    let { data, error } = await insert("bookings", insertData);

    if (error && insertData.created_by != null) {
      const errText = `${error.code || ""} ${error.message || ""}`.toLowerCase();
      const looksLikeMissingCreatedByColumn =
        errText.includes("created_by") &&
        (errText.includes("column") ||
          errText.includes("does not exist") ||
          errText.includes("schema cache"));

      if (looksLikeMissingCreatedByColumn) {
        console.warn(
          "[tier3 createBooking] Retrying without created_by (run add_bookings_created_by.sql)."
        );
        const { created_by: _omit, ...rest } = insertData;
        ({ data, error } = await insert("bookings", rest));
      }
    }

    if (error) throw error;

    data = await enrichBooking(data.id);

    const customerLabel = data?.customers?.name || "Customer";

    let serviceLabel = "selected services";
    const svcIds = Array.isArray(services) ? services.filter(Boolean) : [];
    if (svcIds.length > 0) {
      const { data: svcRows, error: svcErr } = await query(
        `SELECT name FROM services WHERE company_id = $1 AND id = ANY($2::uuid[])`,
        [companyId, svcIds]
      );
      if (!svcErr && svcRows?.length) {
        serviceLabel = svcRows.map((s) => s.name).join(", ");
      }
    }

    const dateStr = `${date} ${time_slot}`;

    const { data: targetLocMeta } = await queryMaybeOne(
      `SELECT name FROM locations WHERE company_id = $1 AND id = $2`,
      [companyId, bookingLocationId]
    );

    const bookingBranchName = targetLocMeta?.name?.trim() || "this branch";
    const bookerMatchesTarget =
      locationId != null &&
      String(locationId) !== "" &&
      String(locationId) === String(bookingLocationId);

    let homeBranchLabel = "another branch";
    if (locationId != null && String(locationId) !== "") {
      const { data: homeLoc } = await queryMaybeOne(
        `SELECT name FROM locations WHERE company_id = $1 AND id = $2`,
        [companyId, locationId]
      );
      if (homeLoc?.name?.trim()) homeBranchLabel = homeLoc.name.trim();
    }

    let notifyMessage;
    if (bookerMatchesTarget) {
      notifyMessage = `New booking at ${bookingBranchName}: ${customerLabel} — ${serviceLabel} — ${dateStr}`;
    } else {
      notifyMessage = `Booking for ${bookingBranchName} (scheduled by ${homeBranchLabel}): ${customerLabel} — ${serviceLabel} — ${dateStr}`;
    }

    const bookerConfirmation = bookerMatchesTarget
      ? `You booked ${customerLabel} at ${bookingBranchName}: ${serviceLabel} — ${dateStr}.`
      : `You booked ${customerLabel} for branch "${bookingBranchName}" (from ${homeBranchLabel}): ${serviceLabel} — ${dateStr}. That branch was notified.`;

    try {
      await notifyNewBookingReceivingBranchManagers(companyId, data.location_id, notifyMessage, {
        excludeUserIds: userId ? [userId] : [],
      });
      if (userId) {
        const bookerNotif = await createNotification({
          companyId,
          locationId: data.location_id,
          userId,
          targetTierLevels: [3],
          type: NOTIFICATION_TYPES.NEW_BOOKING,
          message: bookerConfirmation,
          severity: SEVERITY.MEDIUM,
          actionLink: "/tier3/schedule",
        });
        if (!bookerNotif?.success) {
          console.error(
            "Tier 3 createBooking: booker confirmation notification failed",
            bookerNotif?.error
          );
        }
      }
    } catch (notifyErr) {
      console.error("Tier 3 createBooking: notification skipped", notifyErr);
    }

    const outgoing_cross_branch_booking =
      userId != null &&
      data.created_by != null &&
      String(data.created_by) === String(userId) &&
      String(data.location_id) !== String(locationId);

    res.status(201).json({
      success: true,
      message: "Booking created successfully",
      booking: { ...data, outgoing_cross_branch_booking },
    });
  } catch (err) {
    console.error("Error in createBooking (Tier 3):", err);
    res.status(500).json({
      success: false,
      message: "Failed to create booking",
      error: err.message
    });
  }
};

exports.getBookingStats = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { date } = req.query;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: "Location not assigned. Please contact your administrator to assign you to a location.",
        error: "MISSING_LOCATION_ASSIGNMENT"
      });
    }

    let sql = `SELECT status, date FROM bookings WHERE company_id = $1 AND location_id = $2`;
    const params = [companyId, locationId];
    if (date) {
      params.push(date);
      sql += ` AND date = $${params.length}`;
    }

    const { data, error } = await query(sql, params);

    if (error) throw error;

    const stats = {
      total: data.length,
      booked: data.filter(b => b.status === 'booked').length,
      waitlisted: data.filter(b => b.status === 'waitlisted').length,
      cancelled: data.filter(b => b.status === 'cancelled').length,
      completed: data.filter(b => b.status === 'completed').length
    };

    res.json({
      success: true,
      stats
    });
  } catch (err) {
    console.error("Error in getBookingStats:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch booking statistics",
      error: err.message
    });
  }
};
