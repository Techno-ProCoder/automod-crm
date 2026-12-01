-- ============================================
-- AutoModCRM DATABASE SCHEMA WITH TIER SYSTEM
-- Multi-Company & Multi-Location Support
-- ============================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";  -- For full-text search

-- ============================================
-- ENUM TYPES
-- ============================================

CREATE TYPE job_status AS ENUM (
    'not_started',
    'waiting',
    'in_progress',
    'paused',
    'completed',
    'cancelled',
    'delayed'
);

CREATE TYPE job_task_type AS ENUM (
    'pre_inspection',
    'cutting',
    'application',
    'post_inspection',
    'delivery',
    'other'
);

CREATE TYPE sku_category AS ENUM (
    'film',
    'coating',
    'tool',
    'chemical',
    'accessory',
    'service',
    'other'
);

CREATE TYPE po_status AS ENUM (
    'draft',
    'sent',
    'partial',
    'received',
    'cancelled'
);

CREATE TYPE invoice_status AS ENUM (
    'draft',
    'sent',
    'partial',
    'paid',
    'overdue',
    'cancelled'
);

-- Drop tables if they exist (in reverse dependency order)
DROP TABLE IF EXISTS stock_transfers CASCADE;
DROP TABLE IF EXISTS goods_receipts CASCADE;
DROP TABLE IF EXISTS po_items CASCADE;
DROP TABLE IF EXISTS purchase_orders CASCADE;
DROP TABLE IF EXISTS vendors CASCADE;
DROP TABLE IF EXISTS stock_txns CASCADE;
DROP TABLE IF EXISTS stock CASCADE;
DROP TABLE IF EXISTS skus CASCADE;
DROP TABLE IF EXISTS payments CASCADE;
DROP TABLE IF EXISTS invoice_items CASCADE;
DROP TABLE IF EXISTS bookings CASCADE;
DROP TABLE IF EXISTS job_tasks CASCADE;
DROP TABLE IF EXISTS job_delays CASCADE;
DROP TABLE IF EXISTS tier_permissions CASCADE;
DROP TABLE IF EXISTS user_activity_log CASCADE;
DROP TABLE IF EXISTS password_resets CASCADE;
DROP TABLE IF EXISTS Profile CASCADE;
DROP TABLE IF EXISTS job_staff_assignments CASCADE;
DROP TABLE IF EXISTS Evaluation CASCADE;
DROP TABLE IF EXISTS Attendance CASCADE;
DROP TABLE IF EXISTS employee_performance CASCADE;
DROP TABLE IF EXISTS Reviews CASCADE;
DROP TABLE IF EXISTS Store_Ratings CASCADE;
DROP TABLE IF EXISTS Stores CASCADE;
DROP TABLE IF EXISTS Alerts CASCADE;
DROP TABLE IF EXISTS KPIs CASCADE;
DROP TABLE IF EXISTS Report_Schedule CASCADE;
DROP TABLE IF EXISTS Reports CASCADE;
DROP TABLE IF EXISTS Schedule CASCADE;
DROP TABLE IF EXISTS Settings CASCADE;
DROP TABLE IF EXISTS Forms CASCADE;
DROP TABLE IF EXISTS Media_Retention CASCADE;
DROP TABLE IF EXISTS Inventory_Items CASCADE;
DROP TABLE IF EXISTS Invoices CASCADE;
DROP TABLE IF EXISTS dashboard_jobs CASCADE;
DROP TABLE IF EXISTS Jobs CASCADE;
DROP TABLE IF EXISTS Vehicles CASCADE;
DROP TABLE IF EXISTS Messages CASCADE;
DROP TABLE IF EXISTS Notifications CASCADE;
DROP TABLE IF EXISTS Staff CASCADE;
DROP TABLE IF EXISTS Customers CASCADE;
DROP TABLE IF EXISTS Users CASCADE;
DROP TABLE IF EXISTS Tiers CASCADE;
DROP TABLE IF EXISTS bays CASCADE;
DROP TABLE IF EXISTS locations CASCADE;
DROP TABLE IF EXISTS companies CASCADE;

-- ============================================
-- COMPANY & LOCATION MANAGEMENT
-- ============================================

-- Companies Table - Top level organization
CREATE TABLE companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    subdomain TEXT UNIQUE,
    country_code TEXT,          -- ISO-3166
    currency TEXT DEFAULT 'INR', -- ISO-4217
    logo_url TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Locations Table - Physical store/service locations
CREATE TABLE locations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    branch_code VARCHAR(50) UNIQUE,
    address_json JSONB,
    time_zone TEXT NOT NULL DEFAULT 'Asia/Kolkata',  -- IANA TZ
    bays_count INT NOT NULL DEFAULT 1,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_locations_company ON locations(company_id);

