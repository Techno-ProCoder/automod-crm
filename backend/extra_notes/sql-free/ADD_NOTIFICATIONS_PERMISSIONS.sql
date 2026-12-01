-- ============================================
-- ADD NOTIFICATIONS PERMISSIONS TO TIER SYSTEM
-- ============================================
-- This adds the notifications module permissions that are missing

-- Add notifications permissions for Tier 0 (Superadmin) - Global permissions
INSERT INTO tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
VALUES (
    0,
    NULL,
    'notifications',
    TRUE,
    TRUE,
    TRUE,
    TRUE,
    '{"scope": "global"}'::jsonb
)
ON CONFLICT (tier_level, module, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
DO NOTHING;

-- Add notifications permissions for Tier 1 (Admin) - Full CRUD
INSERT INTO tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 
    1 as tier_level,
    id as company_id,
    'notifications' as module,
    TRUE as can_create,
    TRUE as can_read,
    TRUE as can_update,
    TRUE as can_delete,
    '{"scope": "company"}' as additional_restrictions
FROM companies
WHERE NOT EXISTS (
    SELECT 1 FROM tier_permissions 
    WHERE tier_level = 1 
    AND module = 'notifications' 
    AND company_id = companies.id
);

-- Add notifications permissions for Tier 2 (Area Manager) - CRUD
INSERT INTO tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 
    2 as tier_level,
    id as company_id,
    'notifications' as module,
    TRUE as can_create,
    TRUE as can_read,
    TRUE as can_update,
    TRUE as can_delete,
    '{"scope": "all_locations"}' as additional_restrictions
FROM companies
WHERE NOT EXISTS (
    SELECT 1 FROM tier_permissions 
    WHERE tier_level = 2 
    AND module = 'notifications' 
    AND company_id = companies.id
);

-- Add notifications permissions for Tier 3 (Store Manager) - CRUD for own location
INSERT INTO tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 
    3 as tier_level,
    id as company_id,
    'notifications' as module,
    TRUE as can_create,
    TRUE as can_read,
    TRUE as can_update,
    TRUE as can_delete,
    '{"scope": "own_location_only"}' as additional_restrictions
FROM companies
WHERE NOT EXISTS (
    SELECT 1 FROM tier_permissions 
    WHERE tier_level = 3 
    AND module = 'notifications' 
    AND company_id = companies.id
);

-- Add notifications permissions for Tier 4 (Sales Rep) - Create and Read
INSERT INTO tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 
    4 as tier_level,
    id as company_id,
    'notifications' as module,
    TRUE as can_create,
    TRUE as can_read,
    FALSE as can_update,
    FALSE as can_delete,
    '{"scope": "own_location_only"}' as additional_restrictions
FROM companies
WHERE NOT EXISTS (
    SELECT 1 FROM tier_permissions 
    WHERE tier_level = 4 
    AND module = 'notifications' 
    AND company_id = companies.id
);

-- Add notifications permissions for Tier 5 (Operations) - Read only for assigned
INSERT INTO tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 
    5 as tier_level,
    id as company_id,
    'notifications' as module,
    FALSE as can_create,
    TRUE as can_read,
    FALSE as can_update,
    FALSE as can_delete,
    '{"scope": "own_only"}' as additional_restrictions
FROM companies
WHERE NOT EXISTS (
    SELECT 1 FROM tier_permissions 
    WHERE tier_level = 5 
    AND module = 'notifications' 
    AND company_id = companies.id
);

-- Verify the permissions were added
SELECT 
    tp.tier_level,
    t.tier_name,
    c.name as company_name,
    tp.module,
    tp.can_create,
    tp.can_read,
    tp.can_update,
    tp.can_delete,
    tp.additional_restrictions
FROM tier_permissions tp
LEFT JOIN tiers t ON tp.tier_level = t.tier_level
LEFT JOIN companies c ON tp.company_id = c.id
WHERE tp.module = 'notifications'
ORDER BY tp.tier_level, c.name;

-- ============================================
-- SUCCESS MESSAGE
-- ============================================

DO $$
BEGIN
    RAISE NOTICE '✅ Notifications permissions added successfully!';
    RAISE NOTICE '';
    RAISE NOTICE 'All tiers now have appropriate notifications module permissions.';
    RAISE NOTICE 'Users should now be able to access the Notifications page.';
    RAISE NOTICE '';
END $$;
