# 🎯 Tier-Based Access Control System

## Overview

This AutoModCRM system implements a **6-tier role-based access control (RBAC)** system to manage user permissions and data access across different organizational levels.

---

## 📊 Tier Hierarchy

```
┌─────────────────────────────────────────────────────────────┐
│  TIER 0: Superadmin (Development Team)                      │
│  └─► Full system access, can modify everything              │
└─────────────────────────────────────────────────────────────┘
                           │
┌─────────────────────────────────────────────────────────────┐
│  TIER 1: Admin (4-5 Members)                                │
│  └─► Complete CRUD operations on all modules                │
└─────────────────────────────────────────────────────────────┘
                           │
┌─────────────────────────────────────────────────────────────┐
│  TIER 2: Area Manager                                       │
│  └─► All locations access, read-only for financials/sales   │
└─────────────────────────────────────────────────────────────┘
                           │
┌─────────────────────────────────────────────────────────────┐
│  TIER 3: Store Manager                                      │
│  └─► Same as Tier 2, limited to assigned store only         │
└─────────────────────────────────────────────────────────────┘
                           │
┌─────────────────────────────────────────────────────────────┐
│  TIER 4: Sales Representative                               │
│  └─► Job creation, customer portal, sales portal access     │
└─────────────────────────────────────────────────────────────┘
                           │
┌─────────────────────────────────────────────────────────────┐
│  TIER 5: Operations Staff (Driver, Tinter, Cutter, etc.)   │
│  └─► Attendance marking, assigned job updates only          │
└─────────────────────────────────────────────────────────────┘
```

---

## 🔑 Detailed Tier Permissions

### TIER 0: Superadmin
**Members:** Development team and system administrators  
**Max Members:** 10  
**Scope:** Global

#### Full Access To:
- ✅ All modules (100% access)
- ✅ System settings and configurations
- ✅ User tier management
- ✅ Database administration
- ✅ All locations and stores
- ✅ Audit logs and system health

#### Key Features:
- Can create/modify/delete any user of any tier
- Access to system-critical settings
- Can override any permission
- Full audit trail access

---

### TIER 1: Admin
**Members:** 4-5 key administrators  
**Max Members:** 5  
**Scope:** All locations

#### Full CRUD Access To:
- ✅ Users (except Tier 0)
- ✅ Customers
- ✅ Staff (except Tier 0)
- ✅ Jobs
- ✅ Invoices
- ✅ Inventory
- ✅ Reports
- ✅ Analytics
- ✅ Sales
- ✅ Financials
- ✅ Attendance

#### Restrictions:
- ❌ Cannot modify Tier 0 users
- ❌ Cannot access system-critical settings
- ❌ Cannot change their own tier

---

### TIER 2: Area Manager
**Members:** Regional managers  
**Max Members:** Unlimited  
**Scope:** All locations

#### Can Create/Read/Update/Delete:
- ✅ Customers (all locations)
- ✅ Staff (except Tier 0, 1)
- ✅ Jobs (all locations)
- ✅ Inventory (all locations)
- ✅ Attendance (all locations)

#### Read-Only Access:
- 👁️ Invoices (all locations)
- 👁️ Sales data (all locations)
- 👁️ Financial reports (all locations)
- 👁️ Analytics (all locations)
- 👁️ Reports

#### Restrictions:
- ❌ Cannot update/delete invoices
- ❌ Cannot update/delete sales records
- ❌ Cannot modify financial data
- ❌ Cannot modify system settings

---

### TIER 3: Store Manager
**Members:** Individual store managers  
**Max Members:** Unlimited  
**Scope:** Assigned store only

#### Same as Tier 2, BUT:
- ✅ Limited to their assigned store location
- ✅ Can manage staff in their store
- ✅ Can handle jobs in their store
- ✅ Can view financials for their store only

#### Examples:
```sql
-- Store Manager at Store ID 5 can:
SELECT * FROM Jobs WHERE location_id = 5;  -- ✅ Yes
SELECT * FROM Jobs WHERE location_id = 3;  -- ❌ No
```

---

### TIER 4: Sales Representative
**Members:** Sales team  
**Max Members:** Unlimited  
**Scope:** Own location only

#### Can Do:
- ✅ Create jobs
- ✅ Update job progress
- ✅ Create/update customers
- ✅ Access customer portal
- ✅ Access sales portal
- ✅ Receive job progress notifications
- ✅ View sales data (own location)
- ✅ Mark own attendance

#### Cannot Do:
- ❌ Delete jobs or customers
- ❌ Access financial data
- ❌ Manage staff
- ❌ Access other locations
- ❌ Modify inventory

---

### TIER 5: Operations Staff
**Members:** Technicians, drivers, support staff  
**Max Members:** Unlimited  
**Scope:** Assigned jobs and own records only

#### Expertise Tags:
- `driver`
- `tint_printer`
- `cutter`
- `cleaner`
- `technician`
- `installer`
- And more...

#### Can Do:
- ✅ Mark own attendance
- ✅ View assigned jobs
- ✅ Update status of assigned jobs
- ✅ View job details for assigned work
- ✅ Receive job assignment notifications

