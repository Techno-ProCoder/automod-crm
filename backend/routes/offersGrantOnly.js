/**
 * Offers routes for Tier 2, 3, 4: read offers, read customer offers, grant, use.
 * Only Tier 1/1A can create/update/delete offer definitions (via tier1/offers).
 */
const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../middleware/auth");
const offersController = require("../controllers/tier1/offersController");

router.use(authenticateToken);

router.get("/", requirePermission("offers", "read"), offersController.getOffers);

router.get(
  "/categories/list",
  requirePermission("offers", "read"),
  (req, res) => {
    res.json({
      success: true,
      categories: [
        { value: "free_service", label: "Free service (e.g. car wash)" },
        { value: "discount_percent", label: "Discount (%)" },
        { value: "discount_fixed", label: "Discount (fixed amount)" },
        { value: "other", label: "Other" }
      ]
    });
  }
);

router.get(
  "/customer/:customerId",
  requirePermission("offers", "read"),
  offersController.getCustomerOffers
);

router.get(
  "/job/:jobId/redemptions",
  requirePermission("offers", "read"),
  offersController.getOfferRedemptionsForJob
);

router.get(
  "/job/:jobId/rewards",
  requirePermission("offers", "read"),
  offersController.getOfferRewardsForJob
);

router.post(
  "/grant",
  requirePermission("offer_grant", "create"),
  offersController.grantOfferToCustomer
);

router.post(
  "/use/:customerOfferId",
  requirePermission("offer_grant", "update"),
  offersController.useCustomerOffer
);

module.exports = router;
