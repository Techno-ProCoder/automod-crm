-- ============================================
-- Migration: Create cash_collection_skim table
-- Purpose: Track cash collection/skimming when cash exceeds 10,000
-- ============================================

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'cash_collection_skim') THEN
        CREATE SEQUENCE IF NOT EXISTS public.cash_collection_skim_id_seq;

        CREATE TABLE public.cash_collection_skim (
            id integer NOT NULL DEFAULT nextval('public.cash_collection_skim_id_seq'::regclass),
            company_id uuid NOT NULL,
            location_id uuid NOT NULL,
            collection_date date NOT NULL,
            cash_amount numeric NOT NULL,
            skimmed_amount numeric NOT NULL,
            collected_by integer NOT NULL,
            collected_by_name character varying NOT NULL,
            notes text,
            created_at timestamp with time zone DEFAULT now(),
            updated_at timestamp with time zone DEFAULT now(),
            CONSTRAINT cash_collection_skim_pkey PRIMARY KEY (id),
            CONSTRAINT cash_collection_skim_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
            CONSTRAINT cash_collection_skim_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id),
            CONSTRAINT cash_collection_skim_collected_by_fkey FOREIGN KEY (collected_by) REFERENCES public.users(id)
        );

        ALTER SEQUENCE public.cash_collection_skim_id_seq OWNED BY public.cash_collection_skim.id;

        CREATE INDEX idx_cash_collection_skim_company ON public.cash_collection_skim(company_id);
        CREATE INDEX idx_cash_collection_skim_location ON public.cash_collection_skim(company_id, location_id);
        CREATE INDEX idx_cash_collection_skim_date ON public.cash_collection_skim(collection_date);
        CREATE INDEX idx_cash_collection_skim_collected_by ON public.cash_collection_skim(collected_by);

        COMMENT ON TABLE public.cash_collection_skim IS 'Records of cash collection/skimming when store cash exceeds 10,000';
    END IF;
END $$;
