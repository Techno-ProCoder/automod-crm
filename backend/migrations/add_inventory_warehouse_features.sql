-- Migration: Add Inventory Warehouse Features
-- Description: Adds multi-tier PO approval, max order qty, priority items, franchise support,
--              shipping charges, internal orders (branch to warehouse), and vendor invoicing
-- Date: 2026-02-12

-- ============================================
-- PART 1: Enhance Purchase Orders for Multi-tier Approval
-- ============================================

-- Add approval workflow fields to purchase_orders
ALTER TABLE public.purchase_orders
ADD COLUMN IF NOT EXISTS approved_by_tier2 integer,
ADD COLUMN IF NOT EXISTS approved_by_tier1 integer,
ADD COLUMN IF NOT EXISTS approved_by_tier1a integer,
ADD COLUMN IF NOT EXISTS tier2_approved_at timestamp with time zone,
ADD COLUMN IF NOT EXISTS tier1_approved_at timestamp with time zone,
ADD COLUMN IF NOT EXISTS tier1a_approved_at timestamp with time zone,
ADD COLUMN IF NOT EXISTS requires_tier2_approval boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS requires_tier1_approval boolean DEFAULT true,
ADD COLUMN IF NOT EXISTS auto_approved boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS rejection_reason text,
ADD COLUMN IF NOT EXISTS rejected_by integer,
ADD COLUMN IF NOT EXISTS rejected_at timestamp with time zone;

-- Add order type to distinguish between vendor PO and internal (branch to warehouse) order
ALTER TABLE public.purchase_orders
ADD COLUMN IF NOT EXISTS order_type character varying DEFAULT 'vendor' 
  CHECK (order_type IN ('vendor', 'internal', 'warehouse_to_branch'));

-- Add shipping and special charges
ALTER TABLE public.purchase_orders
ADD COLUMN IF NOT EXISTS shipping_charges numeric DEFAULT 0,
ADD COLUMN IF NOT EXISTS special_order_charges numeric DEFAULT 0,
ADD COLUMN IF NOT EXISTS other_charges numeric DEFAULT 0,
ADD COLUMN IF NOT EXISTS discount_amount numeric DEFAULT 0,
ADD COLUMN IF NOT EXISTS grand_total numeric DEFAULT 0;

-- Add requesting location for internal orders
ALTER TABLE public.purchase_orders
ADD COLUMN IF NOT EXISTS requesting_location_id uuid,
ADD COLUMN IF NOT EXISTS requested_by integer,
ADD COLUMN IF NOT EXISTS requested_at timestamp with time zone;

-- Add foreign keys
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_approved_by_tier2_fkey') THEN
    ALTER TABLE public.purchase_orders
    ADD CONSTRAINT purchase_orders_approved_by_tier2_fkey 
    FOREIGN KEY (approved_by_tier2) REFERENCES public.users(id);
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_approved_by_tier1_fkey') THEN
    ALTER TABLE public.purchase_orders
    ADD CONSTRAINT purchase_orders_approved_by_tier1_fkey 
    FOREIGN KEY (approved_by_tier1) REFERENCES public.users(id);
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_approved_by_tier1a_fkey') THEN
    ALTER TABLE public.purchase_orders
    ADD CONSTRAINT purchase_orders_approved_by_tier1a_fkey 
    FOREIGN KEY (approved_by_tier1a) REFERENCES public.users(id);
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_requesting_location_id_fkey') THEN
    ALTER TABLE public.purchase_orders
    ADD CONSTRAINT purchase_orders_requesting_location_id_fkey 
    FOREIGN KEY (requesting_location_id) REFERENCES public.locations(id);
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_requested_by_fkey') THEN
    ALTER TABLE public.purchase_orders
    ADD CONSTRAINT purchase_orders_requested_by_fkey 
    FOREIGN KEY (requested_by) REFERENCES public.users(id);
  END IF;
END $$;

-- Update status check constraint to include new statuses
ALTER TABLE public.purchase_orders DROP CONSTRAINT IF EXISTS purchase_orders_status_check;
ALTER TABLE public.purchase_orders ADD CONSTRAINT purchase_orders_status_check
  CHECK (status IN (
    'draft', 
    'submitted', 
    'pending_tier2', 
    'pending_tier1', 
    'pending_tier1a',
    'approved_tier2',
    'approved_tier1', 
    'approved', 
    'finalized',
    'ordered',
    'shipped',
    'partially_received',
    'received', 
    'completed',
    'rejected', 
    'cancelled'
  ));

