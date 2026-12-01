# 🎯 Tier 1 Admin Backend - Complete Implementation Guide

## Overview

The Tier 1 Admin backend provides **full CRUD access** to all company modules for administrators. Tier 1 users have complete control over their company's operations except for system-critical settings reserved for Tier 0.

---

## 🚀 Quick Start

### Prerequisites
- Node.js v16+ installed
- PostgreSQL database running
- Backend server running on `http://localhost:5000/api`
- Frontend running on `http://localhost:5173`

### Installation

1. **Database Setup** (if not already done):
```bash
cd car-crm-backend
# Run the database schema
psql -U postgres -d your_database -f database_schema_with_tiers.sql
```

2. **Install Dependencies**:
```bash
npm install
```

3. **Start Backend**:
```bash
npm run dev
```

---

## 📋 API Endpoints

### Base URL: `/tier1`

All Tier 1 endpoints require:
- Authentication token in header: `Authorization: Bearer <token>`
- User must be Tier 1 (tier_level = 1)
- User must have appropriate permissions for the module

---

## 🔐 Authentication

All routes are protected with:
```javascript
authenticateToken    // Verifies JWT token
requirePermission    // Checks tier_level and module permissions
```

Example API call:
```javascript
const token = localStorage.getItem('token');
const response = await axios.get('http://localhost:5000/tier1/invoices', {
  headers: { Authorization: `Bearer ${token}` }
});
```

---

## 📦 Modules & Endpoints

### 1. **Invoices Module** (`/tier1/invoices`)

#### Get All Invoices
```http
GET /tier1/invoices
Query Params:
  - status: draft|sent|paid|overdue|cancelled
  - start_date: YYYY-MM-DD
  - end_date: YYYY-MM-DD
  - customer_id: UUID

Response:
{
  "success": true,
  "count": 25,
  "invoices": [...]
}
```

#### Get Invoice by ID
```http
GET /tier1/invoices/:id

Response:
{
  "success": true,
  "invoice": {
    "id": "uuid",
    "invoice_number": "INV-000001",
    "customer": {...},
    "invoice_items": [...]
  }
}
```

#### Create Invoice
```http
POST /tier1/invoices
Body:
{
  "customer_id": "uuid",
  "job_id": "uuid",
  "total_amount": 15000,
  "due_date": "2025-11-15",
  "status": "draft"
}

Response:
{
  "success": true,
  "message": "Invoice created successfully",
  "invoice": {...}
}
```

#### Update Invoice
```http
PATCH /tier1/invoices/:id
Body:
{
  "status": "paid",
  "paid_amount": 15000
}
```

#### Delete Invoice
```http
DELETE /tier1/invoices/:id
```

#### Get Invoice Statistics
```http
GET /tier1/invoices/stats

Response:
{
  "success": true,
  "stats": {
    "total": 100,
    "draft": 10,
    "paid": 75,
    "overdue": 5,
    "total_revenue": 1500000,
    "total_paid": 1200000,
    "total_pending": 300000
  }
}
```

---

### 2. **Inventory Module** (`/tier1/inventory`)

#### Get All Inventory
```http
GET /tier1/inventory
Query Params:
  - location_id: UUID
  - category: film|coating|tool|chemical|accessory
  - low_stock: true|false
```

#### Create Inventory Item
```http
POST /tier1/inventory
Body:
{
  "item_name": "PPF Film Roll",
  "sku_code": "PPF-001",
  "category": "film",
  "current_stock": 100,
  "minimum_stock_level": 20,
  "unit_price": 500,
  "location_id": "uuid"
}
```

#### Adjust Stock
```http
POST /tier1/inventory/:id/adjust-stock
Body:
{
  "quantity": 50,
  "type": "add",  // or "remove"
  "notes": "Received new shipment"
}
```

#### Get Low Stock Alerts
```http
GET /tier1/inventory/low-stock

Response:
{
  "success": true,
  "count": 5,
  "items": [...]
}
```

---

### 3. **Reports Module** (`/tier1/reports`)

#### Get All Reports
```http
GET /tier1/reports
Query Params:
  - type: sales|jobs|staff_performance
  - status: completed|pending|failed
```

#### Generate Sales Report
```http
POST /tier1/reports/generate/sales
Body:
{
  "start_date": "2025-10-01",
  "end_date": "2025-10-31",
  "location_id": "uuid"  // optional
}

Response:
{
  "success": true,
  "report": {
    "id": "uuid",
    "report_type": "sales",
    "report_data": {
      "total_invoices": 50,
      "total_revenue": 750000,
      "total_paid": 600000,
      "by_status": {...}
    }
  }
}
```

