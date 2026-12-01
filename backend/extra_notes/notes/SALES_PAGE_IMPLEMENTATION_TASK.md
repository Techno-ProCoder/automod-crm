# Sales CRM Page - Complete Implementation Task

## 📋 Project Overview

This document outlines the complete task for building a fully functional **Sales CRM Page** for the AutoModCRM system. The page will handle lead management from Meta & Google Ads, lead assignment workflow, status tracking, comments, and conversion tracking through booking creation.

---

## 🎯 Requirements Summary

### Core Features Required:

1. **Leads List from Meta & Google Ads**
   - Display all leads imported from Meta and Google Ads
   - Show lead details: name, phone, email, location, services, source (Meta/Google), date received

2. **Admin Lead Assignment**
   - Tier 1 (Admin) and Tier 2 (Area Manager) can assign leads to team members
   - Team members can be Tier 2, Tier 3 (Store Manager), or Tier 4 (Sales Representative)
   - Assignment interface with dropdown/selection for team members

3. **Fresh Leads Protection**
   - Fresh leads (unassigned) should remain untouched before allocation
   - Grouping options:
     - **By Location**: Group leads based on location data from Meta/Google
     - **By Services**: Group leads based on services they're interested in
   - Fresh leads should be clearly marked and protected from accidental edits

4. **Lead Status & Comments Management**
   - Assigned person (Tier 2, Tier 3, Tier 4) can update:
     - Lead status (e.g., "New", "Contacted", "Follow-up", "Qualified", "Converted", "Lost")
     - Comments/notes on the lead
   - Status history tracking
   - Comment history with timestamps

5. **Conversion Tracking**
   - When a booking is created with the same mobile number as an active lead, it's considered a **Conversion**
   - Mobile number validation required during booking creation
   - Automatic conversion marking when booking is created
   - Link between leads and bookings

6. **Mobile Number Validation**
   - Validate mobile number format during booking creation
   - Check for existing active leads with the same mobile number
   - Prevent duplicate bookings for same lead (or handle appropriately)

---

## 🗄️ Database Schema Design

### New Tables Required:

#### 1. `leads` Table
```sql
CREATE TABLE leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    
    -- Lead Source Information
    source VARCHAR(50) NOT NULL, -- 'meta', 'google_ads', 'manual'
    source_campaign_id VARCHAR(255), -- Campaign ID from Meta/Google
    source_ad_id VARCHAR(255), -- Ad ID from Meta/Google
    source_form_id VARCHAR(255), -- Form ID if applicable
    
    -- Lead Contact Information
    name TEXT NOT NULL,
    phone VARCHAR(20) NOT NULL,
    email VARCHAR(255),
    location TEXT, -- Location from Meta/Google data
    address TEXT,
    
    -- Lead Details
    services TEXT[], -- Array of service IDs or names they're interested in
    service_category VARCHAR(100), -- Category grouping
    notes TEXT, -- Initial notes from form submission
    lead_score INTEGER DEFAULT 0, -- Optional: lead scoring
    
    -- Assignment Information
    assigned_to_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    assigned_to_tier INTEGER, -- Tier level of assigned person
    assigned_at TIMESTAMPTZ,
    assigned_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL, -- Who assigned it
    
    -- Status Tracking
    status VARCHAR(50) DEFAULT 'new', -- 'new', 'assigned', 'contacted', 'follow_up', 'qualified', 'converted', 'lost'
    is_fresh BOOLEAN DEFAULT TRUE, -- True if not yet assigned
    is_active BOOLEAN DEFAULT TRUE, -- False if converted or lost
    
    -- Conversion Tracking
    converted_to_booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL,
    converted_to_customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
    converted_at TIMESTAMPTZ,
    
    -- Metadata
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_contacted_at TIMESTAMPTZ,
    
    -- Indexes
    CONSTRAINT leads_phone_check CHECK (phone ~ '^\+?[1-9]\d{1,14}$') -- E.164 format validation
);

-- Indexes for performance
CREATE INDEX idx_leads_company ON leads(company_id);
CREATE INDEX idx_leads_phone ON leads(phone);
CREATE INDEX idx_leads_assigned_to ON leads(assigned_to_user_id);
CREATE INDEX idx_leads_status ON leads(status);
CREATE INDEX idx_leads_is_fresh ON leads(is_fresh);
CREATE INDEX idx_leads_source ON leads(source);
CREATE INDEX idx_leads_created_at ON leads(created_at DESC);
CREATE INDEX idx_leads_active ON leads(is_active) WHERE is_active = TRUE;
```

