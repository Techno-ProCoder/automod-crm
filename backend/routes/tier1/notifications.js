const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const notificationsController = require("../../controllers/tier1/notificationsController");

// Apply authentication to all routes
router.use(authenticateToken);

// Get all notifications
router.get("/", 
  requirePermission("notifications", "read"),
  notificationsController.getNotifications
);

// Get notification statistics
router.get("/stats", 
  requirePermission("notifications", "read"),
  notificationsController.getNotificationStats
);

// Get unread count
router.get("/unread-count", 
  requirePermission("notifications", "read"),
  notificationsController.getUnreadCount
);

// Get notification types (for frontend reference)
router.get("/types", 
  requirePermission("notifications", "read"),
  notificationsController.getNotificationTypes
);

// Create new notification
router.post("/", 
  requirePermission("notifications", "create"),
  notificationsController.createNotification
);

// Create system notification
router.post("/system", 
  requirePermission("notifications", "create"),
  notificationsController.createSystemNotification
);

// Create test notifications (for development)
router.post("/test", 
  requirePermission("notifications", "create"),
  notificationsController.createTestNotifications
);

// Mark notification as read
router.patch("/:id/read", 
  requirePermission("notifications", "update"),
  notificationsController.markAsRead
);

// Mark all notifications as read
router.patch("/mark-all-read", 
  requirePermission("notifications", "update"),
  notificationsController.markAllAsRead
);

// Cleanup old notifications (admin only)
router.post("/cleanup", 
  requirePermission("notifications", "delete"),
  notificationsController.cleanupNotifications
);

// Delete notification
router.delete("/:id", 
  requirePermission("notifications", "delete"),
  notificationsController.deleteNotification
);

// Get notification settings
router.get("/settings", 
  requirePermission("notifications", "read"),
  notificationsController.getNotificationSettings
);

// Save notification settings
router.post("/settings", 
  requirePermission("notifications", "update"),
  notificationsController.saveNotificationSettings
);

module.exports = router;