#### Generate Jobs Report
```http
POST /tier1/reports/generate/jobs
Body:
{
  "start_date": "2025-10-01",
  "end_date": "2025-10-31",
  "location_id": "uuid"  // optional
}
```

#### Generate Staff Performance Report
```http
POST /tier1/reports/generate/staff-performance
Body:
{
  "start_date": "2025-10-01",
  "end_date": "2025-10-31",
  "location_id": "uuid"  // optional
}
```

---

### 4. **Analytics Module** (`/tier1/analytics`)

#### Get Dashboard Analytics
```http
GET /tier1/analytics/dashboard
Query Params:
  - period: 7|30|90  // days

Response:
{
  "success": true,
  "analytics": {
    "jobs": {
      "total": 150,
      "by_status": {...},
      "completion_rate": "85.50"
    },
    "revenue": {
      "total": 1500000,
      "paid": 1200000,
      "pending": 300000
    },
    "customers": {
      "total": 200,
      "new_this_period": 25
    },
    "staff": {
      "total": 50,
      "active": 45,
      "by_tier": {...}
    }
  }
}
```

#### Get Revenue Analytics
```http
GET /tier1/analytics/revenue
Query Params:
  - start_date: YYYY-MM-DD
  - end_date: YYYY-MM-DD
  - location_id: UUID
  - group_by: day|week|month

Response:
{
  "success": true,
  "analytics": {
    "summary": {...},
    "timeline": [
      {
        "date": "2025-10-01",
        "total_amount": 50000,
        "paid_amount": 40000,
        "pending_amount": 10000,
        "invoice_count": 5
      }
    ]
  }
}
```

#### Get Jobs Analytics
```http
GET /tier1/analytics/jobs
Query Params:
  - start_date, end_date, location_id
```

#### Get Customer Analytics
```http
GET /tier1/analytics/customers
Query Params:
  - period: 30  // days
```

#### Get Staff Performance Analytics
```http
GET /tier1/analytics/staff-performance
Query Params:
  - start_date, end_date, location_id
```

---

### 5. **Attendance Module** (`/tier1/attendance`)

#### Get All Attendance
```http
GET /tier1/attendance
Query Params:
  - date: YYYY-MM-DD
  - staff_id: UUID
  - location_id: UUID
  - status: present|absent|late|on_leave
```

#### Mark Attendance
```http
POST /tier1/attendance
Body:
{
  "staff_id": "uuid",
  "date": "2025-10-06",
  "status": "present",
  "check_in_time": "09:00:00",
  "check_out_time": "18:00:00",
  "location_id": "uuid",
  "notes": "On time"
}
```

#### Bulk Mark Attendance
```http
POST /tier1/attendance/bulk
Body:
{
  "attendance_records": [
    {
      "staff_id": "uuid1",
      "date": "2025-10-06",
      "status": "present"
    },
    {
      "staff_id": "uuid2",
      "date": "2025-10-06",
      "status": "absent"
    }
  ]
}
```

#### Get Attendance Statistics
```http
GET /tier1/attendance/stats
Query Params:
  - start_date, end_date, location_id

Response:
{
  "success": true,
  "stats": {
    "total_records": 500,
    "by_status": {
      "present": 450,
      "absent": 20,
      "late": 15,
      "on_leave": 10,
      "half_day": 5
    },
    "attendance_rate": "90.00",
    "unique_staff": 50
  }
}
```

#### Get Staff Attendance Summary
```http
GET /tier1/attendance/summary?staff_id=uuid&start_date=2025-10-01&end_date=2025-10-31
```

---

### 6. **Settings Module** (`/tier1/settings`)

#### Get All Settings
```http
GET /tier1/settings
```

#### Get Setting by Key
```http
GET /tier1/settings/:key
```

#### Create/Update Setting (Upsert)
```http
POST /tier1/settings
Body:
{
  "setting_key": "business_hours",
  "setting_value": "09:00-18:00",
  "category": "general",
  "description": "Business operating hours"
}
```

#### Get Settings by Category
```http
GET /tier1/settings/category/:category
Example: /tier1/settings/category/general
```

#### Bulk Update Settings
```http
POST /tier1/settings/bulk
Body:
{
  "settings": [
    {
      "setting_key": "tax_rate",
      "setting_value": "18"
    },
    {
      "setting_key": "currency",
      "setting_value": "INR"
    }
  ]
}
```