-- ============================================
-- PART 2: Add Max Order Qty and Approval Thresholds
-- ============================================

-- Create table for SKU-level order quantity limits
CREATE TABLE IF NOT EXISTS public.sku_order_limits (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  sku_id uuid NOT NULL,
  max_order_qty numeric NOT NULL DEFAULT 100,
  auto_approve_qty numeric DEFAULT 50, -- Orders with qty <= this auto-approve
  requires_approval_above numeric, -- If NULL, use max_order_qty
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT sku_order_limits_pkey PRIMARY KEY (id),
  CONSTRAINT sku_order_limits_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT sku_order_limits_sku_id_fkey FOREIGN KEY (sku_id) REFERENCES public.skus(id),
  CONSTRAINT sku_order_limits_unique UNIQUE (company_id, sku_id)
);

CREATE INDEX IF NOT EXISTS idx_sku_order_limits_company ON public.sku_order_limits(company_id);
CREATE INDEX IF NOT EXISTS idx_sku_order_limits_sku ON public.sku_order_limits(sku_id);

-- Company-level default approval thresholds
CREATE TABLE IF NOT EXISTS public.company_approval_settings (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  default_max_order_qty numeric DEFAULT 100,
  default_auto_approve_qty numeric DEFAULT 50,
  po_value_auto_approve_threshold numeric DEFAULT 50000, -- Auto approve POs below this value
  po_value_tier1_approval_threshold numeric DEFAULT 100000, -- Requires T1 if above this
  po_value_tier1a_approval_threshold numeric DEFAULT 200000, -- Requires T1A if above this
  enable_qty_based_approval boolean DEFAULT true,
  enable_value_based_approval boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT company_approval_settings_pkey PRIMARY KEY (id),
  CONSTRAINT company_approval_settings_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT company_approval_settings_unique UNIQUE (company_id)
);

-- ============================================
-- PART 3: Add Priority Items Support to SKUs
-- ============================================

-- Add priority item fields to SKUs
ALTER TABLE public.skus
ADD COLUMN IF NOT EXISTS is_priority_item boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS is_imported boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS import_lead_time_days integer, -- Lead time for imported items
ADD COLUMN IF NOT EXISTS priority_reorder_qty numeric, -- Reorder threshold for priority items
ADD COLUMN IF NOT EXISTS supplier_country character varying,
ADD COLUMN IF NOT EXISTS customs_tariff_code character varying,
ADD COLUMN IF NOT EXISTS priority_notes text;

COMMENT ON COLUMN public.skus.is_priority_item IS 'Items that cannot be made available on standard timeline';
COMMENT ON COLUMN public.skus.is_imported IS 'Items imported from another country';
COMMENT ON COLUMN public.skus.import_lead_time_days IS 'Expected lead time in days for imported items';
COMMENT ON COLUMN public.skus.priority_reorder_qty IS 'Reorder quantity threshold for priority items';

-- ============================================
-- PART 4: Add Franchise Support to Locations
-- ============================================

-- Add franchise fields to locations
ALTER TABLE public.locations
ADD COLUMN IF NOT EXISTS is_franchise boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS franchise_owner_name character varying,
ADD COLUMN IF NOT EXISTS franchise_owner_email character varying,
ADD COLUMN IF NOT EXISTS franchise_owner_phone character varying,
ADD COLUMN IF NOT EXISTS franchise_agreement_date date,
ADD COLUMN IF NOT EXISTS franchise_expiry_date date,
ADD COLUMN IF NOT EXISTS data_visibility character varying DEFAULT 'all' 
  CHECK (data_visibility IN ('all', 'own_only', 'region_only'));

COMMENT ON COLUMN public.locations.is_franchise IS 'If true, this location is franchise-owned with limited data access';
COMMENT ON COLUMN public.locations.data_visibility IS 'Controls what data franchise can see: all, own_only, region_only';

-- ============================================
-- PART 5: Create Vendor Invoices Table
-- ============================================

