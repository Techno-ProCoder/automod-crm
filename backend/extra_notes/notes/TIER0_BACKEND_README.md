# Tier 0 Backend API Documentation

This document provides comprehensive information about the Tier 0 (Superadmin) backend API endpoints.

## Table of Contents
- [Setup](#setup)
- [Authentication](#authentication)
- [API Endpoints](#api-endpoints)
  - [Companies](#companies)
  - [Locations](#locations)
  - [User Management](#user-management)
  - [Analytics](#analytics)
  - [Audit Logs](#audit-logs)
  - [System Settings](#system-settings)

## Setup

### 1. Create Environment File

```bash
cp env.template .env
```

Then update the `.env` file with your Supabase credentials:

```env
SUPABASE_URL=your_supabase_url_here
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key_here
JWT_SECRET=your_super_secret_jwt_key_here
```

### 2. Set Up Database Schema

Run the database setup script:

```bash
npm run db:setup
```

This will guide you to run the `database_schema_with_tiers.sql` file in your Supabase SQL Editor.

**Manual Setup:**
1. Go to your Supabase Dashboard
2. Navigate to SQL Editor
3. Create a new query
4. Copy and paste the contents of `database_schema_with_tiers.sql`
5. Execute the query

### 3. Install Dependencies

```bash
npm install
```

### 4. Start the Server

```bash
# Development mode with auto-reload
npm run dev

# Production mode
npm start
```

The server will run on `http://localhost:5000/api`

## Authentication

All Tier 0 API endpoints require:
1. Valid JWT token in the Authorization header
2. User must have tier level 0 (Superadmin)

### Headers Required

```
Authorization: Bearer <your_jwt_token>
Content-Type: application/json
```

### Access Control

All Tier 0 routes are protected by:
- `protect` middleware: Validates JWT token
- `restrictTo(0)` middleware: Ensures user is Tier 0

## API Endpoints

### Companies

Base URL: `/tier0/companies`

#### Get All Companies
```http
GET /tier0/companies
```

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "name": "Company Name",
      "subdomain": "company-subdomain",
      "country_code": "US",
      "currency": "INR",
      "logo_url": "https://...",
      "is_active": true,
      "created_at": "2024-01-01T00:00:00Z",
      "updated_at": "2024-01-01T00:00:00Z",
      "locations": [{ "count": 5 }],
      "users": [{ "count": 12 }]
    }
  ],
  "count": 1
}
```

#### Get Company by ID
```http
GET /tier0/companies/:id
```

#### Create Company
```http
POST /tier0/companies
Content-Type: application/json

{
  "name": "New Company",
  "subdomain": "newco",
  "country_code": "US",
  "currency": "INR",
  "logo_url": "https://...",
  "is_active": true
}
```

#### Update Company
```http
PUT /tier0/companies/:id
Content-Type: application/json

{
  "name": "Updated Company Name",
  "is_active": false
}
```

#### Delete Company
```http
DELETE /tier0/companies/:id
```

#### Get Company Statistics
```http
GET /tier0/companies/:id/stats
```

**Response:**
```json
{
  "success": true,
  "data": {
    "locations": 5,
    "users": 12,
    "staff": 25,
    "jobs": 150,
    "customers": 75
  }
}
```

---

### Locations

Base URL: `/tier0/locations`

#### Get All Locations
```http
GET /tier0/locations
GET /tier0/locations?company_id=uuid
```

#### Get Location by ID
```http
GET /tier0/locations/:id
```

#### Create Location
```http
POST /tier0/locations
Content-Type: application/json

{
  "company_id": "uuid",
  "name": "Downtown Branch",
  "branch_code": "DT001",
  "address_json": {
    "street": "123 Main St",
    "city": "City",
    "state": "State",
    "zip": "12345"
  },
  "time_zone": "Asia/Kolkata",
  "bays_count": 3,
  "is_active": true
}
```

#### Update Location
```http
PUT /tier0/locations/:id
```

#### Delete Location
```http
DELETE /tier0/locations/:id
```

#### Get Location Statistics
```http
GET /tier0/locations/:id/stats
```

---

### User Management

Base URL: `/tier0/users`

#### Get All Users
```http
GET /tier0/users
GET /tier0/users?company_id=uuid&tier_level=1&status=active
```

**Query Parameters:**
- `company_id` (optional): Filter by company
- `tier_level` (optional): Filter by tier (0-5)
- `status` (optional): Filter by status (active/inactive)

#### Get All Staff
```http
GET /tier0/users/staff
GET /tier0/users/staff?company_id=uuid&location_id=uuid&tier_level=3
```

#### Get User by ID
```http
GET /tier0/users/:id
```

#### Create User
```http
POST /tier0/users
Content-Type: application/json

{
  "company_id": "uuid",
  "name": "John Doe",
  "email": "john@example.com",
  "tier_level": 1,
  "status": "active"
}
```

#### Update User
```http
PUT /tier0/users/:id
Content-Type: application/json

{
  "name": "John Smith",
  "tier_level": 2,
  "tier_change_reason": "Promoted to Area Manager"
}
```

#### Delete User
```http
DELETE /tier0/users/:id
```

#### Get User Statistics by Tier
```http
GET /tier0/users/stats/by-tier
```

**Response:**
```json
{
  "success": true,
  "data": {
    "total": 50,
    "active": 45,
    "inactive": 5,
    "by_tier": {
      "0": { "total": 2, "active": 2, "inactive": 0 },
      "1": { "total": 5, "active": 5, "inactive": 0 },
      "2": { "total": 8, "active": 7, "inactive": 1 },
      "3": { "total": 10, "active": 9, "inactive": 1 },
      "4": { "total": 12, "active": 11, "inactive": 1 },
      "5": { "total": 13, "active": 11, "inactive": 2 }
    }
  }
}
```

---

### Analytics

Base URL: `/tier0/analytics`

#### Get Dashboard Statistics
```http
GET /tier0/analytics/dashboard
```

**Response:**
```json
{
  "success": true,
  "data": {
    "companies": {
      "total": 10,
      "active": 9
    },
    "locations": 45,
    "users": 150,
    "staff": 300,
    "jobs": {
      "total": 5000,
      "active": 120,
      "by_status": {
        "pending": 30,
        "in_progress": 90,
        "completed": 4800,
        "cancelled": 80,
        "delayed": 0
      }
    },
    "customers": 2500
  }
}
```

#### Get Revenue Analytics
```http
GET /tier0/analytics/revenue
GET /tier0/analytics/revenue?start_date=2024-01-01&end_date=2024-12-31&company_id=uuid
```

**Response:**
```json
{
  "success": true,
  "data": {
    "total_revenue": 1250000.00,
    "paid_revenue": 1000000.00,
    "pending_revenue": 200000.00,
    "overdue_revenue": 50000.00,
    "invoice_count": 500,
    "by_status": {
      "draft": 10000.00,
      "sent": 100000.00,
      "partial": 90000.00,
      "paid": 1000000.00,
      "overdue": 50000.00,
      "cancelled": 0
    }
  }
}
```

#### Get Company Performance
```http
GET /tier0/analytics/company-performance
```

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "company_id": "uuid",
      "company_name": "Company A",
      "is_active": true,
      "locations": 10,
      "users": 50,
      "jobs": 1000,
      "total_revenue": 500000.00,
      "paid_revenue": 450000.00
    }
  ]
}
```

#### Get Location Rankings
```http
GET /tier0/analytics/location-rankings
GET /tier0/analytics/location-rankings?company_id=uuid&metric=revenue
```

**Query Parameters:**
- `metric`: `jobs` (default), `revenue`, or `staff`
- `company_id` (optional): Filter by company

#### Get User Activity Metrics
```http
GET /tier0/analytics/user-activity
GET /tier0/analytics/user-activity?start_date=2024-01-01&tier_level=1
```

---

### Audit Logs

Base URL: `/tier0/audit-logs`

#### Get Audit Logs
```http
GET /tier0/audit-logs
GET /tier0/audit-logs?user_id=123&activity_type=CREATE&module=companies&page=1&limit=50
```

**Query Parameters:**
- `user_id` (optional): Filter by user
- `company_id` (optional): Filter by company
- `location_id` (optional): Filter by location
- `activity_type` (optional): CREATE, UPDATE, DELETE, READ
- `module` (optional): Module name
- `tier_level` (optional): Filter by tier level
- `start_date` (optional): Start date (ISO 8601)
- `end_date` (optional): End date (ISO 8601)
- `page` (default: 1): Page number
- `limit` (default: 50): Items per page

#### Get Audit Log by ID
```http
GET /tier0/audit-logs/:id
```

#### Get Audit Log Statistics
```http
GET /tier0/audit-logs/stats
GET /tier0/audit-logs/stats?start_date=2024-01-01&company_id=uuid
```

#### Get Recent Activities
```http
GET /tier0/audit-logs/recent
GET /tier0/audit-logs/recent?limit=20&company_id=uuid
```

#### Export Audit Logs
```http
GET /tier0/audit-logs/export
GET /tier0/audit-logs/export?format=csv&start_date=2024-01-01
```

**Query Parameters:**
- `format`: `json` (default) or `csv`
- All filter parameters from Get Audit Logs

---

### System Settings

Base URL: `/tier0/system-settings`

#### Get All Settings
```http
GET /tier0/system-settings
GET /tier0/system-settings?company_id=uuid&type=general
```

#### Get Setting by ID
```http
GET /tier0/system-settings/:id
```

#### Create Setting
```http
POST /tier0/system-settings
Content-Type: application/json

{
  "company_id": "uuid",
  "title": "System Timeout",
  "content": "30 minutes",
  "type": "security",
  "is_active": true,
  "minimum_tier_to_edit": 0
}
```

#### Update Setting
```http
PUT /tier0/system-settings/:id
```

#### Delete Setting
```http
DELETE /tier0/system-settings/:id
```

#### Get All Tiers
```http
GET /tier0/system-settings/tiers
```

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "tier_level": 0,
      "tier_name": "Superadmin",
      "tier_code": "TIER0_SUPERADMIN",
      "description": "Development team and system administrators",
      "max_members": 10,
      "is_active": true
    }
  ]
}
```

#### Get Tier Permissions
```http
GET /tier0/system-settings/tier-permissions
GET /tier0/system-settings/tier-permissions?tier_level=1
```

#### Update Tier Permission
```http
PUT /tier0/system-settings/tier-permissions/:id
Content-Type: application/json

{
  "can_create": true,
  "can_read": true,
  "can_update": false,
  "can_delete": false,
  "additional_restrictions": {
    "scope": "own_location_only"
  }
}
```

---

## Error Responses

All endpoints return consistent error responses:

```json
{
  "success": false,
  "message": "Error message description"
}
```

### Common HTTP Status Codes

- `200 OK`: Successful GET request
- `201 Created`: Successful POST request
- `400 Bad Request`: Invalid request data
- `401 Unauthorized`: Missing or invalid authentication token
- `403 Forbidden`: Insufficient permissions (not Tier 0)
- `404 Not Found`: Resource not found
- `500 Internal Server Error`: Server error

---

## Activity Logging

All Tier 0 actions are automatically logged in the `user_activity_log` table with the following information:

- User ID
- Company ID
- Location ID (if applicable)
- Activity type (CREATE, UPDATE, DELETE, READ)
- Module name
- Action performed
- Old values (for updates/deletes)
- New values (for creates/updates)
- IP address
- User agent
- Tier level
- Timestamp

---

## Testing the API

### Using cURL

```bash
# Get all companies
curl -X GET http://localhost:5000/tier0/companies \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"

# Create a company
curl -X POST http://localhost:5000/tier0/companies \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Test Company",
    "subdomain": "testco",
    "currency": "INR"
  }'
```

### Using Postman

1. Create a new request
2. Set the Authorization header: `Bearer YOUR_JWT_TOKEN`
3. Set Content-Type header: `application/json`
4. Use the endpoint URL and method
5. Add request body (for POST/PUT requests)

---

## Database Schema Reference

### Key Tables

- `companies`: Top-level organization entities
- `locations`: Physical store/service locations
- `bays`: Service bays within locations
- `Users`: User accounts with tier assignments
- `Staff`: Employee management
- `tier_permissions`: Granular permissions per tier
- `user_activity_log`: Audit trail

### Tier System

- **Tier 0**: Superadmin - Full system access
- **Tier 1**: Admin - Complete CRUD within company
- **Tier 2**: Area Manager - Read-only financials, all locations
- **Tier 3**: Store Manager - Same as Tier 2, own location only
- **Tier 4**: Sales Rep - Job creation, customer portal
- **Tier 5**: Operations Staff - Attendance and assigned jobs

---

## Support

For issues or questions:
1. Check the database schema: `database_schema_with_tiers.sql`
2. Review authentication guide: `AUTHENTICATION_QUICKSTART.md`
3. Check tier system guide: `TIER_SYSTEM_GUIDE.md`

---

## Version History

- **v1.0.0** (2024): Initial Tier 0 backend implementation
  - Companies management
  - Locations management
  - User management
  - Analytics dashboard
  - Audit logging
  - System settings


