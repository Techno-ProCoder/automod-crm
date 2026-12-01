-- Complete the tier values already supported by the application. Existing
-- tier names and permission rows are left intact.
ALTER TABLE public.tiers
  DROP CONSTRAINT IF EXISTS tiers_tier_level_check;
ALTER TABLE public.tiers
  ADD CONSTRAINT tiers_tier_level_check
  CHECK (tier_level IN (0, 1, 2, 3, 4, 5, 6, 7, 8, 11));

ALTER TABLE public.staff
  DROP CONSTRAINT IF EXISTS check_tier_level;
ALTER TABLE public.staff
  ADD CONSTRAINT check_tier_level
  CHECK (tier_level IN (0, 1, 2, 3, 4, 5, 6, 7, 8, 11));

INSERT INTO public.tiers (tier_level, tier_name, tier_code, description, is_active)
VALUES
  (6, 'Store Owner', 'T6', 'Warehouse/Store Owner - Manages inventory warehouses and supply chain', true),
  (7, 'Command Station', 'T7', 'Read-only warehouse jobs display board', true),
  (8, 'Driver', 'T8', 'Driver / Store Keeping House - vehicle relocation', true),
  (11, 'Tier 1A', 'T1A', 'Tier 1A operations and approvals', true)
ON CONFLICT (tier_level) DO NOTHING;

ALTER TABLE public.staff_schedules
  ADD COLUMN IF NOT EXISTS check_out_time TIME;
ALTER TABLE public.staff_schedules
  ADD COLUMN IF NOT EXISTS email_sent_at TIMESTAMPTZ;

-- Keep route authorization data present even before the first application boot.
INSERT INTO public.tier_permissions
  (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT p.tier_level, p.module, p.can_create, p.can_read, p.can_update, p.can_delete,
       p.additional_restrictions::jsonb
FROM (VALUES
  (6, 'inventory', true, true, true, false, '{"scope":"assigned_warehouse"}'),
  (6, 'skus', true, true, true, false, '{"scope":"company"}'),
  (6, 'stock', true, true, true, false, '{"scope":"assigned_warehouse"}'),
  (6, 'purchase_orders', true, true, true, false, '{"scope":"assigned_warehouse","requires_approval":true}'),
  (6, 'goods_receipts', true, true, true, false, '{"scope":"assigned_warehouse"}'),
  (6, 'vendors', true, true, true, false, '{"scope":"company"}'),
  (6, 'stock_transfers', true, true, true, false, '{"scope":"assigned_warehouse"}'),
  (6, 'warehouse_bills', true, true, true, false, '{"scope":"assigned_warehouse"}'),
  (6, 'internal_orders', true, true, true, false, '{"scope":"assigned_warehouse","can_fulfill":true}'),
  (6, 'staff', false, true, false, false, '{"scope":"assigned_warehouse"}'),
  (6, 'reports', false, true, false, false, '{"scope":"inventory_reports"}'),
  (6, 'notifications', false, true, true, false, '{"scope":"own"}'),
  (6, 'messages', true, true, true, false, '{"scope":"own"}'),
  (6, 'attendance', true, true, false, false, '{"scope":"self"}'),
  (6, 'services', false, true, false, false, '{"scope":"company"}'),
  (6, 'profile', false, true, true, false, '{"scope":"own"}'),
  (7, 'jobs', false, true, false, false, '{"scope":"assigned_location","read_only":true}'),
  (7, 'services', false, true, false, false, '{"scope":"assigned_location","read_only":true}'),
  (7, 'profile', false, true, true, false, '{"scope":"own"}'),
  (8, 'jobs', false, true, true, false, '{"scope":"assigned_location"}'),
  (8, 'attendance', true, true, true, false, '{"scope":"self"}'),
  (8, 'messages', true, true, true, false, '{"scope":"own"}'),
  (8, 'notifications', false, true, true, false, '{"scope":"own"}'),
  (8, 'profile', false, true, true, false, '{"scope":"own"}')
) AS p(tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
WHERE NOT EXISTS (
  SELECT 1 FROM public.tier_permissions existing
  WHERE existing.tier_level = p.tier_level
    AND existing.module = p.module
    AND existing.company_id IS NULL
);

CREATE INDEX IF NOT EXISTS idx_staff_schedules_company_date
  ON public.staff_schedules (company_id, schedule_date);