CREATE TABLE IF NOT EXISTS public.vendor_invoices (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  location_id uuid NOT NULL,
  po_id uuid NOT NULL,
  goods_receipt_id uuid,
  vendor_id uuid NOT NULL,
  invoice_number character varying NOT NULL,
  invoice_date date NOT NULL,
  due_date date,
  subtotal numeric DEFAULT 0,
  tax_amount numeric DEFAULT 0,
  shipping_charges numeric DEFAULT 0,
  other_charges numeric DEFAULT 0,
  discount_amount numeric DEFAULT 0,
  total_amount numeric NOT NULL DEFAULT 0,
  amount_paid numeric DEFAULT 0,
  balance_due numeric GENERATED ALWAYS AS (total_amount - amount_paid) STORED,
  payment_status character varying DEFAULT 'pending' 
    CHECK (payment_status IN ('pending', 'partial', 'paid', 'overdue', 'cancelled')),
  payment_terms character varying,
  bank_details jsonb, -- Vendor bank details for payment
  notes text,
  internal_notes text,
  file_path text, -- Uploaded invoice document
  original_file_name character varying,
  verified boolean DEFAULT false,
  verified_by integer,
  verified_at timestamp with time zone,
  created_by integer,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT vendor_invoices_pkey PRIMARY KEY (id),
  CONSTRAINT vendor_invoices_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT vendor_invoices_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id),
  CONSTRAINT vendor_invoices_po_id_fkey FOREIGN KEY (po_id) REFERENCES public.purchase_orders(id),
  CONSTRAINT vendor_invoices_goods_receipt_id_fkey FOREIGN KEY (goods_receipt_id) REFERENCES public.goods_receipts(id),
  CONSTRAINT vendor_invoices_vendor_id_fkey FOREIGN KEY (vendor_id) REFERENCES public.vendors(id),
  CONSTRAINT vendor_invoices_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id),
  CONSTRAINT vendor_invoices_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id)
);

CREATE INDEX IF NOT EXISTS idx_vendor_invoices_company ON public.vendor_invoices(company_id);
CREATE INDEX IF NOT EXISTS idx_vendor_invoices_po ON public.vendor_invoices(po_id);
CREATE INDEX IF NOT EXISTS idx_vendor_invoices_vendor ON public.vendor_invoices(vendor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_invoices_status ON public.vendor_invoices(payment_status);
CREATE INDEX IF NOT EXISTS idx_vendor_invoices_due_date ON public.vendor_invoices(due_date);

-- ============================================
-- PART 6: Create Internal Orders Table (Branch to Warehouse)
-- ============================================

CREATE TABLE IF NOT EXISTS public.internal_orders (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  order_number character varying NOT NULL,
  requesting_location_id uuid NOT NULL, -- Branch requesting stock
  fulfilling_location_id uuid NOT NULL, -- Warehouse fulfilling the order
  status character varying DEFAULT 'draft' 
    CHECK (status IN (
      'draft', 
      'submitted', 
      'pending_tier2',
      'pending_tier1', 
      'pending_tier1a',
      'approved',
      'processing', 
      'packed',
      'shipped', 
      'delivered',
      'received',
      'completed',
      'rejected', 
      'cancelled'
    )),
  priority character varying DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  requested_delivery_date date,
  actual_delivery_date date,
  subtotal numeric DEFAULT 0,
  shipping_charges numeric DEFAULT 0,
  special_order_charges numeric DEFAULT 0,
  total_amount numeric DEFAULT 0,
  -- Approval tracking
  requires_tier2_approval boolean DEFAULT false,
  requires_tier1_approval boolean DEFAULT true,
  requires_tier1a_approval boolean DEFAULT false,
  auto_approved boolean DEFAULT false,
  submitted_by integer,
  submitted_at timestamp with time zone,
  approved_by_tier2 integer,
  tier2_approved_at timestamp with time zone,
  approved_by_tier1 integer,
  tier1_approved_at timestamp with time zone,
  approved_by_tier1a integer,
  tier1a_approved_at timestamp with time zone,
  rejected_by integer,
  rejected_at timestamp with time zone,
  rejection_reason text,
  -- Fulfillment
  packed_by integer,
  packed_at timestamp with time zone,
  shipped_by integer,
  shipped_at timestamp with time zone,
  tracking_number character varying,
  received_by integer,
  received_at timestamp with time zone,
  -- Receipt/Documentation
  receipt_sent boolean DEFAULT false,
  receipt_sent_at timestamp with time zone,
  receipt_email character varying,
  receipt_file_path text,
  notes text,
  internal_notes text,
  created_by integer,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT internal_orders_pkey PRIMARY KEY (id),
  CONSTRAINT internal_orders_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT internal_orders_requesting_location_id_fkey FOREIGN KEY (requesting_location_id) REFERENCES public.locations(id),
  CONSTRAINT internal_orders_fulfilling_location_id_fkey FOREIGN KEY (fulfilling_location_id) REFERENCES public.locations(id),
  CONSTRAINT internal_orders_submitted_by_fkey FOREIGN KEY (submitted_by) REFERENCES public.users(id),
  CONSTRAINT internal_orders_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id)
);

