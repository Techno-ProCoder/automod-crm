-- Create user_encryption_keys table for storing public keys
CREATE TABLE IF NOT EXISTS user_encryption_keys (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    public_key TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(user_id)
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_user_encryption_keys_user_id ON user_encryption_keys(user_id);
CREATE INDEX IF NOT EXISTS idx_user_encryption_keys_created_at ON user_encryption_keys(created_at);

-- Add comment
COMMENT ON TABLE user_encryption_keys IS 'Stores public encryption keys for users to enable end-to-end messaging';

-- Create conversation_keys table for storing encrypted shared keys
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

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_conversation_keys_key_id ON conversation_keys(key_id);
CREATE INDEX IF NOT EXISTS idx_conversation_keys_sender ON conversation_keys(sender_id);
CREATE INDEX IF NOT EXISTS idx_conversation_keys_receiver ON conversation_keys(receiver_id);
CREATE INDEX IF NOT EXISTS idx_conversation_keys_created_at ON conversation_keys(created_at);

-- Add comment
COMMENT ON TABLE conversation_keys IS 'Stores encrypted shared keys for conversations between users';