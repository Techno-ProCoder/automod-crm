-- Add booking_id column to Jobs table to link jobs with bookings
-- This allows tracking which booking a job was created from

ALTER TABLE Jobs 
ADD COLUMN IF NOT EXISTS booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL;

-- Create an index for better query performance
CREATE INDEX IF NOT EXISTS idx_jobs_booking ON Jobs(booking_id);

-- Add a comment to explain the column
COMMENT ON COLUMN Jobs.booking_id IS 'Reference to the booking that this job was created from';