#### Cannot Do:
- ❌ View unassigned jobs
- ❌ Create jobs
- ❌ Delete jobs
- ❌ Access customer data
- ❌ Access financial data
- ❌ Manage other staff
- ❌ Modify attendance of others

---

## 🗄️ Database Schema

### Tiers Table
```sql
CREATE TABLE Tiers (
    id SERIAL PRIMARY KEY,
    tier_level INTEGER UNIQUE NOT NULL CHECK (tier_level BETWEEN 0 AND 5),
    tier_name VARCHAR(100) NOT NULL,
    tier_code VARCHAR(50) UNIQUE NOT NULL,
    description TEXT,
    max_members INTEGER,
    is_active BOOLEAN DEFAULT TRUE
);
```

### tier_permissions Table
```sql
CREATE TABLE tier_permissions (
    id SERIAL PRIMARY KEY,
    tier_level INTEGER REFERENCES Tiers(tier_level),
    module VARCHAR(100) NOT NULL,
    can_create BOOLEAN DEFAULT FALSE,
    can_read BOOLEAN DEFAULT FALSE,
    can_update BOOLEAN DEFAULT FALSE,
    can_delete BOOLEAN DEFAULT FALSE,
    additional_restrictions JSONB
);
```

### Updated Tables with Tier Support
- **Users**: Added `tier_level` column
- **Staff**: Added `tier_level` and `expertise_tags` columns
- **Profile**: Added `tier_level` and `assigned_locations` columns
- **Jobs**: Added `created_by_tier` column
- **Notifications**: Added `target_tier_levels` array

---

## 💻 Implementation in Backend

### 1. Middleware for Tier Checking

```javascript
// middleware/tierAuth.js
const checkTierPermission = (requiredTier, module, action) => {
  return async (req, res, next) => {
    const userTier = req.user.tier_level;
    
    // Check if user has permission
    const { data, error } = await supabase
      .from('tier_permissions')
      .select('*')
      .eq('tier_level', userTier)
      .eq('module', module)
      .single();
    
    if (error || !data) {
      return res.status(403).json({ error: 'Permission denied' });
    }
    
    // Check specific action
    const hasPermission = data[`can_${action}`];
    
    if (!hasPermission) {
      return res.status(403).json({ 
        error: `You don't have permission to ${action} ${module}` 
      });
    }
    
    // Store additional restrictions for use in route
    req.tierRestrictions = data.additional_restrictions;
    next();
  };
};

module.exports = { checkTierPermission };
```

### 2. Location-Based Filtering

```javascript
// middleware/locationFilter.js
const filterByLocation = async (req, res, next) => {
  const userTier = req.user.tier_level;
  const userLocationId = req.user.location_id;
  const assignedLocations = req.user.assigned_locations || [];
  
  // Tier 0-2: Access all locations
  if (userTier <= 2) {
    req.accessibleLocations = 'all';
  }
  // Tier 3-5: Limited to assigned locations
  else {
    req.accessibleLocations = assignedLocations.length > 0 
      ? assignedLocations 
      : [userLocationId];
  }
  
  next();
};
```

### 3. Example Route Implementation

```javascript
// routes/jobs.js
const express = require('express');
const router = express.Router();
const { checkTierPermission } = require('../middleware/tierAuth');
const { filterByLocation } = require('../middleware/locationFilter');

// Get all jobs (filtered by tier and location)
router.get('/', 
  checkTierPermission('jobs', 'read'),
  filterByLocation,
  async (req, res) => {
    let query = supabase.from('Jobs').select('*');
    
    // Apply location filter for Tier 3-5
    if (req.accessibleLocations !== 'all') {
      query = query.in('location_id', req.accessibleLocations);
    }
    
    // Tier 5: Only show assigned jobs
    if (req.user.tier_level === 5) {
      query = query.contains('assigned_staff_ids', [req.user.id]);
    }
    
    const { data, error } = await query;
    
    if (error) {
      return res.status(500).json({ error: error.message });
    }
    
    res.json(data);
  }
);

// Create job (Tier 1-4 only)
router.post('/',
  checkTierPermission('jobs', 'create'),
  filterByLocation,
  async (req, res) => {
    const jobData = {
      ...req.body,
      created_by: req.user.id,
      created_by_tier: req.user.tier_level,
      location_id: req.user.location_id
    };
    
    const { data, error } = await supabase
      .from('Jobs')
      .insert(jobData)
      .select()
      .single();
    
    if (error) {
      return res.status(500).json({ error: error.message });
    }
    
    res.status(201).json(data);
  }
);

// Update job status (Tier 5 can only update assigned jobs)
router.patch('/:id/status',
  checkTierPermission('jobs', 'update'),
  async (req, res) => {
    const { id } = req.params;
    const { status, progress } = req.body;
    
    // Tier 5: Verify they're assigned to this job
    if (req.user.tier_level === 5) {
      const { data: job } = await supabase
        .from('job_staff_assignments')
        .select('*')
        .eq('job_id', id)
        .eq('staff_id', req.user.id)
        .single();
      
      if (!job) {
        return res.status(403).json({ 
          error: 'You can only update jobs assigned to you' 
        });
      }
    }
    
    const { data, error } = await supabase
      .from('Jobs')
      .update({ status, progress })
      .eq('id', id)
      .select()
      .single();
    
    if (error) {
      return res.status(500).json({ error: error.message });
    }
    
    res.json(data);
  }
);

