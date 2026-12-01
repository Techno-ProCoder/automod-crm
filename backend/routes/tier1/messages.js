
const express = require('express');
const router = express.Router();
const { authenticateToken, requirePermission } = require('../../middleware/auth');
const messagesController = require('../../controllers/tier1/messagesController');
const sharedMessagesController = require('../../controllers/shared/messagesSharedController');
const { registerSharedMessageRoutes } = require('../shared/messageRoutes');

// Apply authentication to all routes
router.use(authenticateToken);

// Get contacts (staff list)
router.get('/contacts', 
  requirePermission("messages", "read"),
  messagesController.getContacts
);

// Get conversation with a contact
router.get('/conversation/:contactId', 
  requirePermission("messages", "read"),
  messagesController.getConversation
);

// Send a message
router.post('/send', 
  requirePermission("messages", "create"),
  messagesController.sendMessage
);

registerSharedMessageRoutes(router, {
  authenticateToken,
  requirePermission,
  sharedController: sharedMessagesController,
});

module.exports = router;
