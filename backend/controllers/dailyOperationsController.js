const { query, queryOne, insert, update, updateOne, upsert } = require("../utils/pg");
const notificationHelper = require("../utils/notificationHelper");

exports.submitReview = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const {
      job_id, customer_id, rating, feedback,
      service_quality, staff_behaviour, value_for_money
    } = req.body;

    const company_id = companyId || req.body.company_id;
    const location_id = locationId || req.body.location_id;

    if (!company_id || !job_id || !rating) {
      return res.status(400).json({ success: false, message: "Missing required fields" });
    }

    const { data: review, error } = await insert("customer_reviews", {
      company_id,
      location_id,
      job_id,
      customer_id,
      rating,
      feedback,
      service_quality,
      staff_behaviour,
      value_for_money,
      created_at: new Date().toISOString(),
    });

    if (error) throw error;

    if (rating <= 3) {
      const { data: jobRow } = await queryOne("SELECT job_code FROM jobs WHERE id = $1", [job_id]);
      const { data: custRow } = customer_id
        ? await queryOne("SELECT name FROM customers WHERE id = $1", [customer_id])
        : { data: null };

      await notificationHelper.notifyLowReview(
        company_id,
        location_id,
        custRow?.name || "Customer",
        rating,
        jobRow?.job_code || "Unknown Job",
        feedback
      );
    }

    res.status(201).json({ success: true, message: "Review submitted successfully", review });
  } catch (err) {
    console.error("submitReview error:", err);
    res.status(500).json({ success: false, message: "Failed to submit review", error: err.message });
  }
};

exports.submitOpeningSheet = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { report_date, cash_in_hand, stock_items } = req.body;
    const date = report_date || new Date().toISOString().split("T")[0];

    const { error: cashError } = await upsert(
      "daily_cash_reports",
      {
        company_id: companyId,
        location_id: locationId,
        report_date: date,
        opening_cash: cash_in_hand,
        created_by: userId,
        updated_at: new Date().toISOString(),
      },
      ["company_id", "location_id", "report_date"]
    );

    if (cashError) throw cashError;

    if (stock_items && Array.isArray(stock_items)) {
      for (const item of stock_items) {
        await upsert(
          "daily_stock_reports",
          {
            company_id: companyId,
            location_id: locationId,
            report_date: date,
            sku_id: item.sku_id,
            sku_name: item.sku_name,
            opening_qty: item.qty,
            is_electrical: item.is_electrical || false,
            created_by: userId,
            updated_at: new Date().toISOString(),
          },
          ["company_id", "location_id", "report_date", "sku_id"]
        );
      }
    }

    res.json({ success: true, message: "Opening sheet submitted successfully" });
  } catch (err) {
    console.error("submitOpeningSheet error:", err);
    res.status(500).json({ success: false, message: "Failed to submit opening sheet", error: err.message });
  }
};

exports.submitClosingSheet = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { report_date, closing_cash, cash_punched, stock_items } = req.body;
    const date = report_date || new Date().toISOString().split("T")[0];
    const cashDiscrepancy = (closing_cash || 0) - (cash_punched || 0);

    const { error: cashError } = await upsert(
      "daily_cash_reports",
      {
        company_id: companyId,
        location_id: locationId,
        report_date: date,
        closing_cash,
        cash_punched,
        cash_in_hand: closing_cash,
        discrepancy: cashDiscrepancy,
        created_by: userId,
        updated_at: new Date().toISOString(),
      },
      ["company_id", "location_id", "report_date"]
    );

    if (cashError) throw cashError;

    if (Math.abs(cashDiscrepancy) > 10) {
      await notificationHelper.notifyCashDiscrepancy(
        companyId, locationId, closing_cash, cash_punched, cashDiscrepancy
      );
    }
    if (closing_cash > 10000) {
      await notificationHelper.notifyCashSkimAlert(companyId, locationId, closing_cash);
    }

    if (stock_items && Array.isArray(stock_items)) {
      for (const item of stock_items) {
        const stockDiscrepancy = item.discrepancy !== undefined ? item.discrepancy : 0;
        await upsert(
          "daily_stock_reports",
          {
            company_id: companyId,
            location_id: locationId,
            report_date: date,
            sku_id: item.sku_id,
            sku_name: item.sku_name,
            closing_qty: item.closing_qty,
            discrepancy: stockDiscrepancy,
            is_electrical: item.is_electrical || false,
            created_by: userId,
            updated_at: new Date().toISOString(),
          },
          ["company_id", "location_id", "report_date", "sku_id"]
        );

        if (Math.abs(stockDiscrepancy) > 0 && item.is_electrical) {
          await notificationHelper.notifyStockMismatch(
            companyId, locationId, item.sku_name, item.opening_qty, item.closing_qty, stockDiscrepancy
          );
        }
      }
    }

    res.json({ success: true, message: "Closing sheet submitted successfully" });
  } catch (err) {
    console.error("submitClosingSheet error:", err);
    res.status(500).json({ success: false, message: "Failed to submit closing sheet", error: err.message });
  }
};

exports.checkYellowTowels = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;

    const { data: location, error } = await queryOne(
      "SELECT yellow_towels_last_replaced FROM locations WHERE id = $1",
      [locationId]
    );

    if (error) throw error;

    const lastReplaced = location?.yellow_towels_last_replaced
      ? new Date(location.yellow_towels_last_replaced)
      : null;
    let isExpired = false;
    let daysSince = 0;

    if (lastReplaced) {
      daysSince = Math.ceil(Math.abs(new Date() - lastReplaced) / (1000 * 60 * 60 * 24));
      if (daysSince > 30) isExpired = true;
    } else {
      isExpired = true;
    }

    if (isExpired) {
      await notificationHelper.notifyYellowTowelsExpiry(
        companyId,
        locationId,
        `Yellow towels need replacement. Last replaced: ${lastReplaced ? lastReplaced.toLocaleDateString() : "Never"} (${daysSince} days ago)`
      );
    }

    res.json({ success: true, isExpired, daysSince });
  } catch (err) {
    console.error("checkYellowTowels error:", err);
    res.status(500).json({ success: false, message: "Failed to check yellow towels", error: err.message });
  }
};

exports.markYellowTowelsReplaced = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;

    const { error } = await update(
      "locations",
      { yellow_towels_last_replaced: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [locationId, companyId]
    );

    if (error) throw error;
    res.json({ success: true, message: "Yellow towels marked as replaced" });
  } catch (err) {
    console.error("markYellowTowelsReplaced error:", err);
    res.status(500).json({ success: false, message: "Failed to update yellow towels", error: err.message });
  }
};
