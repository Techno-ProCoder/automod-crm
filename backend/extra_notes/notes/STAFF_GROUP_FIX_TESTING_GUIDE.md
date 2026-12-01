# Staff/Group Assignment Fix - Testing Guide

## Pre-Testing Checklist

1. Ensure database tables exist:
   - `jobs` - has `stages` JSONB column
   - `job_step_assignments` - has `assigned_staff_id` (nullable)
   - `job_step_group_assignments` - exists and linked to assignments
   - `staff_groups` - contains group definitions

2. Backend services are running
3. Frontend development server is running

## Test Case 1: Create Job with Staff Assignments Only

### Steps:
1. Login as a staff user
2. Navigate to Tier1 > Jobs or use Direct Job Form
3. Select a customer and vehicle
4. Select 1-2 services
5. Assign individual staff members to service steps
6. Create the job

### Expected Results:
- Job is created successfully
- In `job_step_assignments`: Records have `assigned_staff_id` populated
- In `job_step_group_assignments`: No records created
- In MyJobs > Current Job:
  - Service steps show 👤 icon with staff member name in purple box
  - No group assignments displayed

### Verification SQL:
```sql
-- Check job_step_assignments
SELECT id, service_step_id, assigned_staff_id, status 
FROM job_step_assignments 
WHERE job_id = <job_id> AND assigned_staff_id IS NOT NULL;

-- Should return records with staff IDs
```

---

## Test Case 2: Create Job with Group Assignments Only

### Steps:
1. Login as a staff user
2. Navigate to Tier1 > Jobs or use Direct Job Form
3. Select a customer and vehicle
4. Select 1-2 services
5. Click the mode toggle button (to switch from Staff to Group mode)
6. Assign staff groups to service steps
7. Create the job

### Expected Results:
- Job is created successfully
- In `job_step_assignments`: Records have `assigned_staff_id = NULL`
- In `job_step_group_assignments`: Records created linking to staff_groups
- In MyJobs > Current Job:
  - Service steps show 👥 icon with group name in blue box
  - Group type displayed in parentheses if available
  - No individual staff assignments displayed

### Verification SQL:
```sql
-- Check job_step_assignments with group assignments
SELECT jsa.id, jsa.service_step_id, jsa.assigned_staff_id, jsga.staff_group_id, sg.name as group_name
FROM job_step_assignments jsa
LEFT JOIN job_step_group_assignments jsga ON jsa.id = jsga.job_step_assignment_id
LEFT JOIN staff_groups sg ON jsga.staff_group_id = sg.id
WHERE jsa.job_id = <job_id>;

-- Should return records with assigned_staff_id = NULL and populated group info
```

---

## Test Case 3: Create Job with Mixed Assignments

### Steps:
1. Login as a staff user
2. Navigate to Tier1 > Jobs or use Direct Job Form
3. Select a customer and vehicle
4. Select 3+ services with multiple steps each
5. For some service steps: Assign individual staff
6. For other service steps: Toggle to group mode and assign groups
7. Create the job

### Expected Results:
- Job is created successfully
- Different steps show appropriate assignment type
- In MyJobs > Current Job:
  - Some steps show 👤 (staff) with purple styling
  - Other steps show 👥 (groups) with blue styling
  - Correct data displayed for each type

### Verification SQL:
```sql
-- Check mixed assignments
SELECT 
  jsa.id,
  jsa.service_step_id,
  jsa.assigned_staff_id,
  s.first_name || ' ' || s.last_name as staff_name,
  jsga.staff_group_id,
  sg.name as group_name
FROM job_step_assignments jsa
LEFT JOIN staff s ON jsa.assigned_staff_id = s.id
LEFT JOIN job_step_group_assignments jsga ON jsa.id = jsga.job_step_assignment_id
LEFT JOIN staff_groups sg ON jsga.staff_group_id = sg.id
WHERE jsa.job_id = <job_id>
ORDER BY jsa.step_order;
```

---

## Test Case 4: View Existing Jobs

### Steps:
1. Login as assigned staff
2. Navigate to Tier5 > My Jobs
3. Click "Assigned Jobs" tab
4. Click on a job created with the new code
5. Click on a job in "Current Job" tab to view service steps timeline

### Expected Results:
- Service steps display correctly
- Staff assignments show with 👤 icon in purple box
- Group assignments show with 👥 icon in blue box
- All assignment data loads without errors
- No console errors related to undefined properties

