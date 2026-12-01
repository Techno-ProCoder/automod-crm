-- Schema objects used by staff approvals, legacy job detail, and message E2E keys.

CREATE TABLE IF NOT EXISTS public.staff_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id INTEGER NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  requested_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  requested_by_name TEXT,
  requested_by_tier INTEGER,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  original_data JSONB NOT NULL,
  proposed_data JSONB NOT NULL,
  reviewed_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_staff_approvals_status_created ON public.staff_approvals(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_staff_approvals_staff ON public.staff_approvals(staff_id);

CREATE TABLE IF NOT EXISTS public.job_items (
  id BIGSERIAL PRIMARY KEY,
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  job_id INTEGER NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
  sku_id UUID REFERENCES public.skus(id) ON DELETE SET NULL,
  description TEXT,
  quantity NUMERIC NOT NULL DEFAULT 1,
  unit_price NUMERIC NOT NULL DEFAULT 0,
  total_price NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_job_items_job ON public.job_items(job_id);
CREATE INDEX IF NOT EXISTS idx_job_items_company ON public.job_items(company_id);

CREATE TABLE IF NOT EXISTS public.user_encryption_keys (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_encryption_keys_user_id ON public.user_encryption_keys(user_id);

CREATE TABLE IF NOT EXISTS public.conversation_keys (
  id BIGSERIAL PRIMARY KEY,
  key_id VARCHAR(32) NOT NULL UNIQUE,
  sender_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  receiver_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  sender_encrypted_key TEXT NOT NULL,
  receiver_encrypted_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(sender_id, receiver_id)
);
CREATE INDEX IF NOT EXISTS idx_conversation_keys_users ON public.conversation_keys(sender_id, receiver_id);

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS key_id VARCHAR(32),
  ADD COLUMN IF NOT EXISTS encrypted_content JSONB,
  ADD COLUMN IF NOT EXISTS message_hash VARCHAR(64);
CREATE INDEX IF NOT EXISTS idx_messages_key_id ON public.messages(key_id);
