-- Tier 2 / 3 Leads Management uses module "sales" with action "update" (PATCH lead, POST follow-up, assign, notes, email).
-- Default seed had sales read-only for T2/T3, which returned 403 on follow-up creation.
-- Allow update (not delete) so area/store managers can run assigned-lead CRM workflows.

UPDATE tier_permissions
SET can_update = TRUE
WHERE tier_level IN (2, 3)
  AND module = 'sales';