### Browser Console Verification:
```javascript
// Open DevTools Console (F12)
// You should NOT see errors like:
// - "Cannot read property 'length' of undefined"
// - "Cannot read property 'map' of undefined"
// For assigned_groups

// Look for these console logs (indicating proper fetch):
// "getJobWithServicesAndSteps - Found X group assignments for step..."
// "getJobWithServicesAndSteps - Services fetched: count: X"
```

---

## Test Case 5: Backward Compatibility Check

### Steps:
1. Find a job created BEFORE this fix (old data)
2. Navigate to Tier5 > My Jobs
3. Select the old job
4. View Current Job tab

### Expected Results:
- Old job displays correctly
- No errors shown
- If old job has staff assignments: they display with 👤 icon
- Old job may not have group assignments (expected if created before fix)
- No broken UI or display issues

---

## Frontend Testing Checklist

### In MyJobs.jsx - Service Steps Timeline:

- [ ] Staff assignments display with purple border and 👤 icon
- [ ] Group assignments display with blue border and 👥 icon
- [ ] Group type shows in parentheses (if available)
- [ ] Multiple group assignments display correctly (if multiple groups assigned to one step)
- [ ] "Assigned to You" badge still displays correctly
- [ ] Step title displays correctly
- [ ] Step description/expertise displays correctly
- [ ] Start/End timer buttons still work
- [ ] Completed steps show checkmark icon
- [ ] Assigned badge styling doesn't conflict with staff/group display

### Styling Verification:

- [ ] Purple boxes for staff (hex color #f3f4f6 background, #8b5cf6 border)
- [ ] Blue boxes for groups (hex color #e0f2fe background, #0284c7 border)
- [ ] Icons display properly (👤 and 👥)
- [ ] Text is readable and not overlapping
- [ ] Responsive design works on mobile/tablet
- [ ] Hover/focus states work properly

---

## API Response Verification

### When fetching job details via GET /tier5/jobs/{jobId}/details

Expected response structure:
```json
{
  "success": true,
  "job": {
    "id": "...",
    "services": [
      {
        "id": "...",
        "name": "...",
        "steps": [
          {
            "id": "...",
            "name": "...",
            "assigned_staff": {
              "id": "...",
              "name": "Staff Name",
              "first_name": "...",
              "last_name": "..."
            },
            "assigned_groups": [
              {
                "id": "...",
                "group_id": "...",
                "group_name": "Group Name",
                "group_type": "type_value",
                "description": "...",
                "status": "active"
              }
            ],
            "assignment": {
              "id": "...",
              "assigned_staff_id": null_or_number,
              "assigned_staff": null_or_object,
              "assigned_groups": [ /* array as above */ ],
              "status": "assigned"
            },
            "is_assigned_to_current_staff": boolean
          }
        ]
      }
    ]
  }
}
```

### Debug with Network Inspector:
1. Open DevTools > Network tab
2. Filter for "details" requests
3. Click a job in MyJobs
4. Check the response:
   - Should have `assigned_groups` array for group assignments
   - Array should NOT be empty if groups were assigned
   - Each group should have `group_name` populated

---

## Common Issues & Solutions

### Issue: Group assignments not showing in UI

**Possible Causes:**
1. `assigned_groups` array is empty in API response
2. `job_step_group_assignments` table not created/populated
3. CSS not loading properly

**Solution Steps:**
- Run verification SQL from Test Case 3
- Check browser console for errors
- Verify `getJobWithServicesAndSteps` in tier5/jobsController.js has proper group fetch logic

### Issue: Old jobs showing errors

**Possible Causes:**
1. `assigned_groups` is undefined in response
2. Frontend trying to map over undefined

**Solution:**
- Should be handled by optional chaining: `step.assigned_groups?.length > 0`
- Add this check if not present in code

### Issue: Group data not persisting after creation

**Possible Causes:**
1. `job_step_group_assignments` insert failing silently
2. Group ID not being extracted correctly from "group_XXX" format

**Solution:**
- Check backend logs for group assignment creation errors
- Verify group IDs are being extracted with `substring(6)`
- Confirm `job_step_group_assignments` table exists and has correct schema

---

## Performance Considerations

The fix adds:
- One additional database query per step: `job_step_group_assignments` fetch
- Since this is done in parallel with other queries, impact should be minimal
- Total job detail fetch should still complete in <500ms

---

## Rollback Plan (if needed)

If issues are encountered:

1. **Frontend Only**: Comment out group assignment display in MyJobs.jsx (lines ~495-508, ~595-608)
2. **Backend Only**: Remove group assignment creation (lines ~530-580 in jobsController.js)
3. **Complete**: Revert file changes and restart services

No database changes are required for rollback - old data remains intact.
