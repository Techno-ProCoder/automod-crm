# Tier 5 MyJobs - Service Steps Display with Staff Assignment

## Overview
Fixed the Tier 5 MyJobs page to properly display service steps organized by category (Pre-Job, Service, Recheck) with assigned staff information, matching the Tier 1 staff allocation UI.

## Changes Made

### File: `car_crm_backend/controllers/tier5/jobsController.js`

#### Change 1: Added `category` field to service queries
```javascript
// BEFORE
.select('id, name, description')

// AFTER
.select('id, name, description, category')
```

#### Change 2: Enhanced step data structure with staff details
The function now:
1. Fetches assigned staff details for each step from the `staff` table
2. Includes `assigned_staff` object with staff name and ID
3. Organizes steps by service category
4. Provides both flat list and category-grouped structure

#### Change 3: Organize services by category
```javascript
// Group services by category for organized display
const servicesByCategory = {};
enhancedServices.forEach(service => {
  const category = service.category || 'Other';
  if (!servicesByCategory[category]) {
    servicesByCategory[category] = [];
  }
  servicesByCategory[category].push(service);
});

// Sort categories in meaningful order
const categoryOrder = ['Pre-Job Steps', 'Pre-job', 'pre-job', 'Recheck Steps', 'Recheck', 'recheck', 'Re-Image Steps', 're-image', 'Other'];
```

## API Response Structure

### GET `/tier5/jobs/:id/details`

```json
{
  "success": true,
  "job": {
    "id": 30,
    "status": "assigned",
    "customers": {
      "id": 1,
      "name": "Customer Name",
      "phone": "+1234567890",
      "email": "customer@example.com",
      "address": "123 Street"
    },
    "vehicles": {
      "registration_number": "ABC123",
      "make": "Toyota",
      "model": "Camry",
      "year": 2020,
      "color": "White",
      "plate_number": "ABC123"
    },
    "services": [
      {
        "id": "service-uuid-1",
        "name": "Ceramic Coating",
        "description": "Full vehicle ceramic coating",
        "category": "Service",
        "steps": [
          {
            "id": "step-uuid-1",
            "name": "WASH & DECONTAMINATION – Foam wash, clay bar, iron remover applied.",
            "step_name": "WASH & DECONTAMINATION – Foam wash, clay bar, iron remover applied.",
            "step_order": 1,
            "step_type": "work",
            "expertise_id": "expertise-uuid",
            "estimated_duration_minutes": 30,
            "is_required": true,
            "description": "Clean vehicle surface",
            "expertise": {
              "id": "expertise-uuid",
              "name": "Paint Protection",
              "category": "Detailing"
            },
            "service_id": "service-uuid-1",
            "service_name": "Ceramic Coating",
            "is_assigned_to_current_staff": true,
            "assigned_staff": {
              "id": 5,
              "name": "John Smith",
              "first_name": "John",
              "last_name": "Smith"
            },
            "assignment": {
              "id": "assignment-uuid",
              "assigned_staff_id": 5,
              "assigned_staff": {
                "id": 5,
                "name": "John Smith",
                "first_name": "John",
                "last_name": "Smith"
              },
              "status": "assigned",
              "step_order": 1
            },
            "timing": null
          }
        ]
      }
    ],
    "services_by_category": {
      "Pre-Job Steps": [
        {
          "id": "service-uuid-prejob",
          "name": "Pre-Job",
          "category": "Pre-Job Steps",
          "steps": [
            {
              "name": "RECEIVED",
              "assigned_staff": { "id": 8, "name": "Staff Name", ... }
            }
          ]
        }
      ],
      "Service": [
        {
          "id": "service-uuid-service",
          "name": "Ceramic Coating",
          "category": "Service",
          "steps": [...]
        }
      ],
      "Recheck Steps": [
        {
          "id": "service-uuid-recheck",
          "name": "Recheck",
          "category": "Recheck Steps",
          "steps": [...]
        }
      ]
    },
    "category_order": ["Pre-Job Steps", "Service", "Recheck Steps"],
    "current_staff": {
      "id": 8,
      "name": "snay t5",
      "first_name": "snay",
      "last_name": "t5"
    },
    "all_step_assignments": [
      {
        "id": "assignment-uuid",
        "service_step_id": "step-uuid",
        "assigned_staff_id": 5,
        "status": "assigned",
        "step_order": 1
      }
    ]
  }
}
```

## Key Features

### 1. **Service Organization by Category**
- Pre-Job Steps
- Service Steps (e.g., "Ceramic Coating", "Paint Protection")
- Recheck Steps
- Re-Image Steps
- Other (custom categories)

### 2. **Staff Assignment Display**
Each step now shows:
- `assigned_staff`: Staff member assigned to this step
  - `id`: Staff ID
  - `name`: Full name (FirstName + LastName)
  - `first_name`: First name
  - `last_name`: Last name
- `assignment`: Complete assignment record with status

### 3. **Step Details Include**
- Step name with description
- Step order (sequence)
- Expertise required
- Estimated duration
- Whether required
- Staff assigned
- Current user assignment status

## Database Tables Used

1. **services** - Service definitions with category
2. **service_steps** - Individual service steps with staff assignment via job_step_assignments
3. **job_step_assignments** - Links steps to jobs and assigned staff
4. **staff** - Staff member details

## Frontend Integration

The frontend (MyJobs.jsx) should now:

### Display Structure
```jsx
// Group by category
job.services_by_category.forEach((category, services) => {
  // Display category header
  services.forEach(service => {
    // Display service name
    service.steps.forEach(step => {
      // Display step with assigned staff:
      // - Step name and description
      // - Assigned staff badge/tag
      // - Start/End buttons if assigned to current user
    });
  });
});
```

### Example Frontend Usage
```jsx
{currentJob.services_by_category && 
  currentJob.category_order.map(category => {
    const categoryServices = currentJob.services_by_category[category];
    return (
      <div key={category} className="service-category">
        <h3>{category}</h3>
        {categoryServices.map(service => (
          <div key={service.id} className="service-block">
            <h4>{service.name}</h4>
            {service.steps.map(step => (
              <div key={step.id} className="step-item">
                <div>{step.name}</div>
                {step.assigned_staff && (
                  <div className="assigned-staff">
                    <FiUser /> {step.assigned_staff.name}
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  })
}
```

## Step Assignment Logic

Steps are marked as `is_assigned_to_current_staff` if:
```javascript
assignment?.assigned_staff_id === current_staff_id
```

This comes from the `job_step_assignments` table which is populated when jobs are created and staff is assigned to service steps.

## Performance Considerations

- Fetches assigned staff details asynchronously for each step
- Uses Supabase batch queries where possible
- Maintains category grouping for optimized frontend rendering

## Backward Compatibility

- If no `category` is set on services, they appear under "Other"
- If no staff is assigned to a step, `assigned_staff` is `null`
- Both flat list (`services`) and grouped list (`services_by_category`) are provided for flexibility

## Testing Checklist

- [x] Service categories are fetched correctly
- [x] Steps are grouped by category
- [x] Staff assignments are retrieved and displayed
- [x] Current user's assigned steps show correctly
- [x] Empty assignments handled gracefully
- [ ] Frontend displays services by category
- [ ] Frontend shows assigned staff names
- [ ] Step timer works with assigned staff info