#### 2. `lead_comments` Table
```sql
CREATE TABLE lead_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    comment TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    
    -- Indexes
    CREATE INDEX idx_lead_comments_lead ON lead_comments(lead_id);
    CREATE INDEX idx_lead_comments_created ON lead_comments(created_at DESC);
);
```

#### 3. `lead_status_history` Table
```sql
CREATE TABLE lead_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    old_status VARCHAR(50),
    new_status VARCHAR(50) NOT NULL,
    changed_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    
    -- Indexes
    CREATE INDEX idx_lead_status_history_lead ON lead_status_history(lead_id);
    CREATE INDEX idx_lead_status_history_created ON lead_status_history(created_at DESC);
);
```

#### 4. Update `bookings` Table (if not exists)
```sql
-- Add lead_id reference to bookings table
ALTER TABLE bookings 
ADD COLUMN IF NOT EXISTS lead_id UUID REFERENCES leads(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_bookings_lead ON bookings(lead_id);
```

---

## 🔧 Backend Implementation Steps

### Step 1: Create Lead Controller
**File:** `car_crm_backend/controllers/tier1/leadsController.js`

**Required Functions:**

1. **`getAllLeads`** - Get all leads with filters
   - Filter by: status, assigned_to, source, location, service, date range
   - Support grouping by location or services
   - Only show fresh leads if not assigned
   - Tier-based access control

2. **`getLeadById`** - Get single lead with full details
   - Include comments, status history, assignment info

3. **`createLead`** - Create new lead (from Meta/Google import or manual)
   - Validate phone number format
   - Set is_fresh = true
   - Set source (meta/google_ads/manual)

4. **`assignLead`** - Assign lead to team member
   - Only Tier 1 and Tier 2 can assign
   - Validate assigned user is Tier 2, 3, or 4
   - Update is_fresh = false
   - Log assignment in status history
   - Set assigned_at timestamp

5. **`updateLeadStatus`** - Update lead status
   - Only assigned person can update
   - Log status change in history
   - Update last_contacted_at if status is "contacted"

6. **`addLeadComment`** - Add comment to lead
   - Only assigned person can add comments
   - Store with user_id and timestamp

7. **`getLeadComments`** - Get all comments for a lead

8. **`getLeadStatusHistory`** - Get status change history

9. **`checkConversion`** - Check if booking should mark lead as converted
   - Called during booking creation
   - Match by mobile number
   - Only match active leads
   - Update lead status to "converted"
   - Link booking_id and customer_id

10. **`getLeadsByGrouping`** - Get leads grouped by location or services
    - For fresh leads display
    - Grouping options: location, services

### Step 2: Create Lead Routes
**File:** `car_crm_backend/routes/tier1/leads.js`

**Routes:**
```javascript
GET    /api/tier1/leads                    // Get all leads (with filters)
GET    /api/tier1/leads/grouped            // Get leads grouped by location/services
GET    /api/tier1/leads/:id                // Get single lead
POST   /api/tier1/leads                    // Create new lead
PATCH  /api/tier1/leads/:id/assign         // Assign lead (Tier 1/2 only)
PATCH  /api/tier1/leads/:id/status         // Update status (assigned person only)
POST   /api/tier1/leads/:id/comments       // Add comment (assigned person only)
GET    /api/tier1/leads/:id/comments       // Get comments
GET    /api/tier1/leads/:id/history        // Get status history
POST   /api/tier1/leads/check-conversion   // Check conversion (called from booking)
```

