-- Create email_logs table for tracking sent emails
-- Run this migration to enable email logging functionality

CREATE TABLE IF NOT EXISTS email_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
    job_id BIGINT REFERENCES jobs(id) ON DELETE SET NULL,
    customer_id BIGINT,
    recipient_email VARCHAR(255) NOT NULL,
    email_type VARCHAR(50) NOT NULL, -- 'job_status', 'marketing', etc.
    subject TEXT,
    sent_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    sent_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    status VARCHAR(20) DEFAULT 'sent', -- 'sent', 'failed', 'bounced'
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for common queries
CREATE INDEX IF NOT EXISTS idx_email_logs_company_id ON email_logs(company_id);
CREATE INDEX IF NOT EXISTS idx_email_logs_sent_at ON email_logs(sent_at);
CREATE INDEX IF NOT EXISTS idx_email_logs_email_type ON email_logs(email_type);
CREATE INDEX IF NOT EXISTS idx_email_logs_customer_id ON email_logs(customer_id);

-- Add RLS policies (optional - uncomment if using Supabase RLS)
-- ALTER TABLE email_logs ENABLE ROW LEVEL SECURITY;

-- Allow users to see email logs for their company
-- CREATE POLICY "Users can view their company email logs"
--     ON email_logs
--     FOR SELECT
--     USING (company_id IN (
--         SELECT company_id FROM users WHERE id = auth.uid()::integer
--     ));

-- Allow users to insert email logs for their company
-- CREATE POLICY "Users can insert email logs for their company"
--     ON email_logs
--     FOR INSERT
--     WITH CHECK (company_id IN (
--         SELECT company_id FROM users WHERE id = auth.uid()::integer
--     ));

-- Grant permissions (for Supabase)
-- GRANT SELECT, INSERT ON email_logs TO authenticated;

COMMENT ON TABLE email_logs IS 'Logs of all emails sent through the Customer Connect feature';
COMMENT ON COLUMN email_logs.email_type IS 'Type of email: job_status for job updates, marketing for promotional emails';



