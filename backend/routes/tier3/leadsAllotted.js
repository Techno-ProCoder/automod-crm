const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../../middleware/auth");
const leadsAllottedController = require("../../controllers/tier2/leadsAllottedController");

router.use(authenticateToken);

router.get("/leads/match-phone", leadsAllottedController.matchLeadByPhone);
router.get("/performance", leadsAllottedController.getMyLeadPerformance);

router.get("/leads", leadsAllottedController.getLeads);
router.get("/followups", leadsAllottedController.listPendingFollowups);
router.get("/leads/:id", leadsAllottedController.getLeadById);
router.patch("/leads/:id", leadsAllottedController.updateLead);
router.get("/leads/:id/history", leadsAllottedController.getLeadHistory);
router.get("/leads/:id/followups", leadsAllottedController.getLeadFollowups);
router.post("/leads/:id/followups", leadsAllottedController.createFollowup);
router.patch("/followups/:followupId", leadsAllottedController.updateFollowupStatus);
router.post("/leads/:id/notes", leadsAllottedController.addLeadNote);
router.post("/leads/:id/followups/:followupId/send-email", leadsAllottedController.sendFollowupMeetingEmail);
router.put("/leads/:id/status", leadsAllottedController.updateLeadStatus);
router.get("/stats", leadsAllottedController.getStats);
router.get("/check-conversion", leadsAllottedController.checkConversion);

module.exports = router;
