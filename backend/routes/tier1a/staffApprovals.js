const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const controller = require("../../controllers/tier1a/staffApprovalsController");

router.use(authenticateToken);

// Get all pending staff approvals
router.get("/pending",
  requirePermission("staff", "read"),
  controller.getPendingApprovals
);

// Approve a staff update request
router.put("/:id/approve",
  requirePermission("staff", "update"),
  controller.approveStaffUpdate
);

// Reject a staff update request
router.put("/:id/reject",
  requirePermission("staff", "update"),
  controller.rejectStaffUpdate
);

module.exports = router;




