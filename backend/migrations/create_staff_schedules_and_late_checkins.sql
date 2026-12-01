-- ============================================
-- Database Migration: Create Staff Schedules and Late Check-ins Tables
-- Created: 2026-01-26
-- Description: Creates tables for managing staff check-in schedules (T4/T5) and tracking late check-ins
-- ============================================

-- Create staff_schedules table for T1/T2 admins to define check-in times for T4/T5 staff
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'staff_schedules') THEN
        CREATE TABLE staff_schedules (
            id SERIAL PRIMARY KEY,
            company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
            location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
            staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
            schedule_date DATE NOT NULL,
            check_in_time TIME NOT NULL, -- Expected check-in time (e.g., '09:00:00')
            grace_period_minutes INTEGER DEFAULT 15, -- Grace period for late check-in (default 15 minutes)
            is_active BOOLEAN DEFAULT TRUE,
            created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(company_id, staff_id, schedule_date)
        );
        
        CREATE INDEX IF NOT EXISTS idx_staff_schedules_company ON staff_schedules(company_id);
        CREATE INDEX IF NOT EXISTS idx_staff_schedules_location ON staff_schedules(location_id);
        CREATE INDEX IF NOT EXISTS idx_staff_schedules_staff ON staff_schedules(staff_id);
        CREATE INDEX IF NOT EXISTS idx_staff_schedules_date ON staff_schedules(schedule_date);
        CREATE INDEX IF NOT EXISTS idx_staff_schedules_active ON staff_schedules(is_active) WHERE is_active = TRUE;
        CREATE INDEX IF NOT EXISTS idx_staff_schedules_company_date ON staff_schedules(company_id, schedule_date);
        
        COMMENT ON TABLE staff_schedules IS 'Check-in schedules for Tier 4 and Tier 5 staff, created by Tier 1/2 admins';
        COMMENT ON COLUMN staff_schedules.check_in_time IS 'Expected check-in time for the staff member';
        COMMENT ON COLUMN staff_schedules.grace_period_minutes IS 'Grace period in minutes before marking as late (default 15 minutes)';
    END IF;
END $$;

-- Create late_checkins table to log late check-ins
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'late_checkins') THEN
        CREATE TABLE late_checkins (
            id SERIAL PRIMARY KEY,
            company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
            location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
            staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
            attendance_id INTEGER REFERENCES attendance(id) ON DELETE SET NULL,
            schedule_id INTEGER REFERENCES staff_schedules(id) ON DELETE SET NULL,
            scheduled_check_in_time TIME NOT NULL,
            actual_check_in_time TIMESTAMP WITH TIME ZONE NOT NULL,
            late_by_minutes INTEGER NOT NULL, -- Minutes late
            grace_period_minutes INTEGER DEFAULT 15,
            notification_sent BOOLEAN DEFAULT FALSE,
            notification_sent_at TIMESTAMP WITH TIME ZONE,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
        
        CREATE INDEX IF NOT EXISTS idx_late_checkins_company ON late_checkins(company_id);
        CREATE INDEX IF NOT EXISTS idx_late_checkins_location ON late_checkins(location_id);
        CREATE INDEX IF NOT EXISTS idx_late_checkins_staff ON late_checkins(staff_id);
        CREATE INDEX IF NOT EXISTS idx_late_checkins_attendance ON late_checkins(attendance_id);
        CREATE INDEX IF NOT EXISTS idx_late_checkins_schedule ON late_checkins(schedule_id);
        CREATE INDEX IF NOT EXISTS idx_late_checkins_date ON late_checkins(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_late_checkins_notification ON late_checkins(notification_sent) WHERE notification_sent = FALSE;
        
        COMMENT ON TABLE late_checkins IS 'Logs of late check-ins for Tier 4 and Tier 5 staff';
        COMMENT ON COLUMN late_checkins.late_by_minutes IS 'Number of minutes the staff member was late';
    END IF;
END $$;

-- Add column to attendance table to track if check-in was late (optional, for quick reference)
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'attendance' AND column_name = 'is_late_checkin'
    ) THEN
        ALTER TABLE attendance ADD COLUMN is_late_checkin BOOLEAN DEFAULT FALSE;
        COMMENT ON COLUMN attendance.is_late_checkin IS 'Indicates if this check-in was late according to schedule';
    END IF;
END $$;

-- Add column to attendance table to link to schedule (optional)
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'attendance' AND column_name = 'schedule_id'
    ) THEN
        ALTER TABLE attendance ADD COLUMN schedule_id INTEGER REFERENCES staff_schedules(id) ON DELETE SET NULL;
        CREATE INDEX IF NOT EXISTS idx_attendance_schedule ON attendance(schedule_id);
    END IF;
END $$;

-- Create function to automatically log late check-ins
CREATE OR REPLACE FUNCTION log_late_checkin()
RETURNS TRIGGER AS $$
DECLARE
    v_schedule RECORD;
    v_scheduled_time TIME;
    v_actual_time TIME;
    v_late_minutes NUMERIC;
    v_grace_period INTEGER;
    v_schedule_date DATE;
    v_created_date DATE;
    v_tz TEXT;
