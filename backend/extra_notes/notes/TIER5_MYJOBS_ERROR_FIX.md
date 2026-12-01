# Tier 5 MyJobs - 400 Error Fix

## Problem
The `/tier5/jobs/:id/details` endpoint was returning a **400 Bad Request** error with the message:
```
"Could not find a relationship between 'jobs' and 'vehicles' in the schema cache"
```

This prevented the Current Job section from loading job details.

## Root Cause
In `car_crm_backend/controllers/tier5/jobsController.js`, the `getJobWithServicesAndSteps` function was trying to join with a `vehicles` foreign key relationship that doesn't exist in the database schema:

```javascript
// BEFORE (BROKEN)
const { data: job, error } = await supabase
  .from('jobs')
  .select(`
    *,
    customers(id, name, phone, email, address),
    vehicles(id, registration_number, make, model, year, color, plate_number),  // ❌ This relationship doesn't exist
    bays(id, name, bay_number),
    locations(id, name, branch_code)
  `)
```

The jobs table stores vehicle information as direct fields (like `vehicle`, `vehicle_id`, etc.) or through a booking relationship, NOT as a direct vehicles foreign key.

## Solution
Removed the invalid `vehicles()` relationship from the Supabase query:

```javascript
// AFTER (FIXED)
const { data: job, error } = await supabase
  .from('jobs')
  .select(`
    *,
    customers(id, name, phone, email, address),
    bays(id, name, bay_number),
    locations(id, name, branch_code)
  `)
```

## Files Modified
- **`car_crm_backend/controllers/tier5/jobsController.js`** (Line 548-559)
  - Function: `getJobWithServicesAndSteps`
  - Removed the invalid `vehicles()` relationship from the select query

## Testing
After this fix:
1. The `/tier5/jobs/:id/details` endpoint will return a 200 status with valid job data
2. Job details will load correctly in the "Current Job" tab
3. Services and steps information will be displayed
4. No more "Could not find a relationship" errors in the console

## Related Endpoints
- `GET /tier5/jobs/my-assigned` - Fetch jobs assigned to user (still working)
- `GET /tier5/jobs/:id/details` - **FIXED** - Fetch detailed job info with services
- `GET /tier5/jobs/:jobId/summary` - Fetch job timing summary (still working)

## Notes
- The jobs table stores vehicle information as direct columns, not as a foreign key relationship
- If vehicle details are needed in the future, they can be retrieved separately using the job's vehicle_id or booking information
