const express = require('express');
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const {
  requestPasswordReset,
  verifyResetOtp,
  resetPassword,
  changePassword,
  verifyResetToken
} = require('../controllers/passwordResetController');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// Rate limiting for password reset endpoints
const passwordResetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3, // limit each IP to 3 password reset requests per hour
  message: {
    success: false,
    message: 'Too many password reset attempts, please try again later'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

const passwordChangeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // limit each IP to 5 password change attempts per 15 minutes
  message: {
    success: false,
    message: 'Too many password change attempts, please try again later'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Validation middleware
const requestResetValidation = [
  body('email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Please provide a valid email address')
];

const verifyOtpValidation = [
  body('email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Please provide a valid email address'),
  body('otp')
    .notEmpty()
    .isLength({ min: 6, max: 6 })
    .withMessage('Verification code must be 6 digits')
];

const resetPasswordValidation = [
  body('email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Please provide a valid email address'),
  body('token')
    .optional()
    .notEmpty()
    .withMessage('Verification code is required'),
  body('otp')
    .optional()
    .isLength({ min: 6, max: 6 }),
  body()
    .custom((_, { req }) => {
      if (!req.body.token && !req.body.otp) {
        throw new Error('Verification code is required');
      }
      return true;
    }),
  body('password')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
    .withMessage('Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character'),
  body('confirmPassword')
    .custom((value, { req }) => {
      if (value !== req.body.password) {
        throw new Error('Password confirmation does not match password');
      }
      return true;
    })
];

const changePasswordValidation = [
  body('currentPassword')
    .notEmpty()
    .withMessage('Current password is required'),
  body('newPassword')
    .isLength({ min: 8 })
    .withMessage('New password must be at least 8 characters long')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
    .withMessage('New password must contain at least one uppercase letter, one lowercase letter, one number, and one special character'),
  body('confirmPassword')
    .custom((value, { req }) => {
      if (value !== req.body.newPassword) {
        throw new Error('Password confirmation does not match new password');
      }
      return true;
    })
];

// Routes

// POST /password-reset/request - Send OTP email
router.post('/request', passwordResetLimiter, requestResetValidation, requestPasswordReset);

// POST /password-reset/verify-otp - Validate email + OTP
router.post('/verify-otp', passwordResetLimiter, verifyOtpValidation, verifyResetOtp);

// POST /password-reset/reset - Reset password with email + OTP
router.post('/reset', passwordResetLimiter, resetPasswordValidation, resetPassword);

// POST /password-reset/change - Change password (authenticated)
router.post('/change', passwordChangeLimiter, authenticateToken, changePasswordValidation, changePassword);

// GET /password-reset/verify/:token - Verify reset token (F22: add rate limiter)
router.get('/verify/:token', passwordResetLimiter, verifyResetToken);

// Health check endpoint
router.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'Password reset routes are healthy',
    timestamp: new Date().toISOString()
  });
});

module.exports = router;

