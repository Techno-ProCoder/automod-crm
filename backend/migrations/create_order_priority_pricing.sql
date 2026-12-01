-- Order Priority Pricing table
-- Warehouse defines extra charges for different delivery priority levels
CREATE TABLE IF NOT EXISTS public.order_priority_pricing (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  warehouse_location_id uuid NOT NULL,
  priority_key character varying NOT NULL CHECK (priority_key IN ('low', 'normal', 'high', 'urgent')),
  label character varying NOT NULL,
  extra_charge numeric NOT NULL DEFAULT 0,
  charge_type character varying NOT NULL DEFAULT 'flat' CHECK (charge_type IN ('flat', 'percent')),
  description text,
  is_active boolean DEFAULT true,
  created_by integer,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT order_priority_pricing_pkey PRIMARY KEY (id),
  CONSTRAINT order_priority_pricing_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT order_priority_pricing_warehouse_location_id_fkey FOREIGN KEY (warehouse_location_id) REFERENCES public.locations(id),
  CONSTRAINT order_priority_pricing_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id),
  CONSTRAINT order_priority_pricing_unique_priority UNIQUE (company_id, warehouse_location_id, priority_key)
);

-- Add priority_charge column to internal_orders to store the charge applied
ALTER TABLE public.internal_orders
  ADD COLUMN IF NOT EXISTS priority_charge numeric DEFAULT 0;

-- Add priority_pricing_id to reference which pricing was used
ALTER TABLE public.internal_orders
  ADD COLUMN IF NOT EXISTS priority_pricing_id uuid REFERENCES public.order_priority_pricing(id);
