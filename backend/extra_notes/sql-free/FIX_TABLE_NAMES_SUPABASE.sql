-- ============================================
-- FIX TABLE NAME CAPITALIZATION IN SUPABASE
-- ============================================
-- PostgreSQL is case-sensitive when table names are quoted
-- This script renames capitalized tables to lowercase

-- Run these commands ONE BY ONE in Supabase SQL Editor
-- Check the results after each command before proceeding

-- ============================================
-- STEP 1: Check current table names
-- ============================================

SELECT tablename 
FROM pg_tables 
WHERE schemaname = 'public' 
  AND tablename ~ '[A-Z]'
ORDER BY tablename;

-- ============================================
-- STEP 2: Rename capitalized tables to lowercase
-- ============================================
-- IMPORTANT: Only run these if the tables exist with capital letters
-- Check the output from STEP 1 first!

-- Rename Jobs to jobs (if exists)
ALTER TABLE IF EXISTS "Jobs" RENAME TO jobs;

-- Rename Customers to customers (if exists)
ALTER TABLE IF EXISTS "Customers" RENAME TO customers;

-- Rename Staff to staff (if exists)
ALTER TABLE IF EXISTS "Staff" RENAME TO staff;

-- Rename Invoices to invoices (if exists)
ALTER TABLE IF EXISTS "Invoices" RENAME TO invoices;

-- Rename Users to users (if exists)
ALTER TABLE IF EXISTS "Users" RENAME TO users;

-- Rename Tiers to tiers (if exists)
ALTER TABLE IF EXISTS "Tiers" RENAME TO tiers;

-- Rename Settings to settings (if exists)
ALTER TABLE IF EXISTS "Settings" RENAME TO settings;

-- Rename Vehicles to vehicles (if exists)
ALTER TABLE IF EXISTS "Vehicles" RENAME TO vehicles;

-- Rename Messages to messages (if exists)
ALTER TABLE IF EXISTS "Messages" RENAME TO messages;

-- Rename Notifications to notifications (if exists)
ALTER TABLE IF EXISTS "Notifications" RENAME TO notifications;

-- Rename Evaluation to evaluation (if exists)
ALTER TABLE IF EXISTS "Evaluation" RENAME TO evaluation;

-- Rename Attendance to attendance (if exists)
ALTER TABLE IF EXISTS "Attendance" RENAME TO attendance;

-- Rename Inventory_Items to inventory_items (if exists)
ALTER TABLE IF EXISTS "Inventory_Items" RENAME TO inventory_items;

-- Rename Media_Retention to media_retention (if exists)
ALTER TABLE IF EXISTS "Media_Retention" RENAME TO media_retention;

-- Rename Forms to forms (if exists)
ALTER TABLE IF EXISTS "Forms" RENAME TO forms;

-- Rename Schedule to schedule (if exists)
ALTER TABLE IF EXISTS "Schedule" RENAME TO schedule;

-- Rename Reports to reports (if exists)
ALTER TABLE IF EXISTS "Reports" RENAME TO reports;

-- Rename Report_Schedule to report_schedule (if exists)
ALTER TABLE IF EXISTS "Report_Schedule" RENAME TO report_schedule;

-- Rename KPIs to kpis (if exists)
ALTER TABLE IF EXISTS "KPIs" RENAME TO kpis;

-- Rename Alerts to alerts (if exists)
ALTER TABLE IF EXISTS "Alerts" RENAME TO alerts;

-- Rename Stores to stores (if exists)
ALTER TABLE IF EXISTS "Stores" RENAME TO stores;

-- Rename Store_Ratings to store_ratings (if exists)
ALTER TABLE IF EXISTS "Store_Ratings" RENAME TO store_ratings;

-- Rename Reviews to reviews (if exists)
ALTER TABLE IF EXISTS "Reviews" RENAME TO reviews;

-- ============================================
-- STEP 3: Verify all tables are now lowercase
-- ============================================

SELECT 
    tablename as table_name,
    'lowercase' as status
FROM pg_tables 
WHERE schemaname = 'public' 
  AND tablename !~ '[A-Z]'
ORDER BY tablename;

-- Check if any capitalized tables remain
SELECT 
    CASE 
        WHEN COUNT(*) = 0 THEN '✓ All tables are lowercase'
        ELSE '✗ Some tables still have capitals: ' || STRING_AGG(tablename, ', ')
    END as result
FROM pg_tables 
WHERE schemaname = 'public' 
  AND tablename ~ '[A-Z]';

-- ============================================
-- STEP 4: Test queries on fixed tables
-- ============================================

-- Test jobs table
SELECT COUNT(*) as jobs_count FROM jobs;

-- Test customers table
SELECT COUNT(*) as customers_count FROM customers;

-- Test staff table
SELECT COUNT(*) as staff_count FROM staff;

-- Test invoices table
SELECT COUNT(*) as invoices_count FROM invoices;

-- Test users table
SELECT COUNT(*) as users_count FROM users;

-- ============================================
-- SUCCESS MESSAGE
-- ============================================

DO $$
BEGIN
    RAISE NOTICE '✅ Table name fixes applied!';
    RAISE NOTICE '';
    RAISE NOTICE 'All tables should now be lowercase and accessible.';
    RAISE NOTICE 'Your backend API calls should now work correctly.';
    RAISE NOTICE '';
END $$;



