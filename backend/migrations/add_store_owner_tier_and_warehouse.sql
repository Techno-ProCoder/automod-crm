-- Migration: Add Store Owner Tier and Warehouse Functionality
-- Description: Adds Store Owner (Tier 6) tier, warehouse flag to locations, 
--              store owner assignment, and warehouse bills table
-- Date: 2026-02-12

-- ============================================
-- PART 1: Add Store Owner Tier
-- ============================================

-- First, update the tiers table constraint to allow tier_level 6
ALTER TABLE public.tiers DROP CONSTRAINT IF EXISTS tiers_tier_level_check;
ALTER TABLE public.tiers ADD CONSTRAINT tiers_tier_level_check 
  CHECK (tier_level = ANY (ARRAY[0, 1, 2, 3, 4, 5, 6, 11]));

-- Update staff table constraint to allow tier_level 6
ALTER TABLE public.staff DROP CONSTRAINT IF EXISTS staff_tier_level_check;
ALTER TABLE public.staff DROP CONSTRAINT IF EXISTS check_tier_level;
ALTER TABLE public.staff DROP CONSTRAINT IF EXISTS staff_check_tier_level;
ALTER TABLE public.staff ADD CONSTRAINT check_tier_level 
  CHECK (tier_level >= 1 AND tier_level <= 11);

-- Insert the Store Owner tier (only if not exists)
INSERT INTO public.tiers (tier_level, tier_name, tier_code, description, max_members, is_active)
SELECT 6, 'Store Owner', 'T6', 'Warehouse/Store Owner - Manages inventory warehouses and supply chain', NULL, true
WHERE NOT EXISTS (SELECT 1 FROM public.tiers WHERE tier_level = 6);

-- ============================================
-- PART 2: Add Warehouse Fields to Locations
-- ============================================

-- Add is_warehouse column to locations table
ALTER TABLE public.locations 
ADD COLUMN IF NOT EXISTS is_warehouse boolean DEFAULT false;

-- Add store_owner_id column to locations table (references staff)
ALTER TABLE public.locations 
ADD COLUMN IF NOT EXISTS store_owner_id integer;

-- Add store_owner_email for communication purposes
ALTER TABLE public.locations 
ADD COLUMN IF NOT EXISTS store_owner_email character varying;

-- Add foreign key constraint for store_owner_id (skip if already exists)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'locations_store_owner_id_fkey'
  ) THEN
    ALTER TABLE public.locations 
    ADD CONSTRAINT locations_store_owner_id_fkey 
    FOREIGN KEY (store_owner_id) REFERENCES public.staff(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Add comment for clarity
COMMENT ON COLUMN public.locations.is_warehouse IS 'If true, this location is treated as an inventory warehouse, not a service location';
COMMENT ON COLUMN public.locations.store_owner_id IS 'Staff member assigned as the store owner/manager for this location (especially for warehouses)';
COMMENT ON COLUMN public.locations.store_owner_email IS 'Email of the store owner for internal communications';

-- ============================================
-- PART 3: Create Warehouse Bills Table
-- ============================================

-- Table to store bills uploaded when receiving goods from vendors
CREATE TABLE IF NOT EXISTS public.warehouse_bills (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  location_id uuid NOT NULL, -- Warehouse location
  po_id uuid, -- Related purchase order (optional)
  goods_receipt_id uuid, -- Related goods receipt
  vendor_id uuid,
  bill_number character varying,
  bill_date date,
  bill_amount numeric DEFAULT 0,
  tax_amount numeric DEFAULT 0,
  total_amount numeric DEFAULT 0,
  file_name character varying NOT NULL,
  original_file_name character varying,
  file_path text NOT NULL,
  file_size bigint,
  mime_type character varying,
  notes text,
  status character varying DEFAULT 'pending'::character varying CHECK (status IN ('pending', 'verified', 'processed', 'rejected')),
  uploaded_by integer,
  verified_by integer,
  verified_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT warehouse_bills_pkey PRIMARY KEY (id),
  CONSTRAINT warehouse_bills_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT warehouse_bills_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id),
  CONSTRAINT warehouse_bills_po_id_fkey FOREIGN KEY (po_id) REFERENCES public.purchase_orders(id),
  CONSTRAINT warehouse_bills_goods_receipt_id_fkey FOREIGN KEY (goods_receipt_id) REFERENCES public.goods_receipts(id),
  CONSTRAINT warehouse_bills_vendor_id_fkey FOREIGN KEY (vendor_id) REFERENCES public.vendors(id),
  CONSTRAINT warehouse_bills_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id),
  CONSTRAINT warehouse_bills_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id)
);

-- Index for faster queries
CREATE INDEX IF NOT EXISTS idx_warehouse_bills_company ON public.warehouse_bills(company_id);
CREATE INDEX IF NOT EXISTS idx_warehouse_bills_location ON public.warehouse_bills(location_id);
CREATE INDEX IF NOT EXISTS idx_warehouse_bills_po ON public.warehouse_bills(po_id);
CREATE INDEX IF NOT EXISTS idx_warehouse_bills_status ON public.warehouse_bills(status);

-- ============================================
-- PART 4: Create Location Staff Assignment Table
-- ============================================

-- Table to track staff assigned to specific locations (including warehouses)
CREATE TABLE IF NOT EXISTS public.location_staff_assignments (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  location_id uuid NOT NULL,
  staff_id integer NOT NULL,
  role character varying DEFAULT 'staff'::character varying CHECK (role IN ('owner', 'manager', 'supervisor', 'staff')),
  is_primary boolean DEFAULT false, -- Primary assignment
  assigned_at timestamp with time zone DEFAULT now(),
  assigned_by integer,
  notes text,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT location_staff_assignments_pkey PRIMARY KEY (id),
  CONSTRAINT location_staff_assignments_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT location_staff_assignments_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id),
  CONSTRAINT location_staff_assignments_staff_id_fkey FOREIGN KEY (staff_id) REFERENCES public.staff(id),
  CONSTRAINT location_staff_assignments_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES public.users(id),
  CONSTRAINT location_staff_assignments_unique UNIQUE (location_id, staff_id)
);

