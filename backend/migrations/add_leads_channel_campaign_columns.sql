-- Optional denormalized fields for Leads Allotted UI (channel, campaign, ad).
-- Sync and PATCH can populate these; meta JSONB remains the source for many integrations.

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS lead_channel text,
  ADD COLUMN IF NOT EXISTS campaign_name text,
  ADD COLUMN IF NOT EXISTS ad_name text;

COMMENT ON COLUMN public.leads.lead_channel IS 'UI channel slug: messenger, instagram, lead_form, or other';
COMMENT ON COLUMN public.leads.campaign_name IS 'Marketing campaign label (e.g. Meta campaign_name)';
COMMENT ON COLUMN public.leads.ad_name IS 'Ad / creative label (e.g. Meta ad_name)';
