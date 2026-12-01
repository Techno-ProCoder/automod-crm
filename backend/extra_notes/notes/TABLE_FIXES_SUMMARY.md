# Database Table Name Fix Summary

## Problem Identified

The Tier 1 Dashboard was failing with errors like:
```
Error fetching jobs: {
  code: 'PGRST205',
  message: "Could not find the table 'public.Jobs' in the schema cache"
  hint: "Perhaps you meant the table 'public.jobs'"
}
```

**Root Cause:** PostgreSQL/Supabase is case-sensitive with table names. The backend code was querying capitalized table names (e.g., `Jobs`, `Customers`, `Staff`) but Supabase tables are lowercase (e.g., `jobs`, `customers`, `staff`).

## Fixes Applied

### 1. Backend Code Updates ✅

Updated all Supabase queries to use lowercase table names:

**Files Modified:**
- `src/controllers/tier1/analyticsController.js`
  - Changed `'Jobs'` → `'jobs'`
  - Changed `'Invoices'` → `'invoices'`
  - Changed `'Customers'` → `'customers'`
  - Changed `'Staff'` → `'staff'`

- `src/controllers/tier0/locationsController.js`
  - Fixed table name references

- `src/controllers/tier0/companiesController.js`
  - Changed `'Users'` → `'users'`
  - Changed `'Staff'` → `'staff'`
  - Changed `'Jobs'` → `'jobs'`
  - Changed `'Customers'` → `'customers'`

- `src/controllers/tier0/systemHealthController.js`
  - Fixed `'Jobs'` → `'jobs'`

- `src/controllers/staffController.js`
  - Changed all `'Staff'` → `'staff'` references

- `src/controllers/passwordResetController.js`
  - Changed all `'Staff'` → `'staff'` references

- `src/controllers/tier0/systemSettingsController.js`
  - Changed `'Settings'` → `'settings'`
  - Changed `'Tiers'` → `'tiers'`

### 2. SQL Scripts Created 📄

Created three SQL script files for you to run in Supabase:

#### `QUICK_CHECK_TABLES.sql`
- Check all table names in your database
- Verify lowercase table names exist
- Count records in key tables
- Identify any problematic capitalized tables

#### `FIX_TABLE_NAMES_SUPABASE.sql`
- Rename any capitalized tables to lowercase
- Includes all common tables that might have capitalization issues
- Safe to run with `ALTER TABLE IF EXISTS`

#### `MIGRATE_USERS_TO_STAFF.sql`
- Comprehensive migration script for users → staff
- Adds `user_id` column to staff table
- Migrates users with company_id to staff table
- Links existing staff records to user accounts
- Generates password reset tokens
- Creates verification queries

## What You Need to Do

### Step 1: Check Your Tables in Supabase

Run this in Supabase SQL Editor:
```sql
SELECT tablename 
FROM pg_tables 
WHERE schemaname = 'public' 
ORDER BY tablename;
```

### Step 2: Fix Table Names (if needed)

If you see capitalized table names like `Jobs`, `Customers`, `Staff`, etc., run:
```sql
-- Open FIX_TABLE_NAMES_SUPABASE.sql and run it in Supabase SQL Editor
```

### Step 3: Migrate Users to Staff

If you want users with companies to be in the staff table:
```sql
-- Open MIGRATE_USERS_TO_STAFF.sql and run it in Supabase SQL Editor
```

### Step 4: Restart Your Backend

After running the SQL scripts:
```bash
cd car-crm-backend
npm start
# or
nodemon
```

## Expected Results

After applying these fixes:

✅ Dashboard analytics will load correctly
✅ No more "table not found" errors  
✅ Jobs, customers, staff, and invoices data will display
✅ All API endpoints will work properly
✅ Users with companies will have staff accounts

## Testing the Fix

1. **Check Backend Logs:**
   - Should see no "table not found" errors
   - Analytics queries should succeed

2. **Test Frontend:**
   - Navigate to Tier 1 Dashboard
   - Should see analytics cards with data
   - Jobs overview should display
   - Revenue summary should show

3. **Test API Endpoint Directly:**
   ```bash
   curl -H "Authorization: Bearer YOUR_TOKEN" \
        http://localhost:5000/tier1/analytics/dashboard
   ```

## Table Name Reference

| Old (Capitalized) | New (Lowercase) | Status |
|------------------|-----------------|---------|
| Jobs | jobs | ✅ Fixed |
| Customers | customers | ✅ Fixed |
| Staff | staff | ✅ Fixed |
| Invoices | invoices | ✅ Fixed |
| Users | users | ✅ Fixed |
| Tiers | tiers | ✅ Fixed |
| Settings | settings | ✅ Fixed |
| Vehicles | vehicles | ✅ Fixed |
| Messages | messages | ✅ Fixed |
| Notifications | notifications | ✅ Fixed |

## User to Staff Migration

The migration script (`MIGRATE_USERS_TO_STAFF.sql`) will:

1. **Add `user_id` column to staff table**
   - Links staff records to user accounts
   - Creates index for performance

2. **Migrate users with company_id**
   - Checks existing users with companies
   - Creates staff records for them
   - Uses user.id as reference
   - Splits name into first_name/last_name
   - Sets appropriate role based on tier_level

3. **Link existing staff to users**
   - Updates existing staff records
   - Matches by email address

4. **Handle passwords**
   - Generates password reset tokens
   - Migrated users need to set passwords

5. **Create verification view**
   - `users_staff_link` view for easy querying
   - Shows relationship between users and staff

## Verification Queries

After running the scripts, verify with:

```sql
-- Check table names
SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;

-- Check staff migration
SELECT 
    u.id as user_id,
    u.name,
    u.email,
    s.id as staff_id,
    s.first_name || ' ' || s.last_name as staff_name
FROM users u
LEFT JOIN staff s ON s.user_id = u.id
WHERE u.company_id IS NOT NULL;

-- Test analytics query
SELECT COUNT(*) FROM jobs;
SELECT COUNT(*) FROM customers;
SELECT COUNT(*) FROM staff;
```

## Notes

- PostgreSQL table names are case-insensitive unless quoted
- When quoted (e.g., `"Jobs"`), they become case-sensitive
- Supabase tables are typically lowercase
- Always use lowercase in your code for consistency
- The migration maintains referential integrity
- No data is lost during table renames
- Foreign key constraints are preserved

## Support

If you encounter issues:

1. Check the SQL script output in Supabase
2. Review backend logs for errors
3. Verify table names: `\dt` in psql or SQL Editor
4. Test individual queries in Supabase SQL Editor

## Next Steps

1. ✅ Run `QUICK_CHECK_TABLES.sql` to verify current state
2. ✅ Run `FIX_TABLE_NAMES_SUPABASE.sql` if needed
3. ✅ Run `MIGRATE_USERS_TO_STAFF.sql` for user migration
4. ✅ Restart backend server
5. ✅ Test Tier 1 Dashboard
6. ✅ Assign locations to migrated staff members
7. ✅ Send password reset emails to migrated users



