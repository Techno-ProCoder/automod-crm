# Fix Tier2 Dashboard - 401 Unauthorized Error

## Problem
The Tier2 Dashboard is getting a 401 Unauthorized error when trying to access analytics because the analytics permissions are not set up in the database for Tier 2 users.

## Solution

### Step 1: Add Analytics Permissions for Tier 2

Run the SQL script to add analytics permissions:

```bash
# Go to your Supabase SQL Editor and run:
```

```sql
-- Add analytics permissions for Tier 2 (Area Manager)
-- Tier 2 should have READ-ONLY access to analytics

DELETE FROM tier_permissions 
WHERE tier_level = 2 AND module = 'analytics';

-- Insert analytics permission for Tier 2 for all active companies
INSERT INTO tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, company_id, additional_restrictions)
SELECT 
  2 as tier_level,
  'analytics' as module,
  false as can_create,
  true as can_read,
  false as can_update,
  false as can_delete,
  id as company_id,
  '{"scope": "all_locations", "read_only": true}'::jsonb as additional_restrictions
FROM companies
WHERE is_active = true
ON CONFLICT ON CONSTRAINT tier_permissions_unique_idx
DO UPDATE SET
  can_read = true,
  can_create = false,
  can_update = false,
  can_delete = false,
  additional_restrictions = '{"scope": "all_locations", "read_only": true}'::jsonb;

-- Verify the permissions were added
SELECT tier_level, module, can_create, can_read, can_update, can_delete, company_id
FROM tier_permissions
WHERE tier_level = 2 AND module = 'analytics'
ORDER BY company_id;
```

### Step 2: Restart the Backend Server

The backend code has been updated with new Tier2 routes. You need to restart the server:

```bash
cd car-crm-backend
npm run dev
```

Or if you're running it with nodemon, just stop (Ctrl+C) and restart.

### Step 3: Refresh the Frontend

After the backend is running, refresh your browser to load the updated frontend code.

## What Was Fixed

### Backend Changes:
1. ✅ Created `src/controllers/tier2/analyticsController.js` - Tier2-specific analytics
2. ✅ Created `src/routes/tier2/analytics.js` - New route for `/tier2/analytics`
3. ✅ Updated `src/server.js` - Registered the Tier2 analytics route

### Frontend Changes:
1. ✅ Fixed Dashboard API endpoint: `/tier1/analytics/dashboard` → `/tier2/analytics/dashboard`
2. ✅ Removed invalid `jsx` attribute from all `<style>` tags in Tier2, Tier3, Tier4, Tier5 components
3. ✅ Added better error logging to help debug issues

### Database Changes:
1. ⚠️ **NEEDS TO BE RUN**: Analytics permissions for Tier 2 users (see Step 1 above)

## Features

The Tier2 Dashboard now shows:
- **Total Jobs** across all locations (with completion rate)
- **Revenue Overview** (read-only access) 
- **Total Customers** across all locations
- **Inventory Items** across all locations
- **Performance Overview** (active jobs, staff, completed jobs)
- **Access Information** showing what Tier2 can and cannot do

## Tier 2 Permissions Summary

### Full Access (CRUD):
- ✅ Customers (all locations)
- ✅ Jobs (all locations)
- ✅ Staff Management (Tier 2-5 only)
- ✅ Inventory Management (all locations)
- ✅ Attendance Management (all locations)

### Read-Only Access:
- 👁️ Analytics (all locations)
- 👁️ Financial Reports
- 👁️ Sales Data
- 👁️ Revenue Analytics
- 👁️ Invoice Details

## Testing

After completing all steps, test by:
1. Login as a Tier 2 user
2. Navigate to the Dashboard
3. You should see analytics data without any 401 errors
4. No more React warnings about the `jsx` attribute

## Troubleshooting

### Still getting 401 errors?
1. Check that the SQL script was run successfully
2. Verify your user's tier_level is actually 2:
   ```sql
   SELECT id, email, tier_level, company_id FROM users WHERE email = 'your-email@example.com';
   ```
3. Check if analytics permission exists for your company:
   ```sql
   SELECT * FROM tier_permissions 
   WHERE tier_level = 2 
   AND module = 'analytics' 
   AND company_id = 'YOUR_COMPANY_ID';
   ```
4. Make sure the backend server was restarted after the code changes

### Backend not starting?
- Check for syntax errors in the new files
- Make sure all dependencies are installed: `npm install`
- Check the terminal for error messages

### Frontend still showing old code?
- Hard refresh the browser: Ctrl+Shift+R (Windows) or Cmd+Shift+R (Mac)
- Clear browser cache
- Check the browser console for errors



