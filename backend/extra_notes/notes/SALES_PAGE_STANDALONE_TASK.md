# Sales CRM Page - Standalone Implementation Task

## 📋 Overview

Build a **standalone Sales CRM module** that can be integrated into the main AutoModCRM system later. This is a complete, working application that handles lead management, assignment, tracking, and conversion.

---

## 🎯 Core Requirements

### 1. Leads Management
- Display list of leads from Meta & Google Ads
- Show: Name, Phone, Email, Location, Services, Source, Status, Assigned To, Date
- Filter by: Status, Source, Assigned To, Date Range
- Search by: Name, Phone, Email

### 2. Lead Assignment (Admin Only)
- Tier 1 (Admin) and Tier 2 (Area Manager) can assign leads
- Assign to: Tier 2, Tier 3, or Tier 4 team members
- Assignment interface with team member selection

### 3. Fresh Leads Protection
- Fresh leads (unassigned) cannot be edited
- Grouping views:
  - **By Location**: Group leads by location from Meta/Google data
  - **By Services**: Group leads by service category
- Visual indicator for fresh leads

### 4. Status & Comments
- Assigned person can update:
  - Lead status: "New", "Contacted", "Follow-up", "Qualified", "Converted", "Lost"
  - Add comments/notes
- Status history tracking
- Comment history with timestamps

### 5. Conversion Tracking
- When booking created with same mobile number as active lead → Mark as Conversion
- Mobile number validation during booking creation
- Link lead to booking and customer

### 6. Mobile Number Validation
- Validate format during booking creation
- Check for existing active leads with same number
- Show conversion notification if match found

---

## 🗄️ Database Tables Needed

### 1. `leads` Table
```sql
CREATE TABLE leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID, -- Can be NULL for standalone version
    
    -- Source
    source VARCHAR(50) NOT NULL, -- 'meta', 'google_ads', 'manual'
    source_campaign_id VARCHAR(255),
    source_ad_id VARCHAR(255),
    
    -- Contact Info
    name TEXT NOT NULL,
    phone VARCHAR(20) NOT NULL,
    email VARCHAR(255),
    location TEXT,
    address TEXT,
    
    -- Details
    services TEXT[],
    service_category VARCHAR(100),
    notes TEXT,
    
    -- Assignment
    assigned_to_user_id UUID,
    assigned_to_tier INTEGER,
    assigned_at TIMESTAMPTZ,
    assigned_by_user_id UUID,
    
    -- Status
    status VARCHAR(50) DEFAULT 'new',
    is_fresh BOOLEAN DEFAULT TRUE,
    is_active BOOLEAN DEFAULT TRUE,
    
    -- Conversion
    converted_to_booking_id UUID,
    converted_to_customer_id INTEGER,
    converted_at TIMESTAMPTZ,
    
    -- Timestamps
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    last_contacted_at TIMESTAMPTZ
);

CREATE INDEX idx_leads_phone ON leads(phone);
CREATE INDEX idx_leads_status ON leads(status);
CREATE INDEX idx_leads_assigned ON leads(assigned_to_user_id);
```

### 2. `lead_comments` Table
```sql
CREATE TABLE lead_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    comment TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);
```

### 3. `lead_status_history` Table
```sql
CREATE TABLE lead_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    old_status VARCHAR(50),
    new_status VARCHAR(50) NOT NULL,
    changed_by_user_id UUID NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);
```

### 4. `users` Table (Simplified for Standalone)
```sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    tier_level INTEGER NOT NULL, -- 1=Admin, 2=Area Manager, 3=Store Manager, 4=Sales Rep
    company_id UUID,
    created_at TIMESTAMPTZ DEFAULT now()
);
```

### 5. `bookings` Table (Simplified for Standalone)
```sql
CREATE TABLE bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID,
    customer_name TEXT NOT NULL,
    customer_phone VARCHAR(20) NOT NULL,
    customer_email VARCHAR(255),
    location TEXT,
    services TEXT[],
    date DATE,
    time_slot TIME,
    status VARCHAR(50) DEFAULT 'pending',
    lead_id UUID REFERENCES leads(id),
    created_at TIMESTAMPTZ DEFAULT now()
);
```

---

## 🔧 Backend Requirements

### Tech Stack
- Node.js + Express
- PostgreSQL (or Supabase)
- JWT Authentication (simple version)

### API Endpoints to Build

```
GET    /api/leads                    # Get all leads (with filters)
GET    /api/leads/grouped            # Get grouped leads (by location/services)
GET    /api/leads/:id                # Get single lead
POST   /api/leads                    # Create lead
PATCH  /api/leads/:id/assign         # Assign lead (Tier 1/2 only)
PATCH  /api/leads/:id/status         # Update status
POST   /api/leads/:id/comments       # Add comment
GET    /api/leads/:id/comments       # Get comments
GET    /api/leads/:id/history        # Get status history
POST   /api/bookings                 # Create booking (with conversion check)
GET    /api/users                    # Get users for assignment
```

### Key Functions to Implement

1. **Lead CRUD Operations**
   - Create, Read, Update, Delete leads
   - Filtering and searching
   - Grouping by location/services

2. **Assignment Logic**
   - Check user tier (only Tier 1/2 can assign)
   - Validate assignee tier (must be Tier 2, 3, or 4)
   - Update is_fresh to false on assignment

3. **Status Management**
   - Only assigned person can update status
   - Log status changes in history table
   - Update last_contacted_at when status is "contacted"

4. **Conversion Check**
   - On booking creation, check if phone matches active lead
   - If match: update lead status to "converted", link booking_id
   - Return conversion info in booking response

