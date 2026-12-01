-- Add per-service flag: when true, jobs containing this service require stage image uploads
ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS image_required BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.services.image_required IS
  'When true, jobs that include this service require receiving/inspection/pickup images before completing those stages.';
