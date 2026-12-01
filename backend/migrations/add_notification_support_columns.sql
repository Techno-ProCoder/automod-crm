-- ============================================
-- Database Migration: Add Support Columns for New Notification System
-- Created: 2026-01-24
-- Description: Adds columns needed for new scheduled/event-driven notifications
-- ============================================

-- Add last_electrical_check to locations table for electrical maintenance tracking
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'locations' AND column_name = 'last_electrical_check'
    ) THEN
        ALTER TABLE locations ADD COLUMN last_electrical_check TIMESTAMP WITH TIME ZONE;
        COMMENT ON COLUMN locations.last_electrical_check IS 'Timestamp of last electrical maintenance check (every 2 months reminder)';
    END IF;
END $$;

-- Add due_date to purchase_orders table for vendor payment tracking
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'purchase_orders' AND column_name = 'due_date'
    ) THEN
        ALTER TABLE purchase_orders ADD COLUMN due_date DATE;
        COMMENT ON COLUMN purchase_orders.due_date IS 'Payment due date for vendor payment tracking notifications';
    END IF;
END $$;

-- Add yellow_towels_last_replaced to locations table for towel expiry tracking
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'locations' AND column_name = 'yellow_towels_last_replaced'
    ) THEN
        ALTER TABLE locations ADD COLUMN yellow_towels_last_replaced TIMESTAMP WITH TIME ZONE;
        COMMENT ON COLUMN locations.yellow_towels_last_replaced IS 'Timestamp of last yellow towels replacement';
    END IF;
END $$;

-- Add opening_cash and closing_cash to daily_cash_report table (create if not exists)
DO $$ 
BEGIN
    -- Create daily_cash_reports table if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'daily_cash_reports') THEN
        CREATE TABLE daily_cash_reports (
            id SERIAL PRIMARY KEY,
            company_id UUID NOT NULL REFERENCES companies(id),
            location_id UUID NOT NULL REFERENCES locations(id),
            report_date DATE NOT NULL,
            opening_cash DECIMAL(12,2) DEFAULT 0,
            closing_cash DECIMAL(12,2) DEFAULT 0,
            cash_punched DECIMAL(12,2) DEFAULT 0,
            cash_in_hand DECIMAL(12,2) DEFAULT 0,
            discrepancy DECIMAL(12,2) DEFAULT 0,
            notes TEXT,
            created_by INTEGER REFERENCES users(id),
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(company_id, location_id, report_date)
        );
        
        CREATE INDEX idx_daily_cash_reports_company ON daily_cash_reports(company_id);
        CREATE INDEX idx_daily_cash_reports_location ON daily_cash_reports(company_id, location_id);
        CREATE INDEX idx_daily_cash_reports_date ON daily_cash_reports(report_date);
        
        COMMENT ON TABLE daily_cash_reports IS 'Daily cash reports for cash discrepancy and skim alerts';
    END IF;
END $$;

-- Add daily_stock_reports table for opening/closing stock tracking
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'daily_stock_reports') THEN
        CREATE TABLE daily_stock_reports (
            id SERIAL PRIMARY KEY,
            company_id UUID NOT NULL REFERENCES companies(id),
            location_id UUID NOT NULL REFERENCES locations(id),
            report_date DATE NOT NULL,
            sku_id INTEGER REFERENCES skus(id),
            sku_name VARCHAR(255),
            category VARCHAR(100),
            opening_qty INTEGER DEFAULT 0,
            closing_qty INTEGER DEFAULT 0,
            discrepancy INTEGER DEFAULT 0,
            is_electrical BOOLEAN DEFAULT FALSE,
            notes TEXT,
            created_by INTEGER REFERENCES users(id),
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(company_id, location_id, report_date, sku_id)
        );
        
        CREATE INDEX idx_daily_stock_reports_company ON daily_stock_reports(company_id);
        CREATE INDEX idx_daily_stock_reports_location ON daily_stock_reports(company_id, location_id);
        CREATE INDEX idx_daily_stock_reports_date ON daily_stock_reports(report_date);
        CREATE INDEX idx_daily_stock_reports_electrical ON daily_stock_reports(is_electrical) WHERE is_electrical = TRUE;
        
        COMMENT ON TABLE daily_stock_reports IS 'Daily stock reports for opening/closing stock mismatch detection';
    END IF;
END $$;

