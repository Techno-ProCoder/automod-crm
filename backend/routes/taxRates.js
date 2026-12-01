const express = require('express');
const router = express.Router();
const taxRatesController = require('../controllers/taxRatesController');
const { authenticateToken } = require('../middleware/auth');

router.use(authenticateToken);

router.get('/', taxRatesController.getTaxRates);
router.post('/', taxRatesController.createTaxRate);
router.put('/:id', taxRatesController.updateTaxRate);
router.delete('/:id', taxRatesController.deleteTaxRate);

module.exports = router;
