const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const metaController = require("../../controllers/tier1/metaController");

router.use(authenticateToken);

router.get("/dashboard-bundle", requirePermission("sales", "read"), metaController.getDashboardBundle);
router.get("/overview", requirePermission("sales", "read"), metaController.getOverview);
router.get("/connection-test", requirePermission("sales", "read"), metaController.testConnection);
router.get("/user-profile", requirePermission("sales", "read"), metaController.getUserProfile);
router.get("/pages", requirePermission("sales", "read"), metaController.getPages);
router.get("/page-details", requirePermission("sales", "read"), metaController.getPageDetails);
router.get("/page-posts", requirePermission("sales", "read"), metaController.getPagePosts);
router.get("/page-insights", requirePermission("sales", "read"), metaController.getPageInsights);
router.get("/ad-account", requirePermission("sales", "read"), metaController.getAdAccount);
router.get("/campaigns", requirePermission("sales", "read"), metaController.getCampaigns);
router.get("/adsets", requirePermission("sales", "read"), metaController.getAdSets);
router.get("/ads", requirePermission("sales", "read"), metaController.getAds);
router.get("/ad-insights", requirePermission("sales", "read"), metaController.getAdInsights);
router.get("/leads", requirePermission("sales", "read"), metaController.getLeads);
router.get("/leads/ad/:adId", requirePermission("sales", "read"), metaController.getAdLeads);
router.get("/leads/campaign/:campaignId", requirePermission("sales", "read"), metaController.getCampaignLeads);
router.get("/conversations/:id/messages", requirePermission("sales", "read"), metaController.getConversationMessages);
router.get("/pixel", requirePermission("sales", "read"), metaController.getPixel);

module.exports = router;
