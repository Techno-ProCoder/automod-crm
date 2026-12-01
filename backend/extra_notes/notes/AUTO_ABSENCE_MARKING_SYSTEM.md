# Automatic Absence Marking & Notification System

## Overview
The system has two automated components:
1. **Attendance Reminder Notifications** - Runs daily at 9:00 AM to notify employees (Tier 3-5) who haven't checked in yet
2. **Automatic Absence Marking** - Runs daily at 1:00 AM to mark employees as absent if they didn't check in the previous day

## How It Works

### 1. **Attendance Reminder Notifications (9:00 AM Daily)**

#### Scheduler
- **Location**: `car_crm_backend/server.js`
- **Schedule**: Runs daily at 9:00 AM
- **Function**: `runAttendanceReminders()`

#### Notification Logic
- **Location**: `car_crm_backend/utils/attendanceHelper.js`
- **Function**: `sendAttendanceReminders()`

#### API Endpoint
- **Route**: `GET /tier{3,4,5}/attendance/check-notify`
- **Controllers**: 
  - `car_crm_backend/controllers/tier3/attendanceController.js`
  - `car_crm_backend/controllers/tier4/attendanceController.js`
  - `car_crm_backend/controllers/tier5/attendanceController.js`
- **Function**: `checkAndNotifyAttendance()`

### 2. **Automated Absence Marking (1:00 AM Daily)**

#### Scheduler
- **Location**: `car_crm_backend/server.js`
- **Schedule**: Runs daily at 1:00 AM
- **Also runs**: 15 seconds after server startup (for testing/initialization)
- **Function**: `runAbsenceMarking()`

#### Absence Marking Logic
- **Location**: `car_crm_backend/utils/attendanceHelper.js`
- **Function**: `markAbsentEmployees()`

### 3. **Notification Process Flow (9:00 AM)**

```
1. Get today's date
   └─> todayStart: YYYY-MM-DD 00:00:00 UTC
   └─> todayEnd: YYYY-MM-DD 23:59:59 UTC

2. Fetch all active staff members from Tier 3, 4, 5 only
   └─> SELECT * FROM staff 
       WHERE status = 'active' 
       AND tier_level IN (3, 4, 5)

3. For each staff member:
   ├─> Check if attendance record exists for TODAY
   │   └─> SELECT * FROM attendance 
   │       WHERE company_id = ? 
   │       AND employee_id = ?
   │       AND created_at BETWEEN todayStart AND todayEnd
   │
   ├─> If record exists:
   │   └─> Skip (already checked in)
   │
   └─> If no record exists:
       └─> Create notification:
           ├─> type: 'staff_attendance'
           ├─> message: '⚠️ You haven't marked your attendance today. Please check in now!'
           ├─> severity: 'high'
           ├─> user_id: staff.user_id (specific user)
           ├─> action_link: '/tier{X}/attendance'
           └─> Shows in user's notification page

4. Return summary:
   ├─> totalStaff: number
   ├─> notificationsSent: number
   ├─> alreadyMarked: number
   ├─> errors: number
   └─> errorDetails: array (if any)
```

### 4. **Absence Marking Process Flow (1:00 AM)**

```
1. Get yesterday's date (not today - to ensure day has fully passed)
   └─> yesterdayStart: YYYY-MM-DD 00:00:00 UTC
   └─> yesterdayEnd: YYYY-MM-DD 23:59:59 UTC

2. Fetch all active staff members from all companies
   └─> SELECT * FROM staff WHERE status = 'active'

3. For each staff member:
   ├─> Check if attendance record exists for yesterday
   │   └─> SELECT * FROM attendance 
   │       WHERE company_id = ? 
   │       AND employee_id = ?
   │       AND created_at BETWEEN yesterdayStart AND yesterdayEnd
   │
   ├─> If record exists:
   │   └─> Skip (already marked - present/absent/leave/etc.)
   │
   └─> If no record exists:
       └─> Create absence record:
           ├─> status: 'absent'
           ├─> in_time: null
           ├─> out_time: null
           ├─> is_self_marked: false
           ├─> confirmation_status: 'approved' (auto-approved)
           ├─> created_at: yesterdayStart (backdated to yesterday)
           └─> logs: { 
                 auto_marked: true,
                 marked_at: currentTime,
                 reason: 'No attendance entry found for this day'
               }

4. Return summary:
   ├─> totalStaff: number
   ├─> markedAbsent: number
   ├─> alreadyMarked: number
   ├─> errors: number
   └─> errorDetails: array (if any)
```

