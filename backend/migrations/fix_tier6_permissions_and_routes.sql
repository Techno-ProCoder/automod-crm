-- Migration: Fix Tier 6 Permissions for Shared Routes
-- Description: Adds missing tier 6 permissions for services module
--              and ensures all shared route permissions work correctly
-- Date: 2026-02-16

-- ============================================
-- IMPORTANT: Run add_inventory_warehouse_features.sql FIRST
-- That migration creates the internal_orders, internal_order_items,
-- vendor_invoices, sku_order_limits, company_approval_settings,
-- and order_receipts tables which are required for tier6 internal orders.
-- ============================================

-- ============================================
-- PART 1: Add Missing Services Permission for Tier 6
-- ============================================

-- Tier 6 needs read access to services (used by shared Inventory component on vendors page)
INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 6, 'services', false, true, false, false, '{"scope": "company"}'::jsonb
WHERE NOT EXISTS (
  SELECT 1 FROM public.tier_permissions 
  WHERE tier_level = 6 AND module = 'services'
);

-- ============================================
-- PART 2: Verify All Required Tier 6 Permissions Exist
-- ============================================

-- Ensure all tier 6 permissions exist (idempotent - won't duplicate)
INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT t.tier_level, t.module, t.can_create, t.can_read, t.can_update, t.can_delete, t.additional_restrictions
FROM (VALUES
  (6, 'inventory', true, true, true, false, '{"scope": "assigned_warehouse"}'::jsonb),
  (6, 'skus', true, true, true, false, '{"scope": "company"}'::jsonb),
  (6, 'stock', true, true, true, false, '{"scope": "assigned_warehouse"}'::jsonb),
  (6, 'purchase_orders', true, true, true, false, '{"scope": "assigned_warehouse", "requires_approval": true}'::jsonb),
  (6, 'goods_receipts', true, true, true, false, '{"scope": "assigned_warehouse"}'::jsonb),
  (6, 'vendors', true, true, true, false, '{"scope": "company"}'::jsonb),
  (6, 'stock_transfers', true, true, true, false, '{"scope": "assigned_warehouse"}'::jsonb),
  (6, 'warehouse_bills', true, true, true, false, '{"scope": "assigned_warehouse"}'::jsonb),
  (6, 'staff', false, true, false, false, '{"scope": "assigned_warehouse"}'::jsonb),
  (6, 'reports', false, true, false, false, '{"scope": "inventory_reports"}'::jsonb),
  (6, 'notifications', false, true, true, false, '{"scope": "own"}'::jsonb),
  (6, 'messages', true, true, true, false, '{"scope": "own"}'::jsonb),
  (6, 'attendance', true, true, false, false, '{"scope": "self"}'::jsonb),
  (6, 'services', false, true, false, false, '{"scope": "company"}'::jsonb),
  (6, 'internal_orders', true, true, true, false, '{"scope": "assigned_warehouse", "can_fulfill": true}'::jsonb),
  (6, 'profile', false, true, true, false, '{"scope": "own"}'::jsonb)
) AS t(tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
WHERE NOT EXISTS (
  SELECT 1 FROM public.tier_permissions tp 
  WHERE tp.tier_level = t.tier_level AND tp.module = t.module
);

-- ============================================
-- VERIFICATION QUERIES (Run manually to verify)
-- ============================================
-- SELECT * FROM public.tier_permissions WHERE tier_level = 6 ORDER BY module;
-- SELECT COUNT(*) FROM public.tier_permissions WHERE tier_level = 6;
-- Expected modules: attendance, goods_receipts, internal_orders, inventory, messages, 
--                   notifications, purchase_orders, reports, services, skus, staff, 
--                   profile, stock, stock_transfers, vendors, warehouse_bills

-- ============================================
-- END OF MIGRATION
-- ============================================
