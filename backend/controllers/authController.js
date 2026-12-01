const crypto = require('crypto');
const { query, queryOne, queryMaybeOne, insert, update, updateOne } = require('../utils/pg');
const {
  generateToken,
  generateRefreshToken,
  hashPassword,
  verifyPassword,
  generateEmailVerificationToken,
  validatePasswordStrength,
  validateEmail,
  validatePhone,
  sanitizeInput
} = require('../utils/auth');
const { normalizeEmail } = require('../utils/emailNormalize');

function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

const USER_LOGIN_COLUMNS = `
  id, name, email, phone, tier_level, company_id, status, password, profile_pic,
  is_franchise_staff, franchise_location_id, failed_login_attempts, locked_until
`;

async function fetchStaffLocationByEmail(email) {
  const { data, error } = await queryOne(
    `SELECT s.location_id,
            json_build_object('id', l.id, 'name', l.name) AS location
     FROM staff s
     LEFT JOIN locations l ON l.id = s.location_id
     WHERE s.email = $1
     LIMIT 1`,
    [email]
  );
  if (error || !data) return null;
  return {
    location_id: data.location_id,
    location_name: data.location?.name || null,
  };
}

async function fetchLocationScope(locationId) {
  const { data } = await queryOne(
    `SELECT name, franchise_name, is_franchise FROM locations WHERE id = $1`,
    [locationId]
  );
  if (!data) return { franchiseLocationName: null, isFranchiseLocation: false };
  return {
    franchiseLocationName: data.franchise_name || data.name || null,
    isFranchiseLocation: data.is_franchise === true,
  };
}

// Signup endpoint
const signup = async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      email,
      phone,
      password,
      confirmPassword,
      agreeToTerms
    } = req.body;

    if (!firstName || !lastName || !email || !phone || !password || !confirmPassword) {
      return res.status(400).json({ success: false, message: 'All fields are required' });
    }
    if (!validateEmail(email)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address' });
    }
    if (!validatePhone(phone)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid phone number' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'Passwords do not match' });
    }
    const passwordValidation = validatePasswordStrength(password);
    if (!passwordValidation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Password does not meet requirements',
        errors: passwordValidation.errors
      });
    }
    if (!agreeToTerms) {
      return res.status(400).json({ success: false, message: 'You must agree to the terms and conditions' });
    }

    const signupEmail = normalizeEmail(email);

    const { data: existingUser, error: checkError } = await queryOne(
      'SELECT id, email FROM users WHERE email = $1',
      [signupEmail]
    );

    if (checkError) {
      console.error('Database error checking existing user:', checkError);
      return res.status(500).json({ success: false, message: 'Database error occurred' });
    }
    if (existingUser) {
      return res.status(409).json({ success: false, message: 'User with this email already exists' });
    }

    const hashedPassword = await hashPassword(password);
    const emailVerificationToken = generateEmailVerificationToken();
    const fullName = sanitizeInput(firstName) + ' ' + sanitizeInput(lastName);

    const { data: user, error: userError } = await insert('users', {
      name: fullName,
      email: signupEmail,
      phone: sanitizeInput(phone),
      password: hashedPassword,
      company_id: null,
      tier_level: null,
      status: 'pending',
      email_verified: false,
      email_verification_token: emailVerificationToken
    });

    if (userError) {
      console.error('User creation error:', userError);
      return res.status(500).json({ success: false, message: 'Failed to create user account' });
    }

    await insert('user_activity_log', {
      user_id: user.id,
      activity_type: 'CREATE',
      module: 'authentication',
      action: 'signup',
      ip_address: req.ip || req.connection.remoteAddress,
      user_agent: req.get('User-Agent'),
      tier_level: user.tier_level,
      company_id: user.company_id,
      new_values: { email: user.email, name: user.name }
    });

    res.status(201).json({
      success: true,
      message: 'Account created. Please wait for admin approval.',
      data: {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          tierLevel: user.tier_level,
          companyId: user.company_id,
          status: user.status
        }
      }
    });
  } catch (error) {
    console.error('Signup error:', error);
    res.status(500).json({ success: false, message: 'Internal server error during signup' });
  }
};

