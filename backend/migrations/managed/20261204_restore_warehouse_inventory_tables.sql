-- Complete the warehouse and purchase-order tables referenced by tier 1/2/3/6
-- controllers. Existing columns are only added when missing; no rows are removed.

ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS approved_by_tier2 INTEGER,
  ADD COLUMN IF NOT EXISTS approved_by_tier1 INTEGER,
  ADD COLUMN IF NOT EXISTS approved_by_tier1a INTEGER,
  ADD COLUMN IF NOT EXISTS tier2_approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS tier1_approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS tier1a_approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS requires_tier2_approval BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS requires_tier1_approval BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS requires_tier1a_approval BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS auto_approved BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS rejected_by INTEGER,
  ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS order_type VARCHAR DEFAULT 'vendor',
  ADD COLUMN IF NOT EXISTS shipping_charges NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS special_order_charges NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS other_charges NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS grand_total NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS requesting_location_id UUID,
  ADD COLUMN IF NOT EXISTS requested_by INTEGER,
  ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_by INTEGER,
  ADD COLUMN IF NOT EXISTS approved_by INTEGER,
  ADD COLUMN IF NOT EXISTS approval_notes TEXT,
  ADD COLUMN IF NOT EXISTS source_warehouse_id UUID,
  ADD COLUMN IF NOT EXISTS is_cash_payment BOOLEAN DEFAULT FALSE;

ALTER TABLE public.po_items
  ADD COLUMN IF NOT EXISTS discount_percent NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_type VARCHAR,
  ADD COLUMN IF NOT EXISTS discount_value NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_order_qty NUMERIC,
  ADD COLUMN IF NOT EXISTS exceeds_max_qty BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS qty_branch_allocated NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS per_unit_conversion NUMERIC,
  ADD COLUMN IF NOT EXISTS per_unit_conversion_uom VARCHAR(30);

ALTER TABLE public.goods_receipts
  ADD COLUMN IF NOT EXISTS receipt_file_path TEXT,
  ADD COLUMN IF NOT EXISTS receipt_original_filename VARCHAR,
  ADD COLUMN IF NOT EXISTS receipt_uploaded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS receipt_uploaded_by INTEGER;

ALTER TABLE public.locations
  ADD COLUMN IF NOT EXISTS is_warehouse BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS store_owner_id INTEGER,
  ADD COLUMN IF NOT EXISTS store_owner_email VARCHAR,
  ADD COLUMN IF NOT EXISTS is_franchise BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS franchise_owner_name VARCHAR,
  ADD COLUMN IF NOT EXISTS franchise_owner_email VARCHAR,
  ADD COLUMN IF NOT EXISTS franchise_owner_phone VARCHAR,
  ADD COLUMN IF NOT EXISTS franchise_agreement_date DATE,
  ADD COLUMN IF NOT EXISTS franchise_expiry_date DATE,
  ADD COLUMN IF NOT EXISTS data_visibility VARCHAR DEFAULT 'all';