5. **Mobile Validation**
   - Validate phone format (E.164 or local format)
   - Check for duplicates
   - Return clear error messages

---

## 🎨 Frontend Requirements

### Tech Stack
- React (or your preferred framework)
- Modern UI library (Material-UI, Tailwind, etc.)
- Axios for API calls

### Pages/Components to Build

1. **Leads List Page**
   - Table/card view of all leads
   - Filters: Status, Source, Assigned To, Date
   - Search bar
   - Action buttons: View, Assign, Edit

2. **Lead Details Modal/Page**
   - Full lead information
   - Status dropdown (for assigned person)
   - Comments section (add/view)
   - Status history timeline
   - Assignment info

3. **Assignment Modal**
   - List of team members (Tier 2, 3, 4)
   - Select and assign button
   - Only visible to Tier 1/2

4. **Grouping View**
   - Toggle: "All Leads" / "Group by Location" / "Group by Services"
   - Visual grouping with headers
   - Fresh lead indicators

5. **Booking Form** (if needed)
   - Customer details
   - Mobile number input with validation
   - Services selection
   - Date/time selection
   - Conversion notification if lead found

### UI Requirements
- Responsive design (mobile, tablet, desktop)
- Clear visual indicators for:
  - Fresh leads (badge/color)
  - Status (color-coded badges)
  - Source (Meta/Google icons)
  - Assigned person
  - Converted status
- Loading states
- Error handling with user-friendly messages

---

## 🔐 Permission Rules

### Tier 1 (Admin)
- ✅ Create, read, update, delete leads
- ✅ Assign leads to anyone
- ✅ View all leads

### Tier 2 (Area Manager)
- ✅ Create, read, update leads
- ✅ Assign leads to Tier 2, 3, 4
- ✅ View all leads

### Tier 3 (Store Manager)
- ✅ Read leads
- ✅ Update status of assigned leads only
- ✅ Add comments to assigned leads only
- ❌ Cannot assign leads

### Tier 4 (Sales Rep)
- ✅ Read leads
- ✅ Update status of assigned leads only
- ✅ Add comments to assigned leads only
- ❌ Cannot assign leads

### Fresh Leads Protection
- ❌ Cannot edit fresh leads (is_fresh = true)
- ✅ Can only assign fresh leads
- ✅ After assignment, can edit

---

## 📝 Implementation Steps

### Phase 1: Setup
1. Set up database (PostgreSQL or Supabase)
2. Create all tables
3. Set up backend project (Node.js + Express)
4. Set up frontend project (React)
5. Basic authentication (JWT)

### Phase 2: Backend
1. Create lead model/controller
2. Implement CRUD endpoints
3. Implement assignment logic
4. Implement status/comment endpoints
5. Implement conversion check
6. Add authentication middleware
7. Add permission checks

### Phase 3: Frontend
1. Create leads list page
2. Create lead details modal
3. Create assignment modal
4. Create grouping views
5. Add filters and search
6. Add status/comment functionality
7. Create booking form (if needed)

### Phase 4: Integration
1. Connect frontend to backend
2. Test all flows
3. Add error handling
4. Polish UI/UX
5. Test permissions

### Phase 5: Testing
1. Test all CRUD operations
2. Test assignment workflow
3. Test status updates
4. Test conversion tracking
5. Test mobile validation
6. Test permissions for each tier

---

## ✅ Deliverables

1. **Working Backend**
   - All API endpoints functional
   - Database properly set up
   - Authentication working
   - Permission checks in place

2. **Working Frontend**
   - All pages/components functional
   - Responsive design
   - Error handling
   - Loading states

3. **Documentation**
   - API documentation
   - Database schema
   - Setup instructions
   - Integration guide for main codebase

4. **Test Data**
   - Sample leads (Meta & Google sources)
   - Sample users (all tiers)
   - Sample bookings

---

## 🔄 Integration Notes (For Later)

When integrating into main codebase:

1. **Database**
   - Merge tables into existing schema
   - Add foreign keys to existing `users`, `companies`, `bookings` tables
   - Update indexes

2. **Backend**
   - Move controllers to `car_crm_backend/controllers/tier1/leadsController.js`
   - Move routes to `car_crm_backend/routes/tier1/leads.js`
   - Integrate with existing auth middleware
   - Use existing tier permission system

3. **Frontend**
   - Move components to `car_crm/src/pages/tier1/Sales.jsx`
   - Integrate with existing API service
   - Use existing design system
   - Add to routing

4. **Booking Integration**
   - Update existing booking controller to call conversion check
   - Link to existing booking system

---

## 📊 Sample Data Structure

### Sample Lead
```json
{
  "id": "uuid",
  "source": "meta",
  "name": "John Doe",
  "phone": "+1234567890",
  "email": "john@example.com",
  "location": "New York",
  "services": ["tinting", "detailing"],
  "status": "new",
  "is_fresh": true,
  "created_at": "2024-01-15T10:00:00Z"
}
```

### Sample User
```json
{
  "id": "uuid",
  "name": "Admin User",
  "email": "admin@example.com",
  "tier_level": 1
}
```

---

## 🎯 Success Criteria

The module is complete when:
- ✅ All leads can be viewed, created, updated
- ✅ Leads can be assigned by Tier 1/2
- ✅ Fresh leads are protected from editing
- ✅ Grouping by location/services works
- ✅ Status and comments can be updated by assigned person
- ✅ Conversion tracking works when booking is created
- ✅ Mobile number validation works
- ✅ All permissions are enforced correctly
- ✅ UI is responsive and user-friendly
- ✅ All error cases are handled

---

**Build it as a standalone application first, then we'll integrate it into the main codebase with necessary adjustments.**


