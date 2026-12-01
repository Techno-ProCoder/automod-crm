-- Migration: Add missing inventory permissions for all companies
-- Run this if users are getting 403 Forbidden when trying to create/update/delete SKUs

-- Add inventory permissions for Tier 1 (Admin) - Full CRUD
INSERT INTO tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 
    1 as tier_level,
    id as company_id,
    'inventory' as module,
    true as can_create,
    true as can_read,
    true as can_update,
    true as can_delete,
    '{"scope": "company"}' as additional_restrictions
FROM companies
WHERE NOT EXISTS (
    SELECT 1 FROM tier_permissions 
    WHERE tier_level = 1 
    AND module = 'inventory' 
    AND company_id = companies.id
);

-- Add inventory permissions for Tier 2 (Area Manager) - Full CRUD
INSERT INTO tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 
    2 as tier_level,
    id as company_id,
    'inventory' as module,
    true as can_create,
    true as can_read,
    true as can_update,
    true as can_delete,
    '{"scope": "all_locations"}' as additional_restrictions
FROM companies
WHERE NOT EXISTS (
    SELECT 1 FROM tier_permissions 
    WHERE tier_level = 2 
    AND module = 'inventory' 
    AND company_id = companies.id
);

-- Add inventory permissions for Tier 3 (Store Manager) - CRUD for own location
INSERT INTO tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 
    3 as tier_level,
    id as company_id,
    'inventory' as module,
    true as can_create,
    true as can_read,
    true as can_update,
    true as can_delete,
    '{"scope": "own_location_only"}' as additional_restrictions
FROM companies
WHERE NOT EXISTS (
    SELECT 1 FROM tier_permissions 
    WHERE tier_level = 3 
    AND module = 'inventory' 
    AND company_id = companies.id
);

-- Add inventory permissions for Tier 4 (Sales Rep) - Read only
INSERT INTO tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 
    4 as tier_level,
    id as company_id,
    'inventory' as module,
    false as can_create,
    true as can_read,
    false as can_update,
    false as can_delete,
    '{"scope": "own_location_only"}' as additional_restrictions
FROM companies
WHERE NOT EXISTS (
    SELECT 1 FROM tier_permissions 
    WHERE tier_level = 4 
    AND module = 'inventory' 
    AND company_id = companies.id
);

-- Add inventory permissions for Tier 5 (Operations) - Read only
INSERT INTO tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 
    5 as tier_level,
    id as company_id,
    'inventory' as module,
    false as can_create,
    true as can_read,
    false as can_update,
    false as can_delete,
    '{"scope": "own_only"}' as additional_restrictions
FROM companies
WHERE NOT EXISTS (
    SELECT 1 FROM tier_permissions 
    WHERE tier_level = 5 
    AND module = 'inventory' 
    AND company_id = companies.id
);

-- Verify the permissions were added
SELECT 
    tp.tier_level,
    c.name as company_name,
    tp.module,
    tp.can_create,
    tp.can_read,
    tp.can_update,
    tp.can_delete
FROM tier_permissions tp
JOIN companies c ON tp.company_id = c.id
WHERE tp.module = 'inventory'
ORDER BY c.name, tp.tier_level;
