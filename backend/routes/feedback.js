const express = require("express");
const router = express.Router();
const {
  authenticateToken,
  protect,
  restrictTo,
} = require("../middleware/auth");
const feedbackController = require("../controllers/feedbackController");

// All routes require authentication
router.use(authenticateToken);

// Create feedback (all authenticated tiers)
router.post("/feedback", feedbackController.createFeedback);

// Get current user's feedback tickets
router.get("/feedback/my", feedbackController.getMyFeedback);

// Tier 0 admin feedback management
router.use("/tier0/feedback", protect, restrictTo(0));

router.get(
  "/tier0/feedback",
  feedbackController.getAllFeedbackForAdmin
);

router.get(
  "/tier0/feedback/:id",
  feedbackController.getFeedbackByIdForAdmin
);

router.patch(
  "/tier0/feedback/:id",
  feedbackController.updateFeedbackForAdmin
);

module.exports = router;

