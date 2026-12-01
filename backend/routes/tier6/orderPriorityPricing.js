const express = require("express");
const router = express.Router();
const { authenticateToken, restrictTo } = require("../../middleware/auth");
const controller = require("../../controllers/tier6/orderPriorityPricingController");

router.use(authenticateToken);
router.use(restrictTo(6));

router.get("/", controller.getAllPricing);
router.post("/", controller.upsertPricing);
router.patch("/:id/toggle", controller.toggleActive);
router.delete("/:id", controller.deletePricing);

module.exports = router;
