const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

// Generate JWT token
const generateToken = (userId, email, tierLevel, expiresIn) => {
  const payload = {
    userId,
    email,
    tierLevel,
    iat: Math.floor(Date.now() / 1000)
  };

  return jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: expiresIn || process.env.JWT_EXPIRES_IN || '24h',
    issuer: 'car-crm-api',
    audience: 'car-crm-client'
  });
};

// Generate refresh token
const generateRefreshToken = () => {
  return crypto.randomBytes(40).toString('hex');
};

// Hash password
const hashPassword = async (password) => {
  const saltRounds = 12;
  return await bcrypt.hash(password, saltRounds);
};

// Verify password
const verifyPassword = async (password, hashedPassword) => {
  return await bcrypt.compare(password, hashedPassword);
};

// Generate password reset token (legacy link-based flow)
const generatePasswordResetToken = () => {
  return crypto.randomBytes(32).toString('hex');
};

// 6-digit OTP for forgot-password email flow
const generatePasswordResetOtp = () => {
  return String(Math.floor(100000 + Math.random() * 900000));
};

// Verify JWT token (for refresh token validation)
const verifyToken = (token) => {
  try {
    return jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return null;
  }
};

// Generate email verification token
const generateEmailVerificationToken = () => {
  return crypto.randomBytes(32).toString('hex');
};

// Password strength validation
const validatePasswordStrength = (password) => {
  const errors = [];
  
  if (password.length < 8) {
    errors.push('Password must be at least 8 characters long');
  }
  
  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter');
  }
  
  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter');
  }
  
  if (!/\d/.test(password)) {
    errors.push('Password must contain at least one number');
  }
  
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
    errors.push('Password must contain at least one special character');
  }
  
  return {
    isValid: errors.length === 0,
    errors
  };
};

// Email validation
const validateEmail = (email) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

// Phone validation
const validatePhone = (phone) => {
  const phoneRegex = /^\+?[\d\s\-\(\)]{10,}$/;
  return phoneRegex.test(phone);
};

// Generate secure random string for various purposes
const generateSecureRandomString = (length = 32) => {
  return crypto.randomBytes(length).toString('hex');
};

// Sanitize user input -- escape HTML entities and truncate
const sanitizeInput = (input) => {
  if (typeof input !== 'string') return input;
  return input
    .trim()
    .replace(/[<>&"']/g, (c) => ({
      '<': '&lt;', '>': '&gt;', '&': '&amp;',
      '"': '&quot;', "'": '&#39;'
    }[c]))
    .substring(0, 500);
};

module.exports = {
  generateToken,
  generateRefreshToken,
  hashPassword,
  verifyPassword,
  generatePasswordResetToken,
  generatePasswordResetOtp,
  verifyToken,
  generateEmailVerificationToken,
  validatePasswordStrength,
  validateEmail,
  validatePhone,
  generateSecureRandomString,
  sanitizeInput
};

