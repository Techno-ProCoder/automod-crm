-- Seed demo services with workflow steps
-- This SQL adds all the services from the user's demo data
-- Replace {your_company_id} with your actual company UUID
-- Replace {your_location_id} with your actual location UUID (or use NULL for company-wide)

-- First, run this to see your company and location IDs:
-- SELECT id, name FROM companies;
-- SELECT id, name FROM locations;

-- NOTE: Update the company_id value below with your actual company UUID
-- You can also set location_id to NULL for company-wide services

-- CAR WINDOW TINTS
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL, -- or '{your_location_id}'
  'Car Window Tints',
  'Professional window tinting service with quality film and expert installation',
  'Tinting & Wraps',
  350.00,
  80, -- 1.20 mins = 80 minutes
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE AND POST) Vehicle checked, damage noted, photos taken", "PRE-CLEAN – Glass cleaned, dust removed, tack cloth used", "MASKING – Trim and interior protected", "CUT / PATTERN – Film cut, roll number recorded", "INSTALLATION – Film applied, aligned, bubbles removed", "HEAT & EDGE FINISH – Heat shrink and edge sealing done", "QC – Senior tech checks film quality and edges", "READY FOR PICKUP – Final clean done, customer notified", "PICKUP / PAYMENT – Keys handed back, payment closed", "RE-IMAGE – If QC failed, issue logged and fixed"]'::jsonb,
  now(),
  now()
);

-- CERAMIC COATING
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL,
  'Ceramic Coating',
  'Premium ceramic coating for long-lasting paint protection and shine',
  'Detailing',
  850.00,
  480, -- 8 hours
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE AND POST) Paint condition checked, damage noted, photos taken", "WASH & DECONTAMINATION – Foam wash, clay bar, iron remover applied", "POLISH / PAINT CORRECTION – Swirls and scratches corrected", "SURFACE PREP – Panel wiped with IPA, dust-free inspection", "COATING APPLICATION – Ceramic coating applied layer by layer", "CURING – Vehicle left under lights or indoors for curing period", "FINAL INSPECTION / QC – Gloss, coverage, and streak check", "READY FOR PICKUP – Final wipe down, photos, and customer notified", "PICKUP / PAYMENT – Keys handed back, payment closed", "RE-IMAGE WORK – QC failed or curing issue logged and fixed"]'::jsonb,
  now(),
  now()
);

-- CHROME DELETE
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL,
  'Chrome Delete',
  'Transform chrome trim to black or custom colors with vinyl wrap',
  'Tinting & Wraps',
  450.00,
  180, -- 3 hours
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE AND POST) Check trims, chrome parts, and surface condition", "PRE-CLEAN – Degrease and clean all chrome surfaces", "MASKING – Protect paint, rubber, and surrounding panels", "WRAP CUT / PREP – Film cut and heat prepped for each section", "INSTALLATION – Film applied on chrome parts, aligned properly", "HEAT & EDGE FINISH – Edges tucked and heat sealed", "QC – Inspect coverage, corners, and color match", "READY FOR PICKUP – Final clean and customer notified", "PICKUP / PAYMENT – Keys handed back, payment closed", "RE-IMAGE – Any QC issue logged and fixed"]'::jsonb,
  now(),
  now()
);

-- AMBIENT LIGHTS
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL,
  'Ambient Lights',
  'Interior ambient lighting installation with customizable colors',
  'Electronics & Lighting',
  280.00,
  120, -- 2 hours
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE AND POST) Check interior panels, wiring path, and power source", "PREP & DISASSEMBLY – Panels removed carefully, wiring plan marked", "INSTALLATION – Ambient lights installed, wiring routed and secured", "CONNECTION & TEST – Power connected, lights tested for all modes", "REASSEMBLY – Panels refitted and cleaned", "QC – Check brightness, color sync, remote/app control", "READY FOR PICKUP – Final clean and customer notified", "PICKUP / PAYMENT – Keys handed back, payment closed", "RE-IMAGE – If QC fails or wiring issue found"]'::jsonb,
  now(),
  now()
);