CREATE INDEX IF NOT EXISTS idx_internal_orders_company ON public.internal_orders(company_id);
CREATE INDEX IF NOT EXISTS idx_internal_orders_requesting ON public.internal_orders(requesting_location_id);
CREATE INDEX IF NOT EXISTS idx_internal_orders_fulfilling ON public.internal_orders(fulfilling_location_id);
CREATE INDEX IF NOT EXISTS idx_internal_orders_status ON public.internal_orders(status);

-- Internal Order Items
CREATE TABLE IF NOT EXISTS public.internal_order_items (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  internal_order_id uuid NOT NULL,
  sku_id uuid NOT NULL,
  requested_qty numeric NOT NULL,
  approved_qty numeric,
  packed_qty numeric,
  shipped_qty numeric,
  received_qty numeric,
  unit_cost numeric DEFAULT 0,
  total_cost numeric GENERATED ALWAYS AS (COALESCE(received_qty, shipped_qty, approved_qty, requested_qty) * unit_cost) STORED,
  notes text,
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT internal_order_items_pkey PRIMARY KEY (id),
  CONSTRAINT internal_order_items_internal_order_id_fkey FOREIGN KEY (internal_order_id) REFERENCES public.internal_orders(id) ON DELETE CASCADE,
  CONSTRAINT internal_order_items_sku_id_fkey FOREIGN KEY (sku_id) REFERENCES public.skus(id)
);

CREATE INDEX IF NOT EXISTS idx_internal_order_items_order ON public.internal_order_items(internal_order_id);
CREATE INDEX IF NOT EXISTS idx_internal_order_items_sku ON public.internal_order_items(sku_id);

-- ============================================
-- PART 7: Create Order Receipts Table
-- ============================================

CREATE TABLE IF NOT EXISTS public.order_receipts (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  receipt_type character varying NOT NULL CHECK (receipt_type IN ('internal_order', 'purchase_order', 'stock_transfer')),
  reference_id uuid NOT NULL, -- ID of the internal_order, purchase_order, or stock_transfer
  receipt_number character varying NOT NULL,
  location_id uuid NOT NULL,
  recipient_email character varying,
  recipient_name character varying,
  items_summary jsonb, -- SKU Code, Item Name, Rate, Qty
  subtotal numeric DEFAULT 0,
  shipping_charges numeric DEFAULT 0,
  other_charges numeric DEFAULT 0,
  total_amount numeric DEFAULT 0,
  file_path text,
  sent_at timestamp with time zone,
  sent_by integer,
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT order_receipts_pkey PRIMARY KEY (id),
  CONSTRAINT order_receipts_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT order_receipts_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id),
  CONSTRAINT order_receipts_sent_by_fkey FOREIGN KEY (sent_by) REFERENCES public.users(id)
);

CREATE INDEX IF NOT EXISTS idx_order_receipts_company ON public.order_receipts(company_id);
CREATE INDEX IF NOT EXISTS idx_order_receipts_reference ON public.order_receipts(reference_id);
CREATE INDEX IF NOT EXISTS idx_order_receipts_type ON public.order_receipts(receipt_type);

-- ============================================
-- PART 8: Add Upload Receipt Support to Goods Receipts
-- ============================================

ALTER TABLE public.goods_receipts
ADD COLUMN IF NOT EXISTS receipt_file_path text,
ADD COLUMN IF NOT EXISTS receipt_original_filename character varying,
ADD COLUMN IF NOT EXISTS receipt_uploaded_at timestamp with time zone,
ADD COLUMN IF NOT EXISTS receipt_uploaded_by integer;

DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'goods_receipts_receipt_uploaded_by_fkey') THEN
    ALTER TABLE public.goods_receipts
    ADD CONSTRAINT goods_receipts_receipt_uploaded_by_fkey 
    FOREIGN KEY (receipt_uploaded_by) REFERENCES public.users(id);
  END IF;
END $$;

-- ============================================
-- PART 9: Update PO Items for qty tracking
-- ============================================

