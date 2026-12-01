-- Optional bill attachment for company_expenses (PDF gzip on disk, images re-encoded as JPEG).

ALTER TABLE public.company_expenses
  ADD COLUMN IF NOT EXISTS bill_file_name text,
  ADD COLUMN IF NOT EXISTS bill_original_name text,
  ADD COLUMN IF NOT EXISTS bill_file_path text,
  ADD COLUMN IF NOT EXISTS bill_file_size bigint,
  ADD COLUMN IF NOT EXISTS bill_mime_type text,
  ADD COLUMN IF NOT EXISTS bill_storage_format text;

COMMENT ON COLUMN public.company_expenses.bill_storage_format IS 'jpeg_compressed | gzip_pdf | copy';
