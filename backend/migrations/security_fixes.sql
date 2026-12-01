-- Security Fix Plan: Database Migrations
-- Apply via Supabase Dashboard → SQL Editor
-- NOTE: users.id is INTEGER (not uuid) in this schema.

-- Phase 2A: refresh_tokens table
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_hash ON refresh_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id);

-- Phase 2C: token_blacklist table
CREATE TABLE IF NOT EXISTS token_blacklist (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  token_signature text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_token_blacklist_sig ON token_blacklist(token_signature);

-- Phase 2E: Add lockout columns to users
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts integer DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until timestamptz;

-- Phase 4A: Atomic stock deduction RPC
CREATE OR REPLACE FUNCTION deduct_stock(
  p_company_id uuid, p_location_id uuid, p_sku_id uuid, p_qty numeric
) RETURNS numeric AS $$
DECLARE current_qty numeric;
BEGIN
  UPDATE stock SET on_hand = GREATEST(0, on_hand - p_qty),
    last_counted_at = now()
  WHERE company_id = p_company_id AND location_id = p_location_id AND sku_id = p_sku_id
  RETURNING on_hand INTO current_qty;
  RETURN current_qty;
END;
$$ LANGUAGE plpgsql;

-- Phase 5C: Add 'leads' module to tier_permissions for Tier 2
-- (Adjust company_id as needed; NULL = global default)
INSERT INTO tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete)
SELECT 2, 'leads', true, true, true, false
WHERE NOT EXISTS (
  SELECT 1 FROM tier_permissions WHERE tier_level = 2 AND module = 'leads' AND company_id IS NULL
);
