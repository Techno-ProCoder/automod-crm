const express = require("express");
const router = express.Router();
const customersController = require("../controllers/customersController");
const { authenticateToken } = require("../middleware/auth");

router.use(authenticateToken);

router.get("/", customersController.getAllCustomers);
router.get("/search", customersController.searchCustomers);
router.get("/:id", customersController.getCustomerById);
router.post("/", customersController.createCustomer);
router.put("/:id", customersController.updateCustomer);
router.delete("/:id", customersController.deleteCustomer);

module.exports = router;