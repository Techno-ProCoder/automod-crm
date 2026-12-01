-- Vehicle body type (Sedan, Hatchback, SUV, Coupe, Extended SUV)
ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS vehicle_type VARCHAR(50);

COMMENT ON COLUMN public.vehicles.vehicle_type IS 'Body type: Sedan, Hatchback, SUV, Coupe, Extended SUV';