-- Bays Table - Service bays within locations
CREATE TABLE bays (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    bay_number INTEGER,
    bay_capacity INTEGER DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_bays_location ON bays(location_id);
CREATE INDEX idx_bays_company ON bays(company_id);

-- ============================================
-- TIER MANAGEMENT SYSTEM
-- ============================================

-- Tiers Table - Defines access levels
CREATE TABLE Tiers (
    id SERIAL PRIMARY KEY,
    tier_level INTEGER UNIQUE NOT NULL CHECK (tier_level BETWEEN 0 AND 5),
    tier_name VARCHAR(100) NOT NULL,
    tier_code VARCHAR(50) UNIQUE NOT NULL,
    description TEXT,
    max_members INTEGER,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Insert tier definitions
INSERT INTO Tiers (tier_level, tier_name, tier_code, description, max_members) VALUES
(0, 'Superadmin', 'TIER0_SUPERADMIN', 'Development team and system administrators - Full system access', 10),
(1, 'Admin', 'TIER1_ADMIN', 'Complete Portal access - Full CRUD operations on all modules (4-5 Members)', 5),
(2, 'Area Manager', 'TIER2_AREA_MANAGER', 'Read-only for financials and sales - No Update/Delete for those modules. Full access to other areas', NULL),
(3, 'Store Manager', 'TIER3_STORE_MANAGER', 'Same as Area Manager but limited to their assigned store only', NULL),
(4, 'Sales Representative', 'TIER4_SALES_REP', 'Job creation, progress notifications, customer portal, and sales portal access', NULL),
(5, 'Operations Staff', 'TIER5_OPS_STAFF', 'Attendance marking, job task assignments, update status for assigned jobs only (Driver, Tinter, Cutter, Cleaner, etc.)', NULL);

-- Tier Permissions Table - Defines granular permissions per tier
-- Tier 0: Global permissions (company_id = NULL) - for developers/superadmins
-- Tier 1-5: Company-specific permissions (customizable by Tier 0)
CREATE TABLE tier_permissions (
    id SERIAL PRIMARY KEY,
    tier_level INTEGER REFERENCES Tiers(tier_level) ON DELETE CASCADE,
    company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
    module VARCHAR(100) NOT NULL,
    can_create BOOLEAN DEFAULT FALSE,
    can_read BOOLEAN DEFAULT FALSE,
    can_update BOOLEAN DEFAULT FALSE,
    can_delete BOOLEAN DEFAULT FALSE,
    additional_restrictions JSONB,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_tier_permissions_company ON tier_permissions(company_id);
-- Unique constraint: tier_level + module + company_id (with NULL handling)
CREATE UNIQUE INDEX tier_permissions_unique_idx 
ON tier_permissions (tier_level, module, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));

COMMENT ON TABLE tier_permissions IS 'Tier-based permissions. Tier 0 (company_id = NULL) is global for developers. Tiers 1-5 are company-specific and customizable by Tier 0 users.';
COMMENT ON COLUMN tier_permissions.company_id IS 'NULL for Tier 0 (global permissions), UUID for Tiers 1-5 (company-specific permissions)';

-- Insert tier 0 permissions ONLY (global, company_id = NULL)
-- Tier 1-5 permissions will be created automatically per company via trigger
INSERT INTO tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions) VALUES
-- TIER 0: Superadmin - Full access to everything (GLOBAL)
(0, NULL, 'users', TRUE, TRUE, TRUE, TRUE, '{"scope": "all", "notes": "Full system access"}'),
(0, NULL, 'companies', TRUE, TRUE, TRUE, TRUE, '{"scope": "all"}'),
(0, NULL, 'locations', TRUE, TRUE, TRUE, TRUE, '{"scope": "all"}'),
(0, NULL, 'customers', TRUE, TRUE, TRUE, TRUE, '{"scope": "all"}'),
(0, NULL, 'staff', TRUE, TRUE, TRUE, TRUE, '{"scope": "all"}'),
(0, NULL, 'jobs', TRUE, TRUE, TRUE, TRUE, '{"scope": "all"}'),
(0, NULL, 'invoices', TRUE, TRUE, TRUE, TRUE, '{"scope": "all"}'),
(0, NULL, 'inventory', TRUE, TRUE, TRUE, TRUE, '{"scope": "all"}'),
(0, NULL, 'reports', TRUE, TRUE, TRUE, TRUE, '{"scope": "all"}'),
(0, NULL, 'settings', TRUE, TRUE, TRUE, TRUE, '{"scope": "all"}'),
(0, NULL, 'analytics', TRUE, TRUE, TRUE, TRUE, '{"scope": "all"}'),
(0, NULL, 'sales', TRUE, TRUE, TRUE, TRUE, '{"scope": "all"}'),
(0, NULL, 'financials', TRUE, TRUE, TRUE, TRUE, '{"scope": "all"}'),
(0, NULL, 'tier_permissions', TRUE, TRUE, TRUE, TRUE, '{"scope": "all", "notes": "Can manage tier permissions for all companies"}');

-- Function to create default tier 1-5 permissions for a company
CREATE OR REPLACE FUNCTION create_default_tier_permissions(p_company_id UUID)
RETURNS void AS $$
DECLARE
    v_exists BOOLEAN;
BEGIN
    -- Check if permissions already exist for this company
    SELECT EXISTS (
        SELECT 1 FROM tier_permissions WHERE company_id = p_company_id LIMIT 1
    ) INTO v_exists;
    
    -- If permissions already exist, don't create duplicates
    IF v_exists THEN
        RETURN;
    END IF;

    -- TIER 1: Admin - Full CRUD on all modules (within company)
    INSERT INTO tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions) VALUES
    (1, p_company_id, 'users', TRUE, TRUE, TRUE, TRUE, '{"scope": "company", "cannot_modify": ["tier0"]}'),
    (1, p_company_id, 'locations', TRUE, TRUE, TRUE, TRUE, '{"scope": "company"}'),
    (1, p_company_id, 'customers', TRUE, TRUE, TRUE, TRUE, '{"scope": "company"}'),
    (1, p_company_id, 'staff', TRUE, TRUE, TRUE, TRUE, '{"scope": "company", "cannot_modify_tiers": [0]}'),
    (1, p_company_id, 'jobs', TRUE, TRUE, TRUE, TRUE, '{"scope": "company"}'),
    (1, p_company_id, 'invoices', TRUE, TRUE, TRUE, TRUE, '{"scope": "company"}'),
    (1, p_company_id, 'inventory', TRUE, TRUE, TRUE, TRUE, '{"scope": "company"}'),
    (1, p_company_id, 'reports', TRUE, TRUE, TRUE, TRUE, '{"scope": "company"}'),
    (1, p_company_id, 'settings', TRUE, TRUE, TRUE, TRUE, '{"scope": "company", "restricted_settings": ["system_critical"]}'),
    (1, p_company_id, 'analytics', TRUE, TRUE, TRUE, TRUE, '{"scope": "company"}'),
    (1, p_company_id, 'sales', TRUE, TRUE, TRUE, TRUE, '{"scope": "company"}'),
    (1, p_company_id, 'financials', TRUE, TRUE, TRUE, TRUE, '{"scope": "company"}'),
    (1, p_company_id, 'attendance', TRUE, TRUE, TRUE, TRUE, '{"scope": "company"}'),

    -- TIER 2: Area Manager - No Update/Delete for financials and sales
    (2, p_company_id, 'customers', TRUE, TRUE, TRUE, TRUE, '{"scope": "all_locations"}'),
    (2, p_company_id, 'staff', TRUE, TRUE, TRUE, TRUE, '{"scope": "all_locations", "cannot_modify_tiers": [0, 1]}'),
    (2, p_company_id, 'jobs', TRUE, TRUE, TRUE, TRUE, '{"scope": "all_locations"}'),
    (2, p_company_id, 'invoices', TRUE, TRUE, FALSE, FALSE, '{"scope": "all_locations", "note": "Read-only for financials"}'),
    (2, p_company_id, 'inventory', TRUE, TRUE, TRUE, TRUE, '{"scope": "all_locations"}'),
    (2, p_company_id, 'reports', FALSE, TRUE, FALSE, FALSE, '{"scope": "all_locations"}'),
    (2, p_company_id, 'settings', FALSE, TRUE, FALSE, FALSE, '{"scope": "limited"}'),
    (2, p_company_id, 'analytics', FALSE, TRUE, FALSE, FALSE, '{"scope": "all_locations"}'),
    (2, p_company_id, 'sales', TRUE, TRUE, FALSE, FALSE, '{"scope": "all_locations", "note": "Read-only for sales"}'),
    (2, p_company_id, 'financials', FALSE, TRUE, FALSE, FALSE, '{"scope": "all_locations", "note": "Read-only"}'),
    (2, p_company_id, 'attendance', TRUE, TRUE, TRUE, TRUE, '{"scope": "all_locations"}'),

    -- TIER 3: Store Manager - Same as TIER2 but limited to their store
    (3, p_company_id, 'customers', TRUE, TRUE, TRUE, TRUE, '{"scope": "own_location_only"}'),
    (3, p_company_id, 'staff', TRUE, TRUE, TRUE, TRUE, '{"scope": "own_location_only", "cannot_modify_tiers": [0, 1, 2]}'),
    (3, p_company_id, 'jobs', TRUE, TRUE, TRUE, TRUE, '{"scope": "own_location_only"}'),
    (3, p_company_id, 'invoices', TRUE, TRUE, FALSE, FALSE, '{"scope": "own_location_only", "note": "Read-only for financials"}'),
    (3, p_company_id, 'inventory', TRUE, TRUE, TRUE, TRUE, '{"scope": "own_location_only"}'),
    (3, p_company_id, 'reports', FALSE, TRUE, FALSE, FALSE, '{"scope": "own_location_only"}'),
    (3, p_company_id, 'settings', FALSE, TRUE, FALSE, FALSE, '{"scope": "limited"}'),
    (3, p_company_id, 'analytics', FALSE, TRUE, FALSE, FALSE, '{"scope": "own_location_only"}'),
    (3, p_company_id, 'sales', TRUE, TRUE, FALSE, FALSE, '{"scope": "own_location_only", "note": "Read-only for sales"}'),
    (3, p_company_id, 'financials', FALSE, TRUE, FALSE, FALSE, '{"scope": "own_location_only", "note": "Read-only"}'),
    (3, p_company_id, 'attendance', TRUE, TRUE, TRUE, TRUE, '{"scope": "own_location_only"}'),

    -- TIER 4: Sales Representative - Job creation and customer/sales portal
    (4, p_company_id, 'customers', TRUE, TRUE, TRUE, FALSE, '{"scope": "own_location_only"}'),
    (4, p_company_id, 'jobs', TRUE, TRUE, TRUE, FALSE, '{"scope": "own_location_only", "note": "Can create and track jobs"}'),
    (4, p_company_id, 'sales', TRUE, TRUE, TRUE, FALSE, '{"scope": "own_location_only"}'),
    (4, p_company_id, 'notifications', FALSE, TRUE, FALSE, FALSE, '{"scope": "own_only", "types": ["job_progress"]}'),
    (4, p_company_id, 'reports', FALSE, TRUE, FALSE, FALSE, '{"scope": "sales_only"}'),
    (4, p_company_id, 'attendance', TRUE, TRUE, TRUE, FALSE, '{"scope": "own_only"}'),

    -- TIER 5: Operations Staff - Attendance and assigned jobs only
    (5, p_company_id, 'jobs', FALSE, TRUE, TRUE, FALSE, '{"scope": "assigned_only", "note": "Can only update jobs assigned to them"}'),
    (5, p_company_id, 'attendance', TRUE, TRUE, TRUE, FALSE, '{"scope": "own_only", "note": "Mark own attendance"}'),
    (5, p_company_id, 'notifications', FALSE, TRUE, FALSE, FALSE, '{"scope": "own_only", "types": ["job_assignment", "job_update"]}'),
    (5, p_company_id, 'schedule', FALSE, TRUE, FALSE, FALSE, '{"scope": "own_only"}');
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION create_default_tier_permissions IS 'Creates default tier 1-5 permissions for a company. Called automatically when a new company is created.';

