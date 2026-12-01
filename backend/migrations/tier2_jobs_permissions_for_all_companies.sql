-- Tier 2 My Jobs worker routes require jobs:update (PATCH /tier2/jobs/:id/status).
-- Some companies were created without a tier_permissions row for tier_level=2, module=jobs,
-- which caused 403 "Access denied. Required permission: update on jobs".
-- Seed the default area-manager jobs permission for every company that is missing it.

INSERT INTO public.tier_permissions (
  tier_level,
  company_id,
  module,
  can_create,
  can_read,
  can_update,
  can_delete,
  additional_restrictions
)
SELECT
  2,
  c.id,
  'jobs',
  TRUE,
  TRUE,
  TRUE,
  TRUE,
  '{"scope": "all_locations"}'::jsonb
FROM public.companies c
WHERE NOT EXISTS (
  SELECT 1
  FROM public.tier_permissions tp
  WHERE tp.tier_level = 2
    AND tp.module = 'jobs'
    AND tp.company_id = c.id
);