## Key Features

### 1. **Non-Intrusive**
- Only processes yesterday's data (never today)
- Never overwrites existing attendance records
- Respects all existing attendance states (present, leave, half-day, etc.)

### 2. **Auto-Approved**
- Auto-marked absences are set to `confirmation_status: 'approved'`
- No manual approval needed
- System-generated records are trusted by default

### 3. **Traceable**
- All auto-marked absences have `logs.auto_marked: true`
- Includes timestamp of when the auto-marking occurred
- Easy to identify and filter system-generated absences

### 4. **Multi-Company Support**
- Processes staff from all companies in the database
- Each record maintains proper company_id isolation
- No cross-company data leakage

### 5. **Error Handling**
- Individual staff processing errors don't stop the entire batch
- Errors are logged and returned in the summary
- Failed records can be retried or manually corrected

## Configuration

### Scheduler Timing
```javascript
// In server.js

// Run at 1:00 AM daily
const scheduleAbsenceMarking = () => {
  const nextRun = new Date();
  nextRun.setHours(1, 0, 0, 0); // Set to 1:00 AM
  
  // If 1 AM has already passed today, schedule for tomorrow
  if (now > nextRun) {
    nextRun.setDate(nextRun.getDate() + 1);
  }
  
  setTimeout(() => {
    runAbsenceMarking();
    // After running, schedule the next one (24 hours later)
    setInterval(runAbsenceMarking, 24 * 60 * 60 * 1000);
  }, timeUntilNextRun);
};
```

### Startup Execution
```javascript
// Run on server start (after DB is ready)
setTimeout(runAbsenceMarking, 15000); // 15 seconds after start
```

**Note**: Comment out this line if you don't want the system to run on server startup.

## Database Schema

### Attendance Table Fields Used
```sql
CREATE TABLE Attendance (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL,
    location_id UUID,
    employee_id INTEGER,
    tier VARCHAR(50),
    status VARCHAR(50) DEFAULT 'pending',  -- 'absent' for auto-marked
    in_time TIMESTAMPTZ,                    -- NULL for absences
    out_time TIMESTAMPTZ,                   -- NULL for absences
    logs JSONB,                             -- Contains auto_marked flag
    approved_by INTEGER,                    -- NULL for auto-marked
    is_self_marked BOOLEAN DEFAULT TRUE,    -- FALSE for auto-marked
    confirmation_status VARCHAR(50),        -- 'approved' for auto-marked
    created_at TIMESTAMPTZ DEFAULT now(),   -- Backdated to absence date
    updated_at TIMESTAMPTZ DEFAULT now()
);
```

### Auto-Marked Record Example
```json
{
  "id": 12345,
  "company_id": "abc-123-def-456",
  "location_id": "xyz-789-uvw-012",
  "employee_id": 42,
  "tier": "tier5",
  "status": "absent",
  "in_time": null,
  "out_time": null,
  "logs": {
    "auto_marked": true,
    "marked_at": "2024-01-15T01:00:00.000Z",
    "reason": "No attendance entry found for this day"
  },
  "approved_by": null,
  "is_self_marked": false,
  "confirmation_status": "approved",
  "created_at": "2024-01-14T00:00:00.000Z",  // Previous day
  "updated_at": "2024-01-15T01:00:00.000Z"   // When system ran
}
```

## API Endpoints (No Changes Required)

All existing attendance endpoints continue to work without modification:

