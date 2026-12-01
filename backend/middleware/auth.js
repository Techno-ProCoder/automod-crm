const jwt = require('jsonwebtoken');
const { queryOne, query, isTransientPgError } = require('../utils/pg');
const { normalizeEmail } = require('../utils/emailNormalize');

const DEBUG_AUTH = process.env.DEBUG_AUTH === 'true';

async function fetchStaffWithLocation(userId, companyId) {
  const { data, error } = await queryOne(
    `SELECT s.location_id, l.name AS location_name
     FROM staff s
     LEFT JOIN locations l ON l.id = s.location_id
     WHERE s.user_id = $1 AND s.company_id = $2
     LIMIT 1`,
    [userId, companyId]
  );
  if (error || !data) return { staff: null, error };
  return {
    staff: {
      location_id: data.location_id,
      locations: data.location_name ? { name: data.location_name } : null,
    },
    error: null,
  };
}

async function fetchStaffWithLocationByEmail(email, companyId) {
  const { data, error } = await queryOne(
    `SELECT s.location_id, l.name AS location_name
     FROM staff s
     LEFT JOIN locations l ON l.id = s.location_id
     WHERE s.email = $1 AND s.company_id = $2
     LIMIT 1`,
    [email, companyId]
  );
  if (error || !data) return { staff: null, error };
  return {
    staff: {
      location_id: data.location_id,
      locations: data.location_name ? { name: data.location_name } : null,
    },
    error: null,
  };
}

/**
 * Resolve the full authenticated-user context (location + franchise scoping)
 * from a base `users` row. Shared by authenticateToken and optionalAuth so the
 * (previously duplicated) staff/location/franchise resolution logic stays in
 * exactly one place.
 *
 * @param {object} user a row from `users` (id, name, email, tier_level, company_id, franchise_location_id)
 * @returns {Promise<object>} the object to assign to req.user
 */
async function buildAuthenticatedUser(user) {
  let locationId = null;
  let locationName = null;

  // Tier 3+ derive their location from the staff record (with email fallback).
  if (user.tier_level >= 3) {
    try {
      let { staff, error: staffError } = await fetchStaffWithLocation(user.id, user.company_id);

      if ((staffError || !staff) && user.email) {
        if (DEBUG_AUTH) console.log('Auth middleware - user_id lookup failed, trying email fallback');
        const fallback = await fetchStaffWithLocationByEmail(normalizeEmail(user.email), user.company_id);
        if (!fallback.error && fallback.staff) {
          staff = fallback.staff;
          staffError = null;
        }
      }

      if (!staffError && staff) {
        locationId = staff.location_id;
        locationName = staff.locations?.name || null;
      } else if (DEBUG_AUTH) {
        console.warn('Auth middleware - No staff record for Tier 3+ user:', user.id);
      }
    } catch (staffLookupError) {
      console.error('Auth middleware - Exception fetching staff location:', staffLookupError.message);
    }
  }

  const assignedLocationId = user.franchise_location_id || null;
  if (assignedLocationId) {
    if (user.tier_level < 3 || !locationId) {
      locationId = assignedLocationId;
    }
  }

  let isFranchiseLocation = false;
  if (locationId) {
    try {
      const { data: loc, error: locError } = await queryOne(
        `SELECT name, franchise_name, is_franchise FROM locations WHERE id = $1`,
        [locationId]
      );
      if (!locError && loc) {
        locationName = loc.franchise_name || loc.name || locationName || null;
        isFranchiseLocation = loc.is_franchise === true;
      }
    } catch (locErr) {
      console.error('Auth middleware - Error fetching location:', locErr.message);
    }
  }

  const isScopedToLocation = !!(locationId && isFranchiseLocation);

  return {
    id: user.id,
    userId: user.id,
    email: user.email,
    name: user.name,
    tierLevel: user.tier_level,
    tier_level: user.tier_level,
    companyId: user.company_id,
    company_id: user.company_id,
    locationId: locationId,
    location_id: locationId,
    locationName: locationName,
    location_name: locationName,
    isFranchiseLocation: isFranchiseLocation,
    is_franchise_location: isFranchiseLocation,
    isScopedToLocation: isScopedToLocation,
    isFranchiseStaff: isScopedToLocation,
    is_franchise_staff: isScopedToLocation,
    franchiseLocationId: locationId,
    franchise_location_id: locationId
  };
}