### Step 3: Update Booking Controller
**File:** `car_crm_backend/controllers/tier1/scheduleController.js`

**Modifications:**
- In `createBooking` function:
  1. Validate mobile number format (E.164 or local format)
  2. After creating booking, call `checkConversion` from leadsController
  3. If lead found with same mobile number:
     - Mark lead as converted
     - Link booking_id to lead
     - Link customer_id to lead

**Mobile Number Validation:**
```javascript
// Validate phone number format
const validatePhoneNumber = (phone) => {
  // E.164 format: +[country code][number]
  const e164Regex = /^\+[1-9]\d{1,14}$/;
  // Or local format (adjust based on your country)
  const localRegex = /^[0-9]{10,15}$/;
  
  return e164Regex.test(phone) || localRegex.test(phone);
};
```

### Step 4: Update Server Routes
**File:** `car_crm_backend/server.js`

Add:
```javascript
const tier1LeadsRoute = require("./routes/tier1/leads");
app.use("/api/tier1/leads", tier1LeadsRoute);

// Also add for Tier 2 (they can assign leads)
app.use("/api/tier2/leads", tier1LeadsRoute);

// Tier 3 and Tier 4 can view and update their assigned leads
app.use("/api/tier3/leads", tier1LeadsRoute);
app.use("/api/tier4/leads", tier1LeadsRoute);
```

### Step 5: Add Tier Permissions
**File:** SQL Migration or Supabase Dashboard

```sql
-- Add lead management permissions
INSERT INTO tier_permissions (tier_level, company_id, module, can_create, can_read, can_update, can_delete)
VALUES
  (1, NULL, 'leads', TRUE, TRUE, TRUE, TRUE),  -- Tier 1: Full access
  (2, NULL, 'leads', TRUE, TRUE, TRUE, FALSE), -- Tier 2: Can assign, can't delete
  (3, NULL, 'leads', FALSE, TRUE, TRUE, FALSE), -- Tier 3: Can update assigned leads
  (4, NULL, 'leads', FALSE, TRUE, TRUE, FALSE); -- Tier 4: Can update assigned leads
```

---

## 🎨 Frontend Implementation Steps

### Step 1: Create Sales Page Component
**File:** `car_crm/src/pages/tier1/Sales.jsx` (and tier2, tier3, tier4 versions)

**Key Features:**
1. **Leads Table/List View**
   - Columns: Name, Phone, Email, Location, Services, Source, Status, Assigned To, Date, Actions
   - Filtering: Status, Source, Assigned To, Date Range
   - Sorting: By date, status, name
   - Search: By name, phone, email

2. **Grouping View** (for fresh leads)
   - Toggle between "All Leads" and "Grouped View"
   - Group by Location: Show leads grouped by location
   - Group by Services: Show leads grouped by service category
   - Visual indicators for fresh leads (badge/color)

3. **Lead Assignment Modal**
   - Show list of available team members (Tier 2, 3, 4)
   - Filter by location if needed
   - Assign button with confirmation

4. **Lead Details Modal/Page**
   - Show full lead information
   - Status dropdown (for assigned person)
   - Comments section (add/view comments)
   - Status history timeline
   - Assignment information
   - Conversion information (if converted)

5. **Status Update Interface**
   - Dropdown with status options
   - Save button
   - Show status history

6. **Comments Interface**
   - Text area for new comment
   - List of existing comments with timestamps and user names
   - Only show for assigned person

### Step 2: Create Lead Components
**Files:**
- `car_crm/src/components/leads/LeadsTable.jsx` - Main leads table
- `car_crm/src/components/leads/LeadCard.jsx` - Card view for leads
- `car_crm/src/components/leads/LeadDetailsModal.jsx` - Lead details modal
- `car_crm/src/components/leads/AssignLeadModal.jsx` - Assignment modal
- `car_crm/src/components/leads/LeadStatusDropdown.jsx` - Status selector
- `car_crm/src/components/leads/LeadComments.jsx` - Comments component
- `car_crm/src/components/leads/LeadGroupingView.jsx` - Grouped view