- `GET /tier5/attendance/my-records` - Shows all records including auto-marked
- `GET /tier5/attendance/today` - Shows today's record (won't be auto-marked yet)
- `GET /tier5/attendance/summary` - Includes auto-marked absences in statistics
- `POST /tier5/attendance/check-in` - Normal check-in process
- `POST /tier5/attendance/check-out` - Normal check-out process

Same for Tier 1-4 endpoints.

## Frontend Display

### Identifying Auto-Marked Absences
```javascript
// Check if an attendance record is auto-marked
const isAutoMarked = (record) => {
  return record.logs?.auto_marked === true;
};

// Display indicator
{isAutoMarked(record) && (
  <span className="text-xs text-gray-500">
    (System Marked)
  </span>
)}
```

### Status Badge Colors
```javascript
const getStatusBadge = (status, isAutoMarked) => {
  if (status === 'absent') {
    return {
      color: isAutoMarked ? '#9CA3AF' : '#EF4444',
      label: isAutoMarked ? 'Auto-Absent' : 'Absent'
    };
  }
  // ... other statuses
};
```

## Testing

### Manual Test
```bash
# Trigger the absence marking manually via Node.js console
const attendanceHelper = require('./utils/attendanceHelper');
attendanceHelper.markAbsentEmployees().then(result => {
  console.log(result);
});
```

### Check Logs
```bash
# Server logs will show:
📊 Starting automatic absence marking process...
📅 Checking attendance for: 2024-01-14
👥 Found 50 active staff members
✅ Marked absent: John Doe (ID: 42)
✅ Marked absent: Jane Smith (ID: 43)
✅ Absence marking completed: {
  success: true,
  totalStaff: 50,
  markedAbsent: 5,
  alreadyMarked: 45,
  errors: 0
}
```

### Verify Database
```sql
-- Check auto-marked absences
SELECT 
  id,
  employee_id,
  status,
  logs->>'auto_marked' as is_auto_marked,
  logs->>'reason' as reason,
  created_at,
  updated_at
FROM attendance
WHERE status = 'absent'
  AND logs->>'auto_marked' = 'true'
ORDER BY created_at DESC
LIMIT 10;
```

## Monitoring & Maintenance

### Daily Checks
1. Review server logs for absence marking summary
2. Check for any recurring errors
3. Verify reasonable absence rates (too high/low might indicate issues)

### Monthly Audit
1. Compare auto-marked vs manually-marked absences
2. Review any error patterns
3. Validate absence rates by department/location

### Performance Optimization
- Current implementation processes staff sequentially
- For large organizations (>1000 staff), consider batching:
  ```javascript
  // Process in batches of 100
  const batchSize = 100;
  for (let i = 0; i < allStaff.length; i += batchSize) {
    const batch = allStaff.slice(i, i + batchSize);
    await Promise.all(batch.map(staff => processStaff(staff)));
  }
  ```

## Troubleshooting

### Issue: System not running
**Check**: 
```bash
# Verify server logs contain:
📅 Attendance auto-absence marking scheduled (daily at 1:00 AM)
📅 Next absence marking scheduled in X minutes
```

### Issue: All staff marked absent every day
**Possible Causes**:
1. Staff IDs mismatch in attendance vs staff table
2. Date range calculation issue
3. Timezone problems

**Debug**:
```javascript
// Add this in attendanceHelper.js to debug date ranges
console.log('Yesterday start:', yesterdayStart.toISOString());
console.log('Yesterday end:', yesterdayEnd.toISOString());
console.log('Checking for staff:', staff.id);
console.log('Found existing:', existingAttendance);
```

### Issue: Auto-marked records not showing in frontend
**Check**:
1. Frontend date filters include the correct date range
2. Status filter allows 'absent' status
3. API response includes all records

## Future Enhancements

### Potential Additions
1. **Configurable Schedule**: Allow admins to set custom execution times
2. **Grace Period**: Don't mark absent until X hours after expected check-in
3. **Notifications**: Send alerts to absent employees
4. **Exceptions**: Mark certain days (holidays) as not requiring attendance
5. **Patterns**: Detect and report chronic absence patterns
6. **Bulk Actions**: Allow admins to bulk-update auto-marked absences

