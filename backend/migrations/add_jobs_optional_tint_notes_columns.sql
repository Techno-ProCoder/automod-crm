-- Optional job fields: tint %, quality of tint (tier 1–3 only on display), additional notes (tier 4–5 visible)
ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS tint_percent VARCHAR(32);
ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS quality_of_tint VARCHAR(120);
ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS additional_notes TEXT;

COMMENT ON COLUMN public.jobs.tint_percent IS 'Optional tint percentage (e.g. 35%); shown to tier 4–5 staff.';
COMMENT ON COLUMN public.jobs.quality_of_tint IS 'Optional tint film quality; hidden from tier 4–5.';
COMMENT ON COLUMN public.jobs.additional_notes IS 'Optional job notes for floor staff; shown to tier 4–5.';
