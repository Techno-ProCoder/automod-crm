# Tier 5 My Jobs - Setup & Testing Guide

## Prerequisites

Before implementing this redesign, ensure you have:

1. **Backend Running**: Node.js server with Supabase configured
2. **Frontend Running**: Vite development server
3. **Database Access**: Supabase project with write permissions
4. **User Account**: Tier 5 staff account for testing

## Setup Instructions

### Step 1: Database Migration

Run the migration to create the `job_step_timings` table:

**Option A: Using SQL Client (Recommended)**
1. Open your Supabase project
2. Go to SQL Editor
3. Paste the contents of `car_crm_backend/migrations/create_job_step_timings.sql`
4. Click "Run"
5. Wait for success message

**Option B: Using PostgreSQL CLI**
```bash
psql -U postgres -h db.your-project.supabase.co -d postgres -f create_job_step_timings.sql
```

**Option C: Using Node.js Script**
```bash
cd car_crm_backend
node scripts/run-migration.js migrations/create_job_step_timings.sql
```

### Step 2: Verify Migration

Check if the table was created:

```sql
SELECT * FROM information_schema.tables 
WHERE table_name = 'job_step_timings';
```

Should return one row with the table definition.

### Step 3: Backend Code Integration

Verify the following files have been updated:

```bash
# Check controller has new functions
grep -n "getJobWithServicesAndSteps" car_crm_backend/controllers/tier5/jobsController.js
grep -n "startStepTimer" car_crm_backend/controllers/tier5/jobsController.js
grep -n "endStepTimer" car_crm_backend/controllers/tier5/jobsController.js
grep -n "getJobSummary" car_crm_backend/controllers/tier5/jobsController.js

# Check routes are registered
grep -n "details" car_crm_backend/routes/tier5/jobs.js
grep -n "/steps/start" car_crm_backend/routes/tier5/jobs.js
grep -n "/steps/end" car_crm_backend/routes/tier5/jobs.js
```

### Step 4: Restart Backend Server

```bash
cd car_crm_backend
npm stop  # If running
npm start
```

Expected output:
```
✅ Connected to Supabase successfully
Server running on port 5000
```

### Step 5: Verify Frontend Compilation

```bash
cd car_crm
npm run dev
```

No errors should be displayed. Check browser console for any import errors.

### Step 6: Create Test Data

If you don't have jobs assigned, create one using the job creation form:

1. Navigate to the job creation interface (Tier 1, 2, 3, or 4)
2. Assign the job to a Tier 5 staff member
3. Include multiple services with steps
4. Save the job

Or directly in database:

```sql
-- Check if jobs exist for tier 5 staff
SELECT j.id, j.job_id, j.assigned_staff_ids, j.services
FROM jobs j
WHERE j.assigned_staff_ids @> '[5]';  -- Adjust staff ID as needed

-- If none exist, you'll need to create one via the UI
```

## Testing Procedures

### Test 1: Page Load & Job List

**Steps:**
1. Login as Tier 5 staff member
2. Navigate to "My Jobs" section
3. Wait for page to fully load

**Expected Results:**
- [ ] Header displays "My Assigned Jobs"
- [ ] Job slider appears with all assigned jobs
- [ ] First job is auto-selected (blue border)
- [ ] No errors in browser console

**Console Check:**
```javascript
// Open DevTools (F12), go to Console tab
// Should see: "Fetching job details for job ID: XXX"
// Should NOT see any error messages
```

---

### Test 2: Job Selection

**Steps:**
1. Click on the left/right arrow buttons in the slider
2. Click on different job cards
3. Observe the UI update

**Expected Results:**
- [ ] Slider scrolls smoothly
- [ ] Selected job shows blue highlighting
- [ ] Timeline updates to show selected job's services
- [ ] Customer info updates
- [ ] Vehicle info updates
- [ ] Job summary updates

---

### Test 3: Timeline Display

**Steps:**
1. Select a job with services
2. Observe the timeline section
3. Check step status indicators

**Expected Results:**
- [ ] All services appear in timeline
- [ ] Steps are grouped by service
- [ ] Step count badge shows correct number
- [ ] Assigned steps show green indicator
- [ ] Unassigned steps show gray indicator
- [ ] Completed steps show checkmark

---

### Test 4: Start Step Timer

