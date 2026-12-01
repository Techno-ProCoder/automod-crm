const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const analyticsController = require("../../controllers/tier1/analyticsController");

// Apply authentication to all routes
router.use(authenticateToken);

// Get dashboard analytics overview
router.get("/dashboard", 
  requirePermission("analytics", "read"),
  analyticsController.getDashboardAnalytics
);

// Get revenue analytics
router.get("/revenue", 
  requirePermission("analytics", "read"),
  analyticsController.getRevenueAnalytics
);

// Get jobs analytics
router.get("/jobs", 
  requirePermission("analytics", "read"),
  analyticsController.getJobsAnalytics
);

// Get customer analytics
router.get("/customers", 
  requirePermission("analytics", "read"),
  analyticsController.getCustomerAnalytics
);

// Get staff performance analytics
router.get("/staff-performance", 
  requirePermission("analytics", "read"),
  analyticsController.getStaffPerformanceAnalytics
);

// ========================================
// TIER 2 SPECIFIC ANALYTICS ENDPOINTS
// ========================================
// These endpoints are specifically for Tier 2 users and include tier-level validation

// Get dashboard analytics overview for Tier 2 (Area Manager)
router.get("/dashboard/tier2", 
  requirePermission("analytics", "read"),
  analyticsController.getDashboardAnalyticsTier2
);

// Get revenue analytics (Read-only for Tier 2)
router.get("/revenue/tier2", 
  requirePermission("analytics", "read"),
  analyticsController.getRevenueAnalyticsTier2
);

// Get jobs analytics for Tier 2
router.get("/jobs/tier2", 
  requirePermission("analytics", "read"),
  analyticsController.getJobsAnalyticsTier2
);

module.exports = router;