### Step 3: Create API Service Functions
**File:** `car_crm/src/services/api.js`

Add to existing API:
```javascript
// Leads API
export const leadsAPI = {
  // Get all leads
  getAll: async (filters = {}) => {
    const response = await api.get('/tier1/leads', { params: filters });
    return response.data;
  },

  // Get grouped leads
  getGrouped: async (groupBy = 'location') => {
    const response = await api.get('/tier1/leads/grouped', { 
      params: { group_by: groupBy } 
    });
    return response.data;
  },

  // Get single lead
  getById: async (leadId) => {
    const response = await api.get(`/tier1/leads/${leadId}`);
    return response.data;
  },

  // Create lead
  create: async (leadData) => {
    const response = await api.post('/tier1/leads', leadData);
    return response.data;
  },

  // Assign lead
  assign: async (leadId, userId) => {
    const response = await api.patch(`/tier1/leads/${leadId}/assign`, {
      assigned_to_user_id: userId
    });
    return response.data;
  },

  // Update status
  updateStatus: async (leadId, status, notes) => {
    const response = await api.patch(`/tier1/leads/${leadId}/status`, {
      status,
      notes
    });
    return response.data;
  },

  // Add comment
  addComment: async (leadId, comment) => {
    const response = await api.post(`/tier1/leads/${leadId}/comments`, {
      comment
    });
    return response.data;
  },

  // Get comments
  getComments: async (leadId) => {
    const response = await api.get(`/tier1/leads/${leadId}/comments`);
    return response.data;
  },

  // Get status history
  getStatusHistory: async (leadId) => {
    const response = await api.get(`/tier1/leads/${leadId}/history`);
    return response.data;
  }
};
```

### Step 4: Update Booking Form
**File:** `car_crm/src/components/forms/BookingForm.jsx`

**Modifications:**
1. Add mobile number validation before submission
2. After successful booking creation, check for lead conversion
3. Show notification if lead was converted
4. Display linked lead information if available

**Mobile Validation:**
```javascript
const validateMobileNumber = (phone) => {
  // Remove spaces and special characters for validation
  const cleaned = phone.replace(/[\s\-\(\)]/g, '');
  
  // E.164 format: +[country code][number] (max 15 digits after +)
  const e164Regex = /^\+[1-9]\d{1,14}$/;
  
  // Local format (10-15 digits)
  const localRegex = /^[0-9]{10,15}$/;
  
  return e164Regex.test(cleaned) || localRegex.test(cleaned);
};
```

### Step 5: Add Navigation/Routing
**File:** Update routing files to include Sales page

Add route:
```javascript
<Route path="/tier1/sales" element={<Sales />} />
<Route path="/tier2/sales" element={<Sales />} />
<Route path="/tier3/sales" element={<Sales />} />
<Route path="/tier4/sales" element={<Sales />} />
```

### Step 6: Update Sidebar/Navigation
Add "Sales" or "Leads" menu item to navigation for appropriate tiers.

---

## 🔄 Integration with Existing Systems

### 1. Integration with Booking System
- When booking is created, automatically check for lead conversion
- Link booking to lead if mobile number matches
- Update lead status to "converted"

### 2. Integration with Customer System
- When lead is converted, link to customer record
- Pre-fill customer data from lead if creating new customer

### 3. Integration with Meta/Google Ads
- **Future:** Webhook endpoint to receive leads from Meta/Google
- **For Now:** Manual import or CSV upload functionality
- Store source information (campaign ID, ad ID, form ID)

### 4. Integration with Staff/Users System
- Use existing staff/users API to get list of assignable team members
- Filter by tier level (Tier 2, 3, 4 only)
- Show user names and locations

---

## 📝 API Endpoints Summary

### Leads Endpoints