-- TIRE RING LIGHTS
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL,
  'Tire Ring Lights',
  'LED ring lights installed on wheels for enhanced aesthetics',
  'Electronics & Lighting',
  320.00,
  150, -- 2.5 hours
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE AND POST) Check wheel clearance, wiring route, and power source", "PREP – Clean wheel wells and mounting areas", "INSTALLATION – Mount LED rings securely, route wiring properly", "CONNECTION & TEST – Connect to power, test color and brightness", "SEALING & SECURING – Protect connections and wiring from moisture", "QC – Check all rings, remote/app control, and night visibility", "READY FOR PICKUP – Final clean and customer notified", "PICKUP / PAYMENT – Keys handed back, payment closed", "RE-IMAGE – If QC fails or wiring issue found"]'::jsonb,
  now(),
  now()
);

-- UNDERGLOW LIGHTS
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL,
  'Underglow Lights',
  'Underbody LED lighting for dramatic ground effects',
  'Electronics & Lighting',
  380.00,
  180, -- 3 hours
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE AND POST) Check underbody clearance, wiring route, and power source", "PREP – Clean and degrease mounting surfaces", "INSTALLATION – Mount underglow strips securely on all sides", "CONNECTION & TEST – Connect to power, test color and brightness", "SEALING & SECURING – Waterproof all joints and wiring", "QC – Check light pattern, remote/app control, and night visibility", "READY FOR PICKUP – Final clean and customer notified", "PICKUP / PAYMENT – Keys handed back, payment closed", "RE-IMAGE – If QC fails or wiring issue found"]'::jsonb,
  now(),
  now()
);

-- RACING STRIPES AND DECALS
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL,
  'Racing Stripes and Decals/Stickers',
  'Custom racing stripes and decal application for personalized look',
  'Tinting & Wraps',
  200.00,
  120, -- 2 hours
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE AND POST) Check paint condition, surface alignment, and design placement", "PREP – Wash and degrease surface, remove wax or residue", "MARKING – Measure and mark alignment lines for stripes or decals", "INSTALLATION – Apply film carefully, align design, remove bubbles", "HEAT & EDGE FINISH – Heat set and seal edges for durability", "QC – Check alignment, edges, and overall finish", "READY FOR PICKUP – Final clean and customer notified", "PICKUP / PAYMENT – Keys handed back, payment closed", "RE-IMAGE – If QC fails or misalignment found"]'::jsonb,
  now(),
  now()
);

-- DASHCAMS
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL,
  'Dashcams',
  'Professional dashcam installation with clean wiring',
  'Electronics & Lighting',
  180.00,
  90, -- 1.5 hours
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE AND POST) Check windshield, rear window (if dual cam), and power source", "PREP – Clean mounting area, check cable routing path", "INSTALLATION – Mount dashcam(s), run cables neatly", "CONNECTION & TEST – Connect to power, test recording, parking mode, Wi-Fi/app", "SECURING – Hide and secure wires, clips, and connectors", "QC – Check camera angles, video quality, and app sync", "READY FOR PICKUP – Final clean and customer notified", "PICKUP / PAYMENT – Keys handed back, payment closed", "RE-IMAGE – If QC fails or wiring/recording issue found"]'::jsonb,
  now(),
  now()
);

-- DASHBOARD ENTERTAINMENT SCREENS
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL,
  'Dashboard Entertainment Screens',
  'Custom infotainment screen installation and integration',
  'Electronics & Lighting',
  550.00,
  240, -- 4 hours
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE AND POST) Check dashboard space, wiring, and compatibility", "PREP – Remove panels, clean surfaces, plan wiring route", "INSTALLATION – Mount screen, connect power and data cables", "CONNECTION & TEST – Power on, check display, audio, touch response, and software", "REASSEMBLY – Refit panels and secure screws, clean interior", "QC – Verify functionality, screen angle, and aesthetics", "READY FOR PICKUP – Customer notified, final clean done", "PICKUP / PAYMENT – Keys handed back, payment closed", "REIMAGE – If QC fails or wiring/software issue found"]'::jsonb,
  now(),
  now()
);

