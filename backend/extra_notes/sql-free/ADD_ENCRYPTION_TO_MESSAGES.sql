-- Add encryption columns to messages table
-- Run this in Supabase SQL Editor

-- Add encryption columns to messages table
ALTER TABLE messages 
ADD COLUMN IF NOT EXISTS key_id VARCHAR(32),
ADD COLUMN IF NOT EXISTS encrypted_content JSONB,
ADD COLUMN IF NOT EXISTS message_hash VARCHAR(64);

-- Add index for key_id
CREATE INDEX IF NOT EXISTS idx_messages_key_id ON messages(key_id);

-- Add comments
COMMENT ON COLUMN messages.key_id IS 'Reference to conversation encryption key';
COMMENT ON COLUMN messages.encrypted_content IS 'Encrypted message content';
COMMENT ON COLUMN messages.message_hash IS 'Hash for message integrity verification';

-- Verify columns were added
SELECT 
    column_name, 
    data_type, 
    is_nullable
FROM information_schema.columns 
WHERE table_name = 'messages' 
AND column_name IN ('key_id', 'encrypted_content', 'message_hash')
ORDER BY column_name;
