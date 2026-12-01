-- Run in Supabase SQL editor if forgot-password fails with missing columns on users table
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS password_reset_token VARCHAR(255),
  ADD COLUMN IF NOT EXISTS password_reset_expire TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_users_reset_token ON users(password_reset_token);
