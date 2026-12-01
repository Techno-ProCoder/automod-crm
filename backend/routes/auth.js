const express = require('express');
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const { queryOne, updateOne } = require('../utils/pg');
const {
  signup,
  login,
  logout,
  getProfile,
  refreshToken
} = require('../controllers/authController');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// Rate limiting for auth endpoints - more lenient in development
const isDevelopment = process.env.NODE_ENV !== 'production';

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: isDevelopment ? 100 : 20, // More lenient in development
  message: {
    success: false,
    message: 'Too many authentication attempts, please try again later'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: isDevelopment ? 200 : 10,
  message: {
    success: false,
    message: 'Too many login attempts, please try again later'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Validation middleware
const signupValidation = [
  body('firstName')
    .trim()
    .isLength({ min: 1, max: 50 })
    .withMessage('First name must be between 1 and 50 characters'),
  body('lastName')
    .trim()
    .isLength({ min: 1, max: 50 })
    .withMessage('Last name must be between 1 and 50 characters'),
  body('email')
    .isEmail()
    // Canonicalization handled centrally by utils/emailNormalize in the controller.
    .withMessage('Please provide a valid email address'),
  body('phone')
    .isMobilePhone()
    .withMessage('Please provide a valid phone number'),
  body('businessName')
    .optional()
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('Business name must be between 1 and 100 characters'),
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
    }),
  body('agreeToTerms')
    .isBoolean()
    .custom(value => {
      if (!value) {
        throw new Error('You must agree to the terms and conditions');
      }
      return true;
    })
];

const loginValidation = [
  body('email')
    .isEmail()
    // Canonicalization (Gmail dot/+tag stripping) is handled centrally by
    // utils/emailNormalize in the controller, so we only validate format here.
    .withMessage('Please provide a valid email address'),
  body('password')
    .notEmpty()
    .withMessage('Password is required')
];

// Routes

// POST /auth/signup - User registration
router.post('/signup', authLimiter, signupValidation, signup);

// POST /auth/login - User login
router.post('/login', loginLimiter, loginValidation, login);

// POST /auth/logout - User logout (requires authentication)
router.post('/logout', authenticateToken, logout);

// GET /auth/profile - Get current user profile (requires authentication)
router.get('/profile', authenticateToken, getProfile);

// POST /auth/refresh - Refresh access token (F21: add rate limiter)
router.post('/refresh', authLimiter, refreshToken);

// GET /auth/verify-email/:token - Email verification (3B)
router.get('/verify-email/:token', authLimiter, async (req, res) => {
  try {
    const { token } = req.params;
    if (!token) {
      return res.status(400).json({ success: false, message: 'Verification token required' });
    }
    const { data: user, error } = await queryOne(
      `SELECT id, email_verified FROM users WHERE email_verification_token = $1`,
      [token]
    );

    if (error || !user) {
      return res.status(400).json({ success: false, message: 'Invalid or expired verification token' });
    }
    if (user.email_verified) {
      return res.json({ success: true, message: 'Email already verified' });
    }

    await updateOne('users', {
      email_verified: true,
      email_verification_token: null
    }, 'id = $1', [user.id]);

    res.json({ success: true, message: 'Email verified successfully' });
  } catch (err) {
    console.error('Email verification error:', err);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
});

// Health check endpoint for auth routes
router.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'Auth routes are healthy',
    timestamp: new Date().toISOString()
  });
});

module.exports = router;

