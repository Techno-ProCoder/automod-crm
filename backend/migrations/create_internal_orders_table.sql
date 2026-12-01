-- ============================================
-- Create Internal Orders Tables
-- Run this migration to enable Branch Orders functionality for Tier 6
-- ============================================

-- Internal Orders (Branch to Warehouse requests)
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

-- Add internal_orders permission for Tier 6 if not exists
INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 6, 'internal_orders', true, true, true, false, '{"scope": "assigned_warehouse", "can_fulfill": true}'::jsonb
WHERE NOT EXISTS (
  SELECT 1 FROM public.tier_permissions WHERE tier_level = 6 AND module = 'internal_orders'
);
