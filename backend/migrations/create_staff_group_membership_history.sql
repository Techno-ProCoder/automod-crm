-- Migration: Create staff_group_membership_history table
-- This table logs every time a staff member joins/leaves a group, preserving tenure dates.

CREATE TABLE IF NOT EXISTS public.staff_group_membership_history (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.staff_groups(id) ON DELETE CASCADE,
  staff_id INTEGER NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  previous_group_id UUID REFERENCES public.staff_groups(id) ON DELETE SET NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at TIMESTAMPTZ,
  added_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  removed_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  change_reason TEXT, -- 'created', 'transfer', 'removed', 'group_deleted'
  CONSTRAINT staff_group_membership_history_pkey PRIMARY KEY (id)
);

-- Indexes for efficient querying
CREATE INDEX IF NOT EXISTS idx_sgmh_group_id ON public.staff_group_membership_history(group_id);
CREATE INDEX IF NOT EXISTS idx_sgmh_staff_id ON public.staff_group_membership_history(staff_id);
CREATE INDEX IF NOT EXISTS idx_sgmh_company_id ON public.staff_group_membership_history(company_id);
CREATE INDEX IF NOT EXISTS idx_sgmh_active ON public.staff_group_membership_history(staff_id) WHERE left_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_sgmh_joined_at ON public.staff_group_membership_history(joined_at DESC);

-- Comments for documentation
COMMENT ON TABLE public.staff_group_membership_history IS 
  'Audit log of staff group membership changes - tracks when staff join/leave groups with tenure dates';

COMMENT ON COLUMN public.staff_group_membership_history.previous_group_id IS
  'If this was a transfer, the group the staff was moved from';

COMMENT ON COLUMN public.staff_group_membership_history.change_reason IS
  'Reason for the membership change: created, transfer, removed, group_deleted';