**Steps:**
1. Find a step assigned to current staff
2. Status should be not-started (no timing info)
3. Click the blue "[START]" button
4. Wait 5-10 seconds
5. Check database

**Expected Results:**
- [ ] Button changes to green "[END]" button
- [ ] No error messages shown
- [ ] Database record created in `job_step_timings`:
  ```sql
  SELECT * FROM job_step_timings 
  ORDER BY created_at DESC LIMIT 1;
  ```

**Expected Database Fields:**
```
- started_at: Should be ~current time
- completed_at: NULL
- duration_minutes: NULL
- staff_id: Your staff ID
- step_name: Step name you clicked
```

---

### Test 5: End Step Timer

**Steps:**
1. After clicking start (previous test)
2. Click the green "[END]" button
3. Wait for UI to refresh
4. Check database again

**Expected Results:**
- [ ] Button changes back to blue "[START]"
- [ ] Timing information now shows:
  - Started: XX:XX
  - Completed: YY:YY
  - Duration: ZZm or ZZh ZZm
- [ ] No error messages
- [ ] Database record updated:
  ```sql
  SELECT * FROM job_step_timings 
  WHERE step_name = 'Your Step Name'
  ORDER BY created_at DESC LIMIT 1;
  ```

**Expected Database Fields:**
```
- started_at: Time when you clicked START
- completed_at: Time when you clicked END
- duration_minutes: Calculated difference in minutes
```

---

### Test 6: Job Summary

**Steps:**
1. Select a job
2. Look at the "Job Summary" card on the right
3. Complete a few more step timers if needed

**Expected Results:**
- [ ] Total Steps: Shows correct count
- [ ] Completed: Shows steps with end times (green)
- [ ] Pending: Shows remaining steps (orange)
- [ ] Total Time Spent: Shows sum of all durations
  - Format should be: "XXh YYm" or "XXm"
  - Should increase as you complete more steps

---

### Test 7: Responsive Design

**Test on Desktop (1024px+):**
- [ ] Two-column layout (timeline + info)
- [ ] Info cards stack vertically on right
- [ ] Slider has visible navigation arrows
- [ ] No horizontal scrolling needed

**Test on Tablet (768px - 1023px):**
```bash
# Use DevTools device emulation (F12 → Toggle device toolbar)
# Select iPad/Tablet preset
```
- [ ] Single-column layout
- [ ] Info cards above timeline
- [ ] Everything readable without zoom
- [ ] Slider scrolls properly

**Test on Mobile (< 768px):**
```bash
# Use iPhone SE preset in DevTools
```
- [ ] Single-column layout
- [ ] Text is readable (no tiny fonts)
- [ ] Buttons are touchable (min 44x44px)
- [ ] Slider card width adjusted

---

### Test 8: API Response Validation

**Check getJobWithServicesAndSteps response:**

```bash
# Open DevTools Network tab
# Select a job and check the request:
# GET /api/tier5/jobs/123/details

# Response should have:
# - success: true
# - job.id, job.customers, job.vehicles
# - job.services[].steps[].name
# - job.services[].steps[].is_assigned_to_current_staff
# - job.services[].steps[].timing (if available)
```

---

### Test 9: Error Handling

**Test network error:**
1. Open DevTools Network tab
2. Check "Disable cache"
3. Make a request, then go offline
4. Click refresh on another job

**Expected:**
- [ ] Error alert appears
- [ ] UI doesn't crash
- [ ] No unhandled exceptions in console

**Test invalid job:**
```bash
# Manually navigate to non-existent job:
# Modify API endpoint to use invalid job ID
```
- [ ] Proper 404 error response
- [ ] User-friendly error message

---

### Test 10: Performance

**Steps:**
1. Create multiple jobs (10+) for testing
2. Open My Jobs page
3. Use DevTools Performance tab
4. Profile page load and job selection

**Expected Metrics:**
- [ ] Initial page load: < 3 seconds
- [ ] Job selection: < 1 second
- [ ] Timeline render: No noticeable lag
- [ ] No memory leaks (check heap snapshot)

---

## Database Query Tests

Run these queries to verify data integrity:

### Check All Step Timings for a Job
```sql
SELECT 
  id, 
  job_id, 
  step_name, 
  staff_id,
  started_at,
  completed_at,
  duration_minutes
FROM job_step_timings
WHERE job_id = 123  -- Replace with actual job ID
ORDER BY created_at DESC;
```