---

## 🎨 Frontend Integration

### Pages Created:

1. **Dashboard** (`/tier1/dashboard`)
   - Real-time analytics overview
   - Job statistics
   - Revenue summary
   - Staff distribution

2. **Customers** (`/tier1/customers`)
3. **Jobs** (`/tier1/jobs`)
4. **Schedule** (`/tier1/schedule`)
5. **Staff** (`/tier1/staff`)
6. **Attendance** (`/tier1/attendance`)
7. **Inventory** (`/tier1/inventory`)
8. **Invoices & Billing** (`/tier1/invoices`)
9. **Reports** (`/tier1/reports`)
10. **Analytics** (`/tier1/analytics`)
11. **Performance** (`/tier1/performance`)
12. **Messages** (`/tier1/messages`)
13. **Notifications** (`/tier1/notifications`)
14. **Settings** (`/tier1/settings`)

### Layout Components:

- `Tier1Layout.jsx` - Main layout wrapper
- `Tier1Sidebar.jsx` - Sidebar navigation with all modules

### Accessing Frontend:
```
http://localhost:5173/tier1/dashboard
```

---

## 🔒 Permissions

Tier 1 users have **full CRUD access** to:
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
- ✅ Settings (except system-critical)

**Restrictions:**
- ❌ Cannot modify Tier 0 users
- ❌ Cannot access system-critical settings
- ❌ Cannot change their own tier level

---

## 🧪 Testing APIs

### Using cURL:

```bash
# Login to get token
curl -X POST http://localhost:5000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@company.com","password":"password123"}'

# Use token to access Tier 1 endpoint
curl -X GET http://localhost:5000/tier1/analytics/dashboard \
  -H "Authorization: Bearer YOUR_TOKEN_HERE"
```

### Using Postman:

1. Create a collection for Tier 1 APIs
2. Add `Authorization: Bearer {{token}}` to headers
3. Test all endpoints with appropriate permissions

---

## 📊 Database Tables Used

- `invoices` - Invoice records
- `invoice_items` - Line items for invoices
- `inventory_items` - Inventory stock
- `reports` - Generated reports
- `attendance` - Staff attendance records
- `settings` - Company settings
- `jobs` - Service jobs
- `customers` - Customer data
- `staff` - Staff members

---

## 🛠️ Troubleshooting

### Common Issues:

**1. 401 Unauthorized**
```
Solution: Check if token is valid and not expired
```

**2. 403 Permission Denied**
```
Solution: Verify user is Tier 1 and has required permissions
```

**3. 404 Not Found**
```
Solution: Ensure endpoints are correctly registered in server.js
```

**4. Company ID Missing**
```
Solution: Tier 1 users must have a company_id in their profile
```

---

## 📝 Example Usage

### Complete Flow Example:

```javascript
// 1. Login
const loginResponse = await axios.post('http://localhost:5000/auth/login', {
  email: 'admin@company.com',
  password: 'password123'
});

const token = loginResponse.data.token;

// 2. Get Dashboard Analytics
const analytics = await axios.get('http://localhost:5000/tier1/analytics/dashboard', {
  headers: { Authorization: `Bearer ${token}` }
});

console.log('Jobs:', analytics.data.analytics.jobs);
console.log('Revenue:', analytics.data.analytics.revenue);

// 3. Create Invoice
const invoice = await axios.post('http://localhost:5000/tier1/invoices', {
  customer_id: 'customer-uuid',
  job_id: 'job-uuid',
  total_amount: 25000,
  due_date: '2025-11-15'
}, {
  headers: { Authorization: `Bearer ${token}` }
});

// 4. Generate Report
const report = await axios.post('http://localhost:5000/tier1/reports/generate/sales', {
  start_date: '2025-10-01',
  end_date: '2025-10-31'
}, {
  headers: { Authorization: `Bearer ${token}` }
});
```

---

## 🚀 Deployment Notes

### Production Checklist:
- [ ] Update CORS settings in `server.js`
- [ ] Set proper `JWT_SECRET` in environment
- [ ] Configure database connection strings
- [ ] Enable SSL/HTTPS
- [ ] Set up rate limiting appropriately
- [ ] Configure logging and monitoring
- [ ] Test all API endpoints
- [ ] Verify permission checks

---

## 📧 Support

For issues or questions:
- Check documentation
- Review error logs
- Test with Postman
- Verify database permissions

---

**Last Updated:** October 6, 2025  
**Version:** 1.0.0  
**Tier:** 1 (Admin)

