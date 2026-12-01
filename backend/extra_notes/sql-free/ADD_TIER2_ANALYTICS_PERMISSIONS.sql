-- Add analytics permissions for Tier 2 (Area Manager)
-- Tier 2 should have READ-ONLY access to analytics

-- First, check if the permission already exists and delete it if it does
DELETE FROM tier_permissions 
WHERE tier_level = 2 AND module = 'analytics';

-- Insert analytics permission for Tier 2 with read-only access
-- Note: This should be added for each company that has Tier 2 users
-- If your tier_permissions table has a company_id column, you'll need to add it per company

-- For systems with company_id in tier_permissions:
-- Replace 'YOUR_COMPANY_ID_HERE' with actual company UUID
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
ON CONFLICT (tier_level, module, company_id) 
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



