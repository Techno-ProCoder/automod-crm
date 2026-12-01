-- ============================================
-- ADD SAMPLE NOTIFICATIONS FOR TESTING
-- ============================================
-- This adds some sample notifications to test the notifications page

-- First, let's get a company ID and user ID to use
-- (Replace these with actual IDs from your database)

-- Insert sample notifications for testing
INSERT INTO notifications (
    company_id,
    user_id,
    type,
    message,
    severity,
    is_read,
    created_at,
    action_link
) VALUES 
-- Sample notification 1
(
    (SELECT id FROM companies LIMIT 1),
    (SELECT id FROM users WHERE tier_level = 1 LIMIT 1),
    'system',
    'Welcome to the AutoModCRM system! Your account has been set up successfully.',
    'info',
    false,
    NOW() - INTERVAL '2 hours',
    '/dashboard'
),
-- Sample notification 2
(
    (SELECT id FROM companies LIMIT 1),
    (SELECT id FROM users WHERE tier_level = 1 LIMIT 1),
    'job',
    'New job #12345 has been assigned to you. Customer: John Doe, Vehicle: Honda Civic',
    'medium',
    false,
    NOW() - INTERVAL '1 hour',
    '/jobs/12345'
),
-- Sample notification 3
(
    (SELECT id FROM companies LIMIT 1),
    (SELECT id FROM users WHERE tier_level = 1 LIMIT 1),
    'inventory',
    'Low stock alert: Brake pads (SKU: BP001) - Only 5 units remaining',
    'high',
    true,
    NOW() - INTERVAL '30 minutes',
    '/inventory'
),
-- Sample notification 4
(
    (SELECT id FROM companies LIMIT 1),
    (SELECT id FROM users WHERE tier_level = 1 LIMIT 1),
    'customer',
    'Customer Sarah Johnson has scheduled a service appointment for tomorrow at 10:00 AM',
    'info',
    false,
    NOW() - INTERVAL '15 minutes',
    '/schedule'
),
-- Sample notification 5
(
    (SELECT id FROM companies LIMIT 1),
    (SELECT id FROM users WHERE tier_level = 1 LIMIT 1),
    'staff',
    'Team member Mike Wilson has completed his shift. Attendance marked.',
    'low',
    true,
    NOW() - INTERVAL '5 minutes',
    '/staff'
);

-- Verify the notifications were added
SELECT 
    n.id,
    n.type,
    n.message,
    n.severity,
    n.is_read,
    n.created_at,
    c.name as company_name,
    u.name as user_name
FROM notifications n
LEFT JOIN companies c ON n.company_id = c.id
LEFT JOIN users u ON n.user_id = u.id
ORDER BY n.created_at DESC;

-- ============================================
-- SUCCESS MESSAGE
-- ============================================

DO $$
BEGIN
    RAISE NOTICE '✅ Sample notifications added successfully!';
    RAISE NOTICE '';
    RAISE NOTICE 'You can now test the notifications page with sample data.';
    RAISE NOTICE 'The notifications include different types: system, job, inventory, customer, and staff.';
    RAISE NOTICE '';
END $$;
