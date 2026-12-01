-- Persist UI "Date" (source event time) and "Lead type" on public.leads.
-- Run in Supabase SQL editor (or psql). Safe to re-run (IF NOT EXISTS + conditional updates).

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS lead_event_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS crm_lead_type TEXT;

COMMENT ON COLUMN public.leads.lead_event_at IS 'When the lead occurred at source (e.g. Meta created_time); shown in Leads allotted date column; API falls back to created_at if null';
COMMENT ON COLUMN public.leads.crm_lead_type IS 'Slug: chat_thread | lead_form | google | manual | other — mirrors Meta dashboard thread vs form';

-- Existing rows: use row created_at as event time if unset
UPDATE public.leads
SET lead_event_at = created_at
WHERE lead_event_at IS NULL;

-- Backfill type from meta JSON / external_id / source
UPDATE public.leads
SET crm_lead_type = CASE
  WHEN source = 'meta' AND (meta->>'_crm_kind') = 'lead_form' THEN 'lead_form'
  WHEN source = 'meta' AND (
    (meta->>'_crm_kind') = 'chat_thread'
    OR (external_id IS NOT NULL AND trim(external_id) LIKE 'thread:%')
  ) THEN 'chat_thread'
  WHEN source = 'meta' THEN 'lead_form'
  WHEN source = 'google' THEN 'google'
  WHEN source = 'manual' THEN 'manual'
  WHEN source IS NULL OR trim(COALESCE(source, '')) = '' THEN 'manual'
  ELSE 'other'
END
WHERE crm_lead_type IS NULL;
