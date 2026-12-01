const express = require("express");
const router = express.Router();
const { getAllJobs, getJobById } = require("../../controllers/tier7/jobsController");
const { authenticateToken } = require("../../middleware/auth");

router.use(authenticateToken);

router.get("/", getAllJobs);
router.get("/:id", getJobById);

module.exports = router;
