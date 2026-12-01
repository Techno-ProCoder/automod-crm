const express = require("express");
const router = express.Router();
const { queryOne } = require("../utils/pg");
const { authenticateToken } = require("../middleware/auth");

router.get("/", authenticateToken, async (req, res) => {
  try {
    const companyId = req.user.companyId;
    if (!companyId) {
      return res.json({
        success: true,
        locale: { country_code: "US", currency: "USD" },
      });
    }

    const { data: company, error } = await queryOne(
      `SELECT country_code, currency FROM companies WHERE id = $1`,
      [companyId]
    );

    if (error || !company) {
      return res.json({
        success: true,
        locale: { country_code: "US", currency: "USD" },
      });
    }

    res.json({
      success: true,
      locale: {
        country_code: company.country_code || "US",
        currency: company.currency || "USD",
      },
    });
  } catch (err) {
    console.error("Error fetching company locale:", err);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

module.exports = router;