-- PPF (Paint Protection Film)
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL,
  'PPF (Paint Protection Film)',
  'Invisible paint protection film to guard against chips and scratches',
  'Detailing',
  1200.00,
  480, -- 8 hours
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE and POST) Check paint condition, pre-existing scratches, and coverage area", "WASH & DECONTAMINATION – Foam wash, clay bar, iron remover applied", "SURFACE PREP – Degrease, wipe with IPA, dust-free inspection", "MASKING / PROTECTION – Mask edges and trim to protect surrounding areas", "FILM CUT / LAYOUT – Film cut (pre-cut or custom), test-fit panels", "INSTALLATION – Apply PPF, squeegee, remove bubbles and water", "HEAT & EDGE FINISH – Heat shrink edges, tuck and seal corners", "QC – Check for bubbles, dust, edges, and coverage", "READY FOR PICKUP – Final clean, photos, and customer notified", "PICKUP / PAYMENT – Keys handed back, payment closed", "RE-IMAGE – Any QC issue logged and fixed"]'::jsonb,
  now(),
  now()
);

-- REMOTE STARTER/IMMOBILIZERS
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL,
  'Remote Starter/Immobilizers',
  'Remote start system and immobilizer installation for security',
  'Electronics & Lighting',
  420.00,
  180, -- 3 hours
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE AND POST) Check vehicle compatibility, existing wiring, and immobilizer system", "PREP – Disconnect battery (if needed), remove panels, plan wiring path", "INSTALLATION – Install remote starter module and relay wiring", "CONNECTION & TEST – Reconnect battery, test remote start, door locks, and safety features", "REASSEMBLY – Refit panels and secure wires", "QC – Verify functionality, safety interlocks, and remote range", "READY FOR PICKUP – Customer notified, final clean done", "PICKUP / PAYMENT – Keys handed back, payment closed", "RE-IMAGE – If QC fails or wiring/module issue found"]'::jsonb,
  now(),
  now()
);

-- TIRE SERVICES
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL,
  'Tire Services',
  'Complete tire replacement, balancing, and alignment services',
  'Maintenance',
  150.00,
  90, -- 1.5 hours
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE AND POST) Check tire size, tread, rims, and air pressure", "PREP – Lift vehicle with jack or hoist, remove wheel covers if needed", "REMOVE OLD TIRES – Loosen lug nuts and remove existing tires", "INSTALL NEW TIRES – Mount new tires on rims, tighten lug nuts to spec", "BALANCING – Balance wheels and adjust weights as required", "TORQUE CHECK – Ensure all lug nuts torqued properly", "QC – Check tire pressure, alignment, and fitment", "READY FOR PICKUP – Final clean and customer notified", "PICKUP / PAYMENT – Keys handed back, payment closed", "RE-IMAGE – Any issue with fitment, balancing, or damage logged and fixed"]'::jsonb,
  now(),
  now()
);

-- RUST PROOFING
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL,
  'Rust Proofing',
  'Protective rust proofing treatment for underbody and exposed areas',
  'Maintenance',
  220.00,
  120, -- 2 hours
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE AND POST) Check underbody, wheel wells, and existing rust spots", "PREP – Wash and degrease surfaces, remove dirt and loose rust", "MASKING – Protect areas not to be coated", "APPLICATION – Apply rust-proofing solution (spray or brush) evenly", "DRY / CURE – Allow coating to dry per product instructions", "QC – Inspect coverage, ensure no missed areas", "READY FOR PICKUP – Final clean and customer notified", "PICKUP / PAYMENT – Keys handed back, payment closed", "RE-IMAGE – If coating missed areas or dried unevenly, rework logged and fixed"]'::jsonb,
  now(),
  now()
);

