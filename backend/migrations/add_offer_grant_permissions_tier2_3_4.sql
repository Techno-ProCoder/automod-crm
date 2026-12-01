-- Migration: Allow Tier 2, 3, 4 to read offers and grant/use offers (reward only)
-- Only Tier 1 and 1A can create/update/delete offer definitions.

-- Tier 2, 3, 4: read offers (to list when granting) and offer_grant (create = grant, update = use)
INSERT INTO public.tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 2, c.id, 'offers', false, true, false, false, '{"scope": "read_only_cannot_create_offers"}'::jsonb
FROM public.companies c
WHERE NOT EXISTS (SELECT 1 FROM public.tier_permissions tp WHERE tp.tier_level = 2 AND tp.module = 'offers' AND tp.company_id = c.id);

INSERT INTO public.tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 3, c.id, 'offers', false, true, false, false, '{"scope": "read_only_cannot_create_offers"}'::jsonb
FROM public.companies c
WHERE NOT EXISTS (SELECT 1 FROM public.tier_permissions tp WHERE tp.tier_level = 3 AND tp.module = 'offers' AND tp.company_id = c.id);

INSERT INTO public.tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 4, c.id, 'offers', false, true, false, false, '{"scope": "read_only_cannot_create_offers"}'::jsonb
FROM public.companies c
WHERE NOT EXISTS (SELECT 1 FROM public.tier_permissions tp WHERE tp.tier_level = 4 AND tp.module = 'offers' AND tp.company_id = c.id);

-- offer_grant: Tier 2, 3, 4 can grant (create) and use (update) offers on jobs
INSERT INTO public.tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 2, c.id, 'offer_grant', true, true, true, false, '{"scope": "reward_and_use_only"}'::jsonb
FROM public.companies c
WHERE NOT EXISTS (SELECT 1 FROM public.tier_permissions tp WHERE tp.tier_level = 2 AND tp.module = 'offer_grant' AND tp.company_id = c.id);

INSERT INTO public.tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 3, c.id, 'offer_grant', true, true, true, false, '{"scope": "reward_and_use_only"}'::jsonb
FROM public.companies c
WHERE NOT EXISTS (SELECT 1 FROM public.tier_permissions tp WHERE tp.tier_level = 3 AND tp.module = 'offer_grant' AND tp.company_id = c.id);

INSERT INTO public.tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 4, c.id, 'offer_grant', true, true, true, false, '{"scope": "reward_and_use_only"}'::jsonb
FROM public.companies c
WHERE NOT EXISTS (SELECT 1 FROM public.tier_permissions tp WHERE tp.tier_level = 4 AND tp.module = 'offer_grant' AND tp.company_id = c.id);
