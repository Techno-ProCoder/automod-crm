const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../middleware/auth");
const dailyOperationsController = require("../controllers/dailyOperationsController");

// Apply authentication to all routes
router.use(authenticateToken);

// ==========================================
// REVIEWS
// ==========================================
// Submit review (Staff can submit on behalf of customer, or customer portal if public route needed)
router.post("/reviews", 
  requirePermission("reviews", "create"), // Permissions need to be added to DB if not exists
  dailyOperationsController.submitReview
);

// ==========================================
// DAILY REPORTS
// ==========================================
// Submit Opening Sheet
router.post("/opening-sheet", 
  requirePermission("reports", "create"),
  dailyOperationsController.submitOpeningSheet
);

// Submit Closing Sheet
router.post("/closing-sheet", 
  requirePermission("reports", "create"),
  dailyOperationsController.submitClosingSheet
);

// ==========================================
// YELLOW TOWELS
// ==========================================
// Check status
router.get("/yellow-towels", 
  requirePermission("inventory", "read"),
  dailyOperationsController.checkYellowTowels
);

// Mark as replaced
router.post("/yellow-towels/replaced", 
  requirePermission("inventory", "update"),
  dailyOperationsController.markYellowTowelsReplaced
);

module.exports = router;
