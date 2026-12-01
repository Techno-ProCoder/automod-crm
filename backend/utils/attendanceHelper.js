const { query, queryOne, queryMaybeOne, insert, updateOne } = require("./pg");
const notificationHelper = require("./notificationHelper");
const {
  DEFAULT_TIME_ZONE,
  shouldAutoCheckoutSession,
  getAutoCheckoutOutTime,
} = require("./attendanceTimezone");

/**
 * Send notifications to employees who haven't marked attendance yet (for today)
 * This function runs in the morning to remind staff to check in
 */
exports.sendAttendanceReminders = async () => {
  try {
    console.log("📢 Starting attendance reminder notifications...");

    const today = new Date();
    const todayStart = new Date(today.toISOString().split("T")[0] + "T00:00:00.000Z");
    const todayEnd = new Date(today.toISOString().split("T")[0] + "T23:59:59.999Z");

    console.log(`📅 Checking attendance for: ${today.toISOString().split("T")[0]}`);

    const { data: allStaff, error: staffError } = await query(
      `SELECT id, company_id, location_id, first_name, last_name, tier_level, status, user_id
       FROM staff
       WHERE status = $1 AND tier_level = ANY($2)`,
      ["active", [2, 3, 4, 5]]
    );

    if (staffError) {
      console.error("❌ Error fetching staff:", staffError);
      return { success: false, error: staffError.message };
    }

    if (!allStaff || allStaff.length === 0) {
      console.log("ℹ️  No active staff members found in tier 2, 3, 4, 5");
      return { success: true, notificationsSent: 0, message: "No active staff members found" };
    }

    console.log(`👥 Found ${allStaff.length} active staff members (Tier 2-5)`);

    let notificationsSent = 0;
    let alreadyMarkedCount = 0;
    const errors = [];

    for (const staff of allStaff) {
      try {
        const { data: existingAttendance, error: checkError } = await queryMaybeOne(
          `SELECT id, status FROM attendance
           WHERE company_id = $1 AND employee_id = $2
             AND created_at >= $3 AND created_at <= $4`,
          [staff.company_id, staff.id, todayStart.toISOString(), todayEnd.toISOString()]
        );

        if (checkError) {
          console.error(`❌ Error checking attendance for staff ${staff.id}:`, checkError);
          errors.push({ staffId: staff.id, error: checkError.message });
          continue;
        }

        if (existingAttendance) {
          alreadyMarkedCount++;
          continue;
        }

        const notificationResult = await notificationHelper.createNotification({
          companyId: staff.company_id,
          locationId: staff.location_id,
          userId: staff.user_id,
          targetTierLevels: null,
          type: notificationHelper.NOTIFICATION_TYPES.STAFF_ATTENDANCE,
          message: `⚠️ You haven't marked your attendance today. Please check in now!`,
          severity: notificationHelper.SEVERITY.HIGH,
          actionLink: `/tier${staff.tier_level}/attendance`,
        });

        if (notificationResult.success && !notificationResult.duplicate) {
          notificationsSent++;
          console.log(`✅ Notification sent to: ${staff.first_name} ${staff.last_name} (ID: ${staff.id})`);
        } else if (notificationResult.duplicate) {
          console.log(
            `ℹ️  Notification already exists for: ${staff.first_name} ${staff.last_name} (ID: ${staff.id}), skipping`
          );
        }

        if (!notificationResult.success) {
          console.error(`❌ Failed to send notification to staff ${staff.id}:`, notificationResult.error);
          errors.push({
            staffId: staff.id,
            staffName: `${staff.first_name} ${staff.last_name}`,
            error: notificationResult.error,
          });
        }
      } catch (err) {
        console.error(`❌ Exception processing staff ${staff.id}:`, err);
        errors.push({ staffId: staff.id, error: err.message });
      }
    }

    const summary = {
      success: true,
      totalStaff: allStaff.length,
      notificationsSent,
      alreadyMarked: alreadyMarkedCount,
      errors: errors.length,
      errorDetails: errors.length > 0 ? errors : undefined,
    };

    console.log(`✅ Attendance reminder notifications completed:`, summary);
    return summary;
  } catch (err) {
    console.error("❌ Error in sendAttendanceReminders:", err);
    return {
      success: false,
      error: err.message,
      stack: err.stack,
    };
  }
};

/**
 * Mark absent employees who didn't check in for the previous day
 */
