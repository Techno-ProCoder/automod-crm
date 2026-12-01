SELECT
    to_regclass('public.companies') AS companies,
    to_regclass('public.locations') AS locations,
    to_regclass('public.jobs') AS jobs,
    to_regclass('public.services') AS services;
	