-- Index for faster queries
CREATE INDEX IF NOT EXISTS idx_location_staff_company ON public.location_staff_assignments(company_id);
CREATE INDEX IF NOT EXISTS idx_location_staff_location ON public.location_staff_assignments(location_id);
CREATE INDEX IF NOT EXISTS idx_location_staff_staff ON public.location_staff_assignments(staff_id);

-- ============================================
-- PART 5: Add PO Creator/Approver Tracking
-- ============================================

-- Add columns to track who created and who should approve warehouse POs
ALTER TABLE public.purchase_orders
ADD COLUMN IF NOT EXISTS created_by integer,
ADD COLUMN IF NOT EXISTS approved_by integer,
ADD COLUMN IF NOT EXISTS requires_tier1a_approval boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS approval_notes text,
ADD COLUMN IF NOT EXISTS source_warehouse_id uuid;

-- Add foreign key constraints
ALTER TABLE public.purchase_orders
ADD CONSTRAINT purchase_orders_created_by_fkey 
FOREIGN KEY (created_by) REFERENCES public.users(id);

ALTER TABLE public.purchase_orders
ADD CONSTRAINT purchase_orders_approved_by_fkey 
FOREIGN KEY (approved_by) REFERENCES public.users(id);

ALTER TABLE public.purchase_orders
ADD CONSTRAINT purchase_orders_source_warehouse_id_fkey 
FOREIGN KEY (source_warehouse_id) REFERENCES public.locations(id);

-- ============================================
-- PART 6: Add Tier 6 Permissions
-- ============================================

-- Insert permissions for Store Owner (Tier 6)
-- Store Owner has full access to inventory, PO, vendors, and stock management
INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 6, module, can_create, can_read, can_update, can_delete, additional_restrictions
FROM (VALUES
  -- Inventory Management
  (6, 'inventory', true, true, true, false, '{"scope": "assigned_warehouse"}'::jsonb),
  (6, 'skus', true, true, true, false, '{"scope": "company"}'::jsonb),
  (6, 'stock', true, true, true, false, '{"scope": "assigned_warehouse"}'::jsonb),
  
  -- Purchase Orders
  (6, 'purchase_orders', true, true, true, false, '{"scope": "assigned_warehouse", "requires_approval": true}'::jsonb),
  (6, 'goods_receipts', true, true, true, false, '{"scope": "assigned_warehouse"}'::jsonb),
  
  -- Vendors
  (6, 'vendors', true, true, true, false, '{"scope": "company"}'::jsonb),
  
  -- Stock Transfers
  (6, 'stock_transfers', true, true, true, false, '{"scope": "assigned_warehouse"}'::jsonb),
  
  -- Warehouse Bills
  (6, 'warehouse_bills', true, true, true, false, '{"scope": "assigned_warehouse"}'::jsonb),
  
  -- Staff (limited)
  (6, 'staff', false, true, false, false, '{"scope": "assigned_warehouse"}'::jsonb),
  
  -- Reports (limited)
  (6, 'reports', false, true, false, false, '{"scope": "inventory_reports"}'::jsonb),
  
  -- Notifications
  (6, 'notifications', false, true, true, false, '{"scope": "own"}'::jsonb),
  
  -- Messages
  (6, 'messages', true, true, true, false, '{"scope": "own"}'::jsonb),
  
  -- Attendance (self only)
  (6, 'attendance', true, true, false, false, '{"scope": "self"}'::jsonb),

  -- Profile (self-service)
  (6, 'profile', false, true, true, false, '{"scope": "own"}'::jsonb)
) AS t(tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
WHERE NOT EXISTS (
  SELECT 1 FROM public.tier_permissions tp 
  WHERE tp.tier_level = t.tier_level AND tp.module = t.module
);

-- ============================================
-- PART 7: Add Index for Warehouse Queries
-- ============================================

CREATE INDEX IF NOT EXISTS idx_locations_is_warehouse ON public.locations(is_warehouse) WHERE is_warehouse = true;
CREATE INDEX IF NOT EXISTS idx_locations_store_owner ON public.locations(store_owner_id) WHERE store_owner_id IS NOT NULL;

-- ============================================
-- PART 8: Update existing tables for warehouse support
-- ============================================

-- Add warehouse_id to stock_transfers for tracking warehouse-to-store transfers
ALTER TABLE public.stock_transfers
ADD COLUMN IF NOT EXISTS is_from_warehouse boolean DEFAULT false;

-- Add reference tracking for warehouse stock
ALTER TABLE public.stock
ADD COLUMN IF NOT EXISTS min_stock_level numeric DEFAULT 0,
ADD COLUMN IF NOT EXISTS max_stock_level numeric;

COMMENT ON COLUMN public.stock.min_stock_level IS 'Minimum stock level before reorder is triggered';
COMMENT ON COLUMN public.stock.max_stock_level IS 'Maximum stock level for warehouse capacity planning';

-- ============================================
-- VERIFICATION QUERIES (Run manually to verify)
-- ============================================
-- SELECT * FROM public.tiers WHERE tier_level = 6;
-- SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'locations' AND column_name IN ('is_warehouse', 'store_owner_id', 'store_owner_email');
-- SELECT * FROM public.tier_permissions WHERE tier_level = 6;
-- \d public.warehouse_bills
-- \d public.location_staff_assignments

-- ============================================
-- END OF MIGRATION
-- ============================================
