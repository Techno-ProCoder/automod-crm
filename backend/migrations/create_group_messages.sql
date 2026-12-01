-- WhatsApp-style messaging groups (separate from staff_groups used for job allocation)
-- Run this in Supabase SQL Editor if group chat / New Group is not working yet.

-- If you previously ran an older version that linked group_messages to staff_groups, drop those first:
DROP TABLE IF EXISTS public.group_message_read_cursors CASCADE;
DROP TABLE IF EXISTS public.group_messages CASCADE;

CREATE TABLE IF NOT EXISTS public.chat_groups (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  created_by INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_groups_company_id ON public.chat_groups(company_id);
CREATE INDEX IF NOT EXISTS idx_chat_groups_created_at ON public.chat_groups(created_at DESC);

CREATE TABLE IF NOT EXISTS public.chat_group_members (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  group_id UUID NOT NULL REFERENCES public.chat_groups(id) ON DELETE CASCADE,
  staff_id INTEGER NOT NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chat_group_members_unique UNIQUE (group_id, staff_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_group_members_group_id ON public.chat_group_members(group_id);
CREATE INDEX IF NOT EXISTS idx_chat_group_members_staff_id ON public.chat_group_members(staff_id);

CREATE TABLE IF NOT EXISTS public.group_messages (
  id SERIAL PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.chat_groups(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL,
  message_text TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_group_messages_group_id ON public.group_messages(group_id);
CREATE INDEX IF NOT EXISTS idx_group_messages_company_id ON public.group_messages(company_id);
CREATE INDEX IF NOT EXISTS idx_group_messages_sent_at ON public.group_messages(sent_at DESC);

CREATE TABLE IF NOT EXISTS public.group_message_read_cursors (
  group_id UUID NOT NULL REFERENCES public.chat_groups(id) ON DELETE CASCADE,
  staff_id INTEGER NOT NULL,
  last_read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (group_id, staff_id)
);

CREATE INDEX IF NOT EXISTS idx_group_message_read_cursors_staff
  ON public.group_message_read_cursors(staff_id);

COMMENT ON TABLE public.chat_groups IS 'WhatsApp-style chat groups for internal messaging';
COMMENT ON TABLE public.chat_group_members IS 'Members of a chat group';
COMMENT ON TABLE public.group_messages IS 'Messages in chat groups';
COMMENT ON TABLE public.group_message_read_cursors IS 'Per-user read cursor for chat groups';
