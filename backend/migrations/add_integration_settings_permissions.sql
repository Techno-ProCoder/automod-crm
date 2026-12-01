-- Migration: Add integration_settings permissions for Tier 1 users
-- Run this AFTER creating the integration_credentials table
-- This adds permissions for each company

-- Add permissions for tier 1 (Admin) - full access to integration settings
-- For each company, tier 1 users can create, read, update, and delete credentials
INSERT INTO tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, company_id)
SELECT 1, 'integration_settings', true, true, true, true, id 
FROM companies
WHERE id NOT IN (
  SELECT company_id FROM tier_permissions WHERE tier_level = 1 AND module = 'integration_settings' AND company_id IS NOT NULL
);

-- Tier 2 (Area Manager) - read-only access to integration settings
INSERT INTO tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, company_id)
SELECT 2, 'integration_settings', false, true, false, false, id 
FROM companies
WHERE id NOT IN (
  SELECT company_id FROM tier_permissions WHERE tier_level = 2 AND module = 'integration_settings' AND company_id IS NOT NULL
);

-- Note: Tier 3, 4, 5 do not have access to integration settings by default
-- If you want to give them read access, uncomment and run the following:
/*
INSERT INTO tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, company_id)
SELECT 3, 'integration_settings', false, true, false, false, id 
FROM companies
WHERE id NOT IN (
  SELECT company_id FROM tier_permissions WHERE tier_level = 3 AND module = 'integration_settings' AND company_id IS NOT NULL
);
*/

-- Optional: Verify the permissions were added
-- SELECT tp.*, c.name as company_name 
-- FROM tier_permissions tp 
-- JOIN companies c ON tp.company_id = c.id 
-- WHERE module = 'integration_settings' 
-- ORDER BY c.name, tp.tier_level;

























