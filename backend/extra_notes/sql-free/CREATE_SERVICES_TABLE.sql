-- ============================================
-- CREATE SERVICES TABLE FOR TIER1
-- Company-specific services management
-- ============================================

-- Create Services Table
CREATE TABLE services (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(100),
    base_price DECIMAL(10, 2) DEFAULT 0,
    duration_minutes INTEGER DEFAULT 60,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by INTEGER REFERENCES Users(id) ON DELETE SET NULL
);

-- Create indexes for performance
CREATE INDEX idx_services_company ON services(company_id);
CREATE INDEX idx_services_location ON services(location_id);
CREATE INDEX idx_services_category ON services(category);
CREATE INDEX idx_services_active ON services(is_active);

-- Add updated_at trigger
CREATE TRIGGER update_services_updated_at 
    BEFORE UPDATE ON services 
    FOR EACH ROW 
    EXECUTE FUNCTION update_updated_at_column();

-- Add comments for documentation
COMMENT ON TABLE services IS 'Company-specific services that can be offered to customers';
COMMENT ON COLUMN services.company_id IS 'Company that owns this service';
COMMENT ON COLUMN services.location_id IS 'Optional: specific location where service is offered (NULL = all locations)';
COMMENT ON COLUMN services.name IS 'Service name (e.g., "Basic Wash", "Premium Detailing")';
COMMENT ON COLUMN services.description IS 'Detailed description of the service';
COMMENT ON COLUMN services.category IS 'Service category (e.g., "Wash", "Detailing", "Maintenance")';
COMMENT ON COLUMN services.base_price IS 'Base price for the service';
COMMENT ON COLUMN services.duration_minutes IS 'Estimated duration in minutes';
COMMENT ON COLUMN services.is_active IS 'Whether the service is currently available for booking';

-- Add permissions for services module to tier permissions
-- First, add services permissions to existing tier 1-5 permissions for all companies
INSERT INTO tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 
    tier_level,
    company_id,
    'services',
    CASE 
        WHEN tier_level = 1 THEN TRUE  -- Tier 1: Full CRUD
        WHEN tier_level = 2 THEN TRUE  -- Tier 2: Full CRUD (not financial)
        WHEN tier_level = 3 THEN TRUE  -- Tier 3: Full CRUD (own location)
        WHEN tier_level = 4 THEN FALSE -- Tier 4: Read only
        WHEN tier_level = 5 THEN FALSE -- Tier 5: Read only
        ELSE FALSE
    END,
    TRUE,  -- All tiers can read services
    CASE 
        WHEN tier_level = 1 THEN TRUE  -- Tier 1: Full CRUD
        WHEN tier_level = 2 THEN TRUE  -- Tier 2: Full CRUD (not financial)
        WHEN tier_level = 3 THEN TRUE  -- Tier 3: Full CRUD (own location)
        WHEN tier_level = 4 THEN FALSE -- Tier 4: Read only
        WHEN tier_level = 5 THEN FALSE -- Tier 5: Read only
        ELSE FALSE
    END,
    CASE 
        WHEN tier_level = 1 THEN TRUE  -- Tier 1: Full CRUD
        WHEN tier_level = 2 THEN TRUE  -- Tier 2: Full CRUD (not financial)
        WHEN tier_level = 3 THEN TRUE  -- Tier 3: Full CRUD (own location)
        WHEN tier_level = 4 THEN FALSE -- Tier 4: Read only
        WHEN tier_level = 5 THEN FALSE -- Tier 5: Read only
        ELSE FALSE
    END,
    CASE 
        WHEN tier_level = 1 THEN '{"scope": "company"}'
        WHEN tier_level = 2 THEN '{"scope": "all_locations"}'
        WHEN tier_level = 3 THEN '{"scope": "own_location_only"}'
        WHEN tier_level = 4 THEN '{"scope": "read_only"}'
        WHEN tier_level = 5 THEN '{"scope": "read_only"}'
        ELSE '{"scope": "none"}'
    END
FROM tier_permissions 
WHERE module IN ('customers', 'jobs', 'inventory') 
AND company_id IS NOT NULL
GROUP BY tier_level, company_id
ON CONFLICT (tier_level, module, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid)) DO NOTHING;

-- Add Tier 0 (global) services permissions
INSERT INTO tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
VALUES (0, NULL, 'services', TRUE, TRUE, TRUE, TRUE, '{"scope": "all"}')
ON CONFLICT (tier_level, module, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid)) DO NOTHING;

-- Insert some sample services for demonstration
-- Note: This will only work if there are existing companies in the database
-- You may need to adjust the company_id values based on your actual company IDs

-- Example services (uncomment and modify company_id as needed):
/*
INSERT INTO services (company_id, name, description, category, base_price, duration_minutes) VALUES
('your-company-id-here', 'Basic Car Wash', 'Exterior wash with soap and water', 'Wash', 25.00, 30),
('your-company-id-here', 'Premium Car Wash', 'Exterior wash with wax and tire shine', 'Wash', 45.00, 45),
('your-company-id-here', 'Interior Cleaning', 'Vacuum, wipe down surfaces, clean windows', 'Cleaning', 35.00, 40),
('your-company-id-here', 'Full Service Detailing', 'Complete interior and exterior detailing', 'Detailing', 120.00, 120),
('your-company-id-here', 'Engine Cleaning', 'Engine bay cleaning and degreasing', 'Maintenance', 50.00, 60),
('your-company-id-here', 'Paint Correction', 'Professional paint correction and polishing', 'Detailing', 200.00, 180),
('your-company-id-here', 'Ceramic Coating', 'Professional ceramic coating application', 'Protection', 300.00, 240),
('your-company-id-here', 'Paint Protection Film', 'PPF installation for paint protection', 'Protection', 500.00, 300);
*/

-- Success message
DO $$
BEGIN
    RAISE NOTICE '✅ Services table created successfully!';
    RAISE NOTICE '';
    RAISE NOTICE 'Services Management Features:';
    RAISE NOTICE '  • Company-specific services';
    RAISE NOTICE '  • Location-specific services (optional)';
    RAISE NOTICE '  • Service categories and pricing';
    RAISE NOTICE '  • Duration tracking';
    RAISE NOTICE '  • Active/inactive status';
    RAISE NOTICE '';
    RAISE NOTICE 'Permissions Added:';
    RAISE NOTICE '  • Tier 0: Full access to all services';
    RAISE NOTICE '  • Tier 1: Full CRUD within company';
    RAISE NOTICE '  • Tier 2: Full CRUD across all locations';
    RAISE NOTICE '  • Tier 3: Full CRUD for own location only';
    RAISE NOTICE '  • Tier 4-5: Read-only access';
    RAISE NOTICE '';
    RAISE NOTICE 'Next Steps:';
    RAISE NOTICE '  1. Run this SQL script';
    RAISE NOTICE '  2. Create backend API endpoints';
    RAISE NOTICE '  3. Create frontend services management page';
    RAISE NOTICE '  4. Update booking form to use dynamic services';
END $$;