-- Trigger to auto-create tier permissions when a new company is created
CREATE OR REPLACE FUNCTION trigger_create_company_tier_permissions()
RETURNS TRIGGER AS $$
BEGIN
    PERFORM create_default_tier_permissions(NEW.id);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER after_company_insert_create_permissions
    AFTER INSERT ON companies
    FOR EACH ROW
    EXECUTE FUNCTION trigger_create_company_tier_permissions();

COMMENT ON TRIGGER after_company_insert_create_permissions ON companies IS 'Automatically creates default tier 1-5 permissions when a new company is created';

-- ============================================
-- CORE TABLES (Updated with Company & Location)
-- ============================================

-- Users Table (simplified - authentication moved to Staff table)
CREATE TABLE Users (
    id SERIAL PRIMARY KEY,
    company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE,
    tier_level INTEGER REFERENCES Tiers(tier_level) ON DELETE RESTRICT,
    status VARCHAR(50) DEFAULT 'active',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    created_by INTEGER REFERENCES Users(id) ON DELETE SET NULL,
    last_tier_change TIMESTAMPTZ,
    tier_change_reason TEXT
);
CREATE INDEX idx_users_company ON Users(company_id);
CREATE INDEX idx_users_tier ON Users(tier_level);

-- Customers Table
CREATE TABLE Customers (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    name VARCHAR(255) NOT NULL,
    phone VARCHAR(20),
    email VARCHAR(255),
    address TEXT,
    behavior VARCHAR(100),
    tag VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    created_by INTEGER REFERENCES Users(id) ON DELETE SET NULL
);
CREATE INDEX idx_customers_company ON Customers(company_id);
CREATE INDEX idx_customers_location ON Customers(location_id);
CREATE INDEX idx_customers_email ON Customers(email);
CREATE INDEX idx_customers_phone ON Customers(phone);

-- Staff Table (with tier, company, expertise, and authentication)
CREATE TABLE Staff (
    id SERIAL PRIMARY KEY,
    company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    tier_level INTEGER REFERENCES Tiers(tier_level) ON DELETE RESTRICT,
    role VARCHAR(100),
    expertise_tags JSONB,
    mobile VARCHAR(20),
    email VARCHAR(255) UNIQUE,
    sin_number VARCHAR(50),
    wage_type VARCHAR(50),
    wage_rate DECIMAL(10, 2),
    password_hash VARCHAR(255),
    password_salt VARCHAR(255),
    password_updated_at TIMESTAMPTZ,
    password_reset_token VARCHAR(255),
    password_reset_expire TIMESTAMPTZ,
    last_login TIMESTAMPTZ,
    profile_pic TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    services TEXT,
    status VARCHAR(50) DEFAULT 'active',
    can_work_multiple_locations BOOLEAN DEFAULT FALSE,
    assigned_locations UUID[],
    permissions_override JSONB,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    created_by INTEGER REFERENCES Users(id) ON DELETE SET NULL,
    CONSTRAINT check_tier_level CHECK (tier_level BETWEEN 0 AND 5)
);
CREATE INDEX idx_staff_company ON Staff(company_id);
CREATE INDEX idx_staff_location ON Staff(location_id);
CREATE INDEX idx_staff_tier ON Staff(tier_level);
CREATE INDEX idx_staff_email ON Staff(email);
CREATE INDEX idx_staff_expertise ON Staff USING GIN (expertise_tags);
CREATE INDEX idx_staff_reset_token ON Staff(password_reset_token);

-- ============================================
-- MESSAGING & NOTIFICATIONS
-- ============================================

-- Messages Table
CREATE TABLE Messages (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    sender_id INTEGER NOT NULL,
    receiver_id INTEGER NOT NULL,
    message_text TEXT,
    read_status BOOLEAN DEFAULT FALSE,
    sent_at TIMESTAMPTZ DEFAULT now(),
    edited_at TIMESTAMPTZ,
    status VARCHAR(50) DEFAULT 'sent',
    attachments JSONB
);
CREATE INDEX idx_messages_company ON Messages(company_id);
CREATE INDEX idx_messages_sender ON Messages(sender_id);
CREATE INDEX idx_messages_receiver ON Messages(receiver_id);
CREATE INDEX idx_messages_sent_at ON Messages(sent_at);

-- Notifications Table (with tier-specific notifications)
CREATE TABLE Notifications (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    user_id INTEGER NOT NULL,
    target_tier_levels INTEGER[] DEFAULT NULL,
    type VARCHAR(100) NOT NULL,
    message TEXT NOT NULL,
    severity VARCHAR(50) DEFAULT 'info',
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT now(),
    action_link VARCHAR(500),
    time_display VARCHAR(100),
    job_id INTEGER
);
CREATE INDEX idx_notifications_company ON Notifications(company_id);
CREATE INDEX idx_notifications_location ON Notifications(location_id);
CREATE INDEX idx_notifications_user ON Notifications(user_id);
CREATE INDEX idx_notifications_is_read ON Notifications(is_read);
CREATE INDEX idx_notifications_created_at ON Notifications(created_at);

