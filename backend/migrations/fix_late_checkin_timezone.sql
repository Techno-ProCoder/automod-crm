-- Fix late check-in trigger: use location IANA timezone (default Asia/Kolkata) for schedule_date
-- and wall-clock comparison. DATE(in_time) / in_time::time under UTC session broke same-day
-- schedules (e.g. IST midnight-crossing punches stored as previous UTC day).
-- Apply on existing DBs that already ran create_staff_schedules_and_late_checkins.sql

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
    IF NEW.in_time IS NOT NULL THEN
        IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND (OLD.in_time IS NULL OR OLD.in_time IS DISTINCT FROM NEW.in_time)) THEN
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

            IF v_created_date IS DISTINCT FROM v_schedule_date THEN
                v_schedule_date := v_created_date;
            END IF;

            SELECT ss.id, ss.check_in_time, ss.grace_period_minutes, ss.location_id
            INTO v_schedule
            FROM staff_schedules ss
            WHERE ss.staff_id = NEW.employee_id
              AND ss.schedule_date = v_schedule_date
              AND ss.is_active = TRUE
              AND ss.company_id = NEW.company_id
            LIMIT 1;

            IF v_schedule.id IS NOT NULL THEN
                v_scheduled_time := v_schedule.check_in_time;
                v_actual_time := (timezone(v_tz, NEW.in_time))::time;
                v_grace_period := COALESCE(v_schedule.grace_period_minutes, 15);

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
    IF NEW.in_time IS NOT NULL AND NEW.is_late_checkin = TRUE AND NEW.schedule_id IS NOT NULL THEN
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

SELECT 'fix_late_checkin_timezone: updated log_late_checkin + log_late_checkin_after' AS message;