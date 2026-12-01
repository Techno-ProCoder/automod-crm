const express = require('express');
const router = express.Router();
const {
  getSchedule,
  createSchedule,
  updateSchedule,
  deleteSchedule,
  getBookings,
  createBooking,
  getWaitlist,
  moveFromWaitlist,
  getBookingStats
} = require('../../controllers/tier3/scheduleController');

// Apply authentication middleware for all routes
const { authenticateToken } = require('../../middleware/auth');

// All routes require authentication
router.use(authenticateToken);

// Schedule routes
router.get('/', getSchedule);
router.post('/', createSchedule);
router.put('/:id', updateSchedule);
router.delete('/:id', deleteSchedule);

// Booking routes
router.get('/bookings', getBookings);
router.post('/bookings', createBooking);
router.get('/waitlist', getWaitlist);
router.post('/move-from-waitlist', moveFromWaitlist);
router.get('/stats', getBookingStats);

module.exports = router;

