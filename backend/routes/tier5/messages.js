const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const messagesController = require("../../controllers/tier5/messagesController");
const sharedMessagesController = require("../../controllers/shared/messagesSharedController");
const { registerSharedMessageRoutes } = require("../shared/messageRoutes");

// Apply authentication to all routes
router.use(authenticateToken);

// Get contacts for messaging (location-restricted)
router.get("/contacts", 
  requirePermission("messages", "read"),
  messagesController.getContacts
);

// Get conversation with specific contact
router.get("/conversation/:contactId", 
  requirePermission("messages", "read"),
  messagesController.getConversation
);

// Send message
router.post("/send", 
  requirePermission("messages", "create"),
  messagesController.sendMessage
);

registerSharedMessageRoutes(router, {
  authenticateToken,
  requirePermission,
  sharedController: sharedMessagesController,
});

// Mark single message as read (after shared routes to avoid /groups collision)
router.patch("/:messageId/read", 
  requirePermission("messages", "update"),
  messagesController.markAsRead
);

module.exports = router;





































