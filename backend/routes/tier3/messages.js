const express = require('express');
const router = express.Router();
const {
  getContacts,
  getConversation,
  sendMessage,
  markAsRead
} = require('../../controllers/tier3/messagesController');
const sharedMessagesController = require('../../controllers/shared/messagesSharedController');
const { registerSharedMessageRoutes } = require('../shared/messageRoutes');

// Apply authentication middleware for all routes
const { authenticateToken, requirePermission } = require('../../middleware/auth');

// All routes require authentication
router.use(authenticateToken);

// Messages routes
router.get('/contacts', requirePermission("messages", "read"), getContacts);
router.get('/conversation/:contactId', requirePermission("messages", "read"), getConversation);
router.post('/send', requirePermission("messages", "create"), sendMessage);

registerSharedMessageRoutes(router, {
  authenticateToken,
  requirePermission,
  sharedController: sharedMessagesController,
});

router.patch('/:messageId/read', requirePermission("messages", "update"), markAsRead);

module.exports = router;

