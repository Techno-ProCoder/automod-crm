# 🗂️ Database Entity Relationship Diagram

## Core System Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         AutoModCRM DATABASE                                 │
│                        35 Tables Overview                                │
└─────────────────────────────────────────────────────────────────────────┘

┌───────────────────────────────────────────────────────────────────────────────┐
│  CORE ENTITIES                                                                │
├───────────────────────────────────────────────────────────────────────────────┤
│                                                                               │
│   ┌─────────┐         ┌─────────────┐         ┌────────┐                   │
│   │  Users  │         │  Customers  │◄────────│ Profile│                   │
│   └─────────┘         └──────┬──────┘         └────┬───┘                   │
│                              │                      │                        │
│                              │                      │                        │
│                   ┌──────────┼──────────┐          │                        │
│                   │          │          │          │                        │
│                   ▼          ▼          ▼          ▼                        │
│            ┌──────────┐ ┌──────┐  ┌──────────┐ ┌────────┐                 │
│            │ Vehicles │ │ Jobs │  │ Invoices │ │ Staff  │                 │
│            └──────────┘ └───┬──┘  └──────────┘ └────┬───┘                 │
│                             │                         │                     │
│                             │                         │                     │
└─────────────────────────────┼─────────────────────────┼─────────────────────┘
                              │                         │
┌─────────────────────────────┼─────────────────────────┼─────────────────────┐
│  JOB MANAGEMENT             │                         │                     │
├─────────────────────────────┼─────────────────────────┼─────────────────────┤
│                             │                         │                     │
│                             ▼                         ▼                     │
│                    ┌────────────────┐      ┌─────────────────┐            │
│                    │ dashboard_jobs │      │ job_staff_      │            │
│                    └────────────────┘      │ assignments     │            │
│                                            └─────────────────┘            │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│  EMPLOYEE MANAGEMENT                                                        │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│       Staff ──────┬──────────────┬────────────────┐                        │
│                   │              │                │                        │
│                   ▼              ▼                ▼                        │
│            ┌────────────┐  ┌────────────┐  ┌──────────────┐              │
│            │ Attendance │  │ Evaluation │  │ employee_    │              │
│            └────────────┘  └────────────┘  │ performance  │              │
│                                            └──────────────┘              │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│  COMMUNICATION                                                              │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│       ┌──────────────┐              ┌────────────────┐                     │
│       │   Messages   │              │ Notifications  │                     │
│       └──────────────┘              └────────────────┘                     │
│       sender_id / receiver_id        user_id                               │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│  ANALYTICS & REPORTING                                                      │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│   ┌─────────┐  ┌────────┐  ┌────────────┐  ┌─────────────┐               │
│   │  KPIs   │  │ Alerts │  │  Stores    │  │   Reviews   │               │
│   └─────────┘  └────────┘  └─────┬──────┘  └─────────────┘               │
│                                   │                                         │
│                                   ▼                                         │
│                          ┌──────────────┐                                  │
│                          │Store_Ratings │                                  │
│                          └──────────────┘                                  │
│                                                                             │
│   ┌─────────┐          ┌──────────────────┐                               │
│   │ Reports │◄─────────│ Report_Schedule  │                               │
│   └─────────┘          └──────────────────┘                               │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│  SYSTEM CONFIGURATION                                                       │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│   ┌──────────┐  ┌─────────────────┐  ┌─────────┐  ┌──────────┐           │
│   │ Settings │  │ Media_Retention │  │  Forms  │  │ Schedule │           │
│   └──────────┘  └─────────────────┘  └─────────┘  └──────────┘           │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│  INVENTORY                                                                  │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│                      ┌──────────────────┐                                  │
│                      │ Inventory_Items  │                                  │
│                      └──────────────────┘                                  │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│  AUTHENTICATION                                                             │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│       ┌─────────┐                                                          │
│       │ Profile │                                                          │
│       └────┬────┘                                                          │
│            │                                                                │
│            ▼                                                                │
│    ┌──────────────────┐                                                    │
│    │ password_resets  │                                                    │
│    └──────────────────┘                                                    │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## Detailed Relationships

### Primary Flow: Customer Journey

```
Customer Registration
        │
        ▼
    Customer ──────► Profile (authentication)
        │
        ├──────────► Vehicles (add vehicle)
        │
        ▼
    Schedule Appointment
        │
        ▼
    Create Job
        │
        ├──────────► job_staff_assignments (assign technicians)
        ├──────────► dashboard_jobs (track progress)
        │
        ▼
    Complete Service
        │
        ├──────────► Evaluation (rate staff performance)
        │
        ▼
    Generate Invoice
        │
        ▼
    Payment & Review
```

### Staff Management Flow

```
Staff Onboarding
        │
        ▼
    Staff Record Created
        │
        ├──────────► Profile (login credentials)
        │
        ├──────────► Attendance (daily tracking)
        │
        ├──────────► job_staff_assignments (job assignments)
        │
        ├──────────► Evaluation (performance reviews)
        │
        └──────────► employee_performance (metrics aggregation)
```

### Job Lifecycle

```
Job Created
        │
        ▼
Status: scheduled ───► Status: pending ───► Status: in_progress
        │                      │                      │
        │                      │                      │
        ▼                      ▼                      ▼
    Schedule           job_staff_assignments    dashboard_jobs
                                                     │
                                                     ▼
                                         Track Progress/Delays
                                                     │
                                                     ▼
                                          Status: completed
                                                     │
                                                     ▼
                                            Create Invoice
                                                     │
                                                     ▼
                                            Payment Processing
```

---

## Table Relationships Matrix

### Strong Relationships (Foreign Keys)

