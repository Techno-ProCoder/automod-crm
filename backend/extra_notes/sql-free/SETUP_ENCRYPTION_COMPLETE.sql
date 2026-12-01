-- ============================================
-- COMPLETE ENCRYPTION SETUP FOR MESSAGING
-- ============================================
-- Run this entire script in Supabase SQL Editor

-- 1. Create user_encryption_keys table
CREATE TABLE IF NOT EXISTS user_encryption_keys (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    public_key TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(user_id)
);

-- 2. Create conversation_keys table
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

-- 3. Add encryption columns to messages table
ALTER TABLE messages 
ADD COLUMN IF NOT EXISTS key_id VARCHAR(32),
ADD COLUMN IF NOT EXISTS encrypted_content JSONB,
ADD COLUMN IF NOT EXISTS message_hash VARCHAR(64);

-- 4. Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_user_encryption_keys_user_id ON user_encryption_keys(user_id);
CREATE INDEX IF NOT EXISTS idx_conversation_keys_key_id ON conversation_keys(key_id);
CREATE INDEX IF NOT EXISTS idx_conversation_keys_users ON conversation_keys(sender_id, receiver_id);
CREATE INDEX IF NOT EXISTS idx_messages_key_id ON messages(key_id);

-- 5. Add comments
COMMENT ON TABLE user_encryption_keys IS 'Stores public keys for end-to-end encryption';
COMMENT ON TABLE conversation_keys IS 'Stores encrypted shared keys for conversations';
COMMENT ON COLUMN messages.key_id IS 'Reference to conversation encryption key';
COMMENT ON COLUMN messages.encrypted_content IS 'Encrypted message content';
COMMENT ON COLUMN messages.message_hash IS 'Hash for message integrity verification';

-- 6. Verify tables were created
SELECT 
    table_name, 
    column_name, 
    data_type, 
    is_nullable
FROM information_schema.columns 
WHERE table_name IN ('user_encryption_keys', 'conversation_keys') 
ORDER BY table_name, ordinal_position;

-- 7. Verify messages table has encryption columns
SELECT 
    column_name, 
    data_type, 
    is_nullable
FROM information_schema.columns 
WHERE table_name = 'messages' 
AND column_name IN ('key_id', 'encrypted_content', 'message_hash')
ORDER BY column_name;

-- 8. Test insert into encryption tables (optional)
-- INSERT INTO user_encryption_keys (user_id, public_key) VALUES (1, 'test-key') ON CONFLICT (user_id) DO NOTHING;
-- DELETE FROM user_encryption_keys WHERE public_key = 'test-key';

SELECT 'Encryption tables created successfully!' as status;
