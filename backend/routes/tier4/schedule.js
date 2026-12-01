const express = require('express');
const router = express.Router();
const {
  getBookings,
  getWaitlist,
  moveFromWaitlist,
  getBookingStats,
  createBooking
} = require('../../controllers/tier4/scheduleController');

// Apply authentication middleware for all routes
const { authenticateToken } = require('../../middleware/auth');

// All routes require authentication
router.use(authenticateToken);

// Booking routes
router.get('/bookings', getBookings);
router.post('/bookings', createBooking);
router.get('/waitlist', getWaitlist);
router.post('/move-from-waitlist', moveFromWaitlist);
router.get('/stats', getBookingStats);

module.exports = router;
