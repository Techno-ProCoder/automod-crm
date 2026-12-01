-- =============================================================================
-- Leads allotted: schema support for Meta sync, CRM fields, and T1/T2/T3 assignment
-- Run in Supabase SQL editor (or psql) on top of existing public.leads / users.
-- Safe to re-run: uses IF NOT EXISTS where applicable.
-- =============================================================================

-- 1) Denormalized fields used by the app + Meta sync (mirror meta JSONB for fast UI/filter)
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS lead_channel text,
  ADD COLUMN IF NOT EXISTS campaign_name text,
  ADD COLUMN IF NOT EXISTS ad_name text;

COMMENT ON COLUMN public.leads.lead_channel IS 'Slug: messenger | instagram | lead_form | other (sync + PATCH)';
COMMENT ON COLUMN public.leads.campaign_name IS 'Marketing campaign label (e.g. Meta campaign_name)';
COMMENT ON COLUMN public.leads.ad_name IS 'Ad / creative label (e.g. Meta ad_name)';
COMMENT ON COLUMN public.leads.external_id IS 'Stable id from source, e.g. Meta lead id or thread:conversation_id';
COMMENT ON COLUMN public.leads.assigned_to IS 'FK public.users(id) — assignee must be tier_level IN (1,2,3,11); enforced in API';

-- 2) Prevent duplicate Meta imports for the same external id (app also checks; DB is the backstop).
--    If this fails, you already have duplicate (company_id, source, external_id) rows — dedupe first, e.g.:
--    DELETE FROM public.leads a USING public.leads b
--    WHERE a.id::text > b.id::text
--      AND a.company_id = b.company_id AND a.source IS NOT DISTINCT FROM b.source
--      AND a.external_id IS NOT DISTINCT FROM b.external_id
--      AND a.external_id IS NOT NULL AND btrim(a.external_id) <> '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_company_source_external_unique
  ON public.leads (company_id, source, external_id)
  WHERE external_id IS NOT NULL AND btrim(external_id) <> '';

-- 3) Helpful indexes for list tabs: all leads / assigned / by assignee
CREATE INDEX IF NOT EXISTS idx_leads_company_created_at
  ON public.leads (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_leads_company_assigned_to
  ON public.leads (company_id, assigned_to)
  WHERE assigned_to IS NOT NULL;

-- 4) Optional read model: leads + assignee (for BI / SQL reports; API uses Supabase embed)
CREATE OR REPLACE VIEW public.leads_with_assignee AS
SELECT
  l.id,
  l.company_id,
  l.name,
  l.mobile,
  l.email,
  l.lead_channel,
  l.campaign_name,
  l.ad_name,
  l.source,
  l.external_id,
  l.location_id,
  loc.name AS location_name,
  l.status,
  l.heat,
  l.assigned_to,
  u.name AS assigned_to_name,
  u.email AS assigned_to_email,
  u.tier_level AS assigned_to_tier_level,
  l.created_at,
  l.updated_at,
  l.last_interaction_at
FROM public.leads l
LEFT JOIN public.users u ON u.id = l.assigned_to
LEFT JOIN public.locations loc ON loc.id = l.location_id;

COMMENT ON VIEW public.leads_with_assignee IS 'Leads with resolved assignee (tier 1/2/3/11 users) and location name';

-- =============================================================================
-- Reference queries (run with your company_id UUID)
-- =============================================================================

-- All leads for a company (same shape as API list, minus JSON embeds)
-- SELECT * FROM public.leads_with_assignee WHERE company_id = 'YOUR-COMPANY-UUID' ORDER BY created_at DESC;

-- Only assigned leads
-- SELECT * FROM public.leads_with_assignee WHERE company_id = 'YOUR-COMPANY-UUID' AND assigned_to IS NOT NULL;

-- Leads assigned to one user (e.g. current Tier 1 user id)
-- SELECT * FROM public.leads_with_assignee WHERE company_id = 'YOUR-COMPANY-UUID' AND assigned_to = 123;

-- Assignment audit trail
-- SELECT lh.*, u.name AS actor_name FROM public.lead_history lh
-- LEFT JOIN public.users u ON u.id = lh.user_id
-- WHERE lh.lead_id = 'YOUR-LEAD-UUID' ORDER BY lh.created_at DESC;
