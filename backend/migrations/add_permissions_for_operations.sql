-- ============================================
-- Database Migration: Add Permissions for Daily Operations
-- Created: 2026-01-24
-- Description: Adds 'reviews' permission and updates 'reports'/'inventory' permissions
-- ============================================

DO $$ 
DECLARE
    company_record RECORD;
    t_level INTEGER;
BEGIN
    -- 1. Insert permissions for Tier 0 (Superadmin) - Global (company_id is NULL)
    IF NOT EXISTS (SELECT 1 FROM tier_permissions WHERE tier_level = 0 AND module = 'reviews' AND company_id IS NULL) THEN
        INSERT INTO tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, company_id, created_at, updated_at)
        VALUES (0, 'reviews', true, true, true, true, NULL, NOW(), NOW());
    END IF;

    -- 2. Loop through all active companies to add permissions for Tiers 1-5 & 11
    FOR company_record IN SELECT id FROM companies WHERE is_active = true LOOP
        
        -- A. Add 'reviews' module permissions
        -- Tier 1 & 11 (Admin/Superior): Full access
        FOREACH t_level IN ARRAY ARRAY[1, 11] LOOP
            IF NOT EXISTS (SELECT 1 FROM tier_permissions WHERE tier_level = t_level AND module = 'reviews' AND company_id = company_record.id) THEN
                INSERT INTO tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, company_id, created_at, updated_at)
                VALUES (t_level, 'reviews', true, true, true, true, company_record.id, NOW(), NOW());
            END IF;
        END LOOP;

        -- Tier 2 (Manager): Full access
        IF NOT EXISTS (SELECT 1 FROM tier_permissions WHERE tier_level = 2 AND module = 'reviews' AND company_id = company_record.id) THEN
            INSERT INTO tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, company_id, created_at, updated_at)
            VALUES (2, 'reviews', true, true, true, true, company_record.id, NOW(), NOW());
        END IF;

        -- Tier 3 (Store Rep): Create/Read
        IF NOT EXISTS (SELECT 1 FROM tier_permissions WHERE tier_level = 3 AND module = 'reviews' AND company_id = company_record.id) THEN
            INSERT INTO tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, company_id, created_at, updated_at)
            VALUES (3, 'reviews', true, true, false, false, company_record.id, NOW(), NOW());
        END IF;

        -- Tier 4 & 5 (Staff): Create only (Submit feedback/review on behalf of customer)
        FOREACH t_level IN ARRAY ARRAY[4, 5] LOOP
            IF NOT EXISTS (SELECT 1 FROM tier_permissions WHERE tier_level = t_level AND module = 'reviews' AND company_id = company_record.id) THEN
                INSERT INTO tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, company_id, created_at, updated_at)
                VALUES (t_level, 'reviews', true, false, false, false, company_record.id, NOW(), NOW());
            END IF;
        END LOOP;

        -- B. Update 'reports' module permissions (Ensure Tier 2 & 3 can CREATE daily sheets)
        -- Tier 2 & 3
        FOREACH t_level IN ARRAY ARRAY[2, 3] LOOP
            IF EXISTS (SELECT 1 FROM tier_permissions WHERE tier_level = t_level AND module = 'reports' AND company_id = company_record.id) THEN
                UPDATE tier_permissions 
                SET can_create = true, updated_at = NOW()
                WHERE tier_level = t_level AND module = 'reports' AND company_id = company_record.id;
            ELSE
                -- If permission record missing entirely, insert it
                INSERT INTO tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, company_id, created_at, updated_at)
                VALUES (t_level, 'reports', true, true, false, false, company_record.id, NOW(), NOW());
            END IF;
        END LOOP;

        -- C. Update 'inventory' module permissions (Ensure Tier 2 can UPDATE for yellow towels)
        IF EXISTS (SELECT 1 FROM tier_permissions WHERE tier_level = 2 AND module = 'inventory' AND company_id = company_record.id) THEN
            UPDATE tier_permissions 
            SET can_update = true, updated_at = NOW()
            WHERE tier_level = 2 AND module = 'inventory' AND company_id = company_record.id;
        END IF;

    END LOOP;
END $$;

-- Success message
SELECT 'Migration completed successfully: Added/Updated permissions for Reviews, Reports, and Inventory' as message;