### Check Total Time for All Completed Steps
```sql
SELECT 
  job_id,
  COUNT(*) as total_steps,
  COUNT(CASE WHEN completed_at IS NOT NULL THEN 1 END) as completed,
  SUM(CASE WHEN duration_minutes IS NOT NULL THEN duration_minutes ELSE 0 END) as total_minutes
FROM job_step_timings
WHERE job_id = 123
GROUP BY job_id;
```

### Check Data for Specific Staff Member
```sql
SELECT 
  id, 
  job_id, 
  step_name,
  started_at,
  completed_at,
  duration_minutes
FROM job_step_timings
WHERE staff_id = 5  -- Replace with actual staff ID
ORDER BY started_at DESC;
```

---

## Common Issues & Solutions

### Issue: "job_step_timings table not found"
**Solution:**
1. Check migration was applied
2. Verify table exists: `\dt job_step_timings` in psql
3. Ensure using correct database/schema
4. Re-run migration if needed

### Issue: "Cannot find endpoint /tier5/jobs/:id/details"
**Solution:**
1. Verify routes file was updated
2. Check controller file has new functions
3. Restart backend server
4. Clear browser cache (Ctrl+Shift+Delete)

### Issue: "Timing data not showing"
**Solution:**
1. Verify API response includes timing data
2. Check database has records in job_step_timings
3. Verify staff_id matches current user
4. Check API timestamp format is correct

### Issue: "Responsive layout not working"
**Solution:**
1. Clear browser cache
2. Hard refresh (Ctrl+F5)
3. Check CSS was saved correctly
4. Verify no CSS conflicts with other styles

### Issue: "Job doesn't load on selection"
**Solution:**
1. Check browser console for errors
2. Verify job is assigned to current staff
3. Check API permissions/auth token
4. Verify job has valid data in database

---

## Debugging Tips

### Enable Detailed Logging

Add to MyJobs.jsx:

```javascript
const fetchJobDetails = async (jobId) => {
  console.log('🔄 Fetching details for job:', jobId);
  try {
    setJobDetailsLoading(true);
    const token = localStorage.getItem('accessToken');
    const response = await axios.get(`${API_URL}/tier5/jobs/${jobId}/details`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    console.log('✅ Job details:', response.data?.job);
    setCurrentJob(response.data?.job || null);
    // ... rest of function
  } catch (error) {
    console.error('❌ Error fetching:', error);
  }
};
```

### Check API Responses

DevTools Network tab:
1. F12 → Network
2. Filter by "XHR"
3. Click on request
4. Check Response tab
5. Verify JSON structure

### Monitor Database

```sql
-- Watch for new records
SELECT * FROM job_step_timings 
ORDER BY created_at DESC 
LIMIT 10;

-- Check timestamps
SELECT started_at, completed_at, duration_minutes
FROM job_step_timings
WHERE job_id = 123;
```

---

## Performance Optimization Checklist

- [ ] Images are optimized
- [ ] No unnecessary re-renders
- [ ] API calls are minimal
- [ ] Database indexes are in place
- [ ] CSS is properly scoped
- [ ] No memory leaks on component unmount

---

## Security Checklist

- [ ] Authentication token is validated
- [ ] User can only see their own jobs
- [ ] User can only modify their own timings
- [ ] Input validation on API
- [ ] CORS properly configured
- [ ] API permissions enforced

---

## Deployment Checklist

Before deploying to production:

- [ ] All tests pass
- [ ] Migration executed on prod database
- [ ] Environment variables configured
- [ ] API endpoints working
- [ ] No console errors
- [ ] Performance acceptable
- [ ] Mobile responsive
- [ ] Error handling works
- [ ] Database backups configured
- [ ] Rollback plan documented

---

## Support & Troubleshooting

If you encounter issues:

1. **Check Browser Console** (F12 → Console)
2. **Check Backend Logs** (npm start output)
3. **Check Database** (Supabase dashboard)
4. **Check Network Requests** (DevTools → Network)
5. **Check API Responses** (DevTools → Response)

For persistent issues:
- Review the TIER5_MYJOBS_REDESIGN.md documentation
- Check file paths match your setup
- Verify all code changes were applied
- Clear cache and restart servers

---

**Document Version**: 1.0  
**Last Updated**: November 12, 2024  
**Status**: Ready for Testing