// Login endpoint
const login = async (req, res) => {
  try {
    const { email, password, rememberMe } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required' });
    }
    if (!validateEmail(email)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address' });
    }

    const normalizedEmail = normalizeEmail(email);
    let { data: user, error: userError } = await queryOne(
      `SELECT ${USER_LOGIN_COLUMNS} FROM users WHERE email = $1`,
      [normalizedEmail]
    );

    if ((!user || userError)) {
      const rawLower = String(email).trim().toLowerCase();
      if (rawLower && rawLower !== normalizedEmail) {
        const retry = await queryOne(
          `SELECT ${USER_LOGIN_COLUMNS} FROM users WHERE email = $1`,
          [rawLower]
        );
        if (retry.data) {
          user = retry.data;
          userError = null;
        }
      }
    }

    if (userError || !user) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }
    if (user.status === 'pending') {
      return res.status(401).json({
        success: false,
        message: 'Account is pending approval. Please contact your administrator.'
      });
    }
    if (user.status === 'inactive' || user.status === 'deactivated') {
      return res.status(401).json({
        success: false,
        message: 'Account is deactivated. Please contact support.'
      });
    }
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      const minutesLeft = Math.ceil((new Date(user.locked_until) - new Date()) / 60000);
      return res.status(423).json({
        success: false,
        message: `Account temporarily locked. Try again in ${minutesLeft} minute(s).`
      });
    }
    if (!user.password) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    const isPasswordValid = await verifyPassword(password, user.password);
    if (!isPasswordValid) {
      const attempts = (user.failed_login_attempts || 0) + 1;
      const lockUpdate = attempts >= 5
        ? { failed_login_attempts: attempts, locked_until: new Date(Date.now() + 15 * 60 * 1000).toISOString() }
        : { failed_login_attempts: attempts };
      await update('users', lockUpdate, 'id = $1', [user.id]);
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    if (user.failed_login_attempts > 0 || user.locked_until) {
      await update('users', { failed_login_attempts: 0, locked_until: null }, 'id = $1', [user.id]);
    }

    let locationInfo = null;
    try {
      locationInfo = await fetchStaffLocationByEmail(user.email);
    } catch (locationError) {
      console.log('No staff record found for user:', email);
    }

    await update('users', { last_login: new Date().toISOString() }, 'id = $1', [user.id]);

    await insert('user_activity_log', {
      user_id: user.id,
      activity_type: 'LOGIN',
      module: 'authentication',
      action: 'login',
      ip_address: req.ip || req.connection.remoteAddress,
      user_agent: req.get('User-Agent'),
      tier_level: user.tier_level,
      company_id: user.company_id
    });

    const tokenExpiry = rememberMe ? '30d' : '24h';
    const accessToken = generateToken(user.id, user.email, user.tier_level, tokenExpiry);
    const refreshTokenValue = generateRefreshToken();
    const refreshExpiresAt = new Date(Date.now() + (rememberMe ? 30 : 7) * 24 * 60 * 60 * 1000);

    await insert('refresh_tokens', {
      user_id: user.id,
      token_hash: hashRefreshToken(refreshTokenValue),
      expires_at: refreshExpiresAt.toISOString(),
    });

    const locationIdForScope = locationInfo?.location_id || user.franchise_location_id || null;
    let franchiseLocationName = null;
    let isFranchiseLocation = false;
    if (locationIdForScope) {
      try {
        const scope = await fetchLocationScope(locationIdForScope);
        franchiseLocationName = scope.franchiseLocationName;
        isFranchiseLocation = scope.isFranchiseLocation;
      } catch (flErr) {
        console.log('Login - Error fetching location:', flErr);
      }
    }

    let companyInfo = null;
    if (user.company_id) {
      const { data: company } = await queryOne(
        'SELECT id, name, subdomain, logo_url, country_code, currency FROM companies WHERE id = $1',
        [user.company_id]
      );
      companyInfo = company;
    }

    res.json({
      success: true,
      message: 'Login successful',
      data: {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          tierLevel: user.tier_level,
          companyId: user.company_id,
          companyName: companyInfo?.name,
          companyLogo: companyInfo?.logo_url,
          companyCountryCode: companyInfo?.country_code || 'US',
          companyCurrency: companyInfo?.currency || 'USD',
          status: user.status,
          profilePic: user.profile_pic,
          location_id: locationInfo?.location_id || locationIdForScope || null,
          location_name: locationInfo?.location_name || franchiseLocationName || null,
          isFranchiseLocation,
          isFranchiseStaff: isFranchiseLocation,
          franchiseLocationId: locationIdForScope || null,
          franchiseLocationName
        },
        tokens: { accessToken, refreshToken: refreshTokenValue }
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ success: false, message: 'Internal server error during login' });
  }
};

// Logout endpoint
const logout = async (req, res) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (token) {
      const parts = token.split('.');
      if (parts.length === 3) {
        const jwt = require('jsonwebtoken');
        let expiresAt;
        try {
          const decoded = jwt.decode(token);
          expiresAt = decoded?.exp ? new Date(decoded.exp * 1000).toISOString() : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        } catch { expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(); }

        await insert('token_blacklist', { token_signature: parts[2], expires_at: expiresAt });
      }
    }

    await update('refresh_tokens', { revoked: true }, 'user_id = $1 AND revoked = false', [req.user.id]);

    await insert('user_activity_log', {
      user_id: req.user.id,
      activity_type: 'LOGOUT',
      module: 'authentication',
      action: 'logout',
      ip_address: req.ip || req.connection.remoteAddress,
      user_agent: req.get('User-Agent'),
      tier_level: req.user.tierLevel,
      company_id: req.user.companyId
    });

    res.json({ success: true, message: 'Logout successful' });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ success: false, message: 'Internal server error during logout' });
  }
};

