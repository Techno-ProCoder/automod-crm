const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middleware/auth");
const pushController = require("../controllers/pushController");

router.get("/vapid-public-key", authenticateToken, pushController.getPublicKey);

router.post("/subscribe", authenticateToken, pushController.subscribe);

router.delete("/subscribe", authenticateToken, pushController.unsubscribe);

module.exports = router;
