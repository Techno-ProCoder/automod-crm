const express = require('express');
const router = express.Router();
const messagesController = require('../../controllers/tier2/messagesController');
const sharedMessagesController = require('../../controllers/shared/messagesSharedController');
const { registerSharedMessageRoutes } = require('../shared/messageRoutes');
const { authenticateToken, requirePermission } = require('../../middleware/auth');

// Apply authentication to all routes
router.use(authenticateToken);

// Get contacts (staff members in the same company)
router.get('/contacts',
	requirePermission("messages", "read"),
	messagesController.getContacts
);

// Get conversation between current user and a contact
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
