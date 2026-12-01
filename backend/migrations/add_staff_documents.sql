-- Staff Documents table: stores metadata for uploaded staff documents (ID proof, certificates, etc.)
CREATE TABLE IF NOT EXISTS public.staff_documents (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  staff_id integer NOT NULL,
  document_name character varying NOT NULL,
  original_file_name character varying NOT NULL,
  file_name character varying NOT NULL,
  file_path text NOT NULL,
  file_size bigint NOT NULL,
  mime_type character varying NOT NULL,
  document_type character varying DEFAULT 'general',
  description text,
  uploaded_by integer NOT NULL,
  uploaded_by_name character varying,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT staff_documents_pkey PRIMARY KEY (id),
  CONSTRAINT staff_documents_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT staff_documents_staff_id_fkey FOREIGN KEY (staff_id) REFERENCES public.staff(id),
  CONSTRAINT staff_documents_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id)
);

-- Document access requests: tracks when tier 2/3 request documents for tier 1/2/3 staff
CREATE TABLE IF NOT EXISTS public.document_access_requests (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  requested_by integer NOT NULL,
  requested_by_name character varying,
  requested_by_tier integer NOT NULL,
  target_staff_id integer NOT NULL,
  target_staff_name character varying,
  target_staff_tier integer,
  status character varying NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  approved_by integer,
  approved_by_name character varying,
  approved_at timestamp with time zone,
  rejection_reason text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT document_access_requests_pkey PRIMARY KEY (id),
  CONSTRAINT document_access_requests_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT document_access_requests_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.users(id),
  CONSTRAINT document_access_requests_target_staff_id_fkey FOREIGN KEY (target_staff_id) REFERENCES public.staff(id),
  CONSTRAINT document_access_requests_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id)
);

CREATE INDEX IF NOT EXISTS idx_staff_documents_company ON public.staff_documents(company_id);
CREATE INDEX IF NOT EXISTS idx_staff_documents_staff ON public.staff_documents(staff_id);
CREATE INDEX IF NOT EXISTS idx_document_access_requests_company ON public.document_access_requests(company_id);
CREATE INDEX IF NOT EXISTS idx_document_access_requests_target ON public.document_access_requests(target_staff_id);