| Method | Endpoint | Description | Access |
|--------|----------|-------------|--------|
| GET | `/api/tier1/leads` | Get all leads (with filters) | Tier 1, 2, 3, 4 |
| GET | `/api/tier1/leads/grouped` | Get grouped leads | Tier 1, 2 |
| GET | `/api/tier1/leads/:id` | Get single lead | Tier 1, 2, 3, 4 |
| POST | `/api/tier1/leads` | Create new lead | Tier 1, 2 |
| PATCH | `/api/tier1/leads/:id/assign` | Assign lead | Tier 1, 2 only |
| PATCH | `/api/tier1/leads/:id/status` | Update status | Assigned person only |
| POST | `/api/tier1/leads/:id/comments` | Add comment | Assigned person only |
| GET | `/api/tier1/leads/:id/comments` | Get comments | Tier 1, 2, 3, 4 |
| GET | `/api/tier1/leads/:id/history` | Get status history | Tier 1, 2, 3, 4 |
| POST | `/api/tier1/leads/check-conversion` | Check conversion | Internal (from booking) |

---

## ✅ Testing Checklist

### Backend Testing
- [ ] Create lead from Meta source
- [ ] Create lead from Google Ads source
- [ ] Create lead manually
- [ ] Get all leads with filters
- [ ] Get grouped leads (by location)
- [ ] Get grouped leads (by services)
- [ ] Assign lead (Tier 1)
- [ ] Assign lead (Tier 2)
- [ ] Try to assign lead (Tier 3) - should fail
- [ ] Update lead status (assigned person)
- [ ] Try to update status (non-assigned person) - should fail
- [ ] Add comment to lead
- [ ] Get lead comments
- [ ] Get status history
- [ ] Create booking with matching mobile number - should convert lead
- [ ] Create booking with non-matching mobile number - should not convert
- [ ] Mobile number validation (valid formats)
- [ ] Mobile number validation (invalid formats)

### Frontend Testing
- [ ] Display leads list
- [ ] Filter leads by status
- [ ] Filter leads by source
- [ ] Filter leads by assigned to
- [ ] Search leads by name/phone/email
- [ ] Group leads by location view
- [ ] Group leads by services view
- [ ] Open lead details modal
- [ ] Assign lead (Tier 1/2 only)
- [ ] Update lead status (assigned person)
- [ ] Add comment to lead
- [ ] View comments history
- [ ] View status history
- [ ] Create booking and verify conversion
- [ ] Mobile number validation in booking form
- [ ] Fresh leads protection (cannot edit before assignment)
- [ ] Responsive design (mobile/tablet/desktop)

### Integration Testing
- [ ] Lead creation → Assignment → Status update → Comment → Conversion flow
- [ ] Booking creation with lead conversion
- [ ] Multiple leads with same phone number handling
- [ ] Lead assignment to different tier levels
- [ ] Permission checks for all operations

---

## 🚀 Implementation Priority

### Phase 1: Core Functionality (Week 1)
1. Database schema creation
2. Backend lead controller (CRUD operations)
3. Basic frontend leads list page
4. Lead assignment functionality

### Phase 2: Status & Comments (Week 2)
1. Status update functionality
2. Comments system
3. Status history tracking
4. Lead details modal

### Phase 3: Grouping & Fresh Leads (Week 3)
1. Grouping by location
2. Grouping by services
3. Fresh leads protection
4. Visual indicators

### Phase 4: Conversion Tracking (Week 4)
1. Mobile number validation
2. Conversion checking in booking creation
3. Lead-to-booking linking
4. Conversion reporting

### Phase 5: Polish & Testing (Week 5)
1. UI/UX improvements
2. Error handling
3. Comprehensive testing
4. Documentation

---

## 📚 Reference Files in Codebase

### Backend Files to Reference:
- `car_crm_backend/controllers/customersController.js` - Customer CRUD patterns
- `car_crm_backend/controllers/tier1/scheduleController.js` - Booking creation patterns
- `car_crm_backend/middleware/auth.js` - Authentication and tier checking
- `car_crm_backend/controllers/tier1/staffController.js` - Staff/user management patterns

