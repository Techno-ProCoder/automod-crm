-- Migration: Create integration_credentials table
-- This table stores encrypted API tokens for Meta, Google, and other integrations
-- Tokens can be set at company level (location_id NULL) or location-specific level

-- Create the integration_credentials table
CREATE TABLE IF NOT EXISTS public.integration_credentials (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL,
    location_id uuid,  -- NULL means company-wide credential, specific UUID means location-specific
    
    -- Integration type: 'meta', 'google_ads', 'google_my_business', 'whatsapp', etc.
    integration_type character varying(50) NOT NULL,
    
    -- Credential fields (all encrypted before storage)
    credentials_encrypted text NOT NULL,  -- JSON object encrypted: contains access_token, refresh_token, account_id, etc.
    
    -- Encryption metadata
    encryption_key_id character varying(100) NOT NULL,  -- Reference to the key used for encryption
    encryption_iv character varying(100) NOT NULL,       -- Initialization vector for decryption
    
    -- Status and metadata
    is_active boolean DEFAULT true,
    last_verified_at timestamp with time zone,
    verification_status character varying(20) DEFAULT 'pending',  -- pending, valid, invalid, expired
    
    -- Audit fields
    created_by integer,
    updated_by integer,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    
    -- Constraints
    CONSTRAINT integration_credentials_pkey PRIMARY KEY (id),
    CONSTRAINT integration_credentials_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE,
    CONSTRAINT integration_credentials_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE,
    CONSTRAINT integration_credentials_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id),
    CONSTRAINT integration_credentials_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.users(id),
    
    -- Unique constraint: One credential per integration type per company/location combo
    CONSTRAINT integration_credentials_unique UNIQUE (company_id, location_id, integration_type)
);

-- Create indexes for common queries
CREATE INDEX IF NOT EXISTS idx_integration_credentials_company_id ON public.integration_credentials(company_id);
CREATE INDEX IF NOT EXISTS idx_integration_credentials_location_id ON public.integration_credentials(location_id);
CREATE INDEX IF NOT EXISTS idx_integration_credentials_type ON public.integration_credentials(integration_type);
CREATE INDEX IF NOT EXISTS idx_integration_credentials_active ON public.integration_credentials(is_active) WHERE is_active = true;

-- Add RLS policies (Row Level Security) if using Supabase
ALTER TABLE public.integration_credentials ENABLE ROW LEVEL SECURITY;

-- Policy: Users can only access credentials for their company
CREATE POLICY "Users can view their company credentials"
    ON public.integration_credentials
    FOR SELECT
    USING (true);  -- Access control handled at application level

CREATE POLICY "Users can insert credentials for their company"
    ON public.integration_credentials
    FOR INSERT
    WITH CHECK (true);  -- Access control handled at application level

CREATE POLICY "Users can update their company credentials"
    ON public.integration_credentials
    FOR UPDATE
    USING (true);  -- Access control handled at application level

CREATE POLICY "Users can delete their company credentials"
    ON public.integration_credentials
    FOR DELETE
    USING (true);  -- Access control handled at application level

-- Add permissions for integration_settings module to tier_permissions
-- This should be run for each company that needs access

-- Example: Add permissions for tier 1 (Admin) - they can do everything
-- INSERT INTO tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, company_id)
-- SELECT 1, 'integration_settings', true, true, true, true, id FROM companies;

-- Comments for documentation
COMMENT ON TABLE public.integration_credentials IS 'Stores encrypted API credentials for third-party integrations (Meta, Google, etc.) per company/location';
COMMENT ON COLUMN public.integration_credentials.integration_type IS 'Type of integration: meta, google_ads, google_my_business, whatsapp, etc.';
COMMENT ON COLUMN public.integration_credentials.credentials_encrypted IS 'AES-256-CBC encrypted JSON containing all credentials for this integration';
COMMENT ON COLUMN public.integration_credentials.location_id IS 'NULL = company-wide credential, UUID = location-specific override';

























