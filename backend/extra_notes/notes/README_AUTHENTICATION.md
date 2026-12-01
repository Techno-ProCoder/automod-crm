# AutoModCRM Authentication System

## Overview

This is a comprehensive authentication system built with industry best practices including JWT tokens, bcrypt password hashing, rate limiting, and tier-based access control.

## Features

### Security Features
- ✅ JWT (JSON Web Token) based authentication
- ✅ Bcrypt password hashing with 12 salt rounds
- ✅ Rate limiting on all authentication endpoints
- ✅ Helmet.js for HTTP security headers
- ✅ CORS configuration
- ✅ Password strength validation
- ✅ Email validation
- ✅ Token expiration handling
- ✅ Activity logging for audit trail
- ✅ Tier-based access control (6-tier system)

### Authentication Features
- ✅ User signup with validation
- ✅ User login with email/password
- ✅ User logout with activity logging
- ✅ Get user profile
- ✅ Password reset via email token
- ✅ Change password (authenticated users)
- ✅ Token refresh mechanism
- ✅ Protected routes with middleware

## Setup Instructions

### 1. Install Dependencies

```bash
cd car-crm-backend
npm install
```

### 2. Environment Variables

Create a `.env` file in the `car-crm-backend` directory:

```bash
cp env.template .env
```

Then edit `.env` with your actual values:

```env
# Database Configuration
SUPABASE_URL=your_supabase_url_here
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key_here

# JWT Configuration
JWT_SECRET=your_super_secret_jwt_key_here_make_it_long_and_random
JWT_EXPIRES_IN=24h

# Server Configuration
PORT=5000
NODE_ENV=development

# Frontend Configuration
FRONTEND_URL=http://localhost:5173
```

**Important:** Generate a strong JWT secret using:
```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

### 3. Database Setup

Run the database schema to create all necessary tables:

```bash
# Run the schema in your Supabase SQL Editor
# File: database_schema_with_tiers.sql
```

The schema includes:
- `Profile` table for user accounts
- `password_resets` table for password management
- `user_activity_log` table for audit trail
- `Tiers` and `tier_permissions` tables for access control

### 4. Start the Backend Server

```bash
npm run dev
```

The server will start on `http://localhost:5000/api`

### 5. Frontend Setup

```bash
cd ../car-crm
npm install
```

Create a `.env` file in the `car-crm` directory:

```bash
cp env.template .env
```

Edit with:
```env
VITE_API_URL=http://localhost:5000/api
```

Start the frontend:
```bash
npm run dev
```

## API Endpoints

### Authentication Routes (`/auth`)

#### 1. Signup
```http
POST /auth/signup
Content-Type: application/json

{
  "firstName": "John",
  "lastName": "Doe",
  "email": "john@example.com",
  "phone": "+1234567890",
  "businessName": "John's Auto Shop",
  "password": "SecurePass123!",
  "confirmPassword": "SecurePass123!",
  "agreeToTerms": true
}
```

**Response:**
```json
{
  "success": true,
  "message": "Account created successfully",
  "data": {
    "user": {
      "id": 1,
      "name": "John Doe",
      "email": "john@example.com",
      "tierLevel": 1,
      "isActive": true
    },
    "tokens": {
      "accessToken": "eyJhbGciOiJIUzI1NiIs...",
      "refreshToken": "a1b2c3d4e5f6..."
    },
    "customer": {
      "id": 1,
      "businessName": "John's Auto Shop"
    }
  }
}
```

#### 2. Login
```http
POST /auth/login
Content-Type: application/json

{
  "email": "john@example.com",
  "password": "SecurePass123!",
  "rememberMe": false
}
```

**Response:**
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "user": {
      "id": 1,
      "name": "John Doe",
      "email": "john@example.com",
      "tierLevel": 1,
      "isActive": true
    },
    "tokens": {
      "accessToken": "eyJhbGciOiJIUzI1NiIs...",
      "refreshToken": "a1b2c3d4e5f6..."
    }
  }
}
```

#### 3. Get Profile (Protected)
```http
GET /auth/profile
Authorization: Bearer <accessToken>
```

**Response:**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": 1,
      "name": "John Doe",
      "email": "john@example.com",
      "tierLevel": 1,
      "tierName": "Admin",
      "isActive": true
    }
  }
}
```

#### 4. Logout (Protected)
```http
POST /auth/logout
Authorization: Bearer <accessToken>
```

### Password Reset Routes (`/password-reset`)

#### 1. Request Password Reset
```http
POST /password-reset/request
Content-Type: application/json

{
  "email": "john@example.com"
}
```

#### 2. Reset Password
```http
POST /password-reset/reset
Content-Type: application/json

{
  "token": "reset_token_here",
  "password": "NewSecurePass123!",
  "confirmPassword": "NewSecurePass123!"
}
```

