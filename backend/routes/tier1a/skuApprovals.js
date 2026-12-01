const express = require('express');
const router = express.Router();
const { authenticateToken, restrictTo } = require('../../middleware/auth');
const controller = require('../../controllers/tier1a/skuApprovalsController');

router.use(authenticateToken);
router.use(restrictTo(11)); // Tier 1A only

router.get('/pending', controller.getPendingSkuApprovals);
router.post('/:id/approve', controller.approveSkuPriceDiscount);
router.post('/:id/reject', controller.rejectSkuPriceDiscount);

module.exports = router;