| Parent Table | Child Table | Relationship | On Delete |
|--------------|-------------|--------------|-----------|
| Customers | Vehicles | 1:N | CASCADE |
| Customers | Jobs | 1:N | SET NULL |
| Customers | Invoices | 1:N | SET NULL |
| Customers | Profile | 1:1 | CASCADE |
| Jobs | dashboard_jobs | 1:1 | CASCADE |
| Jobs | job_staff_assignments | 1:N | CASCADE |
| Jobs | Invoices | 1:1 | SET NULL |
| Jobs | Evaluation | 1:N | SET NULL |
| Jobs | Jobs (parent) | 1:N | SET NULL |
| Staff | job_staff_assignments | 1:N | CASCADE |
| Staff | Attendance | 1:N | CASCADE |
| Staff | Evaluation | 1:N | CASCADE |
| Staff | employee_performance | 1:1 | CASCADE |
| Staff | Profile | 1:1 | CASCADE |
| Profile | password_resets | 1:N | CASCADE |
| Stores | Store_Ratings | 1:N | CASCADE |
| Stores | Reviews | 1:N | CASCADE |
| Reports | Report_Schedule | 1:N | CASCADE |

### Weak Relationships (References without FK)

| Table | Referenced By | Via Field |
|-------|---------------|-----------|
| Users | Messages | sender_id, receiver_id |
| Users | Notifications | user_id |
| Staff | Attendance | manager_id, approved_by |
| Invoices | | created_by |

---

## Data Flow Patterns

### 1. Real-time Dashboard

```
Jobs Table ──┐
             ├──► dashboard_jobs ──► Frontend Dashboard
job_staff   ──┤
assignments  ─┘
```

### 2. Performance Analytics

```
Staff ──┐
        ├──► employee_performance ──► Analytics Dashboard
Jobs ───┤
        │
Attendance ┘
```

### 3. Customer Communication

```
Jobs ──┐
       ├──► Notifications ──► Customer
       │
Status ┤
Changes┘
```

### 4. Inventory Management

```
Inventory_Items ──► Low Stock Check ──► Alerts ──► Notifications
```

---

## Index Strategy

### High-Priority Indexes (Already Created)

```sql
-- Lookup Indexes
idx_customers_email (Customers.email)
idx_customers_phone (Customers.phone)
idx_staff_email (Staff.email)
idx_vehicles_plate (Vehicles.plate)

-- Foreign Key Indexes
idx_jobs_customer (Jobs.customer_id)
idx_vehicles_customer (Vehicles.customer_id)
idx_jsa_job (job_staff_assignments.job_id)
idx_jsa_staff (job_staff_assignments.staff_id)

-- Status & Date Indexes
idx_jobs_status (Jobs.status)
idx_jobs_created_at (Jobs.created_at)
idx_notifications_created_at (Notifications.created_at)

-- Communication Indexes
idx_messages_sender (Messages.sender_id)
idx_messages_receiver (Messages.receiver_id)
idx_notifications_user (Notifications.user_id)
```

### Potential Additional Indexes

```sql
-- Composite Indexes for Complex Queries
CREATE INDEX idx_jobs_status_location ON Jobs(status, location_id);
CREATE INDEX idx_jobs_customer_status ON Jobs(customer_id, status);
CREATE INDEX idx_attendance_employee_date ON Attendance(employee_id, created_at);

-- Partial Indexes for Active Records
CREATE INDEX idx_active_jobs ON Jobs(status) WHERE status IN ('pending', 'in_progress');
CREATE INDEX idx_active_staff ON Staff(id) WHERE status = 'active';

-- JSONB Indexes for Fast Queries
CREATE INDEX idx_jobs_services ON Jobs USING GIN (services);
CREATE INDEX idx_jobs_stages ON Jobs USING GIN (stages);
```

---

## Views for Common Queries

### Active Jobs Summary
```sql
CREATE VIEW active_jobs_summary AS
SELECT 
    j.id,
    j.job_code,
    c.name as customer_name,
    j.vehicle,
    j.bay,
    j.status,
    j.progress,
    j.delayed,
    array_agg(s.first_name || ' ' || s.last_name) as assigned_staff
FROM Jobs j
JOIN Customers c ON j.customer_id = c.id
LEFT JOIN job_staff_assignments jsa ON j.id = jsa.job_id
LEFT JOIN Staff s ON jsa.staff_id = s.id
WHERE j.status IN ('pending', 'in_progress')
GROUP BY j.id, c.name;
```

### Employee Performance Dashboard
```sql
CREATE VIEW employee_dashboard AS
SELECT 
    s.id,
    s.first_name || ' ' || s.last_name as name,
    s.role,
    ep.jobs_completed,
    ep.quality_score,
    ep.reimage_rate,
    COUNT(DISTINCT jsa.job_id) as current_jobs,
    (SELECT in_time FROM Attendance WHERE employee_id = s.id ORDER BY created_at DESC LIMIT 1) as last_check_in
FROM Staff s
LEFT JOIN employee_performance ep ON s.id = ep.employee_id
LEFT JOIN job_staff_assignments jsa ON s.id = jsa.staff_id AND jsa.status = 'active'
WHERE s.status = 'active'
GROUP BY s.id, ep.jobs_completed, ep.quality_score, ep.reimage_rate;
```

---

## Legend

```
┌─────┐
│Table│     Individual Table
└─────┘

  ───►      One-to-Many Relationship

  ◄───►     Many-to-Many Relationship

  ──┐
    ├──►    Multiple Relationships from One Source
  ──┘
```

---

**Visual Reference Guide**  
**Last Updated:** October 4, 2025  
**Schema Version:** 1.0.0

