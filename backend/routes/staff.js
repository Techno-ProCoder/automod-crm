const express = require("express");
const router = express.Router();
const staffController = require("../controllers/staffController");
const { authenticateToken } = require("../middleware/auth");

// Apply authentication middleware to all routes
router.use(authenticateToken);

router.get("/", staffController.getAllStaff);
router.post("/", staffController.createStaff);
router.put("/:id", staffController.updateStaff);
router.patch("/:id/status", staffController.setStaffEmploymentStatus);
router.delete("/:id", staffController.deleteStaff);

module.exports = router;