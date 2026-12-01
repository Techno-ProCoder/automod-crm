/** Register shared message routes (unread counts, groups, mark read) on a tier messages router. */
function registerSharedMessageRoutes(router, { authenticateToken, requirePermission, sharedController }) {
  router.get(
    "/unread-count",
    requirePermission("messages", "read"),
    sharedController.getUnreadCounts
  );
  router.patch(
    "/conversation/:contactId/read",
    requirePermission("messages", "update"),
    sharedController.markConversationRead
  );
  router.get(
    "/groups",
    requirePermission("messages", "read"),
    sharedController.getGroups
  );
  router.post(
    "/groups",
    requirePermission("messages", "create"),
    sharedController.createGroup
  );
  router.get(
    "/groups/:groupId/info",
    requirePermission("messages", "read"),
    sharedController.getGroupInfo
  );
  router.post(
    "/groups/:groupId/members",
    requirePermission("messages", "update"),
    sharedController.addGroupMembers
  );
  router.delete(
    "/groups/:groupId/members/:memberStaffId",
    requirePermission("messages", "update"),
    sharedController.removeGroupMember
  );
  router.get(
    "/groups/:groupId/messages",
    requirePermission("messages", "read"),
    sharedController.getGroupConversation
  );
  router.post(
    "/groups/:groupId/send",
    requirePermission("messages", "create"),
    sharedController.sendGroupMessageHandler
  );
  router.patch(
    "/groups/:groupId/read",
    requirePermission("messages", "update"),
    sharedController.markGroupRead
  );
}

module.exports = { registerSharedMessageRoutes };