-- CALIPER AND DRUM PAINT
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL,
  'Caliper and Drum Paint',
  'High-temperature brake caliper and drum painting service',
  'Maintenance',
  180.00,
  120, -- 2 hours
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE AND POST) Check calipers/drums for damage, rust, and clearance", "PREP – Remove wheels, clean calipers/drums, remove rust, degrease", "MASKING – Mask brake lines, pads, and surrounding areas", "PAINT APPLICATION – Apply high-temp paint in even coats", "DRY / CURE – Allow paint to dry/cure per product instructions", "REASSEMBLY – Refit wheels and torque lug nuts", "QC – Check paint coverage, smooth finish, and no overspray", "READY FOR PICKUP – Final clean and customer notified", "PICKUP / PAYMENT – Keys handed back, payment closed", "RE-IMAGE – Any paint issues logged and fixed"]'::jsonb,
  now(),
  now()
);

-- AUTO DETAILING
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL,
  'Auto Detailing',
  'Comprehensive interior and exterior detailing for showroom finish',
  'Detailing',
  280.00,
  180, -- 3 hours
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE AND POST) Check interior, exterior, paint condition, and special areas", "WASH & PREP – Foam wash, degrease, and clay bar if needed", "INTERIOR CLEAN – Vacuum, shampoo carpets, clean dashboard, panels, and seats", "PAINT CORRECTION / POLISH (if selected) – Remove swirls and scratches", "COATING / WAX (if selected) – Apply wax, sealant, or ceramic coating", "GLASS & TRIM – Clean all windows, mirrors, and trim pieces", "FINAL TOUCHES – Dress tires, polish chrome/plastic, final wipe-down", "QC – Inspect all areas, ensure spotless finish", "READY FOR PICKUP – Customer notified", "PICKUP / PAYMENT – Keys handed back, payment closed", "RE-IMAGE – Any missed spots or issues logged and fixed"]'::jsonb,
  now(),
  now()
);

-- SOUNDS AND SPEAKERS SUB
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL,
  'Sounds and Speakers Sub',
  'Custom audio system installation with speakers, subwoofers, and amplifiers',
  'Electronics & Lighting',
  650.00,
  300, -- 5 hours
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE AND POST) Check existing audio setup, wiring, and compatibility", "PREP – Disconnect battery, remove panels, plan wiring layout", "INSTALLATION – Mount speakers, subwoofer, and amplifier as per design", "CONNECTION & TEST – Connect wiring, test sound output, and balance channels", "TUNING – Adjust EQ, gain, and crossover for best sound quality", "REASSEMBLY – Refit panels, secure wiring, and clean interior", "QC – Check audio clarity, bass response, and no rattles", "READY FOR PICKUP – Customer notified, system demo if needed", "PICKUP / PAYMENT – Keys handed back, payment closed", "RE-IMAGE – Any sound or wiring issue logged and fixed"]'::jsonb,
  now(),
  now()
);

-- HANDCRAFTED STEERING AND INTERIOR
INSERT INTO public.services (id, company_id, location_id, name, description, category, base_price, duration_minutes, is_active, steps, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  '{your_company_id}', -- REPLACE THIS
  NULL,
  'Handcrafted Steering and Interior',
  'Custom hand-stitched steering wheel and interior upholstery',
  'Detailing',
  480.00,
  240, -- 4 hours
  true,
  '["RECEIVED – Keys dropped, job created, key tag assigned", "INSPECTION – (PRE AND POST) Check steering condition, interior materials, and design request", "DESIGN SELECTION – Confirm stitching style, color, and material (leather, suede, etc.)", "PREP – Remove steering wheel or interior parts safely", "HAND CRAFT / WRAPPING – Stitch, wrap, or reupholster parts as per design", "INSTALLATION – Reinstall steering and interior components properly", "QC – Check stitching alignment, fitment, and overall finish", "READY FOR PICKUP – Final clean and customer notified", "PICKUP / PAYMENT – Keys handed back, payment closed", "RE-IMAGE – Any fitment or finish issue logged and fixed"]'::jsonb,
  now(),
  now()
);

-- After running this, verify the data:
-- SELECT id, name, category, duration_minutes, array_length(steps, 1) as step_count FROM services WHERE company_id = '{your_company_id}';

