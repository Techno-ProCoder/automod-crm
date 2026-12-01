ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS invoice_number VARCHAR;

-- Backfill legacy invoices without changing their financial data.
WITH numbered AS (
  SELECT id,
         'INV-' || LPAD(ROW_NUMBER() OVER (
           PARTITION BY company_id ORDER BY created_at, id
         )::TEXT, 6, '0') AS generated_number
  FROM public.invoices
  WHERE invoice_number IS NULL OR BTRIM(invoice_number) = ''
)
UPDATE public.invoices AS i
SET invoice_number = numbered.generated_number
FROM numbered
WHERE numbered.id = i.id;

CREATE UNIQUE INDEX IF NOT EXISTS invoices_company_invoice_number_uidx
  ON public.invoices (company_id, invoice_number);

ALTER TABLE public.invoices
  ALTER COLUMN invoice_number SET NOT NULL;
