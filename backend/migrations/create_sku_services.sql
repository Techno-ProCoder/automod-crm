-- Migration: Create sku_services junction table
-- Links SKUs to the services in which they are used (many-to-many)

CREATE TABLE IF NOT EXISTS public.sku_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL,
  sku_id UUID NOT NULL,
  service_id UUID NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  CONSTRAINT sku_services_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT sku_services_sku_id_fkey FOREIGN KEY (sku_id) REFERENCES public.skus(id) ON DELETE CASCADE,
  CONSTRAINT sku_services_service_id_fkey FOREIGN KEY (service_id) REFERENCES public.services(id),
  CONSTRAINT sku_services_sku_service_unique UNIQUE (sku_id, service_id)
);

CREATE INDEX IF NOT EXISTS idx_sku_services_sku_id ON public.sku_services(sku_id);
CREATE INDEX IF NOT EXISTS idx_sku_services_service_id ON public.sku_services(service_id);
CREATE INDEX IF NOT EXISTS idx_sku_services_company_id ON public.sku_services(company_id);