ALTER TABLE public.skus
  ADD COLUMN IF NOT EXISTS is_priority_item BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_imported BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS import_lead_time_days INTEGER,
  ADD COLUMN IF NOT EXISTS priority_reorder_qty NUMERIC,
  ADD COLUMN IF NOT EXISTS supplier_country VARCHAR,
  ADD COLUMN IF NOT EXISTS customs_tariff_code VARCHAR,
  ADD COLUMN IF NOT EXISTS priority_notes TEXT,
  ADD COLUMN IF NOT EXISTS tax_rate NUMERIC(5,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_type_id UUID,
  ADD COLUMN IF NOT EXISTS discount_percent NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unit_of_procurement VARCHAR(30) DEFAULT 'pieces',
  ADD COLUMN IF NOT EXISTS volume_per_unit NUMERIC,
  ADD COLUMN IF NOT EXISTS weight_per_unit NUMERIC,
  ADD COLUMN IF NOT EXISTS length_per_unit NUMERIC,
  ADD COLUMN IF NOT EXISTS per_unit_uom VARCHAR(30);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_approved_by_tier2_fkey') THEN
    ALTER TABLE public.purchase_orders ADD CONSTRAINT purchase_orders_approved_by_tier2_fkey FOREIGN KEY (approved_by_tier2) REFERENCES public.users(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_approved_by_tier1_fkey') THEN
    ALTER TABLE public.purchase_orders ADD CONSTRAINT purchase_orders_approved_by_tier1_fkey FOREIGN KEY (approved_by_tier1) REFERENCES public.users(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_approved_by_tier1a_fkey') THEN
    ALTER TABLE public.purchase_orders ADD CONSTRAINT purchase_orders_approved_by_tier1a_fkey FOREIGN KEY (approved_by_tier1a) REFERENCES public.users(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_requesting_location_id_fkey') THEN
    ALTER TABLE public.purchase_orders ADD CONSTRAINT purchase_orders_requesting_location_id_fkey FOREIGN KEY (requesting_location_id) REFERENCES public.locations(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_requested_by_fkey') THEN
    ALTER TABLE public.purchase_orders ADD CONSTRAINT purchase_orders_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.users(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_created_by_fkey') THEN
    ALTER TABLE public.purchase_orders ADD CONSTRAINT purchase_orders_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_approved_by_fkey') THEN
    ALTER TABLE public.purchase_orders ADD CONSTRAINT purchase_orders_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_source_warehouse_id_fkey') THEN
    ALTER TABLE public.purchase_orders ADD CONSTRAINT purchase_orders_source_warehouse_id_fkey FOREIGN KEY (source_warehouse_id) REFERENCES public.locations(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'goods_receipts_receipt_uploaded_by_fkey') THEN
    ALTER TABLE public.goods_receipts ADD CONSTRAINT goods_receipts_receipt_uploaded_by_fkey FOREIGN KEY (receipt_uploaded_by) REFERENCES public.users(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'locations_store_owner_id_fkey') THEN
    ALTER TABLE public.locations ADD CONSTRAINT locations_store_owner_id_fkey FOREIGN KEY (store_owner_id) REFERENCES public.staff(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.sku_order_limits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  sku_id UUID NOT NULL REFERENCES public.skus(id) ON DELETE CASCADE,
  max_order_qty NUMERIC NOT NULL DEFAULT 100,
  auto_approve_qty NUMERIC DEFAULT 50,
  requires_approval_above NUMERIC,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, sku_id)
);
CREATE INDEX IF NOT EXISTS idx_sku_order_limits_company ON public.sku_order_limits(company_id);
CREATE INDEX IF NOT EXISTS idx_sku_order_limits_sku ON public.sku_order_limits(sku_id);

CREATE TABLE IF NOT EXISTS public.company_approval_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL UNIQUE REFERENCES public.companies(id) ON DELETE CASCADE,
  default_max_order_qty NUMERIC DEFAULT 100,
  default_auto_approve_qty NUMERIC DEFAULT 50,
  po_value_auto_approve_threshold NUMERIC DEFAULT 50000,
  po_value_tier1_approval_threshold NUMERIC DEFAULT 100000,
  po_value_tier1a_approval_threshold NUMERIC DEFAULT 200000,
  enable_qty_based_approval BOOLEAN DEFAULT TRUE,
  enable_value_based_approval BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.vendor_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  location_id UUID NOT NULL REFERENCES public.locations(id),
  po_id UUID NOT NULL REFERENCES public.purchase_orders(id),
  goods_receipt_id UUID REFERENCES public.goods_receipts(id),
  vendor_id UUID NOT NULL REFERENCES public.vendors(id),
  invoice_number VARCHAR NOT NULL,
  invoice_date DATE NOT NULL,
  due_date DATE,
  subtotal NUMERIC DEFAULT 0,
  tax_amount NUMERIC DEFAULT 0,
  shipping_charges NUMERIC DEFAULT 0,
  other_charges NUMERIC DEFAULT 0,
  discount_amount NUMERIC DEFAULT 0,
  total_amount NUMERIC NOT NULL DEFAULT 0,
  amount_paid NUMERIC DEFAULT 0,
  balance_due NUMERIC GENERATED ALWAYS AS (total_amount - amount_paid) STORED,
  payment_status VARCHAR DEFAULT 'pending' CHECK (payment_status IN ('pending', 'partial', 'paid', 'overdue', 'cancelled')),
  payment_terms VARCHAR,
  bank_details JSONB,
  notes TEXT,
  internal_notes TEXT,
  file_path TEXT,
  original_file_name VARCHAR,
  verified BOOLEAN DEFAULT FALSE,
  verified_by INTEGER REFERENCES public.users(id),
  verified_at TIMESTAMPTZ,
  created_by INTEGER REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vendor_invoices_company ON public.vendor_invoices(company_id);
CREATE INDEX IF NOT EXISTS idx_vendor_invoices_po ON public.vendor_invoices(po_id);
CREATE INDEX IF NOT EXISTS idx_vendor_invoices_vendor ON public.vendor_invoices(vendor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_invoices_status ON public.vendor_invoices(payment_status);
CREATE INDEX IF NOT EXISTS idx_vendor_invoices_due_date ON public.vendor_invoices(due_date);

CREATE TABLE IF NOT EXISTS public.internal_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  order_number VARCHAR NOT NULL,
  requesting_location_id UUID NOT NULL REFERENCES public.locations(id),
  fulfilling_location_id UUID NOT NULL REFERENCES public.locations(id),
  status VARCHAR NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','pending_tier2','pending_tier1','pending_tier1a','approved_tier2','approved_tier1','approved','finalized','processing','packed','shipped','ordered','partially_received','delivered','received','completed','rejected','cancelled')),
  priority VARCHAR NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  requested_delivery_date DATE,
  actual_delivery_date DATE,
  subtotal NUMERIC DEFAULT 0,
  shipping_charges NUMERIC DEFAULT 0,
  special_order_charges NUMERIC DEFAULT 0,
  total_amount NUMERIC DEFAULT 0,
  priority_charge NUMERIC DEFAULT 0,
  priority_pricing_id UUID,
  purchase_order_id UUID REFERENCES public.purchase_orders(id) ON DELETE SET NULL,
  requires_tier2_approval BOOLEAN DEFAULT FALSE,
  requires_tier1_approval BOOLEAN DEFAULT TRUE,
  requires_tier1a_approval BOOLEAN DEFAULT FALSE,
  auto_approved BOOLEAN DEFAULT FALSE,
  submitted_by INTEGER REFERENCES public.users(id),
  submitted_at TIMESTAMPTZ,
  approved_by_tier2 INTEGER REFERENCES public.users(id),
  tier2_approved_at TIMESTAMPTZ,
  approved_by_tier1 INTEGER REFERENCES public.users(id),
  tier1_approved_at TIMESTAMPTZ,
  approved_by_tier1a INTEGER REFERENCES public.users(id),
  tier1a_approved_at TIMESTAMPTZ,
  rejected_by INTEGER REFERENCES public.users(id),
  rejected_at TIMESTAMPTZ,
  rejection_reason TEXT,
  packed_by INTEGER REFERENCES public.users(id),
  packed_at TIMESTAMPTZ,
  shipped_by INTEGER REFERENCES public.users(id),
  shipped_at TIMESTAMPTZ,
  tracking_number VARCHAR,
  received_by INTEGER REFERENCES public.users(id),
  received_at TIMESTAMPTZ,
  receipt_sent BOOLEAN DEFAULT FALSE,
  receipt_sent_at TIMESTAMPTZ,
  receipt_email VARCHAR,
  receipt_file_path TEXT,
  notes TEXT,
  internal_notes TEXT,
  created_by INTEGER REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_internal_orders_company ON public.internal_orders(company_id);
CREATE INDEX IF NOT EXISTS idx_internal_orders_requesting ON public.internal_orders(requesting_location_id);
CREATE INDEX IF NOT EXISTS idx_internal_orders_fulfilling ON public.internal_orders(fulfilling_location_id);
CREATE INDEX IF NOT EXISTS idx_internal_orders_status ON public.internal_orders(status);
CREATE INDEX IF NOT EXISTS idx_internal_orders_purchase_order ON public.internal_orders(purchase_order_id);

CREATE TABLE IF NOT EXISTS public.internal_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  internal_order_id UUID NOT NULL REFERENCES public.internal_orders(id) ON DELETE CASCADE,
  sku_id UUID NOT NULL REFERENCES public.skus(id),
  requested_qty NUMERIC NOT NULL,
  approved_qty NUMERIC,
  packed_qty NUMERIC,
  shipped_qty NUMERIC,
  received_qty NUMERIC,
  unit_cost NUMERIC DEFAULT 0,
  total_cost NUMERIC GENERATED ALWAYS AS (COALESCE(received_qty, shipped_qty, approved_qty, requested_qty) * unit_cost) STORED,
  discount_percent NUMERIC DEFAULT 0,
  discount_type VARCHAR,
  discount_value NUMERIC DEFAULT 0,
  added_by_warehouse BOOLEAN NOT NULL DEFAULT FALSE,
  per_unit_conversion NUMERIC,
  per_unit_conversion_uom VARCHAR,
  po_item_id UUID REFERENCES public.po_items(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_internal_order_items_order ON public.internal_order_items(internal_order_id);
CREATE INDEX IF NOT EXISTS idx_internal_order_items_sku ON public.internal_order_items(sku_id);
CREATE INDEX IF NOT EXISTS idx_internal_order_items_po_item ON public.internal_order_items(po_item_id);

CREATE TABLE IF NOT EXISTS public.order_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  receipt_type VARCHAR NOT NULL CHECK (receipt_type IN ('internal_order','purchase_order','stock_transfer')),
  reference_id UUID NOT NULL,
  receipt_number VARCHAR NOT NULL,
  location_id UUID NOT NULL REFERENCES public.locations(id),
  recipient_email VARCHAR,
  recipient_name VARCHAR,
  items_summary JSONB,
  subtotal NUMERIC DEFAULT 0,
  tax_amount NUMERIC DEFAULT 0,
  shipping_charges NUMERIC DEFAULT 0,
  priority_charge NUMERIC DEFAULT 0,
  other_charges NUMERIC DEFAULT 0,
  total_amount NUMERIC DEFAULT 0,
  file_path TEXT,
  sent_at TIMESTAMPTZ,
  sent_by INTEGER REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_receipts_company ON public.order_receipts(company_id);
CREATE INDEX IF NOT EXISTS idx_order_receipts_reference ON public.order_receipts(reference_id);
CREATE INDEX IF NOT EXISTS idx_order_receipts_type ON public.order_receipts(receipt_type);

CREATE TABLE IF NOT EXISTS public.warehouse_bills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  location_id UUID NOT NULL REFERENCES public.locations(id),
  po_id UUID REFERENCES public.purchase_orders(id),
  goods_receipt_id UUID REFERENCES public.goods_receipts(id),
  vendor_id UUID REFERENCES public.vendors(id),
  bill_number VARCHAR,
  bill_date DATE,
  bill_amount NUMERIC DEFAULT 0,
  tax_amount NUMERIC DEFAULT 0,
  total_amount NUMERIC DEFAULT 0,
  file_name VARCHAR NOT NULL,
  original_file_name VARCHAR,
  file_path TEXT NOT NULL,
  file_size BIGINT,
  mime_type VARCHAR,
  notes TEXT,
  status VARCHAR NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','processed','rejected')),
  uploaded_by INTEGER REFERENCES public.users(id),
  verified_by INTEGER REFERENCES public.users(id),
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_warehouse_bills_company ON public.warehouse_bills(company_id);
CREATE INDEX IF NOT EXISTS idx_warehouse_bills_location ON public.warehouse_bills(location_id);
CREATE INDEX IF NOT EXISTS idx_warehouse_bills_po ON public.warehouse_bills(po_id);
CREATE INDEX IF NOT EXISTS idx_warehouse_bills_status ON public.warehouse_bills(status);

CREATE TABLE IF NOT EXISTS public.location_staff_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  location_id UUID NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  staff_id INTEGER NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  role VARCHAR NOT NULL DEFAULT 'staff' CHECK (role IN ('owner','manager','supervisor','staff')),
  is_primary BOOLEAN DEFAULT FALSE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  assigned_by INTEGER REFERENCES public.users(id),
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(location_id, staff_id)
);
CREATE INDEX IF NOT EXISTS idx_location_staff_company ON public.location_staff_assignments(company_id);
CREATE INDEX IF NOT EXISTS idx_location_staff_location ON public.location_staff_assignments(location_id);
CREATE INDEX IF NOT EXISTS idx_location_staff_staff ON public.location_staff_assignments(staff_id);

CREATE TABLE IF NOT EXISTS public.order_priority_pricing (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  warehouse_location_id UUID NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  priority_key VARCHAR NOT NULL CHECK (priority_key IN ('low','normal','high','urgent')),
  label VARCHAR NOT NULL,
  extra_charge NUMERIC NOT NULL DEFAULT 0,
  charge_type VARCHAR NOT NULL DEFAULT 'flat' CHECK (charge_type IN ('flat','percent')),
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INTEGER REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, warehouse_location_id, priority_key)
);
ALTER TABLE public.internal_orders ADD COLUMN IF NOT EXISTS priority_charge NUMERIC DEFAULT 0;
ALTER TABLE public.internal_orders ADD COLUMN IF NOT EXISTS priority_pricing_id UUID REFERENCES public.order_priority_pricing(id);

CREATE TABLE IF NOT EXISTS public.sku_price_discount_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  sku_id UUID NOT NULL REFERENCES public.skus(id) ON DELETE CASCADE,
  field_changed VARCHAR(50) NOT NULL CHECK (field_changed IN ('cost','discount_percent')),
  old_value NUMERIC,
  new_value NUMERIC NOT NULL,
  requested_by INTEGER NOT NULL REFERENCES public.users(id),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_by INTEGER REFERENCES public.users(id),
  approved_at TIMESTAMPTZ,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sku_price_discount_approvals_company_status ON public.sku_price_discount_approvals(company_id, status);
CREATE INDEX IF NOT EXISTS idx_sku_price_discount_approvals_sku_id ON public.sku_price_discount_approvals(sku_id);

CREATE TABLE IF NOT EXISTS public.sku_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  sku_id UUID NOT NULL REFERENCES public.skus(id) ON DELETE CASCADE,
  service_id UUID NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(sku_id, service_id)
);
CREATE INDEX IF NOT EXISTS idx_sku_services_sku_id ON public.sku_services(sku_id);
CREATE INDEX IF NOT EXISTS idx_sku_services_service_id ON public.sku_services(service_id);
CREATE INDEX IF NOT EXISTS idx_sku_services_company_id ON public.sku_services(company_id);

-- This database historically lacks a unique permission key, so preserve custom
-- company overrides and add only missing global defaults.
INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT p.tier_level, p.module, p.can_create, p.can_read, p.can_update, p.can_delete, p.additional_restrictions::JSONB
FROM (VALUES
  (1, 'internal_orders', true, true, true, true, '{"scope":"company"}'),
  (2, 'internal_orders', true, true, true, false, '{"scope":"managed_locations","can_approve":true}'),
  (3, 'internal_orders', true, true, true, false, '{"scope":"own_location","requires_approval":true}'),
  (6, 'internal_orders', true, true, true, false, '{"scope":"assigned_warehouse","can_fulfill":true}'),
  (1, 'vendor_invoices', true, true, true, true, '{"scope":"company"}'),
  (2, 'vendor_invoices', true, true, true, false, '{"scope":"managed_locations"}'),
  (6, 'vendor_invoices', true, true, true, false, '{"scope":"assigned_warehouse"}')
) AS p(tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
WHERE NOT EXISTS (
  SELECT 1 FROM public.tier_permissions existing
  WHERE existing.tier_level = p.tier_level AND existing.module = p.module AND existing.company_id IS NULL
);

-- Correctly populate grand_total for rows where it was never set.
UPDATE public.purchase_orders
SET grand_total = COALESCE(total, 0)
WHERE grand_total IS NULL OR grand_total = 0;
