const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const profileController = require("../../controllers/tier1/profileController");

// Apply authentication to all routes
router.use(authenticateToken);

// Get user profile
router.get("/", 
  requirePermission("profile", "read"),
  profileController.getProfile
);

// Update user profile
router.put("/", 
  requirePermission("profile", "update"),
  profileController.updateProfile
);

// Change password
router.put("/change-password", 
  requirePermission("profile", "update"),
  profileController.changePassword
);

// Update last login
router.patch("/last-login", 
  requirePermission("profile", "update"),
  profileController.updateLastLogin
);

// Get activity log
router.get("/activity-log", 
  requirePermission("profile", "read"),
  profileController.getActivityLog
);

// Get profile statistics
router.get("/stats", 
  requirePermission("profile", "read"),
  profileController.getProfileStats
);

module.exports = router;