exports.markAbsentEmployees = async () => {
  try {
    console.log("📊 Starting automatic absence marking process...");

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStart = new Date(yesterday.toISOString().split("T")[0] + "T00:00:00.000Z");
    const yesterdayEnd = new Date(yesterday.toISOString().split("T")[0] + "T23:59:59.999Z");

    console.log(`📅 Checking attendance for: ${yesterday.toISOString().split("T")[0]}`);

    const { data: allStaff, error: staffError } = await query(
      `SELECT id, company_id, location_id, first_name, last_name, tier_level, status
       FROM staff WHERE status = $1`,
      ["active"]
    );

    if (staffError) {
      console.error("❌ Error fetching staff:", staffError);
      return { success: false, error: staffError.message };
    }

    if (!allStaff || allStaff.length === 0) {
      console.log("ℹ️  No active staff members found");
      return { success: true, markedAbsent: 0, message: "No active staff members found" };
    }

    console.log(`👥 Found ${allStaff.length} active staff members`);

    let markedAbsentCount = 0;
    let alreadyMarkedCount = 0;
    const errors = [];

    for (const staff of allStaff) {
      try {
        const { data: existingAttendance, error: checkError } = await queryMaybeOne(
          `SELECT id, status FROM attendance
           WHERE company_id = $1 AND employee_id = $2
             AND created_at >= $3 AND created_at <= $4`,
          [staff.company_id, staff.id, yesterdayStart.toISOString(), yesterdayEnd.toISOString()]
        );

        if (checkError) {
          console.error(`❌ Error checking attendance for staff ${staff.id}:`, checkError);
          errors.push({ staffId: staff.id, error: checkError.message });
          continue;
        }

        if (existingAttendance) {
          alreadyMarkedCount++;
          continue;
        }

        const absentClosedAt = yesterdayEnd.toISOString();
        const { error: insertError } = await insert("attendance", {
          company_id: staff.company_id,
          employee_id: staff.id,
          location_id: staff.location_id,
          status: "absent",
          tier: staff.tier_level ? `tier${staff.tier_level}` : null,
          in_time: null,
          out_time: absentClosedAt,
          logs: {
            auto_marked: true,
            marked_at: new Date().toISOString(),
            reason: "No attendance entry found for this day",
          },
          is_self_marked: false,
          confirmation_status: "approved",
          created_at: yesterdayStart.toISOString(),
          updated_at: new Date().toISOString(),
        });

        if (insertError) {
          console.error(
            `❌ Error marking absent for staff ${staff.id} (${staff.first_name} ${staff.last_name}):`,
            insertError
          );
          errors.push({
            staffId: staff.id,
            staffName: `${staff.first_name} ${staff.last_name}`,
            error: insertError.message,
          });
        } else {
          markedAbsentCount++;
          console.log(`✅ Marked absent: ${staff.first_name} ${staff.last_name} (ID: ${staff.id})`);
        }
      } catch (err) {
        console.error(`❌ Exception processing staff ${staff.id}:`, err);
        errors.push({ staffId: staff.id, error: err.message });
      }
    }

    const summary = {
      success: true,
      totalStaff: allStaff.length,
      markedAbsent: markedAbsentCount,
      alreadyMarked: alreadyMarkedCount,
      errors: errors.length,
      errorDetails: errors.length > 0 ? errors : undefined,
    };

    console.log(`✅ Absence marking completed:`, summary);
    return summary;
  } catch (err) {
    console.error("❌ Error in markAbsentEmployees:", err);
    return {
      success: false,
      error: err.message,
      stack: err.stack,
    };
  }
};

/**
 * Auto check-out open attendance sessions at 11:59:59.999 PM on the same local
 * calendar day as check-in.
 */
