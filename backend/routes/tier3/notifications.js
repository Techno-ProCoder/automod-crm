const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../../middleware/auth');
// Use tier1 controller for consistent notification handling across all tiers
const notificationsController = require('../../controllers/tier1/notificationsController');

// Apply authentication to all routes
router.use(authenticateToken);

// Get all notifications (no permission check needed - authentication is enough)
router.get('/', notificationsController.getNotifications);

// Get notification statistics
router.get('/stats', notificationsController.getNotificationStats);

// Get unread count
router.get('/unread-count', notificationsController.getUnreadCount);

// Mark notification as read
router.patch('/:id/read', notificationsController.markAsRead);

// Mark all notifications as read
router.patch('/mark-all-read', notificationsController.markAllAsRead);

// Delete notification
router.delete('/:id', notificationsController.deleteNotification);

module.exports = router;