-- ============================================
-- VEHICLE & JOB MANAGEMENT
-- ============================================

-- Vehicles Table
CREATE TABLE Vehicles (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    customer_id INTEGER REFERENCES Customers(id) ON DELETE CASCADE,
    model VARCHAR(255),
    year INTEGER,
    plate VARCHAR(50),
    vin VARCHAR(100),
    color VARCHAR(50),
    odometer INTEGER,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_vehicles_company ON Vehicles(company_id);
CREATE INDEX idx_vehicles_location ON Vehicles(location_id);
CREATE INDEX idx_vehicles_customer ON Vehicles(customer_id);
CREATE INDEX idx_vehicles_plate ON Vehicles(plate);

-- Jobs Table
CREATE TABLE Jobs (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    bay_id UUID REFERENCES bays(id) ON DELETE SET NULL,
    customer_id INTEGER REFERENCES Customers(id) ON DELETE SET NULL,
    customer_name VARCHAR(255),
    vehicle VARCHAR(255),
    bay VARCHAR(50),
    status VARCHAR(100) DEFAULT 'not_started',
    details TEXT,
    pre_inspection JSONB,
    services JSONB,
    stages JSONB,
    delays JSONB,
    eta TIMESTAMPTZ,
    progress INTEGER DEFAULT 0,
    delayed BOOLEAN DEFAULT FALSE,
    delay_time INTEGER DEFAULT 0,
    tenant_id INTEGER,
    human_code VARCHAR(50),
    contact_id INTEGER,
    job_code VARCHAR(100),
    ideal_minutes INTEGER,
    assigned_staff_ids JSONB,
    key_handover_at TIMESTAMPTZ,
    moved_in_bay_at TIMESTAMPTZ,
    checklist_json JSONB,
    is_reimage BOOLEAN DEFAULT FALSE,
    parent_job_id INTEGER REFERENCES Jobs(id) ON DELETE SET NULL,
    customer_link_token VARCHAR(255),
    created_by INTEGER REFERENCES Users(id) ON DELETE SET NULL,
    created_by_tier INTEGER,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(company_id, job_code)
);
CREATE INDEX idx_jobs_company ON Jobs(company_id);
CREATE INDEX idx_jobs_location ON Jobs(location_id);
CREATE INDEX idx_jobs_bay ON Jobs(bay_id);
CREATE INDEX idx_jobs_customer ON Jobs(customer_id);
CREATE INDEX idx_jobs_status ON Jobs(status);
CREATE INDEX idx_jobs_created_at ON Jobs(created_at);
CREATE INDEX idx_jobs_job_code ON Jobs(job_code);
CREATE INDEX idx_jobs_created_by ON Jobs(created_by);

-- Dashboard Jobs Table
CREATE TABLE dashboard_jobs (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    bay_id UUID REFERENCES bays(id) ON DELETE SET NULL,
    job_id INTEGER REFERENCES Jobs(id) ON DELETE CASCADE,
    customer_id INTEGER REFERENCES Customers(id) ON DELETE CASCADE,
    vehicle_plate VARCHAR(50),
    stage VARCHAR(100),
    eta TIMESTAMPTZ,
    progress INTEGER DEFAULT 0,
    delayed BOOLEAN DEFAULT FALSE,
    delay_time INTEGER DEFAULT 0,
    duration INTEGER,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_dashboard_jobs_company ON dashboard_jobs(company_id);
CREATE INDEX idx_dashboard_jobs_location ON dashboard_jobs(location_id);
CREATE INDEX idx_dashboard_jobs_job ON dashboard_jobs(job_id);

-- Job Staff Assignments Table (with expertise matching)
CREATE TABLE job_staff_assignments (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    bay_id UUID REFERENCES bays(id) ON DELETE SET NULL,
    job_id INTEGER REFERENCES Jobs(id) ON DELETE CASCADE,
    staff_id INTEGER REFERENCES Staff(id) ON DELETE CASCADE,
    role_on_job VARCHAR(100),
    assigned_at TIMESTAMPTZ DEFAULT now(),
    status VARCHAR(50) DEFAULT 'active',
    can_update_status BOOLEAN DEFAULT TRUE,
    assigned_by INTEGER REFERENCES Users(id) ON DELETE SET NULL
);
CREATE INDEX idx_jsa_company ON job_staff_assignments(company_id);
CREATE INDEX idx_jsa_location ON job_staff_assignments(location_id);
CREATE INDEX idx_jsa_job ON job_staff_assignments(job_id);
CREATE INDEX idx_jsa_staff ON job_staff_assignments(staff_id);

-- Job Delays Table - Track delays separately
CREATE TABLE job_delays (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    job_id INTEGER NOT NULL REFERENCES Jobs(id) ON DELETE CASCADE,
    minutes INTEGER NOT NULL,
    reason TEXT NOT NULL,
    reported_by INTEGER NOT NULL REFERENCES Users(id),
    reported_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_job_delays_company ON job_delays(company_id);
CREATE INDEX idx_job_delays_job ON job_delays(job_id, reported_at);

-- Job Tasks Table - Individual task tracking
CREATE TABLE job_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    job_id INTEGER NOT NULL REFERENCES Jobs(id) ON DELETE CASCADE,
    type job_task_type NOT NULL,
    assignee_id INTEGER REFERENCES Users(id),
    start_time TIMESTAMPTZ,
    end_time TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'pending'
);
CREATE INDEX idx_job_tasks_company ON job_tasks(company_id);
CREATE INDEX idx_job_tasks_job ON job_tasks(job_id);

-- Bookings Table - Appointment scheduling
CREATE TABLE bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID NOT NULL REFERENCES locations(id),
    bay_id UUID REFERENCES bays(id),
    contact_id INTEGER REFERENCES Customers(id),
    vehicle_id INTEGER REFERENCES Vehicles(id),
    date DATE NOT NULL,
    time_slot TEXT NOT NULL,
    services TEXT[] DEFAULT '{}',
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'booked',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by INTEGER REFERENCES Users(id) ON DELETE SET NULL
);
CREATE INDEX idx_bookings_company ON bookings(company_id);
CREATE INDEX idx_bookings_created_by ON bookings(created_by);
CREATE INDEX idx_bookings_company_loc_date ON bookings(company_id, location_id, date);

-- ============================================
-- FINANCIAL
-- ============================================

-- Invoices Table
CREATE TABLE Invoices (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    customer_id INTEGER REFERENCES Customers(id) ON DELETE SET NULL,
    job_id INTEGER REFERENCES Jobs(id) ON DELETE SET NULL,
    discount_percent DECIMAL(5, 2) DEFAULT 0,
    subtotal DECIMAL(10, 2) DEFAULT 0,
    tax DECIMAL(10, 2) DEFAULT 0,
    total DECIMAL(10, 2) DEFAULT 0,
    status VARCHAR(50) DEFAULT 'draft',
    currency VARCHAR(10) DEFAULT 'USD',
    branding_company VARCHAR(255),
    branding_address TEXT,
    branding_logo TEXT,
    payment_method VARCHAR(50),
    issue_date DATE,
    paid_date DATE,
    is_locked BOOLEAN DEFAULT FALSE,
    created_by INTEGER REFERENCES Users(id) ON DELETE SET NULL,
    last_modified_by INTEGER REFERENCES Users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_invoices_company ON Invoices(company_id);
CREATE INDEX idx_invoices_location ON Invoices(location_id);
CREATE INDEX idx_invoices_customer ON Invoices(customer_id);
CREATE INDEX idx_invoices_job ON Invoices(job_id);
CREATE INDEX idx_invoices_status ON Invoices(status);

-- Invoice Items Table - Line items for invoices
CREATE TABLE invoice_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    invoice_id INTEGER NOT NULL REFERENCES Invoices(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    sku_id UUID,
    qty NUMERIC(12,2) NOT NULL DEFAULT 1,
    unit_price NUMERIC(12,2) NOT NULL,
    tax_rate NUMERIC(5,2) DEFAULT 0,
    line_total NUMERIC(12,2) NOT NULL
);
CREATE INDEX idx_invoice_items_company ON invoice_items(company_id);
CREATE INDEX idx_invoice_items_invoice ON invoice_items(invoice_id);

-- Payments Table - Payment tracking
CREATE TABLE payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    invoice_id INTEGER NOT NULL REFERENCES Invoices(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    method TEXT NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    fees NUMERIC(12,2) DEFAULT 0,
    txn_ref TEXT,
    captured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    meta JSONB DEFAULT '{}'::jsonb
);
CREATE INDEX idx_payments_company ON payments(company_id);
CREATE INDEX idx_payments_invoice ON payments(invoice_id);

-- ============================================
-- EMPLOYEE MANAGEMENT
-- ============================================

-- Evaluation Table
CREATE TABLE Evaluation (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    job_id INTEGER REFERENCES Jobs(id) ON DELETE SET NULL,
    employee_id INTEGER REFERENCES Staff(id) ON DELETE CASCADE,
    work_performance INTEGER CHECK (work_performance BETWEEN 1 AND 5),
    work_quality INTEGER CHECK (work_quality BETWEEN 1 AND 5),
    skills INTEGER CHECK (skills BETWEEN 1 AND 5),
    knowledge INTEGER CHECK (knowledge BETWEEN 1 AND 5),
    attendance INTEGER CHECK (attendance BETWEEN 1 AND 5),
    punctuality INTEGER CHECK (punctuality BETWEEN 1 AND 5),
    honesty INTEGER CHECK (honesty BETWEEN 1 AND 5),
    initiative INTEGER CHECK (initiative BETWEEN 1 AND 5),
    attitude INTEGER CHECK (attitude BETWEEN 1 AND 5),
    creativity INTEGER CHECK (creativity BETWEEN 1 AND 5),
    dependability INTEGER CHECK (dependability BETWEEN 1 AND 5),
    productivity INTEGER CHECK (productivity BETWEEN 1 AND 5),
    managerial_skills INTEGER CHECK (managerial_skills BETWEEN 1 AND 5),
    interpersonal_skills INTEGER CHECK (interpersonal_skills BETWEEN 1 AND 5),
    communication_skills INTEGER CHECK (communication_skills BETWEEN 1 AND 5),
    ability_to_lead INTEGER CHECK (ability_to_lead BETWEEN 1 AND 5),
    ability_to_follow INTEGER CHECK (ability_to_follow BETWEEN 1 AND 5),
    ability_to_work_in_groups INTEGER CHECK (ability_to_work_in_groups BETWEEN 1 AND 5),
    ability_to_learn INTEGER CHECK (ability_to_learn BETWEEN 1 AND 5),
    ability_to_multitask INTEGER CHECK (ability_to_multitask BETWEEN 1 AND 5),
    ability_to_work_on_deadline INTEGER CHECK (ability_to_work_on_deadline BETWEEN 1 AND 5),
    reviewer_comments TEXT,
    employee_comments TEXT,
    evaluation_date DATE,
    reviewed_by INTEGER REFERENCES Staff(id) ON DELETE SET NULL,
    reviewer_tier INTEGER,
    created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_evaluation_company ON Evaluation(company_id);
CREATE INDEX idx_evaluation_employee ON Evaluation(employee_id);

-- Attendance Table
CREATE TABLE Attendance (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    employee_id INTEGER REFERENCES Staff(id) ON DELETE CASCADE,
    tier VARCHAR(50),
    status VARCHAR(50) DEFAULT 'pending',
    in_time TIMESTAMPTZ,
    out_time TIMESTAMPTZ,
    logs JSONB,
    approved_by INTEGER,
    edit_reason TEXT,
    confirmation_status VARCHAR(50) DEFAULT 'pending',
    manager_id INTEGER REFERENCES Staff(id) ON DELETE SET NULL,
    is_self_marked BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_attendance_company ON Attendance(company_id);
CREATE INDEX idx_attendance_location ON Attendance(location_id);
CREATE INDEX idx_attendance_employee ON Attendance(employee_id);
CREATE INDEX idx_attendance_date ON Attendance(created_at);

-- Employee Performance Table
CREATE TABLE employee_performance (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    employee_id INTEGER REFERENCES Staff(id) ON DELETE CASCADE,
    avg_job_time DECIMAL(10, 2),
    ideal_job_time DECIMAL(10, 2),
    reimage_rate DECIMAL(5, 2),
    quality_score DECIMAL(5, 2),
    jobs_completed INTEGER DEFAULT 0,
    last_updated TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_emp_perf_company ON employee_performance(company_id);
CREATE INDEX idx_emp_perf_employee ON employee_performance(employee_id);

-- ============================================
-- PROFILE & AUTHENTICATION
-- ============================================

-- Profile table removed - functionality moved to Staff table

-- Password fields are now stored directly in Staff table

-- User Activity Log Table (for audit trail)
CREATE TABLE user_activity_log (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    user_id INTEGER REFERENCES Users(id) ON DELETE SET NULL,
    staff_id INTEGER REFERENCES Staff(id) ON DELETE SET NULL,
    activity_type VARCHAR(100) NOT NULL,
    module VARCHAR(100),
    action VARCHAR(50),
    record_id INTEGER,
    old_values JSONB,
    new_values JSONB,
    ip_address VARCHAR(50),
    user_agent TEXT,
    tier_level INTEGER,
    created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_activity_company ON user_activity_log(company_id);
CREATE INDEX idx_activity_location ON user_activity_log(location_id);
CREATE INDEX idx_activity_user ON user_activity_log(user_id);
CREATE INDEX idx_activity_staff ON user_activity_log(staff_id);
CREATE INDEX idx_activity_created ON user_activity_log(created_at);
CREATE INDEX idx_activity_tier ON user_activity_log(tier_level);

-- ============================================
-- INVENTORY
-- ============================================

-- Inventory Items Table
CREATE TABLE Inventory_Items (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    sku VARCHAR(100),
    name VARCHAR(255) NOT NULL,
    stock INTEGER DEFAULT 0,
    reorder_level INTEGER DEFAULT 0,
    ordered_qty INTEGER DEFAULT 0,
    location VARCHAR(255),
    vendor VARCHAR(255),
    last_modified_by INTEGER REFERENCES Users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(company_id, sku)
);
CREATE INDEX idx_inventory_company ON Inventory_Items(company_id);
CREATE INDEX idx_inventory_location ON Inventory_Items(location_id);
CREATE INDEX idx_inventory_sku ON Inventory_Items(sku);

-- SKUs Table - Product master data
CREATE TABLE skus (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    category sku_category NOT NULL,
    brand TEXT,
    attributes JSONB DEFAULT '{}'::jsonb,
    cost NUMERIC(12,2),
    price NUMERIC(12,2),
    reorder_point NUMERIC(12,2),
    UNIQUE(company_id, code)
);
CREATE INDEX idx_skus_company ON skus(company_id);
CREATE INDEX idx_skus_category ON skus(category);

-- Stock Table - Per-location stock snapshot
CREATE TABLE stock (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID NOT NULL REFERENCES locations(id),
    sku_id UUID NOT NULL REFERENCES skus(id),
    on_hand NUMERIC(12,2) NOT NULL DEFAULT 0,
    reserved NUMERIC(12,2) NOT NULL DEFAULT 0,
    last_counted_at TIMESTAMPTZ,
    UNIQUE(company_id, location_id, sku_id)
);
CREATE INDEX idx_stock_company ON stock(company_id);
CREATE INDEX idx_stock_location ON stock(location_id);
CREATE INDEX idx_stock_sku ON stock(sku_id);

-- Stock Transactions Table - Append-only stock movements
CREATE TABLE stock_txns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    sku_id UUID NOT NULL REFERENCES skus(id),
    location_id UUID NOT NULL REFERENCES locations(id),
    qty NUMERIC(12,2) NOT NULL,
    reason TEXT NOT NULL,
    job_id INTEGER REFERENCES Jobs(id),
    po_id UUID,
    ref_id TEXT,
    meta JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_stock_txns_company ON stock_txns(company_id);
CREATE INDEX idx_stock_txns_sku ON stock_txns(sku_id, created_at);
CREATE INDEX idx_stock_txns_location ON stock_txns(location_id);

-- Vendors Table
CREATE TABLE vendors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    address_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_vendors_company ON vendors(company_id);

-- Purchase Orders Table
CREATE TABLE purchase_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    vendor_id UUID NOT NULL REFERENCES vendors(id),
    status po_status NOT NULL DEFAULT 'draft',
    expected_date DATE,
    subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
    tax NUMERIC(12,2) NOT NULL DEFAULT 0,
    total NUMERIC(12,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_purchase_orders_company ON purchase_orders(company_id);
CREATE INDEX idx_purchase_orders_vendor ON purchase_orders(vendor_id);
CREATE INDEX idx_purchase_orders_status ON purchase_orders(status);

-- Purchase Order Items Table
CREATE TABLE po_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    po_id UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
    sku_id UUID NOT NULL REFERENCES skus(id),
    qty NUMERIC(12,2) NOT NULL,
    unit_cost NUMERIC(12,2) NOT NULL,
    total_cost NUMERIC(12,2) NOT NULL
);
CREATE INDEX idx_po_items_company ON po_items(company_id);
CREATE INDEX idx_po_items_po ON po_items(po_id);

-- Goods Receipts Table
CREATE TABLE goods_receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    po_id UUID REFERENCES purchase_orders(id) ON DELETE SET NULL,
    location_id UUID NOT NULL REFERENCES locations(id),
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    meta JSONB DEFAULT '{}'::jsonb
);
CREATE INDEX idx_goods_receipts_company ON goods_receipts(company_id);
CREATE INDEX idx_goods_receipts_po ON goods_receipts(po_id);
CREATE INDEX idx_goods_receipts_location ON goods_receipts(location_id);

-- Stock Transfers Table - Inter-location transfers
CREATE TABLE stock_transfers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    from_location_id UUID NOT NULL REFERENCES locations(id),
    to_location_id UUID NOT NULL REFERENCES locations(id),
    sku_id UUID NOT NULL REFERENCES skus(id),
    qty NUMERIC(12,2) NOT NULL,
    status TEXT NOT NULL DEFAULT 'requested',
    requested_by INTEGER NOT NULL REFERENCES Users(id),
    approved_by INTEGER REFERENCES Users(id),
    shipped_at TIMESTAMPTZ,
    received_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_stock_transfers_company ON stock_transfers(company_id);
CREATE INDEX idx_stock_transfers_from_loc ON stock_transfers(from_location_id);
CREATE INDEX idx_stock_transfers_to_loc ON stock_transfers(to_location_id);
CREATE INDEX idx_stock_transfers_status ON stock_transfers(status);

-- ============================================
-- SYSTEM CONFIGURATION
-- ============================================

-- Media Retention Table
CREATE TABLE Media_Retention (
    id SERIAL PRIMARY KEY,
    company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
    media_type VARCHAR(100),
    retention_period_days INTEGER,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_media_retention_company ON Media_Retention(company_id);

-- Forms Table
CREATE TABLE Forms (
    id SERIAL PRIMARY KEY,
    company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    fields JSONB,
    is_active BOOLEAN DEFAULT TRUE,
    minimum_tier_level INTEGER DEFAULT 5,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_forms_company ON Forms(company_id);

-- Settings Table
CREATE TABLE Settings (
    id SERIAL PRIMARY KEY,
    company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    content TEXT,
    type VARCHAR(100),
    is_active BOOLEAN DEFAULT TRUE,
    minimum_tier_to_edit INTEGER DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_settings_company ON Settings(company_id);

-- ============================================
-- SCHEDULING
-- ============================================

-- Schedule Table
CREATE TABLE Schedule (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    customer VARCHAR(255),
    vehicle_model VARCHAR(255),
    service VARCHAR(255),
    date TIMESTAMPTZ,
    priority VARCHAR(50) DEFAULT 'normal',
    location VARCHAR(255),
    status VARCHAR(50) DEFAULT 'scheduled',
    created_by INTEGER REFERENCES Users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_schedule_company ON Schedule(company_id);
CREATE INDEX idx_schedule_location ON Schedule(location_id);

-- ============================================
-- REPORTING
-- ============================================

-- Reports Table
CREATE TABLE Reports (
    id SERIAL PRIMARY KEY,
    company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    type VARCHAR(100),
    description TEXT,
    email_schedule VARCHAR(255),
    frequency VARCHAR(50),
    minimum_tier_access INTEGER DEFAULT 2,
    accessible_by_tiers INTEGER[],
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_reports_company ON Reports(company_id);

-- Report Schedule Table
CREATE TABLE Report_Schedule (
    id SERIAL PRIMARY KEY,
    report_id INTEGER REFERENCES Reports(id) ON DELETE CASCADE,
    frequency VARCHAR(50),
    day_of_week INTEGER,
    recipients JSONB,
    start_date DATE,
    end_date DATE,
    last_run TIMESTAMPTZ,
    status VARCHAR(50) DEFAULT 'active',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================
-- ANALYTICS
-- ============================================

-- KPIs Table
CREATE TABLE KPIs (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    label VARCHAR(255) NOT NULL,
    value DECIMAL(15, 2),
    trend VARCHAR(50),
    change DECIMAL(10, 2),
    calculated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_kpis_company ON KPIs(company_id);
CREATE INDEX idx_kpis_location ON KPIs(location_id);

-- Alerts Table
CREATE TABLE Alerts (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    type VARCHAR(100) NOT NULL,
    message TEXT NOT NULL,
    severity VARCHAR(50) DEFAULT 'info',
    status VARCHAR(50) DEFAULT 'active',
    target_tiers INTEGER[],
    created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_alerts_company ON Alerts(company_id);
CREATE INDEX idx_alerts_location ON Alerts(location_id);

-- ============================================
-- STORE MANAGEMENT (Legacy - Use locations table)
-- ============================================

-- Store Ratings Table
CREATE TABLE Store_Ratings (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE CASCADE,
    staffing DECIMAL(3, 2),
    job_time DECIMAL(3, 2),
    sales DECIMAL(3, 2),
    footfall INTEGER,
    cleanliness DECIMAL(3, 2),
    complaints INTEGER,
    reimage_rate DECIMAL(5, 2),
    reviews_score DECIMAL(3, 2),
    overall_rating DECIMAL(3, 2),
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_store_ratings_company ON Store_Ratings(company_id);
CREATE INDEX idx_store_ratings_location ON Store_Ratings(location_id);

-- Reviews Table
CREATE TABLE Reviews (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE CASCADE,
    author VARCHAR(255),
    stars INTEGER CHECK (stars BETWEEN 1 AND 5),
    review_date DATE,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_reviews_company ON Reviews(company_id);
CREATE INDEX idx_reviews_location ON Reviews(location_id);

-- ============================================
-- TRIGGERS FOR UPDATED_AT
-- ============================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply updated_at trigger to all tables with updated_at column
CREATE TRIGGER update_companies_updated_at BEFORE UPDATE ON companies FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_locations_updated_at BEFORE UPDATE ON locations FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_bays_updated_at BEFORE UPDATE ON bays FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_tiers_updated_at BEFORE UPDATE ON Tiers FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_tier_permissions_updated_at BEFORE UPDATE ON tier_permissions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON Users FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_customers_updated_at BEFORE UPDATE ON Customers FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_staff_updated_at BEFORE UPDATE ON Staff FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_vehicles_updated_at BEFORE UPDATE ON Vehicles FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_jobs_updated_at BEFORE UPDATE ON Jobs FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_dashboard_jobs_updated_at BEFORE UPDATE ON dashboard_jobs FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_invoices_updated_at BEFORE UPDATE ON Invoices FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_attendance_updated_at BEFORE UPDATE ON Attendance FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_employee_performance_updated_at BEFORE UPDATE ON employee_performance FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
-- Profile table removed - triggers no longer needed
CREATE TRIGGER update_inventory_items_updated_at BEFORE UPDATE ON Inventory_Items FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_media_retention_updated_at BEFORE UPDATE ON Media_Retention FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_forms_updated_at BEFORE UPDATE ON Forms FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_settings_updated_at BEFORE UPDATE ON Settings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_schedule_updated_at BEFORE UPDATE ON Schedule FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_reports_updated_at BEFORE UPDATE ON Reports FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_report_schedule_updated_at BEFORE UPDATE ON Report_Schedule FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_store_ratings_updated_at BEFORE UPDATE ON Store_Ratings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_reviews_updated_at BEFORE UPDATE ON Reviews FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_vendors_updated_at BEFORE UPDATE ON vendors FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_purchase_orders_updated_at BEFORE UPDATE ON purchase_orders FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- HELPER FUNCTIONS FOR TIER PERMISSIONS
-- ============================================

-- Function to check if user has permission (company-aware)
CREATE OR REPLACE FUNCTION check_user_permission(
    p_user_tier INTEGER,
    p_company_id UUID,
    p_module VARCHAR,
    p_action VARCHAR
) RETURNS BOOLEAN AS $$
DECLARE
    has_permission BOOLEAN;
BEGIN
    -- For tier 0, check global permissions (company_id IS NULL)
    IF p_user_tier = 0 THEN
        SELECT 
            CASE 
                WHEN p_action = 'create' THEN can_create
                WHEN p_action = 'read' THEN can_read
                WHEN p_action = 'update' THEN can_update
                WHEN p_action = 'delete' THEN can_delete
                ELSE FALSE
            END INTO has_permission
        FROM tier_permissions
        WHERE tier_level = 0 
          AND module = p_module 
          AND company_id IS NULL;
    -- For tier 1-5, check company-specific permissions
    ELSE
        SELECT 
            CASE 
                WHEN p_action = 'create' THEN can_create
                WHEN p_action = 'read' THEN can_read
                WHEN p_action = 'update' THEN can_update
                WHEN p_action = 'delete' THEN can_delete
                ELSE FALSE
            END INTO has_permission
        FROM tier_permissions
        WHERE tier_level = p_user_tier 
          AND module = p_module 
          AND company_id = p_company_id;
    END IF;
    
    RETURN COALESCE(has_permission, FALSE);
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION check_user_permission IS 'Checks user permissions. Tier 0 uses global permissions (company_id=NULL), Tiers 1-5 use company-specific permissions';

-- Function to get user's accessible locations (updated for UUID)
CREATE OR REPLACE FUNCTION get_user_accessible_locations(
    p_user_tier INTEGER,
    p_company_id UUID,
    p_user_location_id UUID,
    p_assigned_locations UUID[]
) RETURNS UUID[] AS $$
BEGIN
    -- Tier 0-2: Access all locations within company
    IF p_user_tier <= 2 THEN
        RETURN ARRAY(SELECT id FROM locations WHERE company_id = p_company_id AND is_active = TRUE);
    -- Tier 3-5: Only assigned location(s)
    ELSE
        IF p_assigned_locations IS NOT NULL AND array_length(p_assigned_locations, 1) > 0 THEN
            RETURN p_assigned_locations;
        ELSIF p_user_location_id IS NOT NULL THEN
            RETURN ARRAY[p_user_location_id];
        ELSE
            RETURN ARRAY[]::UUID[];
        END IF;
    END IF;
END;
$$ LANGUAGE plpgsql;

-- ============================================
-- VIEWS FOR COMMON QUERIES
-- ============================================

-- View: Users with their tier and company information
CREATE VIEW users_with_tiers AS
SELECT 
    u.id,
    u.name,
    u.email,
    u.company_id,
    c.name as company_name,
    u.tier_level,
    t.tier_name,
    t.tier_code,
    t.description as tier_description,
    u.status,
    u.created_at,
    u.last_tier_change
FROM Users u
JOIN companies c ON u.company_id = c.id
JOIN Tiers t ON u.tier_level = t.tier_level;

-- View: Staff with their tier, company, and location
CREATE VIEW staff_with_details AS
SELECT 
    s.id,
    s.first_name || ' ' || s.last_name as full_name,
    s.company_id,
    c.name as company_name,
    s.tier_level,
    t.tier_name,
    s.role,
    s.expertise_tags,
    s.email,
    s.location_id,
    l.name as location_name,
    s.status,
    s.can_work_multiple_locations,
    s.assigned_locations
FROM Staff s
JOIN companies c ON s.company_id = c.id
JOIN Tiers t ON s.tier_level = t.tier_level
LEFT JOIN locations l ON s.location_id = l.id;

-- View: Active jobs with staff assignments filtered by tier
CREATE VIEW jobs_with_staff_details AS
SELECT 
    j.id,
    j.company_id,
    j.location_id,
    j.job_code,
    j.customer_name,
    j.status,
    j.progress,
    l.name as location_name,
    array_agg(s.first_name || ' ' || s.last_name) FILTER (WHERE s.id IS NOT NULL) as assigned_staff,
    array_agg(s.tier_level) FILTER (WHERE s.id IS NOT NULL) as staff_tiers,
    array_agg(s.expertise_tags) FILTER (WHERE s.id IS NOT NULL) as staff_expertise
FROM Jobs j
LEFT JOIN locations l ON j.location_id = l.id
LEFT JOIN job_staff_assignments jsa ON j.id = jsa.job_id AND jsa.status = 'active'
LEFT JOIN Staff s ON jsa.staff_id = s.id
GROUP BY j.id, j.company_id, j.location_id, j.job_code, j.customer_name, j.status, j.progress, l.name;

-- View: Company locations with bay counts
CREATE VIEW company_locations_summary AS
SELECT 
    l.id,
    l.company_id,
    c.name as company_name,
    l.name as location_name,
    l.branch_code,
    l.bays_count,
    COUNT(b.id) as actual_bays_count,
    l.is_active,
    l.time_zone
FROM locations l
JOIN companies c ON l.company_id = c.id
LEFT JOIN bays b ON l.id = b.location_id AND b.is_active = TRUE
GROUP BY l.id, l.company_id, c.name, l.name, l.branch_code, l.bays_count, l.is_active, l.time_zone;

-- ============================================
-- COMMENTS FOR DOCUMENTATION
-- ============================================

COMMENT ON TABLE companies IS 'Top-level organization entities - each company has multiple locations';
COMMENT ON TABLE locations IS 'Physical store/service locations belonging to companies';
COMMENT ON TABLE bays IS 'Service bays within locations for job assignments';
COMMENT ON COLUMN bays.bay_capacity IS 'Maximum number of vehicles/jobs that can be handled simultaneously in this bay';
COMMENT ON TABLE Tiers IS 'Defines the 6-tier access control system';
COMMENT ON TABLE tier_permissions IS 'Granular permissions for each tier per module';
COMMENT ON TABLE user_activity_log IS 'Audit trail for all user actions - references Staff table instead of Profile';
COMMENT ON TABLE Messages IS 'Stores messaging communication between users';
COMMENT ON TABLE Notifications IS 'System notifications for users with tier targeting';
COMMENT ON TABLE Users IS 'Core user accounts with tier assignment and company association';
COMMENT ON TABLE Customers IS 'Customer information and contact details per company';
COMMENT ON TABLE Staff IS 'Employee and staff management with tier, expertise, location assignments, and authentication';
COMMENT ON TABLE Vehicles IS 'Customer vehicles information';
COMMENT ON TABLE Jobs IS 'Service jobs and work orders';
COMMENT ON TABLE dashboard_jobs IS 'Dashboard view of active jobs';
COMMENT ON TABLE Invoices IS 'Billing and invoice management';
COMMENT ON TABLE job_staff_assignments IS 'Assignment of staff to jobs with expertise matching';
COMMENT ON TABLE Evaluation IS 'Employee performance evaluations';
COMMENT ON TABLE Attendance IS 'Employee attendance tracking';
COMMENT ON TABLE employee_performance IS 'Employee performance metrics';
-- Profile table removed - authentication moved to Staff table
COMMENT ON TABLE Inventory_Items IS 'Inventory and parts management';
COMMENT ON TABLE Media_Retention IS 'Media retention policy settings';
COMMENT ON TABLE Forms IS 'Dynamic form definitions';
COMMENT ON TABLE Settings IS 'System configuration settings';
COMMENT ON TABLE Schedule IS 'Appointment and service scheduling';
COMMENT ON TABLE Reports IS 'Report definitions';
COMMENT ON TABLE Report_Schedule IS 'Scheduled report execution';
COMMENT ON TABLE KPIs IS 'Key Performance Indicators';
COMMENT ON TABLE Alerts IS 'System alerts and warnings';
COMMENT ON TABLE Store_Ratings IS 'Store/Location performance ratings';
COMMENT ON TABLE Reviews IS 'Customer reviews for locations';
COMMENT ON TABLE job_delays IS 'Job delay tracking with reasons and reporters';
COMMENT ON TABLE job_tasks IS 'Individual task assignments and tracking within jobs';
COMMENT ON TABLE bookings IS 'Appointment scheduling and booking management';
COMMENT ON TABLE invoice_items IS 'Line items for invoices';
COMMENT ON TABLE payments IS 'Payment transactions linked to invoices';
COMMENT ON TABLE skus IS 'Product master data - SKU definitions';
COMMENT ON TABLE stock IS 'Per-location stock levels (snapshot)';
COMMENT ON TABLE stock_txns IS 'Append-only stock movement transactions';
COMMENT ON TABLE vendors IS 'Vendor master data for procurement';
COMMENT ON TABLE purchase_orders IS 'Purchase order management';
COMMENT ON TABLE po_items IS 'Purchase order line items';
COMMENT ON TABLE goods_receipts IS 'Goods receiving records';
COMMENT ON TABLE stock_transfers IS 'Inter-location stock transfers';

-- ============================================
-- END OF SCHEMA
-- ============================================

-- Success message
DO $$
BEGIN
    RAISE NOTICE '✅ Database schema with multi-company & 6-tier system created successfully!';
    RAISE NOTICE '';
    RAISE NOTICE 'Multi-Company Structure:';
    RAISE NOTICE '  • Companies (top-level organizations)';
    RAISE NOTICE '  • Locations (physical stores/service centers)';
    RAISE NOTICE '  • Bays (service bays within locations)';
    RAISE NOTICE '';
    RAISE NOTICE 'Tier System Summary:';
    RAISE NOTICE '  TIER 0: Superadmin - Full system access across all companies';
    RAISE NOTICE '  TIER 1: Admin - Complete CRUD operations within company (4-5 members)';
    RAISE NOTICE '  TIER 2: Area Manager - Read-only for financials/sales, all locations';
    RAISE NOTICE '  TIER 3: Store Manager - Same as Tier 2, limited to own location';
    RAISE NOTICE '  TIER 4: Sales Rep - Job creation, customer/sales portal';
    RAISE NOTICE '  TIER 5: Operations Staff - Attendance & assigned jobs only';
    RAISE NOTICE '';
    RAISE NOTICE 'Total Tables: 53';
    RAISE NOTICE 'New Tables Added:';
    RAISE NOTICE '  - Jobs: job_delays, job_tasks, bookings (3)';
    RAISE NOTICE '  - Financial: invoice_items, payments (2)';
    RAISE NOTICE '  - Inventory: skus, stock, stock_txns, vendors, purchase_orders, po_items, goods_receipts, stock_transfers (8)';
    RAISE NOTICE 'Helper Functions: 2 (permission checking and location access)';
    RAISE NOTICE 'Views Created: 4 (users, staff, jobs, and company locations)';
    RAISE NOTICE 'ENUM Types: 5 (job_status, job_task_type, sku_category, po_status, invoice_status)';
END $$;