module.exports = router;
```

---

## 🎭 Use Cases

### Use Case 1: Store Manager Viewing Jobs

```sql
-- Store Manager (Tier 3) at Store 5
SELECT j.* 
FROM Jobs j
WHERE j.location_id = 5  -- Only their store
AND j.status IN ('pending', 'in_progress');
```

### Use Case 2: Operations Staff Viewing Assigned Jobs

```sql
-- Tinter (Tier 5) viewing their assigned jobs
SELECT j.*
FROM Jobs j
JOIN job_staff_assignments jsa ON j.id = jsa.job_id
WHERE jsa.staff_id = 42  -- Their ID
AND jsa.status = 'active';
```

### Use Case 3: Admin Creating New Staff

```javascript
// Admin (Tier 1) creating new staff member
POST /staff
{
  "first_name": "John",
  "last_name": "Doe",
  "tier_level": 5,  // Can assign any tier except 0
  "expertise_tags": ["tinter", "cutter"],
  "location_id": 3
}
```

### Use Case 4: Sales Rep Creating Job

```javascript
// Sales Rep (Tier 4) creating job
POST /jobs
{
  "customer_id": 123,
  "vehicle": "Toyota Camry 2020",
  "services": ["tinting", "detailing"],
  // location_id automatically set to their location
}
```

---

## 📋 Permission Matrix

| Module | T0 | T1 | T2 | T3 | T4 | T5 | Notes |
|--------|----|----|----|----|----|----|-------|
| **Users** | CRUD | CRUD* | - | - | - | - | *T1 can't modify T0 |
| **Customers** | CRUD | CRUD | CRUD | CRUD† | CRU | - | †Limited to store |
| **Staff** | CRUD | CRUD* | CRUD* | CRUD*† | - | - | *Can't modify higher tiers |
| **Jobs** | CRUD | CRUD | CRUD | CRUD† | CRU† | RU‡ | ‡Only assigned jobs |
| **Invoices** | CRUD | CRUD | R | R† | - | - | Read-only for T2-3 |
| **Sales** | CRUD | CRUD | R | R† | CRU† | - | |
| **Financials** | CRUD | CRUD | R | R† | - | - | |
| **Inventory** | CRUD | CRUD | CRUD | CRUD† | - | - | |
| **Attendance** | CRUD | CRUD | CRUD | CRUD† | CR | CR | Own only T4-5 |
| **Reports** | CRUD | CRUD | R | R† | R§ | - | §Sales only |
| **Settings** | CRUD | CRU | R | R | - | - | |

**Legend:**
- C = Create, R = Read, U = Update, D = Delete
- † = Limited to assigned location/store
- ‡ = Limited to assigned jobs only
- § = Limited to specific report types

---

## 🔒 Security Best Practices

### 1. Always Check Tier in Backend
```javascript
// ❌ BAD: Trusting frontend
if (req.body.tier_level === 1) { /* allow */ }

// ✅ GOOD: Checking database
const user = await getUserFromToken(req.token);
if (user.tier_level <= 1) { /* allow */ }
```

### 2. Log All Tier-Related Actions
```javascript
await supabase.from('user_activity_log').insert({
  user_id: req.user.id,
  tier_level: req.user.tier_level,
  action: 'update',
  module: 'jobs',
  record_id: jobId,
  old_values: oldJob,
  new_values: newJob
});
```

### 3. Prevent Tier Escalation
```javascript
// Prevent users from elevating their own tier
if (updates.tier_level && updates.tier_level < req.user.tier_level) {
  return res.status(403).json({ error: 'Cannot elevate your own tier' });
}
```

### 4. Validate Location Access
```javascript
// Ensure Tier 3-5 can't access other locations
if (req.user.tier_level >= 3) {
  if (!req.accessibleLocations.includes(req.body.location_id)) {
    return res.status(403).json({ error: 'Location access denied' });
  }
}
```

---

## 🚀 Quick Implementation Checklist

- [ ] Run `database_schema_with_tiers.sql` in Supabase
- [ ] Create middleware for tier checking
- [ ] Create middleware for location filtering
- [ ] Update all routes with tier checks
- [ ] Add tier validation to authentication
- [ ] Implement activity logging
- [ ] Test each tier's access thoroughly
- [ ] Create frontend role-based UI hiding
- [ ] Document tier changes for users
- [ ] Set up monitoring for permission violations

---

## 📚 Additional Resources

- **Schema File:** `database_schema_with_tiers.sql`
- **Seed Data:** `seed_data_with_tiers.sql`
- **API Examples:** See `examples/` directory
- **Frontend Integration:** See `FRONTEND_TIER_INTEGRATION.md`

---

**Last Updated:** October 4, 2025  
**Version:** 2.0.0 (with 6-tier system)

