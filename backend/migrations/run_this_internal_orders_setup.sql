-- ============================================
-- CONSOLIDATED MIGRATION: Internal Orders Setup
-- Run this in your Supabase SQL Editor
-- This creates the internal_orders and internal_order_items tables
-- plus supporting tables and permissions
-- ============================================

-- PART 1: Internal Orders table
CREATE TABLE IF NOT EXISTS public.internal_orders (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  order_number character varying NOT NULL,
  requesting_location_id uuid NOT NULL,
  fulfilling_location_id uuid NOT NULL,
  status character varying DEFAULT 'draft' 
    CHECK (status IN (
      'draft', 'submitted', 'pending_tier2', 'pending_tier1', 'pending_tier1a',
      'approved', 'processing', 'packed', 'shipped', 'delivered',
      'received', 'completed', 'rejected', 'cancelled'
    )),
  priority character varying DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  requested_delivery_date date,
  actual_delivery_date date,
  subtotal numeric DEFAULT 0,
  shipping_charges numeric DEFAULT 0,
  special_order_charges numeric DEFAULT 0,
  total_amount numeric DEFAULT 0,
  requires_tier2_approval boolean DEFAULT false,
  requires_tier1_approval boolean DEFAULT true,
  requires_tier1a_approval boolean DEFAULT true,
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
  packed_by integer,
  packed_at timestamp with time zone,
  shipped_by integer,
  shipped_at timestamp with time zone,
  tracking_number character varying,
  received_by integer,
  received_at timestamp with time zone,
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

-- PART 2: Internal Order Items table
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

-- PART 3: Company Approval Settings (for auto-approve thresholds)
CREATE TABLE IF NOT EXISTS public.company_approval_settings (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  default_max_order_qty numeric DEFAULT 100,
  default_auto_approve_qty numeric DEFAULT 50,
  po_value_auto_approve_threshold numeric DEFAULT 50000,
  po_value_tier1_approval_threshold numeric DEFAULT 100000,
  po_value_tier1a_approval_threshold numeric DEFAULT 200000,
  enable_qty_based_approval boolean DEFAULT true,
  enable_value_based_approval boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT company_approval_settings_pkey PRIMARY KEY (id),
  CONSTRAINT company_approval_settings_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT company_approval_settings_unique UNIQUE (company_id)
);

-- PART 4: Order Receipts (for internal order receipts)
CREATE TABLE IF NOT EXISTS public.order_receipts (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  receipt_type character varying NOT NULL CHECK (receipt_type IN ('internal_order', 'purchase_order', 'stock_transfer')),
  reference_id uuid NOT NULL,
  receipt_number character varying NOT NULL,
  location_id uuid NOT NULL,
  recipient_email character varying,
  recipient_name character varying,
  items_summary jsonb,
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

-- PART 5: Permissions for internal_orders (using existence checks since there's no unique constraint on tier_level+module)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.tier_permissions WHERE tier_level = 1 AND module = 'internal_orders') THEN
    INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
    VALUES (1, 'internal_orders', true, true, true, true, '{"scope": "company"}'::jsonb);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.tier_permissions WHERE tier_level = 2 AND module = 'internal_orders') THEN
    INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
    VALUES (2, 'internal_orders', true, true, true, false, '{"scope": "managed_locations", "can_approve": true}'::jsonb);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.tier_permissions WHERE tier_level = 3 AND module = 'internal_orders') THEN
    INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
    VALUES (3, 'internal_orders', true, true, true, false, '{"scope": "own_location", "requires_approval": true}'::jsonb);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.tier_permissions WHERE tier_level = 6 AND module = 'internal_orders') THEN
    INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
    VALUES (6, 'internal_orders', true, true, true, false, '{"scope": "assigned_warehouse", "can_fulfill": true}'::jsonb);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.tier_permissions WHERE tier_level = 11 AND module = 'internal_orders') THEN
    INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
    VALUES (11, 'internal_orders', true, true, true, true, '{"scope": "company", "can_finalize": true}'::jsonb);
  END IF;
END $$;

-- PART 6: Enable Row Level Security (RLS) and add policies
ALTER TABLE public.internal_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.internal_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_receipts ENABLE ROW LEVEL SECURITY;

-- Allow service role full access (backend uses service role key)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'internal_orders' AND policyname = 'service_role_all_internal_orders') THEN
    CREATE POLICY service_role_all_internal_orders ON public.internal_orders FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'internal_order_items' AND policyname = 'service_role_all_internal_order_items') THEN
    CREATE POLICY service_role_all_internal_order_items ON public.internal_order_items FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'order_receipts' AND policyname = 'service_role_all_order_receipts') THEN
    CREATE POLICY service_role_all_order_receipts ON public.order_receipts FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- If company_approval_settings has RLS enabled, add service_role policy
ALTER TABLE public.company_approval_settings ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'company_approval_settings' AND policyname = 'service_role_all_company_approval_settings') THEN
    CREATE POLICY service_role_all_company_approval_settings ON public.company_approval_settings FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- ============================================
-- VERIFICATION: Run these SELECT queries to confirm
-- ============================================
-- SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('internal_orders', 'internal_order_items', 'company_approval_settings', 'order_receipts');
-- SELECT * FROM public.tier_permissions WHERE module = 'internal_orders';