BEGIN
    -- Only process if this is a check-in (in_time is set)
    -- For INSERT: OLD is NULL, so check if NEW.in_time is set
    -- For UPDATE: check if in_time changed from NULL to a value, or changed to a later time
    IF NEW.in_time IS NOT NULL THEN
        -- Check if this is a new check-in (INSERT) or changed check-in (UPDATE)
        IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND (OLD.in_time IS NULL OR OLD.in_time IS DISTINCT FROM NEW.in_time)) THEN
            -- Business calendar + wall-clock must use location (or company default) IANA TZ — not DB session (often UTC).
            v_tz := 'Asia/Kolkata';
            IF NEW.location_id IS NOT NULL THEN
                SELECT COALESCE(NULLIF(TRIM(l.time_zone), ''), 'Asia/Kolkata')
                INTO v_tz
                FROM locations l
                WHERE l.id = NEW.location_id AND l.company_id = NEW.company_id
                LIMIT 1;
            END IF;
            IF v_tz IS NULL OR NOT EXISTS (SELECT 1 FROM pg_timezone_names ptn WHERE ptn.name = v_tz) THEN
                v_tz := 'Asia/Kolkata';
            END IF;

            v_schedule_date := (timezone(v_tz, NEW.in_time))::date;
            v_created_date := (timezone(v_tz, COALESCE(NEW.created_at, NEW.in_time)))::date;

            -- If punch instant and row creation fall on different local dates, prefer created_at (admin back-date cases)
            IF v_created_date IS DISTINCT FROM v_schedule_date THEN
                v_schedule_date := v_created_date;
            END IF;

            -- Find the schedule for this staff member on this date
            SELECT ss.id, ss.check_in_time, ss.grace_period_minutes, ss.location_id
            INTO v_schedule
            FROM staff_schedules ss
            WHERE ss.staff_id = NEW.employee_id
              AND ss.schedule_date = v_schedule_date
              AND ss.is_active = TRUE
              AND ss.company_id = NEW.company_id
            LIMIT 1;

            -- If a schedule exists, check if check-in was late (same local TZ as schedule_date)
            IF v_schedule.id IS NOT NULL THEN
                v_scheduled_time := v_schedule.check_in_time;
                v_actual_time := (timezone(v_tz, NEW.in_time))::time;
                v_grace_period := COALESCE(v_schedule.grace_period_minutes, 15);

                -- Calculate if late (actual local time > scheduled time + grace period)
                IF v_actual_time > (v_scheduled_time + (v_grace_period || ' minutes')::INTERVAL) THEN
                    v_late_minutes := EXTRACT(EPOCH FROM (v_actual_time - (v_scheduled_time + (v_grace_period || ' minutes')::INTERVAL))) / 60;

                    NEW.is_late_checkin := TRUE;
                    NEW.schedule_id := v_schedule.id;
                END IF;
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create AFTER trigger function to insert late check-in record (needed because NEW.id is NULL in BEFORE trigger)
CREATE OR REPLACE FUNCTION log_late_checkin_after()
RETURNS TRIGGER AS $$
DECLARE
    v_schedule RECORD;
    v_scheduled_time TIME;
    v_actual_time TIME;
    v_late_minutes NUMERIC;
    v_grace_period INTEGER;
    v_tz TEXT;
BEGIN
    -- Only process if this is a check-in and was marked as late
    IF NEW.in_time IS NOT NULL AND NEW.is_late_checkin = TRUE AND NEW.schedule_id IS NOT NULL THEN
        -- One late_checkins row per attendance record
        IF NOT EXISTS (
            SELECT 1 FROM late_checkins
            WHERE attendance_id = NEW.id
        ) THEN
            v_tz := 'Asia/Kolkata';
            IF NEW.location_id IS NOT NULL THEN
                SELECT COALESCE(NULLIF(TRIM(l.time_zone), ''), 'Asia/Kolkata')
                INTO v_tz
                FROM locations l
                WHERE l.id = NEW.location_id AND l.company_id = NEW.company_id
                LIMIT 1;
            END IF;
            IF v_tz IS NULL OR NOT EXISTS (SELECT 1 FROM pg_timezone_names ptn WHERE ptn.name = v_tz) THEN
                v_tz := 'Asia/Kolkata';
            END IF;

            SELECT ss.check_in_time, ss.grace_period_minutes, ss.location_id
            INTO v_schedule
            FROM staff_schedules ss
            WHERE ss.id = NEW.schedule_id
            LIMIT 1;

            IF v_schedule.check_in_time IS NOT NULL THEN
                v_scheduled_time := v_schedule.check_in_time;
                v_actual_time := (timezone(v_tz, NEW.in_time))::time;
                v_grace_period := COALESCE(v_schedule.grace_period_minutes, 15);

                v_late_minutes := EXTRACT(EPOCH FROM (v_actual_time - (v_scheduled_time + (v_grace_period || ' minutes')::INTERVAL))) / 60;

                INSERT INTO late_checkins (
                    company_id,
                    location_id,
                    staff_id,
                    attendance_id,
                    schedule_id,
                    scheduled_check_in_time,
                    actual_check_in_time,
                    late_by_minutes,
                    grace_period_minutes
                ) VALUES (
                    NEW.company_id,
                    COALESCE(v_schedule.location_id, NEW.location_id),
                    NEW.employee_id,
                    NEW.id,
                    NEW.schedule_id,
                    v_scheduled_time,
                    NEW.in_time,
                    v_late_minutes::INTEGER,
                    v_grace_period
                );
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create BEFORE trigger to mark attendance as late
DROP TRIGGER IF EXISTS trigger_log_late_checkin ON attendance;
CREATE TRIGGER trigger_log_late_checkin
    BEFORE INSERT OR UPDATE ON attendance
    FOR EACH ROW
    EXECUTE FUNCTION log_late_checkin();

-- Create AFTER trigger to insert late check-in record
DROP TRIGGER IF EXISTS trigger_log_late_checkin_after ON attendance;
CREATE TRIGGER trigger_log_late_checkin_after
    AFTER INSERT OR UPDATE ON attendance
    FOR EACH ROW
    EXECUTE FUNCTION log_late_checkin_after();

-- Success message
SELECT 'Migration completed successfully: Created staff_schedules and late_checkins tables' as message;