### Configuration Options (Future)
```javascript
{
  "absence_marking": {
    "enabled": true,
    "schedule": "01:00",  // HH:MM in 24-hour format
    "grace_period_hours": 2,
    "exclude_holidays": true,
    "exclude_weekends": false,
    "notification": {
      "enabled": true,
      "send_to_employee": true,
      "send_to_manager": false
    }
  }
}
```

## Related Files

### Backend
- `car_crm_backend/server.js` - Scheduler configuration
- `car_crm_backend/utils/attendanceHelper.js` - Core logic
- `car_crm_backend/controllers/tier*/attendanceController.js` - Attendance endpoints

### Database
- `car_crm_backend/extra_notes/sql-free/database_schema_with_tiers.sql` - Schema definition

### Documentation
- `car_crm_backend/extra_notes/notes/AUTO_ABSENCE_MARKING_SYSTEM.md` - This file

## Notification Display

### In Notifications Page
Employees will see notifications like:

```
⚠️ You haven't marked your attendance today. Please check in now!

Type: Staff Attendance
Severity: High
Action: Click to go to Attendance page
Time: Just now / X minutes ago
```

### Notification Features
- **High Priority**: Shows with warning color (orange/red)
- **Actionable**: Clicking navigates to attendance page
- **Dismissible**: Can be marked as read
- **Auto-cleanup**: Notifications older than 2 days are automatically deleted

## Testing

### Test Notification System
```bash
# Manually trigger attendance reminders
const attendanceHelper = require('./utils/attendanceHelper');
attendanceHelper.sendAttendanceReminders().then(result => {
  console.log(result);
});
```

### Check Server Logs (9:00 AM - Notifications)
```bash
📢 Running attendance reminder notifications...
📅 Checking attendance for: 2024-01-15
👥 Found 25 active staff members (Tier 3-5)
✅ Notification sent to: John Doe (ID: 42)
✅ Notification sent to: Jane Smith (ID: 43)
✅ Attendance reminder notifications completed: {
  success: true,
  totalStaff: 25,
  notificationsSent: 5,
  alreadyMarked: 20,
  errors: 0
}
```

### Check Server Logs (1:00 AM - Absence Marking)
```bash
📊 Starting automatic absence marking process...
📅 Checking attendance for: 2024-01-14
👥 Found 50 active staff members
✅ Marked absent: John Doe (ID: 42)
✅ Marked absent: Jane Smith (ID: 43)
✅ Absence marking completed: {
  success: true,
  totalStaff: 50,
  markedAbsent: 5,
  alreadyMarked: 45,
  errors: 0
}
```

## Summary

✅ **Implemented Features**:

**Notification System (9:00 AM)**:
- Daily attendance reminder notifications
- Targets only Tier 3, 4, 5 employees
- High-priority notifications with action links
- Appears in user's notification page
- API endpoint for on-demand checks

**Absence Marking (1:00 AM)**:
- Daily automated absence marking
- Processes yesterday's attendance only
- Non-destructive (never overwrites existing records)
- Auto-approved for immediate visibility
- Traceable via logs.auto_marked flag
- Multi-company support
- Error handling and reporting
- Startup execution (optional)

✅ **Benefits**:
- **Proactive Reminders**: Employees are notified before end of day
- **Accurate Tracking**: Complete historical records for all employees
- **No Manual Work**: Fully automated system
- **Clear Audit Trail**: Auto vs manual marking clearly identified
- **Multi-tier Support**: Works for all tier levels
- **Scalable**: Handles multiple companies/locations

✅ **Safe**:
- Only creates records, never deletes or updates existing ones
- Processes completed days only (yesterday, not today) for absence marking
- Individual errors don't affect batch processing
- Full error logging for troubleshooting
- Notifications are user-specific (no broadcast spam)

