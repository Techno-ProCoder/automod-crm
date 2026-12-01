-- Migration: Create offers and customer_offers tables
-- Offers: definitions like "Free car wash", "10% discount", etc. (Tier 1 can create/edit)
-- Customer offers: tracks which customers have which offers (earned from jobs); remaining count is deducted when used.

-- Offers definition table
CREATE TABLE IF NOT EXISTS public.offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  location_id uuid,
  name character varying NOT NULL,
  description text,
  offer_type character varying NOT NULL CHECK (offer_type IN ('free_service', 'discount_percent', 'discount_fixed', 'other')),
  service_id uuid,
  discount_value numeric,
  valid_days integer,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  created_by integer,
  CONSTRAINT offers_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT offers_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id),
  CONSTRAINT offers_service_id_fkey FOREIGN KEY (service_id) REFERENCES public.services(id),
  CONSTRAINT offers_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id)
);

CREATE INDEX IF NOT EXISTS idx_offers_company_id ON public.offers(company_id);
CREATE INDEX IF NOT EXISTS idx_offers_location_id ON public.offers(location_id);
CREATE INDEX IF NOT EXISTS idx_offers_is_active ON public.offers(is_active);

-- Customer offers: which customers have which offers (earned from jobs); "remaining" is decremented when used
CREATE TABLE IF NOT EXISTS public.customer_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  customer_id integer NOT NULL,
  offer_id uuid NOT NULL,
  quantity integer NOT NULL DEFAULT 1,
  remaining integer NOT NULL DEFAULT 1 CHECK (remaining >= 0),
  earned_from_job_id integer,
  earned_at timestamp with time zone DEFAULT now(),
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT customer_offers_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT customer_offers_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id),
  CONSTRAINT customer_offers_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.offers(id) ON DELETE CASCADE,
  CONSTRAINT customer_offers_earned_from_job_id_fkey FOREIGN KEY (earned_from_job_id) REFERENCES public.jobs(id)
);

CREATE INDEX IF NOT EXISTS idx_customer_offers_customer_id ON public.customer_offers(customer_id);
CREATE INDEX IF NOT EXISTS idx_customer_offers_offer_id ON public.customer_offers(offer_id);
CREATE INDEX IF NOT EXISTS idx_customer_offers_company_id ON public.customer_offers(company_id);

-- Add offers permissions for Tier 1 (and Tier 1A uses Tier 1 permissions via middleware)
INSERT INTO public.tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 
    1,
    c.id,
    'offers',
    true,
    true,
    true,
    true,
    '{"scope": "company"}'::jsonb
FROM public.companies c
WHERE NOT EXISTS (
    SELECT 1 FROM public.tier_permissions tp
    WHERE tp.tier_level = 1 AND tp.module = 'offers' AND tp.company_id = c.id
);
