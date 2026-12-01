const express = require('express');
const router = express.Router();
const {
  getAllUsers,
  getAllStaff,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  getUserStatsByTier,
  assignUserToCompany,
  getPendingUsers,
  fixStaffUserIds,
  changeUserPassword
} = require('../../controllers/tier0/userManagementController');
const { protect, restrictTo } = require('../../middleware/auth');

// Apply authentication and tier 0 restriction to all routes
router.use(protect);
router.use(restrictTo(0));

// Routes
router.get('/stats/by-tier', getUserStatsByTier);
router.get('/pending', getPendingUsers);

router.route('/')
  .get(getAllUsers)
  .post(createUser);

router.get('/staff', getAllStaff);

router.route('/:id')
  .get(getUserById)
  .put(updateUser)
  .delete(deleteUser);

router.put('/:id/assign', assignUserToCompany);
router.put('/:id/change-password', changeUserPassword);
router.post('/fix-staff-user-ids', fixStaffUserIds);

module.exports = router;
