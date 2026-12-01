const { query, queryOne, insert, updateOne, remove } = require("../../utils/pg");

const BOOKING_EMBED_SQL = `
  b.*,
  json_build_object('id', c.id, 'name', c.name, 'email', c.email, 'phone', c.phone) AS customers,
  json_build_object('id', v.id, 'plate', v.plate, 'model', v.model, 'year', v.year, 'color', v.color) AS vehicles`;

const BOOKING_FROM = `
  FROM bookings b
  LEFT JOIN customers c ON c.id = b.contact_id
  LEFT JOIN vehicles v ON v.id = b.vehicle_id`;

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
  };
}

exports.getBookings = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { status } = req.query;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: "Location not assigned. Please contact your administrator to assign you to a location.",
        error: "MISSING_LOCATION_ASSIGNMENT",
      });
    }

    let sql = `SELECT ${BOOKING_EMBED_SQL} ${BOOKING_FROM}
      WHERE b.company_id = $1 AND b.location_id = $2`;
    const params = [companyId, locationId];
    let idx = 3;
    if (status) {
      sql += ` AND b.status = $${idx++}`;
      params.push(status);
    }
    sql += ` ORDER BY b.date ASC, b.time_slot ASC`;

    const { data: bookings, error } = await query(sql, params);
    if (error) throw error;

    const processedBookings = await Promise.all(
      (bookings || []).map((b) => enrichBookingWithServiceNames(b, companyId))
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

exports.getWaitlist = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: "Location not assigned. Please contact your administrator to assign you to a location.",
        error: "MISSING_LOCATION_ASSIGNMENT",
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
      (waitlist || []).map((b) => enrichBookingWithServiceNames(b, companyId))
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

exports.moveFromWaitlist = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { waitlist_id } = req.body;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: "Location not assigned. Please contact your administrator to assign you to a location.",
        error: "MISSING_LOCATION_ASSIGNMENT",
      });
    }

    if (!waitlist_id) {
      return res.status(400).json({
        success: false,
        message: "Waitlist ID is required",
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
        message: "Waitlist entry not found",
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
      booking: data,
    });
  } catch (err) {
    console.error("Error in moveFromWaitlist:", err);
    res.status(500).json({
      success: false,
      message: "Failed to move booking from waitlist",
      error: err.message,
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
        error: "MISSING_LOCATION_ASSIGNMENT",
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
      booked: data.filter((b) => b.status === "booked").length,
      waitlisted: data.filter((b) => b.status === "waitlisted").length,
      cancelled: data.filter((b) => b.status === "cancelled").length,
      completed: data.filter((b) => b.status === "completed").length,
    };

    res.json({
      success: true,
      stats,
    });
  } catch (err) {
    console.error("Error in getBookingStats:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch booking statistics",
      error: err.message,
    });
  }
};

exports.createBooking = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { contact_id, vehicle_id, services, date, time_slot, notes, status = "booked" } = req.body;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: "Location not assigned. Please contact your administrator to assign you to a location.",
        error: "MISSING_LOCATION_ASSIGNMENT",
      });
    }

    if (!contact_id || !vehicle_id || !date || !time_slot) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields: contact_id, vehicle_id, date, and time_slot are required",
      });
    }

    const { data, error } = await insert("bookings", {
      company_id: companyId,
      location_id: locationId,
      contact_id,
      vehicle_id,
      services: services || [],
      date,
      time_slot,
      notes: notes || null,
      status,
      created_at: new Date().toISOString(),
    });

    if (error) throw error;

    const { data: enriched } = await queryOne(
      `SELECT ${BOOKING_EMBED_SQL} ${BOOKING_FROM} WHERE b.id = $1`,
      [data.id]
    );

    res.status(201).json({
      success: true,
      message: "Booking created successfully",
      booking: enriched || data,
    });
  } catch (err) {
    console.error("Error in createBooking:", err);
    res.status(500).json({
      success: false,
      message: "Failed to create booking",
      error: err.message,
    });
  }
};