#### 3. Change Password (Protected)
```http
POST /password-reset/change
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "currentPassword": "OldPass123!",
  "newPassword": "NewPass123!",
  "confirmPassword": "NewPass123!"
}
```

#### 4. Verify Reset Token
```http
GET /password-reset/verify/:token
```

## Middleware

### 1. `authenticateToken`
Validates JWT token and adds user info to request

```javascript
const { authenticateToken } = require('./middleware/auth');

router.get('/protected', authenticateToken, (req, res) => {
  // req.user contains authenticated user info
  res.json({ user: req.user });
});
```

### 2. `requireTier(minTier)`
Requires user to have a specific tier level or higher

```javascript
const { authenticateToken, requireTier } = require('./middleware/auth');

router.post('/admin-only', authenticateToken, requireTier(1), (req, res) => {
  // Only Tier 0-1 users can access
});
```

### 3. `requirePermission(module, action)`
Checks specific module permissions

```javascript
const { authenticateToken, requirePermission } = require('./middleware/auth');

router.post('/customers', 
  authenticateToken, 
  requirePermission('customers', 'create'), 
  (req, res) => {
    // Create customer
  }
);
```

## Password Requirements

Passwords must meet the following criteria:
- ✅ Minimum 8 characters
- ✅ At least one uppercase letter
- ✅ At least one lowercase letter
- ✅ At least one number
- ✅ At least one special character

## Rate Limiting

Rate limits are applied to prevent abuse:

- **General API**: 100 requests per 15 minutes
- **Signup**: 5 requests per 15 minutes
- **Login**: 10 requests per 15 minutes
- **Password Reset Request**: 3 requests per hour
- **Password Change**: 5 requests per 15 minutes

## Security Best Practices

1. **Environment Variables**: Never commit `.env` files
2. **JWT Secret**: Use a strong, random secret (64+ characters)
3. **HTTPS**: Always use HTTPS in production
4. **Token Storage**: Store tokens securely in localStorage (or httpOnly cookies for better security)
5. **Password Hashing**: Never store plain text passwords
6. **Rate Limiting**: Prevents brute force attacks
7. **Input Validation**: All inputs are validated and sanitized
8. **Activity Logging**: All authentication events are logged

## Tier System

The system supports 6 tiers (0-5):

- **Tier 0**: Superadmin - Full system access
- **Tier 1**: Admin - Complete CRUD operations
- **Tier 2**: Area Manager - Read-only financials/sales
- **Tier 3**: Store Manager - Limited to own store
- **Tier 4**: Sales Rep - Job creation and customer portal
- **Tier 5**: Operations Staff - Attendance and assigned jobs

Default tier for new signups: **Tier 1 (Admin)**

## Error Handling

All API responses follow a consistent format:

**Success:**
```json
{
  "success": true,
  "message": "Operation successful",
  "data": { ... }
}
```

**Error:**
```json
{
  "success": false,
  "message": "Error description",
  "errors": ["Detailed error 1", "Detailed error 2"]
}
```

## Testing

Test the authentication system:

```bash
# Health check
curl http://localhost:5000/auth/health

# Signup
curl -X POST http://localhost:5000/auth/signup \
  -H "Content-Type: application/json" \
  -d '{
    "firstName": "Test",
    "lastName": "User",
    "email": "test@example.com",
    "phone": "+1234567890",
    "businessName": "Test Business",
    "password": "TestPass123!",
    "confirmPassword": "TestPass123!",
    "agreeToTerms": true
  }'

# Login
curl -X POST http://localhost:5000/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "TestPass123!"
  }'
```

## Troubleshooting

### Common Issues

1. **"Cannot connect to server"**
   - Ensure backend is running: `npm run dev`
   - Check PORT in `.env` file
   - Verify VITE_API_URL in frontend `.env`

2. **"Invalid token"**
   - Token may be expired
   - Check JWT_SECRET is set correctly
   - Clear localStorage and login again

3. **"User already exists"**
   - Email is already registered
   - Use a different email or login

4. **"Rate limit exceeded"**
   - Too many requests
   - Wait for the time window to reset

## Production Deployment

Before deploying to production:

1. ✅ Set `NODE_ENV=production`
2. ✅ Use strong JWT_SECRET (64+ characters)
3. ✅ Enable HTTPS
4. ✅ Set proper CORS origins
5. ✅ Configure email service for password resets
6. ✅ Set up database backups
7. ✅ Configure monitoring and logging
8. ✅ Use environment-specific configurations
9. ✅ Enable rate limiting
10. ✅ Review and test all security measures

## Support

For issues or questions:
- Check the logs: Backend logs all authentication events
- Review the database: Check `user_activity_log` table
- Test endpoints: Use the health check endpoints

## License

Proprietary - AutoModCRM System