// Middleware to verify JWT token
const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers['authorization'];
    let token = authHeader && authHeader.split(' ')[1];

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Access token required'
      });
    }

    if (!token.includes('.') || token.split('.').length !== 3) {
      console.warn('Auth middleware - Invalid token format');
      return res.status(401).json({
        success: false,
        message: 'Invalid token format'
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (DEBUG_AUTH) console.log('Auth middleware - Token decoded for userId:', decoded.userId);

    const tokenParts = token.split('.');
    if (tokenParts.length === 3) {
      const { data: blacklisted } = await queryOne(
        `SELECT id FROM token_blacklist WHERE token_signature = $1`,
        [tokenParts[2]]
      );
      if (blacklisted) {
        return res.status(401).json({ success: false, message: 'Token has been revoked' });
      }
    }

    const { data: user, error } = await queryOne(
      `SELECT id, name, email, tier_level, status, company_id, is_franchise_staff, franchise_location_id
       FROM users WHERE id = $1`,
      [decoded.userId]
    );

    if (error) {
      if (isTransientPgError(error)) {
        console.warn('Auth middleware - Database temporarily unavailable');
        return res.status(503).json({
          success: false,
          message: 'Database temporarily unavailable. Please retry.'
        });
      }
      console.warn('Auth middleware - User lookup failed:', decoded.userId, error.message);
      return res.status(401).json({
        success: false,
        message: 'Invalid token - user not found'
      });
    }

    if (!user) {
      console.warn('Auth middleware - User not found:', decoded.userId);
      return res.status(401).json({
        success: false,
        message: 'Invalid token - user not found'
      });
    }

    if (user.status !== 'active') {
      return res.status(401).json({
        success: false,
        message: 'Account is deactivated'
      });
    }

    req.user = await buildAuthenticatedUser(user);

    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Token expired'
      });
    } else if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        success: false,
        message: 'Invalid token'
      });
    } else {
      console.error('Auth middleware error:', error.message);
      return res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }
};

const requireTier = (minTier) => {
  return (req, res, next) => {
    if (req.user.tierLevel > minTier) {
      return res.status(403).json({
        success: false,
        message: `Access denied. Required tier level: ${minTier} or higher`
      });
    }
    next();
  };
};