-- Add customer_reviews table for review tracking
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'customer_reviews') THEN
        CREATE TABLE customer_reviews (
            id SERIAL PRIMARY KEY,
            company_id UUID NOT NULL REFERENCES companies(id),
            location_id UUID REFERENCES locations(id),
            job_id INTEGER REFERENCES jobs(id),
            customer_id INTEGER REFERENCES customers(id),
            rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
            feedback TEXT,
            service_quality INTEGER CHECK (service_quality >= 1 AND service_quality <= 5),
            staff_behaviour INTEGER CHECK (staff_behaviour >= 1 AND staff_behaviour <= 5),
            value_for_money INTEGER CHECK (value_for_money >= 1 AND value_for_money <= 5),
            is_resolved BOOLEAN DEFAULT FALSE,
            resolved_by INTEGER REFERENCES users(id),
            resolved_at TIMESTAMP WITH TIME ZONE,
            resolution_notes TEXT,
            notification_sent BOOLEAN DEFAULT FALSE,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
        
        CREATE INDEX idx_customer_reviews_company ON customer_reviews(company_id);
        CREATE INDEX idx_customer_reviews_job ON customer_reviews(job_id);
        CREATE INDEX idx_customer_reviews_rating ON customer_reviews(rating) WHERE rating <= 3;
        CREATE INDEX idx_customer_reviews_unresolved ON customer_reviews(is_resolved) WHERE is_resolved = FALSE;
        
        COMMENT ON TABLE customer_reviews IS 'Customer reviews for low review alert notifications (rating <= 3 stars)';
    END IF;
END $$;

-- Add service_maintenance_schedules table for PPF/Ceramic coating maintenance tracking
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'service_maintenance_schedules') THEN
        CREATE TABLE service_maintenance_schedules (
            id SERIAL PRIMARY KEY,
            company_id UUID NOT NULL REFERENCES companies(id),
            customer_id INTEGER REFERENCES customers(id),
            vehicle_id INTEGER REFERENCES vehicles(id),
            job_id INTEGER REFERENCES jobs(id),
            service_type VARCHAR(50) NOT NULL, -- 'ppf', 'ceramic_coating', etc.
            service_date DATE NOT NULL,
            next_due_date DATE NOT NULL,
            interval_months INTEGER NOT NULL, -- 6 for PPF, 12 for ceramic
            notifications_sent INTEGER DEFAULT 0,
            last_notification_at TIMESTAMP WITH TIME ZONE,
            is_completed BOOLEAN DEFAULT FALSE,
            completed_job_id INTEGER REFERENCES jobs(id),
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
        
        CREATE INDEX idx_maintenance_schedules_company ON service_maintenance_schedules(company_id);
        CREATE INDEX idx_maintenance_schedules_customer ON service_maintenance_schedules(customer_id);
        CREATE INDEX idx_maintenance_schedules_due ON service_maintenance_schedules(next_due_date) WHERE is_completed = FALSE;
        CREATE INDEX idx_maintenance_schedules_type ON service_maintenance_schedules(service_type);
        
        COMMENT ON TABLE service_maintenance_schedules IS 'Scheduled maintenance reminders for PPF (6mo) and Ceramic Coating (yearly)';
    END IF;
END $$;

-- Add facility_check_logs table for washroom cleanliness and travel path checks
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'facility_check_logs') THEN
        CREATE TABLE facility_check_logs (
            id SERIAL PRIMARY KEY,
            company_id UUID NOT NULL REFERENCES companies(id),
            location_id UUID NOT NULL REFERENCES locations(id),
            check_type VARCHAR(50) NOT NULL, -- 'washroom', 'travel_path'
            checked_by INTEGER REFERENCES users(id),
            check_time TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            status VARCHAR(20) DEFAULT 'pending', -- 'pending', 'completed', 'issues_found'
            notes TEXT,
            issues_resolved BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
        
        CREATE INDEX idx_facility_checks_company ON facility_check_logs(company_id);
        CREATE INDEX idx_facility_checks_location ON facility_check_logs(location_id);
        CREATE INDEX idx_facility_checks_type ON facility_check_logs(check_type);
        CREATE INDEX idx_facility_checks_time ON facility_check_logs(check_time);
        
        COMMENT ON TABLE facility_check_logs IS 'Logs for washroom cleanliness (4hr) and travel path (2hr) checks';
    END IF;
END $$;

-- Create indexes on notifications table for new notification types
DO $$ 
BEGIN
    -- Index for daily operations notifications
    IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_notifications_opening_closing') THEN
        CREATE INDEX idx_notifications_opening_closing ON notifications(company_id, type, created_at) 
        WHERE type IN ('opening_sheet_reminder', 'closing_sheet_reminder');
    END IF;
    
    -- Index for service time exceeded escalations
    IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_notifications_service_time') THEN
        CREATE INDEX idx_notifications_service_time ON notifications(company_id, job_id, type, created_at) 
        WHERE type IN ('service_time_exceeded_5min', 'service_time_exceeded_10min', 'service_time_exceeded_15min');
    END IF;
    
    -- Index for maintenance reminders
    IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_notifications_maintenance') THEN
        CREATE INDEX idx_notifications_maintenance ON notifications(company_id, type, created_at) 
        WHERE type IN ('ppf_maintenance_due', 'ceramic_coating_due', 'electrical_maintenance_due');
    END IF;
END $$;

-- Success message
SELECT 'Migration completed successfully: Added notification support columns and tables' as message;
