const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const leadsAllottedController = require("../../controllers/tier1/leadsAllottedController");

// Apply authentication to all routes
router.use(authenticateToken);

// Meta API - direct fetch (define before /leads/:id to avoid matching "meta" as id)
router.get("/meta/leads",
  requirePermission("sales", "read"),
  leadsAllottedController.getMetaLeads
);

router.get("/meta/insights",
  requirePermission("sales", "read"),
  leadsAllottedController.getMetaInsights
);

router.get("/meta/connection-test",
  requirePermission("sales", "read"),
  leadsAllottedController.testMetaConnection
);

// Get all leads
router.get("/leads", 
  requirePermission("sales", "read"),
  leadsAllottedController.getLeads
);

router.get(
  "/leads/match-phone",
  requirePermission("sales", "read"),
  leadsAllottedController.matchLeadByPhone
);

router.get(
  "/performance",
  requirePermission("sales", "read"),
  leadsAllottedController.getMyLeadPerformance
);

/** Pending follow-ups dashboard (must stay above /leads/:id so "followups" is never captured as a lead UUID). */
router.get("/followups",
  requirePermission("sales", "read"),
  leadsAllottedController.listPendingFollowups
);

// Get lead by ID
router.get("/leads/:id", 
  requirePermission("sales", "read"),
  leadsAllottedController.getLeadById
);

router.patch("/leads/:id",
  requirePermission("sales", "update"),
  leadsAllottedController.updateLead
);

// Get lead activity history
router.get("/leads/:id/history", 
  requirePermission("sales", "read"),
  leadsAllottedController.getLeadHistory
);

// Follow-ups for a lead
router.get("/leads/:id/followups",
  requirePermission("sales", "read"),
  leadsAllottedController.getLeadFollowups
);

router.post("/leads/:id/followups",
  requirePermission("sales", "update"),
  leadsAllottedController.createFollowup
);

router.patch("/followups/:followupId",
  requirePermission("sales", "update"),
  leadsAllottedController.updateFollowupStatus
);

router.post("/leads/:id/notes",
  requirePermission("sales", "update"),
  leadsAllottedController.addLeadNote
);

router.post("/leads/:id/followups/:followupId/send-email",
  requirePermission("sales", "update"),
  leadsAllottedController.sendFollowupMeetingEmail
);

// Create a manual lead
router.post("/leads",
  requirePermission("sales", "create"),
  leadsAllottedController.createLead
);

// Import new Meta leadgen + conversations into CRM (Leads allotted / Meta dashboard)
router.post("/leads/sync-from-meta",
  requirePermission("sales", "create"),
  leadsAllottedController.syncLeadsFromMeta
);

// Sync leads from Meta & Google Ads
router.post("/leads/sync", 
  requirePermission("sales", "create"),
  leadsAllottedController.syncLeads
);

// Assign leads to team members
router.post("/leads/assign", 
  requirePermission("sales", "update"),
  leadsAllottedController.assignLeads
);

// Update lead status
router.put("/leads/:id/status", 
  requirePermission("sales", "update"),
  leadsAllottedController.updateLeadStatus
);

// Get team members for assignment
router.get("/team-members", 
  requirePermission("sales", "read"),
  leadsAllottedController.getTeamMembers
);

// Get sales statistics
router.get("/stats", 
  requirePermission("sales", "read"),
  leadsAllottedController.getStats
);

// Check for conversion
router.get("/check-conversion", 
  requirePermission("sales", "read"),
  leadsAllottedController.checkConversion
);

module.exports = router;

