-- ============================================
-- ENCRYPTION TABLES FOR END-TO-END MESSAGING
-- ============================================
-- This script creates the necessary tables for end-to-end encryption
-- Run this in Supabase SQL Editor

-- Table to store user encryption keys
CREATE TABLE IF NOT EXISTS user_encryption_keys (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    public_key TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(user_id)
);

-- Table to store conversation encryption keys
CREATE TABLE IF NOT EXISTS conversation_keys (
    id SERIAL PRIMARY KEY,
    key_id VARCHAR(32) NOT NULL UNIQUE,
    sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sender_encrypted_key TEXT NOT NULL,
    receiver_encrypted_key TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(sender_id, receiver_id)
);

-- Add indexes for performance
CREATE INDEX IF NOT EXISTS idx_user_encryption_keys_user_id ON user_encryption_keys(user_id);
CREATE INDEX IF NOT EXISTS idx_conversation_keys_key_id ON conversation_keys(key_id);
CREATE INDEX IF NOT EXISTS idx_conversation_keys_users ON conversation_keys(sender_id, receiver_id);

-- Update the messages table to support encrypted content
ALTER TABLE messages 
ADD COLUMN IF NOT EXISTS key_id VARCHAR(32),
ADD COLUMN IF NOT EXISTS encrypted_content JSONB,
ADD COLUMN IF NOT EXISTS message_hash VARCHAR(64);

-- Add index for key_id
CREATE INDEX IF NOT EXISTS idx_messages_key_id ON messages(key_id);

-- Add comments
COMMENT ON TABLE user_encryption_keys IS 'Stores public keys for end-to-end encryption';
COMMENT ON TABLE conversation_keys IS 'Stores encrypted shared keys for conversations';
COMMENT ON COLUMN messages.key_id IS 'Reference to conversation encryption key';
COMMENT ON COLUMN messages.encrypted_content IS 'Encrypted message content';
COMMENT ON COLUMN messages.message_hash IS 'Hash for message integrity verification';

-- Verify tables were created
SELECT 
    table_name, 
    column_name, 
    data_type 
FROM information_schema.columns 
WHERE table_name IN ('user_encryption_keys', 'conversation_keys') 
ORDER BY table_name, ordinal_position;
