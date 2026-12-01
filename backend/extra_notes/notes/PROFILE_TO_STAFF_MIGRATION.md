# Profile Table Removal & Staff Authentication Migration

## Overview
This document outlines the migration from the Profile table to using the Staff table for authentication. The Profile table has been removed and all authentication functionality has been moved to the Staff table.

## Changes Made

### 1. Database Schema Changes

#### Staff Table Updates
- **Added authentication fields:**
  - `password_hash VARCHAR(255)` - Stores hashed passwords
  - `password_salt VARCHAR(255)` - Password salt (for bcrypt compatibility)
  - `password_updated_at TIMESTAMPTZ` - Last password update timestamp
  - `password_reset_token VARCHAR(255)` - Password reset token
  - `password_reset_expire TIMESTAMPTZ` - Password reset token expiry
  - `last_login TIMESTAMPTZ` - Last login timestamp
  - `profile_pic TEXT` - Profile picture URL
  - `is_active BOOLEAN DEFAULT TRUE` - Account active status
  - `permissions_override JSONB` - Custom permissions

- **Made email globally unique:**
  - `email VARCHAR(255) UNIQUE` - Email is now globally unique across all staff

- **Made company_id nullable:**
  - `company_id UUID REFERENCES companies(id)` - Can be NULL for signup users

#### Profile Table Removal
- Completely removed Profile table
- All functionality moved to Staff table
- Updated all references in other tables

#### Users Table Updates
- Made `company_id` nullable: `company_id UUID REFERENCES companies(id)`
- Made `email` globally unique: `email VARCHAR(255) UNIQUE`
- Removed company-specific email constraint

#### user_activity_log Table Updates
- Changed `profile_id` reference to `staff_id`
- Updated all activity logging to reference Staff table

### 2. Backend Controller Updates

#### AuthController (`src/controllers/authController.js`)
- **Signup function:**
  - Now creates Staff records instead of Profile records
  - Uses `first_name` and `last_name` fields
  - Stores password in `password_hash` field
  - Sets `company_id` to NULL for later admin assignment

- **Login function:**
  - Queries Staff table instead of Profile table
  - Returns `first_name + last_name` as full name
  - Updates `last_login` in Staff table

- **Logout function:**
  - Logs activity with `staff_id` instead of `profile_id`

- **Get Profile function:**
  - Queries Staff table for user profile
  - Returns profile picture from `profile_pic` field

#### PasswordResetController (`src/controllers/passwordResetController.js`)
- **Request Password Reset:**
  - Queries Staff table for user lookup
  - Stores reset token in Staff table

- **Reset Password:**
  - Validates token from Staff table
  - Updates password in Staff table
  - Clears reset token from Staff table

- **Change Password:**
  - Verifies current password from Staff table
  - Updates new password in Staff table

- **Verify Reset Token:**
  - Checks token validity in Staff table

### 3. Migration Script

#### `migrate-to-staff-auth.sql`
This script handles the migration for existing databases:

1. **Adds authentication fields to Staff table**
2. **Makes email unique in Staff table**
3. **Makes company_id nullable in Staff table**
4. **Migrates data from Profile to Staff** (if Profile table exists)
5. **Updates user_activity_log references**
6. **Adds indexes for performance**
7. **Updates Users table constraints**
8. **Provides instructions for dropping old tables**

## How to Apply Changes in Supabase

### For New Database Setup:
1. Run the updated `database_schema_with_tiers.sql` file in Supabase SQL Editor
2. All tables will be created with the new structure

### For Existing Database:
1. Run the `migrate-to-staff-auth.sql` script in Supabase SQL Editor
2. Review the migrated data
3. Test authentication functionality
4. When ready, uncomment the DROP TABLE commands to remove old tables

## API Changes

### Authentication Endpoints
All authentication endpoints now work with Staff table:

- `POST /auth/signup` - Creates Staff record
- `POST /auth/login` - Authenticates against Staff table
- `POST /auth/logout` - Logs activity with staff_id
- `GET /auth/profile` - Returns Staff profile data

### Password Reset Endpoints
- `POST /auth/request-reset` - Stores token in Staff table
- `POST /auth/reset-password` - Updates password in Staff table
- `POST /auth/change-password` - Updates password in Staff table
- `GET /auth/verify-reset-token/:token` - Validates token in Staff table

## Benefits of This Change

1. **Simplified Architecture:**
   - One table for staff management and authentication
   - Reduced complexity in user management

2. **Better Data Consistency:**
   - Staff information and authentication in one place
   - No need to sync between Profile and Staff tables

3. **Improved Performance:**
   - Fewer JOINs required for authentication
   - Direct access to staff data

4. **Easier Maintenance:**
   - Single source of truth for user data
   - Simplified permission management

## Testing Checklist

### Database Migration
- [ ] Run migration script successfully
- [ ] Verify Staff table has authentication fields
- [ ] Check email uniqueness constraint
- [ ] Verify company_id is nullable
- [ ] Test data migration from Profile (if applicable)

### Authentication
- [ ] Test user signup
- [ ] Test user login
- [ ] Test password reset flow
- [ ] Test password change
- [ ] Verify profile picture upload

### Backend API
- [ ] Test all authentication endpoints
- [ ] Verify token generation and validation
- [ ] Check activity logging
- [ ] Test error handling

### Frontend Integration
- [ ] Update frontend to handle new response format
- [ ] Test profile picture display
- [ ] Verify user data display

## Rollback Plan

If rollback is needed:
1. Restore Profile table from backup
2. Revert backend controller changes
3. Update database schema
4. Migrate data back to Profile table

## Next Steps

1. **Apply database changes** using the migration script
2. **Test authentication flow** thoroughly
3. **Update frontend code** if needed for new response format
4. **Monitor logs** for any issues
5. **Remove old tables** once everything is working

## Notes

- Profile pictures are now stored in the `profile_pic` field of the Staff table
- Email addresses are globally unique across all staff members
- Company assignment happens after signup (handled by admin)
- All authentication logic now uses the Staff table
- Activity logging references `staff_id` instead of `profile_id`