exports.autoCheckoutOpenSessions = async () => {
  try {
    console.log("🕚 Starting automatic end-of-day check-out for open sessions...");

    const nowIso = new Date().toISOString();
    const PAGE = 200;
    let offset = 0;
    let closedCount = 0;
    let skippedCount = 0;
    const errors = [];

    const locationTzCache = new Map();

    const loadTimeZonesForRows = async (rows) => {
      const ids = [...new Set(rows.map((r) => r.location_id).filter(Boolean))].filter(
        (id) => !locationTzCache.has(id)
      );
      if (ids.length === 0) return;
      const { data: locs, error } = await query(
        `SELECT id, time_zone FROM locations WHERE id = ANY($1)`,
        [ids]
      );
      if (error) {
        console.error("❌ Error loading location time zones for auto check-out:", error);
        ids.forEach((id) => locationTzCache.set(id, DEFAULT_TIME_ZONE));
        return;
      }
      const found = new Set();
      for (const loc of locs || []) {
        found.add(loc.id);
        const tz =
          loc.time_zone && String(loc.time_zone).trim() ? String(loc.time_zone).trim() : DEFAULT_TIME_ZONE;
        locationTzCache.set(loc.id, tz);
      }
      ids.forEach((id) => {
        if (!found.has(id)) locationTzCache.set(id, DEFAULT_TIME_ZONE);
      });
    };

    const timeZoneForRow = (row) => {
      if (!row.location_id) return DEFAULT_TIME_ZONE;
      return locationTzCache.get(row.location_id) || DEFAULT_TIME_ZONE;
    };

    for (;;) {
      const { data: openRows, error: fetchError } = await query(
        `SELECT id, company_id, employee_id, location_id, in_time, local_in_time, out_time, logs, status
         FROM attendance
         WHERE in_time IS NOT NULL AND out_time IS NULL
         ORDER BY in_time ASC
         LIMIT $1 OFFSET $2`,
        [PAGE, offset]
      );

      if (fetchError) {
        console.error("❌ Error fetching open attendance sessions:", fetchError);
        return { success: false, error: fetchError.message };
      }

      if (!openRows || openRows.length === 0) break;

      await loadTimeZonesForRows(openRows);

      for (const row of openRows) {
        try {
          const tz = timeZoneForRow(row);
          if (!shouldAutoCheckoutSession(row.in_time, nowIso, tz, row.local_in_time)) {
            skippedCount++;
            continue;
          }

          const checkoutCtx = getAutoCheckoutOutTime(row.in_time, row.local_in_time, tz);
          const outIso = checkoutCtx.outIso;

          const mergedLogs = {
            ...(row.logs && typeof row.logs === "object" ? row.logs : {}),
            auto_checkout: true,
            auto_checkout_at: nowIso,
            auto_checkout_reason:
              checkoutCtx.source === "stored_local_time"
                ? "Forgot to check out — closed at 11:59 PM on check-in day (stored local time)"
                : "Forgot to check out — closed at 11:59 PM on check-in day",
            auto_checkout_timezone:
              checkoutCtx.source === "stored_local_time"
                ? `offset_ms:${checkoutCtx.offsetMs}`
                : checkoutCtx.timeZone || tz,
            auto_checkout_basis: checkoutCtx.source,
          };

          const autoLocalOut = (() => {
            if (checkoutCtx.offsetMs != null) {
              return "11:59:59 PM";
            }
            try {
              return new Intl.DateTimeFormat("en-US", {
                timeZone: checkoutCtx.timeZone || tz,
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
                hour12: true,
              }).format(new Date(outIso));
            } catch (_) {
              return "11:59:59 PM";
            }
          })();

          const { error: updateError } = await updateOne(
            "attendance",
            {
              out_time: outIso,
              local_out_time: autoLocalOut,
              logs: mergedLogs,
              updated_at: nowIso,
            },
            "id = $1 AND out_time IS NULL",
            [row.id]
          );

          if (updateError) {
            console.error(`❌ Auto check-out failed for attendance ${row.id}:`, updateError);
            errors.push({ attendanceId: row.id, error: updateError.message });
          } else {
            closedCount++;
            console.log(
              `✅ Auto check-out: attendance ${row.id} (employee ${row.employee_id}) → ${outIso} (${checkoutCtx.source})`
            );
          }
        } catch (rowErr) {
          console.error(`❌ Exception auto check-out attendance ${row.id}:`, rowErr);
          errors.push({ attendanceId: row.id, error: rowErr.message });
        }
      }

      if (openRows.length < PAGE) break;
      offset += PAGE;
    }

    const summary = {
      success: true,
      closed: closedCount,
      skippedNotDue: skippedCount,
      errors: errors.length,
      errorDetails: errors.length > 0 ? errors : undefined,
    };

    console.log("✅ Automatic end-of-day check-out completed:", summary);
    return summary;
  } catch (err) {
    console.error("❌ Error in autoCheckoutOpenSessions:", err);
    return {
      success: false,
      error: err.message,
      stack: err.stack,
    };
  }
};

/**
 * Get absence statistics for a date range
 */
exports.getAbsenceStats = async (companyId, startDate, endDate) => {
  try {
    let sql = `SELECT id, employee_id, status, created_at, logs FROM attendance
               WHERE company_id = $1 AND status = $2`;
    const params = [companyId, "absent"];

    if (startDate) {
      params.push(new Date(startDate + "T00:00:00.000Z").toISOString());
      sql += ` AND created_at >= $${params.length}`;
    }
    if (endDate) {
      params.push(new Date(endDate + "T23:59:59.999Z").toISOString());
      sql += ` AND created_at <= $${params.length}`;
    }

    const { data, error } = await query(sql, params);

    if (error) throw error;

    const autoMarked = (data || []).filter((a) => a.logs?.auto_marked === true).length;
    const manuallyMarked = (data || []).length - autoMarked;

    return {
      success: true,
      total: (data || []).length,
      autoMarked,
      manuallyMarked,
    };
  } catch (err) {
    console.error("Error in getAbsenceStats:", err);
    return { success: false, error: err.message };
  }
};
