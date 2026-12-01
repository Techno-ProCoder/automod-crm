-- Company operational expenses (utilities, purchases, etc.), scoped by location.
-- Tier 3 users are restricted to their staff location via application logic.

CREATE TABLE IF NOT EXISTS public.company_expenses (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  location_id uuid NOT NULL,
  title text NOT NULL,
  description text,
  category text,
  amount numeric NOT NULL DEFAULT 0,
  expense_date date NOT NULL,
  payment_method text,
  created_by integer,
  updated_by integer,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT company_expenses_pkey PRIMARY KEY (id),
  CONSTRAINT company_expenses_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT company_expenses_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id),
  CONSTRAINT company_expenses_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id),
  CONSTRAINT company_expenses_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.users(id)
);

CREATE INDEX IF NOT EXISTS idx_company_expenses_company_location
  ON public.company_expenses (company_id, location_id);

CREATE INDEX IF NOT EXISTS idx_company_expenses_expense_date
  ON public.company_expenses (company_id, expense_date DESC);
