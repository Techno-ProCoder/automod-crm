# Signup Workflow Fix

## Problem
The signup was trying to insert into the `Staff` table with `company_id` as NULL, which violates the NOT NULL constraint in the database.

## Solution
Changed the authentication workflow to use the correct flow:

### New Workflow

1. **Signup** → User signs up → Record created in `Users` table only
   - No company_id assigned yet
   - No tier_level assigned yet
   - Password stored in Users table
   - User gets a token but limited access

2. **Admin Assignment** → Tier 0 admin assigns company and tier
   - Admin updates the Users record with company_id and tier_level
   - Optionally creates a Staff record if the user needs to be staff

3. **Staff Creation** → When needed, create Staff record
   - Staff table is for employees who work at locations
   - Links to company_id and location_id
   - Has role, expertise, availability fields

## Changes Made

### 1. Database Migration
**File:** `add-auth-fields-to-users.sql`

Adds authentication fields to Users table:
- `phone` - User's phone number
- `password` - Hashed password
- `password_updated_at` - Password change timestamp
- `password_reset_token` - For password reset flow
- `password_reset_expire` - Token expiry
- `last_login` - Last login timestamp
- `profile_pic` - Profile picture URL
- `email_verified` - Email verification status
- `email_verification_token` - For email verification

Makes `company_id` and `tier_level` nullable (assigned later by admin).

### 2. Backend Changes
**File:** `src/controllers/authController.js`

#### Signup Function
- Changed to insert into `users` table instead of `staff`
- Stores password, phone, and email
- Sets company_id and tier_level as NULL
- Returns message: "Account created successfully. Please wait for admin to assign your role."

#### Login Function
- Changed to query `users` table instead of `staff`
- Updates last_login timestamp
- Logs activity using user_id

#### Get Profile Function
- Changed to fetch from `users` table
- Returns user info with tier and company details if assigned

## How to Apply the Fix

### Step 1: Run the Database Migration
```bash
cd car-crm-backend

# Connect to your Supabase database and run:
psql <YOUR_DATABASE_URL> -f add-auth-fields-to-users.sql
```

Or use Supabase SQL Editor:
1. Go to Supabase Dashboard → SQL Editor
2. Open `add-auth-fields-to-users.sql`
3. Copy and paste the contents
4. Run the query

### Step 2: Restart the Backend Server
```bash
cd car-crm-backend
npm run dev
```

### Step 3: Test Signup
Try signing up with a new user. You should see:
- User created successfully
- Message says "Please wait for admin to assign your role"
- User has tierLevel: null and companyId: null

## Future Enhancements Needed

### 1. Tier 0 Admin Dashboard
Create a page where Tier 0 admins can:
- View all unassigned users (tier_level = NULL)
- Assign company_id and tier_level to users
- Create Staff records for users who need to be staff

### 2. Limited Access for Unassigned Users
Users with tier_level = NULL should have very limited access:
- Can view their profile
- Can change password
- Cannot access any other features
- Show a message: "Your account is pending approval from an administrator"

### 3. Protected Routes
Update frontend to check:
```javascript
if (user.tierLevel === null) {
  // Redirect to "pending approval" page
  // Only allow access to profile and logout
}
```

## Database Tables Overview

### Users Table
- Primary authentication table
- All users created during signup
- Contains: email, password, phone, tier_level, company_id
- Tier 0 admin assigns company and tier

### Staff Table  
- For employees who work at locations
- Created by Tier 0/1 admins as needed
- Contains: role, expertise, location_id, availability
- References Users table via foreign key

### Customers Table
- For customer records
- Requires company_id (NOT NULL)
- Created by admins or sales reps

## Notes

- Staff table is now optional - only for employees
- All authentication uses Users table
- Users can exist without Staff records
- Staff records link to Users for additional employee data
