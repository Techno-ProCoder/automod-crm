-- Seed demo expertise/skills data
-- Replace {your_company_id} with your actual company UUID

-- Get your company ID first:
-- SELECT id, name FROM companies;

-- Detailing Expertise
INSERT INTO public.expertise (id, company_id, name, description, category, is_active, created_at, updated_at)
VALUES 
  (gen_random_uuid(), '{your_company_id}', 'Window Tinting', 'Expert in car window tinting, film cutting, and installation', 'Tinting & Wraps', true, now(), now()),
  (gen_random_uuid(), '{your_company_id}', 'Ceramic Coating', 'Specialist in ceramic coating application and paint correction', 'Detailing', true, now(), now()),
  (gen_random_uuid(), '{your_company_id}', 'Paint Protection Film (PPF)', 'Expert in PPF installation and paint protection', 'Detailing', true, now(), now()),
  (gen_random_uuid(), '{your_company_id}', 'Chrome Delete/Wrap', 'Skilled in vinyl wrapping and chrome delete services', 'Tinting & Wraps', true, now(), now()),
  (gen_random_uuid(), '{your_company_id}', 'Auto Detailing', 'Professional detailing including interior/exterior cleaning', 'Detailing', true, now(), now()),
  (gen_random_uuid(), '{your_company_id}', 'Paint Correction', 'Expert in removing swirls, scratches, and paint imperfections', 'Detailing', true, now(), now());

-- Electronics & Lighting Expertise
INSERT INTO public.expertise (id, company_id, name, description, category, is_active, created_at, updated_at)
VALUES 
  (gen_random_uuid(), '{your_company_id}', 'Ambient Lighting Installation', 'Expert in interior ambient lighting systems', 'Electronics & Lighting', true, now(), now()),
  (gen_random_uuid(), '{your_company_id}', 'Dashcam Installation', 'Specialist in dashcam and camera system installation', 'Electronics & Lighting', true, now(), now()),
  (gen_random_uuid(), '{your_company_id}', 'Entertainment System', 'Expert in infotainment and dashboard screen installation', 'Electronics & Lighting', true, now(), now()),
  (gen_random_uuid(), '{your_company_id}', 'Remote Starter Systems', 'Skilled in remote starter and immobilizer installation', 'Electronics & Lighting', true, now(), now()),
  (gen_random_uuid(), '{your_company_id}', 'Audio Systems', 'Expert in car audio, speakers, and subwoofer installation', 'Electronics & Lighting', true, now(), now()),
  (gen_random_uuid(), '{your_company_id}', 'LED Lighting', 'Specialist in underglow, tire rings, and custom LED installation', 'Electronics & Lighting', true, now(), now());

-- Mechanical & Maintenance Expertise
INSERT INTO public.expertise (id, company_id, name, description, category, is_active, created_at, updated_at)
VALUES 
  (gen_random_uuid(), '{your_company_id}', 'Tire Services', 'Expert in tire replacement, balancing, and alignment', 'Maintenance', true, now(), now()),
  (gen_random_uuid(), '{your_company_id}', 'Rust Proofing', 'Specialist in rust prevention and underbody coating', 'Maintenance', true, now(), now()),
  (gen_random_uuid(), '{your_company_id}', 'Brake Services', 'Expert in brake pad replacement and caliper painting', 'Maintenance', true, now(), now()),
  (gen_random_uuid(), '{your_company_id}', 'Oil Change & Fluid Services', 'Skilled in oil changes and fluid maintenance', 'Maintenance', true, now(), now());

-- Customization Expertise
INSERT INTO public.expertise (id, company_id, name, description, category, is_active, created_at, updated_at)
VALUES 
  (gen_random_uuid(), '{your_company_id}', 'Racing Stripes & Decals', 'Expert in custom stripe and decal application', 'Customization', true, now(), now()),
  (gen_random_uuid(), '{your_company_id}', 'Handcrafted Interiors', 'Specialist in custom steering wheel and interior upholstery', 'Customization', true, now(), now()),
  (gen_random_uuid(), '{your_company_id}', 'Custom Fabrication', 'Expert in custom part fabrication and modifications', 'Customization', true, now(), now());

-- Quality Control & Inspection
INSERT INTO public.expertise (id, company_id, name, description, category, is_active, created_at, updated_at)
VALUES 
  (gen_random_uuid(), '{your_company_id}', 'Quality Control Inspector', 'Trained in quality inspection and final checks', 'Quality Assurance', true, now(), now()),
  (gen_random_uuid(), '{your_company_id}', 'Senior Technician', 'Experienced technician for complex jobs and training', 'Quality Assurance', true, now(), now());

-- Verify data
-- SELECT id, name, category, is_active FROM expertise WHERE company_id = '{your_company_id}' ORDER BY category, name;

