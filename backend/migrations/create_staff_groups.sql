-- Create staff_groups table
CREATE TABLE IF NOT EXISTS public.staff_groups (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL,
  location_id UUID,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  expertise_id UUID,
  created_by INTEGER,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  CONSTRAINT staff_groups_pkey PRIMARY KEY (id),
  CONSTRAINT staff_groups_company_id_fkey FOREIGN KEY (company_id) 
    REFERENCES public.companies(id) ON DELETE CASCADE,
  CONSTRAINT staff_groups_location_id_fkey FOREIGN KEY (location_id) 
    REFERENCES public.locations(id) ON DELETE SET NULL,
  CONSTRAINT staff_groups_expertise_id_fkey FOREIGN KEY (expertise_id) 
    REFERENCES public.expertise(id) ON DELETE SET NULL,
  CONSTRAINT staff_groups_created_by_fkey FOREIGN KEY (created_by) 
    REFERENCES public.users(id) ON DELETE SET NULL
);

-- Create staff_group_members junction table
CREATE TABLE IF NOT EXISTS public.staff_group_members (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL,
  staff_id INTEGER NOT NULL,
  added_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  added_by INTEGER,
  CONSTRAINT staff_group_members_pkey PRIMARY KEY (id),
  CONSTRAINT staff_group_members_group_id_fkey FOREIGN KEY (group_id) 
    REFERENCES public.staff_groups(id) ON DELETE CASCADE,
  CONSTRAINT staff_group_members_staff_id_fkey FOREIGN KEY (staff_id) 
    REFERENCES public.staff(id) ON DELETE CASCADE,
  CONSTRAINT staff_group_members_added_by_fkey FOREIGN KEY (added_by) 
    REFERENCES public.users(id) ON DELETE SET NULL,
  -- Prevent duplicate staff in same group
  CONSTRAINT staff_group_members_unique UNIQUE (group_id, staff_id)
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_staff_groups_company_id 
  ON public.staff_groups(company_id);
  
CREATE INDEX IF NOT EXISTS idx_staff_groups_location_id 
  ON public.staff_groups(location_id);
  
CREATE INDEX IF NOT EXISTS idx_staff_groups_expertise_id 
  ON public.staff_groups(expertise_id);

CREATE INDEX IF NOT EXISTS idx_staff_group_members_group_id 
  ON public.staff_group_members(group_id);
  
CREATE INDEX IF NOT EXISTS idx_staff_group_members_staff_id 
  ON public.staff_group_members(staff_id);

-- Add comments for documentation
COMMENT ON TABLE public.staff_groups IS 
  'Groups of staff members organized by expertise or job requirements';
  
COMMENT ON TABLE public.staff_group_members IS 
  'Junction table linking staff members to their groups';
  
COMMENT ON COLUMN public.staff_groups.expertise_id IS 
  'Optional primary expertise that defines this group';
  
COMMENT ON COLUMN public.staff_group_members.added_by IS 
  'User who added this staff member to the group';

