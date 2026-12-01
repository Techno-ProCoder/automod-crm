-- =====================================================
-- Sales CRM (Leads & Follow-ups)
-- =====================================================
-- This migration aligns the schema with the standard
-- enquiries + follow-ups workflow used for Sales CRM.
-- It also replaces the previous sales_leads tables.
-- =====================================================

-- Clean up legacy tables if they exist
DROP TABLE IF EXISTS followups CASCADE;
DROP TABLE IF EXISTS lead_history CASCADE;
DROP TABLE IF EXISTS leads CASCADE;
DROP TABLE IF EXISTS sales_lead_history CASCADE;
DROP TABLE IF EXISTS sales_leads CASCADE;

-- Drop old enum types if they exist (to recreate cleanly)
DROP TYPE IF EXISTS lead_status CASCADE;
DROP TYPE IF EXISTS lead_heat CASCADE;
DROP TYPE IF EXISTS comm_channel CASCADE;
DROP TYPE IF EXISTS followup_status CASCADE;

-- =====================================================
-- ENUM TYPES
-- =====================================================
CREATE TYPE lead_status AS ENUM (
  'new',
  'contacted',
  'in_progress',
  'qualified',
  'converted',
  'lost',
  'invalid'
);

CREATE TYPE lead_heat AS ENUM ('cold', 'warm', 'hot');

CREATE TYPE comm_channel AS ENUM ('call', 'sms', 'whatsapp', 'email', 'visit', 'other');

CREATE TYPE followup_status AS ENUM ('pending', 'sent', 'done', 'skipped');

-- =====================================================
-- LEADS TABLE
-- =====================================================
CREATE TABLE leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    contact_id INTEGER REFERENCES customers(id),
    created_by INTEGER REFERENCES users(id),
    assigned_to INTEGER REFERENCES users(id),
    name TEXT,
    mobile TEXT,
    email TEXT,
    service_interest TEXT,
    source TEXT,
    heat lead_heat NOT NULL DEFAULT 'warm',
    status lead_status NOT NULL DEFAULT 'new',
    followup_at TIMESTAMPTZ,
    notes TEXT,
    meta JSONB DEFAULT '{}'::jsonb,
    external_id TEXT,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    service_id UUID REFERENCES services(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_interaction_at TIMESTAMPTZ
);

CREATE INDEX idx_leads_company_status ON leads(company_id, status);
CREATE INDEX idx_leads_company_heat ON leads(company_id, heat);
CREATE INDEX idx_leads_mobile ON leads(company_id, mobile);
CREATE INDEX idx_leads_followup ON leads(company_id, followup_at);
CREATE INDEX idx_leads_assigned ON leads(company_id, assigned_to);
CREATE INDEX idx_leads_external ON leads(company_id, external_id);

COMMENT ON TABLE leads IS 'Central enquiries/leads table (Meta, Google, manual, walk-ins)';
COMMENT ON COLUMN leads.company_id IS 'Tenant/company that owns the lead';
COMMENT ON COLUMN leads.assigned_to IS 'User responsible for the follow-up';

-- =====================================================
-- LEAD HISTORY TABLE (STATUS & COMMENT LOG)
-- =====================================================
CREATE TABLE lead_history (
    id SERIAL PRIMARY KEY,
    lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id),
    action TEXT NOT NULL,
    comment TEXT,
    payload JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_lead_history_lead_id ON lead_history(lead_id);
CREATE INDEX idx_lead_history_user_id ON lead_history(user_id);

-- =====================================================
-- FOLLOW UPS TABLE
-- =====================================================
CREATE TABLE followups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    lead_id UUID REFERENCES leads(id) ON DELETE CASCADE,
    contact_id INTEGER REFERENCES customers(id),
    job_id INTEGER REFERENCES jobs(id),
    due_at TIMESTAMPTZ NOT NULL,
    channel comm_channel NOT NULL DEFAULT 'call',
    message TEXT,
    status followup_status NOT NULL DEFAULT 'pending',
    created_by INTEGER REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    outcome TEXT
);

CREATE INDEX idx_followups_company_due ON followups(company_id, status, due_at);
CREATE INDEX idx_followups_lead ON followups(lead_id);

COMMENT ON TABLE followups IS 'Planned follow-ups (calls/messages/visits) for each lead';

-- =====================================================
-- COMMENTS ON TYPES
-- =====================================================
COMMENT ON TYPE lead_status IS 'Lead lifecycle states';
COMMENT ON TYPE lead_heat IS 'Lead interest level';
COMMENT ON TYPE comm_channel IS 'Communication channels for follow ups';
COMMENT ON TYPE followup_status IS 'Follow-up execution status';

-- =====================================================
-- End of Migration
-- =====================================================