// Get current user profile
const getProfile = async (req, res) => {
  try {
    const { data: user, error } = await queryOne(
      `SELECT id, name, email, phone, tier_level, company_id, status, profile_pic,
              created_at, is_franchise_staff, franchise_location_id
       FROM users WHERE id = $1`,
      [req.user.id]
    );

    if (error || !user) {
      return res.status(404).json({ success: false, message: 'Profile not found' });
    }

    let tierInfo = null;
    if (user.tier_level !== null) {
      const { data: tier } = await queryOne(
        'SELECT tier_name, tier_code, description FROM tiers WHERE tier_level = $1',
        [user.tier_level]
      );
      tierInfo = tier;
    }

    let companyInfo = null;
    if (user.company_id) {
      const { data: company } = await queryOne(
        'SELECT id, name, subdomain, logo_url, country_code, currency FROM companies WHERE id = $1',
        [user.company_id]
      );
      companyInfo = company;
    }

    let locationInfo = null;
    try {
      locationInfo = await fetchStaffLocationByEmail(user.email);
    } catch (locationError) {
      console.log('No staff record found for user:', user.email);
    }

    const locationIdForScope = locationInfo?.location_id || user.franchise_location_id || null;
    let franchiseLocationName = null;
    let isFranchiseLocation = false;
    if (locationIdForScope) {
      try {
        const scope = await fetchLocationScope(locationIdForScope);
        franchiseLocationName = scope.franchiseLocationName;
        isFranchiseLocation = scope.isFranchiseLocation;
      } catch (flErr) {
        console.log('Profile - Error fetching location:', flErr);
      }
    }

    res.json({
      success: true,
      data: {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          tierLevel: user.tier_level,
          tierName: tierInfo?.tier_name,
          tierCode: tierInfo?.tier_code,
          tierDescription: tierInfo?.description,
          companyId: user.company_id,
          companyName: companyInfo?.name,
          companyLogo: companyInfo?.logo_url,
          companyCountryCode: companyInfo?.country_code || 'US',
          companyCurrency: companyInfo?.currency || 'USD',
          status: user.status,
          profilePic: user.profile_pic,
          createdAt: user.created_at,
          location_id: locationInfo?.location_id || locationIdForScope || null,
          location_name: locationInfo?.location_name || franchiseLocationName || null,
          isFranchiseLocation,
          isFranchiseStaff: isFranchiseLocation,
          franchiseLocationId: locationIdForScope || null,
          franchiseLocationName
        }
      }
    });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// Refresh token endpoint
const refreshToken = async (req, res) => {
  try {
    const { refreshToken: incomingToken } = req.body;

    if (!incomingToken) {
      return res.status(400).json({ success: false, message: 'Refresh token is required' });
    }

    const tokenHash = hashRefreshToken(incomingToken);

    const { data: storedToken, error: lookupErr } = await queryOne(
      'SELECT id, user_id, expires_at, revoked FROM refresh_tokens WHERE token_hash = $1',
      [tokenHash]
    );

    if (lookupErr || !storedToken) {
      return res.status(401).json({ success: false, message: 'Invalid refresh token' });
    }
    if (storedToken.revoked) {
      await update('refresh_tokens', { revoked: true }, 'user_id = $1', [storedToken.user_id]);
      return res.status(401).json({ success: false, message: 'Token reuse detected. Please login again.' });
    }
    if (new Date(storedToken.expires_at) < new Date()) {
      return res.status(401).json({ success: false, message: 'Refresh token expired' });
    }

    await update('refresh_tokens', { revoked: true }, 'id = $1', [storedToken.id]);

    const { data: user, error: userErr } = await queryOne(
      'SELECT id, email, tier_level, status FROM users WHERE id = $1',
      [storedToken.user_id]
    );

    if (userErr || !user || user.status !== 'active') {
      return res.status(401).json({ success: false, message: 'User not found or inactive' });
    }

    const newAccessToken = generateToken(user.id, user.email, user.tier_level);
    const newRefreshTokenValue = generateRefreshToken();
    const newExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await insert('refresh_tokens', {
      user_id: user.id,
      token_hash: hashRefreshToken(newRefreshTokenValue),
      expires_at: newExpiresAt.toISOString(),
    });

    res.json({
      success: true,
      data: {
        tokens: { accessToken: newAccessToken, refreshToken: newRefreshTokenValue }
      }
    });
  } catch (error) {
    console.error('Refresh token error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

module.exports = {
  signup,
  login,
  logout,
  getProfile,
  refreshToken
};