const requirePermission = (module, action) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: 'Authentication required'
        });
      }

      if (req.user.tierLevel === undefined || req.user.tierLevel === null) {
        console.warn('Permission check - tierLevel missing for user:', req.user.id);
        return res.status(403).json({
          success: false,
          message: 'User tier level not found'
        });
      }

      const effectiveTierLevel = req.user.tierLevel === 11 ? 1 : req.user.tierLevel;

      let permissionsResult;
      if (effectiveTierLevel === 0) {
        permissionsResult = await query(
          `SELECT * FROM tier_permissions WHERE tier_level = $1 AND module = $2 AND company_id IS NULL`,
          [effectiveTierLevel, module]
        );
      } else {
        if (!req.user.companyId) {
          return res.status(403).json({
            success: false,
            message: 'Company ID is required for this tier level'
          });
        }
        permissionsResult = await query(
          `SELECT * FROM tier_permissions
           WHERE tier_level = $1 AND module = $2
             AND (company_id = $3 OR company_id IS NULL)`,
          [effectiveTierLevel, module, req.user.companyId]
        );
      }

      const { data: permissions, error } = permissionsResult;

      if (error) {
        console.error('Permission lookup error:', error);
        return res.status(500).json({
          success: false,
          message: 'Failed to verify permissions'
        });
      }

      let permission = null;
      if (permissions && permissions.length > 0) {
        permission = permissions.find(p => p.company_id === req.user.companyId)
          || permissions.find(p => p.company_id === null)
          || permissions[0];
      }

        if (!permission) {
          const fullAccessModules = ['attendance', 'messages', 'notifications', 'schedule', 'performance', 'services', 'jobs'];
          // Tier 2 needs inventory update for Stock Update / Stock Addon (same as Tier 1/1A)
          const tier2FullAccessModules = [...fullAccessModules, 'inventory'];
          const tierGetsFullAccessForModule =
            effectiveTierLevel <= 1 ||
            (effectiveTierLevel === 2 && tier2FullAccessModules.includes(module)) ||
            (effectiveTierLevel === 3 && (module === 'attendance' || module === 'customers' || module === 'jobs')) ||
            ((effectiveTierLevel === 4 || effectiveTierLevel === 5 || effectiveTierLevel === 6 || effectiveTierLevel === 8) &&
              (module === 'attendance' || module === 'messages' || module === 'jobs' || module === 'profile' || module === 'notifications')) ||
            (effectiveTierLevel === 7 &&
              ((module === 'jobs' && action === 'read') ||
                module === 'profile' ||
                (module === 'services' && action === 'read')));

          if (tierGetsFullAccessForModule) {
            const isAdminTier = effectiveTierLevel <= 1;
            const isTier2Inventory = effectiveTierLevel === 2 && module === 'inventory';
            permission = {
              can_create: true,
              can_read: true,
              can_update: true,
              can_delete: isAdminTier || isTier2Inventory,
              additional_restrictions: null
            };
          } else {
            permission = {
              can_create: false,
              can_read: true,
              can_update: false,
              can_delete: false,
              additional_restrictions: null
            };
          }
        }

      let hasPermission = false;
      switch (action) {
        case 'create':
          hasPermission = permission.can_create;
          break;
        case 'read':
          hasPermission = permission.can_read;
          break;
        case 'update':
          hasPermission = permission.can_update;
          break;
        case 'delete':
          hasPermission = permission.can_delete;
          break;
        default:
          hasPermission = false;
      }

      if (
        !hasPermission &&
        effectiveTierLevel === 2 &&
        module === 'leads' &&
        action === 'update'
      ) {
        const { data: salesPerm } = await queryOne(
          `SELECT can_read FROM tier_permissions
           WHERE tier_level = $1 AND module = 'sales'
             AND (company_id = $2 OR company_id IS NULL)
           LIMIT 1`,
          [effectiveTierLevel, req.user.companyId]
        );
        if (salesPerm?.can_read) {
          hasPermission = true;
        }
      }

      // Tier 2/3 must be able to run Stock Update (same inventory update path as Tier 1 / 1A)
      if (
        !hasPermission &&
        (effectiveTierLevel === 2 || effectiveTierLevel === 3) &&
        module === 'inventory' &&
        (action === 'read' || action === 'create' || action === 'update')
      ) {
        hasPermission = true;
      }

      if (!hasPermission) {
        return res.status(403).json({
          success: false,
          message: `Access denied. Required permission: ${action} on ${module}`
        });
      }

      req.tierRestrictions = permission.additional_restrictions;
      next();
    } catch (error) {
      console.error('Permission check error:', error);
      return res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  };
};

const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
      req.user = null;
      return next();
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const { data: user, error } = await queryOne(
      `SELECT id, name, email, tier_level, status, company_id, is_franchise_staff, franchise_location_id
       FROM users WHERE id = $1`,
      [decoded.userId]
    );

    if (!error && user && user.status === 'active') {
      req.user = await buildAuthenticatedUser(user);
    } else {
      req.user = null;
    }

    next();
  } catch (error) {
    req.user = null;
    next();
  }
};

const applyFranchiseScope = (req, res, next) => {
  if (req.user && req.user.isFranchiseStaff && req.user.franchiseLocationId) {
    req.user.locationId = req.user.franchiseLocationId;
    req.user.location_id = req.user.franchiseLocationId;
    req.user.isScopedToLocation = true;
    if (DEBUG_AUTH) console.log('Franchise scope applied - user scoped to location:', req.user.franchiseLocationId);
  }
  next();
};

const protect = authenticateToken;
const restrictTo = (...tiers) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Please log in to access this resource'
      });
    }

    const effectiveTierLevel = req.user.tierLevel === 11 ? 1 : req.user.tierLevel;

    if (!tiers.includes(req.user.tierLevel) && !tiers.includes(effectiveTierLevel)) {
      return res.status(403).json({
        success: false,
        message: `Access denied. This resource is restricted to tier(s): ${tiers.join(', ')}`
      });
    }

    next();
  };
};

module.exports = {
  authenticateToken,
  requireTier,
  requirePermission,
  optionalAuth,
  protect,
  restrictTo,
  applyFranchiseScope
};
