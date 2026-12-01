-- ============================================
-- Migration: Create daily_cash_reports table
-- Fixes: PGRST205 "Could not find the table 'public.daily_cash_reports'"
-- Matches existing schema: companies, locations, users, numeric for money, etc.
-- Run in Supabase SQL Editor (or your Postgres client).
-- ============================================

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'daily_cash_reports') THEN
        CREATE SEQUENCE IF NOT EXISTS public.daily_cash_reports_id_seq;

        CREATE TABLE public.daily_cash_reports (
            id integer NOT NULL DEFAULT nextval('public.daily_cash_reports_id_seq'::regclass),
            company_id uuid NOT NULL,
            location_id uuid NOT NULL,
            report_date date NOT NULL,
            opening_cash numeric DEFAULT 0,
            closing_cash numeric DEFAULT 0,
            cash_punched numeric DEFAULT 0,
            cash_in_hand numeric DEFAULT 0,
            discrepancy numeric DEFAULT 0,
            notes text,
            created_by integer,
            created_at timestamp with time zone DEFAULT now(),
            updated_at timestamp with time zone DEFAULT now(),
            CONSTRAINT daily_cash_reports_pkey PRIMARY KEY (id),
            CONSTRAINT daily_cash_reports_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
            CONSTRAINT daily_cash_reports_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id),
            CONSTRAINT daily_cash_reports_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id),
            CONSTRAINT daily_cash_reports_company_location_date_key UNIQUE (company_id, location_id, report_date)
        );

        ALTER SEQUENCE public.daily_cash_reports_id_seq OWNED BY public.daily_cash_reports.id;

        CREATE INDEX idx_daily_cash_reports_company ON public.daily_cash_reports(company_id);
        CREATE INDEX idx_daily_cash_reports_location ON public.daily_cash_reports(company_id, location_id);
        CREATE INDEX idx_daily_cash_reports_date ON public.daily_cash_reports(report_date);

        COMMENT ON TABLE public.daily_cash_reports IS 'Daily cash reports for cash discrepancy and skim alerts';
    END IF;
END $$;
