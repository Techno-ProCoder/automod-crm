-- Feedback tickets raised from any tier (1–6, 1A) to Tier 0
-- Run this in your primary Postgres database (Supabase) before using the feature

CREATE TABLE IF NOT EXISTS public.feedback_tickets (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  location_id uuid,
  created_by integer NOT NULL,
  created_by_name text,
  created_by_tier integer,
  subject text NOT NULL,
  category text,
  priority text DEFAULT 'medium',
  description text NOT NULL,
  status text DEFAULT 'open',
  admin_response text,
  responded_by integer,
  responded_by_name text,
  responded_by_tier integer,
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT feedback_tickets_pkey PRIMARY KEY (id),
  CONSTRAINT feedback_tickets_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT feedback_tickets_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id),
  CONSTRAINT feedback_tickets_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id),
  CONSTRAINT feedback_tickets_responded_by_fkey FOREIGN KEY (responded_by) REFERENCES public.users(id)
);

