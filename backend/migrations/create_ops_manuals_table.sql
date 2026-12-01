-- Create ops_manuals table for storing operational manuals and rulebooks
-- Only Tier 1 and Tier 1A users can upload, all company users can view/download

CREATE TABLE IF NOT EXISTS ops_manuals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    file_name VARCHAR(255) NOT NULL,
    original_file_name VARCHAR(255),
    file_size BIGINT,
    file_path TEXT NOT NULL,
    uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    uploaded_by_name VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Create indexes for better performance
CREATE INDEX idx_ops_manuals_company_id ON ops_manuals(company_id);
CREATE INDEX idx_ops_manuals_created_at ON ops_manuals(created_at DESC);

-- Add comment to table
COMMENT ON TABLE ops_manuals IS 'Stores operational manuals and rulebooks uploaded by Tier 1/1A admins, accessible by all company personnel';