ALTER TABLE public.po_items
ADD COLUMN IF NOT EXISTS max_order_qty numeric,
ADD COLUMN IF NOT EXISTS exceeds_max_qty boolean DEFAULT false;

-- ============================================
-- PART 10: Add Tier 3 PO Creation Permissions
-- ============================================

-- Update or insert Tier 3 permission for purchase_orders
INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
VALUES (3, 'purchase_orders', true, true, true, false, '{"scope": "own_location", "requires_approval": true}'::jsonb)
ON CONFLICT (tier_level, module) 
DO UPDATE SET 
  can_create = true,
  can_read = true, 
  can_update = true,
  additional_restrictions = '{"scope": "own_location", "requires_approval": true}'::jsonb;

-- Update Tier 2 permission for purchase_orders (can approve T3 POs)
INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
VALUES (2, 'purchase_orders', true, true, true, false, '{"scope": "managed_locations", "can_approve": true}'::jsonb)
ON CONFLICT (tier_level, module) 
DO UPDATE SET 
  can_create = true,
  can_read = true, 
  can_update = true,
  additional_restrictions = '{"scope": "managed_locations", "can_approve": true}'::jsonb;

-- Add internal_orders permissions
INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
VALUES 
  (1, 'internal_orders', true, true, true, true, '{"scope": "company"}'::jsonb),
  (2, 'internal_orders', true, true, true, false, '{"scope": "managed_locations", "can_approve": true}'::jsonb),
  (3, 'internal_orders', true, true, true, false, '{"scope": "own_location", "requires_approval": true}'::jsonb),
  (6, 'internal_orders', true, true, true, false, '{"scope": "assigned_warehouse", "can_fulfill": true}'::jsonb),
  (11, 'internal_orders', true, true, true, true, '{"scope": "company", "can_finalize": true}'::jsonb)
ON CONFLICT (tier_level, module) DO NOTHING;

-- Add vendor_invoices permissions
INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
VALUES 
  (1, 'vendor_invoices', true, true, true, true, '{"scope": "company"}'::jsonb),
  (2, 'vendor_invoices', true, true, true, false, '{"scope": "managed_locations"}'::jsonb),
  (6, 'vendor_invoices', true, true, true, false, '{"scope": "assigned_warehouse"}'::jsonb),
  (11, 'vendor_invoices', true, true, true, true, '{"scope": "company"}'::jsonb)
ON CONFLICT (tier_level, module) DO NOTHING;

-- ============================================
-- PART 11: Create Sequence for Order Numbers
-- ============================================

CREATE SEQUENCE IF NOT EXISTS internal_order_number_seq START 1001;

-- Function to generate internal order number
CREATE OR REPLACE FUNCTION generate_internal_order_number(company_code TEXT)
RETURNS TEXT AS $$
BEGIN
  RETURN company_code || '-IO-' || TO_CHAR(NOW(), 'YYYYMM') || '-' || LPAD(nextval('internal_order_number_seq')::TEXT, 5, '0');
END;
$$ LANGUAGE plpgsql;

-- ============================================
-- PART 12: Add Indexes for Performance
-- ============================================

CREATE INDEX IF NOT EXISTS idx_po_order_type ON public.purchase_orders(order_type);
CREATE INDEX IF NOT EXISTS idx_po_requesting_location ON public.purchase_orders(requesting_location_id);
CREATE INDEX IF NOT EXISTS idx_po_auto_approved ON public.purchase_orders(auto_approved);
CREATE INDEX IF NOT EXISTS idx_skus_priority ON public.skus(is_priority_item) WHERE is_priority_item = true;
CREATE INDEX IF NOT EXISTS idx_skus_imported ON public.skus(is_imported) WHERE is_imported = true;
CREATE INDEX IF NOT EXISTS idx_locations_franchise ON public.locations(is_franchise) WHERE is_franchise = true;

-- ============================================
-- VERIFICATION QUERIES (Run manually to verify)
-- ============================================
-- SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'purchase_orders' ORDER BY ordinal_position;
-- SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'skus' AND column_name LIKE '%priority%';
-- SELECT * FROM public.tier_permissions WHERE module IN ('purchase_orders', 'internal_orders', 'vendor_invoices');
-- \d public.internal_orders
-- \d public.vendor_invoices
-- \d public.sku_order_limits

-- ============================================
-- END OF MIGRATION
-- ============================================
