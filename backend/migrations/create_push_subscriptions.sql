-- ============================================
-- Database Migration: Create Push Subscriptions Table
-- Created: 2026-06-07
-- Description: Stores Web Push subscriptions for mobile/desktop PWA notifications
-- ============================================

-- Create push_subscriptions table for Web Push VAPID subscriptions
CREATE TABLE IF NOT EXISTS push_subscriptions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT push_subscriptions_endpoint_unique UNIQUE (endpoint)
);

-- Index for fast lookup by user_id (one user can have multiple devices)
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id);

-- Index for endpoint lookup (used when removing stale subscriptions)
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_endpoint ON push_subscriptions(endpoint);

-- Add comment
COMMENT ON TABLE push_subscriptions IS 'Web Push subscriptions for PWA mobile/desktop notifications. One user can have multiple rows (phone + tablet + desktop).';
COMMENT ON COLUMN push_subscriptions.endpoint IS 'The push service URL (unique per device/browser)';
COMMENT ON COLUMN push_subscriptions.p256dh IS 'Public key for message encryption (base64)';
COMMENT ON COLUMN push_subscriptions.auth IS 'Authentication secret (base64)';
COMMENT ON COLUMN push_subscriptions.user_agent IS 'Browser/device user agent string for debugging';

-- Success message
SELECT 'Migration completed successfully: Created push_subscriptions table' as message;