### Frontend Files to Reference:
- `car_crm/src/pages/tier1/Customers.jsx` - Table/list view patterns
- `car_crm/src/components/forms/BookingForm.jsx` - Form patterns and validation
- `car_crm/src/pages/tier1/Jobs.jsx` - Status management patterns
- `car_crm/src/services/api.js` - API service patterns

### Database Schema:
- `car_crm_backend/extra_notes/sql-free/database_schema_with_tiers.sql` - Database structure reference

---

## 🔐 Security Considerations

1. **Tier-Based Access Control**
   - Only Tier 1 and Tier 2 can assign leads
   - Only assigned person can update status and add comments
   - Tier 3 and Tier 4 can only see their assigned leads

2. **Data Validation**
   - Validate phone numbers before storing
   - Sanitize all user inputs
   - Validate tier levels before assignment

3. **Company Isolation**
   - All queries must filter by company_id
   - Users can only see leads from their company

4. **Fresh Leads Protection**
   - Prevent editing of fresh leads (is_fresh = true)
   - Only allow assignment, not status/comment updates

---

## 📊 UI/UX Guidelines

### Design Consistency
- Follow existing design patterns from other pages (Customers, Jobs, etc.)
- Use same color scheme and component library
- Maintain responsive design principles

### Key UI Elements
1. **Fresh Lead Badge**: Green/blue badge indicating "Fresh Lead"
2. **Status Badges**: Color-coded status indicators
3. **Source Icons**: Meta/Google icons for lead sources
4. **Assignment Indicator**: Show assigned person name/avatar
5. **Conversion Badge**: Show if lead is converted with booking link

### User Experience
- Clear visual distinction between fresh and assigned leads
- Easy-to-use assignment interface
- Quick status updates
- Comment threading for better communication
- Status history timeline for tracking

---

## 🐛 Error Handling

### Common Errors to Handle:
1. **Invalid Phone Number**: Show clear error message with format requirements
2. **Assignment Permission Denied**: Show message that only Tier 1/2 can assign
3. **Status Update Denied**: Show message that only assigned person can update
4. **Lead Not Found**: Handle 404 errors gracefully
5. **Duplicate Lead**: Handle cases where same phone number exists
6. **Network Errors**: Show retry options

---

## 📈 Future Enhancements (Optional)

1. **Lead Scoring**: Automatic lead scoring based on various factors
2. **Email Integration**: Send automated emails to leads
3. **SMS Integration**: Send SMS notifications
4. **Analytics Dashboard**: Lead conversion rates, source performance
5. **Bulk Import**: CSV/Excel import for leads
6. **Webhook Integration**: Real-time lead import from Meta/Google
7. **Lead Duplicate Detection**: Automatic duplicate detection
8. **Follow-up Reminders**: Automated reminders for follow-ups
9. **Lead Tags**: Custom tags for better organization
10. **Export Functionality**: Export leads to CSV/Excel

---

## 📞 Support & Questions

If you have questions during implementation:
1. Refer to existing codebase patterns
2. Check tier system documentation: `TIER_SYSTEM_GUIDE.md`
3. Review booking implementation: `BOOKING_FORM_IMPLEMENTATION_SUMMARY.md`
4. Check database schema: `database_schema_with_tiers.sql`

---

## ✅ Completion Criteria

The task is considered complete when:
- [ ] All database tables are created and migrated
- [ ] All backend endpoints are implemented and tested
- [ ] Frontend Sales page is fully functional
- [ ] Lead assignment workflow works correctly
- [ ] Status and comments system works
- [ ] Fresh leads grouping works (by location and services)
- [ ] Conversion tracking works when booking is created
- [ ] Mobile number validation works in booking form
- [ ] All tier-based permissions are enforced
- [ ] UI is responsive and matches design system
- [ ] All tests pass
- [ ] Documentation is complete

---

**Good luck with the implementation! 🚀**


