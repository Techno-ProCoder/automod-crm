const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const offersController = require("../../controllers/tier1/offersController");

router.use(authenticateToken);

// Offer definitions CRUD
router.get(
  "/",
  requirePermission("offers", "read"),
  offersController.getOffers
);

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

// Customer offers – define before /:id so "customer" is not taken as id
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
  requirePermission("offers", "create"),
  offersController.grantOfferToCustomer
);

router.post(
  "/use/:customerOfferId",
  requirePermission("offers", "update"),
  offersController.useCustomerOffer
);

router.get(
  "/:id",
  requirePermission("offers", "read"),
  offersController.getOfferById
);

router.post(
  "/",
  requirePermission("offers", "create"),
  offersController.createOffer
);

router.put(
  "/:id",
  requirePermission("offers", "update"),
  offersController.updateOffer
);

router.delete(
  "/:id",
  requirePermission("offers", "delete"),
  offersController.deleteOffer
);

module.exports = router;
