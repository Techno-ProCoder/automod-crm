# Tier Permissions Management Guide

## Overview

The tier permissions system has been updated to support **company-specific permissions** for tiers 1-5, while keeping tier 0 permissions global. This allows different companies to have customized permission configurations based on their specific needs.

## Key Changes

### 1. Database Schema Updates

- **`tier_permissions` table** now includes a `company_id` column:
  - `company_id = NULL` for **Tier 0** (global permissions for developers/superadmins)
  - `company_id = <UUID>` for **Tiers 1-5** (company-specific permissions)

### 2. Automatic Permission Creation

When a new company is created, default tier 1-5 permissions are automatically created through a database trigger:

```sql
CREATE TRIGGER after_company_insert_create_permissions
    AFTER INSERT ON companies
    FOR EACH ROW
    EXECUTE FUNCTION trigger_create_company_tier_permissions();
```

### 3. Permission Checking Logic

The middleware now checks permissions based on tier level:

- **Tier 0**: Checks global permissions (`company_id IS NULL`)
- **Tiers 1-5**: Checks company-specific permissions (`company_id = user's company`)

## Migration

To migrate an existing database, run:

```bash
psql -h <host> -U <user> -d <database> -f migrate-tier-permissions-company-specific.sql
```

This migration will:
1. Add `company_id` column to `tier_permissions`
2. Keep existing tier 0 permissions as global
3. Create company-specific permissions for all existing companies
4. Set up automatic permission creation for new companies

## API Endpoints (Tier 0 Only)

All endpoints require **Tier 0 authentication**.

### Get All Tier Permissions

```http
GET /tier0/tier-permissions
```

**Query Parameters:**
- `company_id` (optional): Filter by company
- `tier_level` (optional): Filter by tier level (0-5)

**Response:**
```json
{
  "success": true,
  "data": [...],
  "grouped": {
    "company_uuid": {
      "company_id": "uuid",
      "company_name": "Company Name",
      "tiers": {
        "tier_1": {
          "tier_level": 1,
          "tier_name": "Admin",
          "permissions": [...]
        }
      }
    }
  },
  "count": 50
}
```

### Get Company Tier Permissions

```http
GET /tier0/tier-permissions/company/:companyId/tier/:tierLevel
```

**Example:**
```http
GET /tier0/tier-permissions/company/123e4567-e89b-12d3-a456-426614174000/tier/1
```

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "tier_level": 1,
      "company_id": "123e4567-e89b-12d3-a456-426614174000",
      "module": "users",
      "can_create": true,
      "can_read": true,
      "can_update": true,
      "can_delete": true,
      "additional_restrictions": {
        "scope": "company",
        "cannot_modify": ["tier0"]
      }
    }
  ],
  "count": 13
}
```

### Update Single Permission

```http
PUT /tier0/tier-permissions/:id
```

**Request Body:**
```json
{
  "can_create": true,
  "can_read": true,
  "can_update": false,
  "can_delete": false,
  "additional_restrictions": {
    "scope": "company",
    "note": "Limited access"
  }
}
```

**Note:** Tier 0 global permissions **cannot be modified** (read-only).

### Bulk Update Permissions

```http
PUT /tier0/tier-permissions/company/:companyId/tier/:tierLevel/bulk
```

**Request Body:**
```json
{
  "permissions": [
    {
      "module": "users",
      "can_create": true,
      "can_read": true,
      "can_update": true,
      "can_delete": false,
      "additional_restrictions": {}
    },
    {
      "module": "jobs",
      "can_create": true,
      "can_read": true,
      "can_update": true,
      "can_delete": true,
      "additional_restrictions": {}
    }
  ]
}
```

**Response:**
```json
{
  "success": true,
  "message": "Bulk update completed. 2 permissions updated.",
  "data": {
    "updated": [...],
    "total": 2,
    "successful": 2,
    "failed": 0
  }
}
```

### Reset Company Permissions to Defaults

```http
POST /tier0/tier-permissions/company/:companyId/reset
```

This will:
1. Delete all existing tier 1-5 permissions for the company
2. Recreate default permissions using the `create_default_tier_permissions()` function

**Response:**
```json
{
  "success": true,
  "message": "Tier permissions reset to defaults for company: Acme Corp",
  "data": [...]
}
```

### Clone Permissions Between Companies

```http
POST /tier0/tier-permissions/clone
```

**Request Body:**
```json
{
  "source_company_id": "123e4567-e89b-12d3-a456-426614174000",
  "target_company_id": "987fcdeb-51a2-43e7-b890-123456789abc"
}
```

This is useful when:
- Setting up a new company similar to an existing one
- Standardizing permissions across multiple companies

**Response:**
```json
{
  "success": true,
  "message": "Cloned 52 permissions from Acme Corp to Beta Inc",
  "data": {
    "source_company": {
      "id": "123e4567-...",
      "name": "Acme Corp"
    },
    "target_company": {
      "id": "987fcdeb-...",
      "name": "Beta Inc"
    },
    "permissions": [...]
  }
}
```

### Get Available Modules

```http
GET /tier0/tier-permissions/modules
```

Returns a list of all available modules in the system.

**Response:**
```json
{
  "success": true,
  "data": [
    "analytics",
    "attendance",
    "customers",
    "financials",
    "inventory",
    "invoices",
    "jobs",
    "locations",
    "notifications",
    "reports",
    "sales",
    "schedule",
    "settings",
    "staff",
    "tier_permissions",
    "users"
  ],
  "count": 16
}
```

## Default Permissions Structure

### Tier 0 (Global - Developers/Superadmins)
- **Scope**: All companies
- **Access**: Full CRUD on all modules
- **Special**: Can manage tier permissions for all companies

### Tier 1 (Admin - Company Level)
- **Scope**: Own company only
- **Access**: Full CRUD on most modules
- **Restrictions**: Cannot modify Tier 0 users

### Tier 2 (Area Manager)
- **Scope**: All locations within company
- **Access**: Full CRUD except financials/sales (read-only)
- **Restrictions**: Cannot modify Tier 0 or Tier 1 users

### Tier 3 (Store Manager)
- **Scope**: Own location only
- **Access**: Same as Tier 2 but limited to own location
- **Restrictions**: Cannot modify Tier 0, 1, or 2 users

### Tier 4 (Sales Representative)
- **Scope**: Own location only
- **Access**: Can create/update jobs, customers, and sales records
- **Restrictions**: No delete access, no financial access

### Tier 5 (Operations Staff)
- **Scope**: Assigned jobs only
- **Access**: Can update assigned jobs and mark own attendance
- **Restrictions**: Cannot create jobs, minimal access

## Customization Examples

### Example 1: Allow Tier 3 to Delete Jobs

```http
PUT /tier0/tier-permissions/:id
```

```json
{
  "can_delete": true
}
```

### Example 2: Give Tier 4 Access to Financial Reports

Find the permission for Tier 4 + "financials" module, then:

```json
{
  "can_read": true,
  "additional_restrictions": {
    "scope": "own_location_only",
    "read_only": true,
    "reports_only": true
  }
}
```

### Example 3: Restrict Tier 1 from Certain Settings

```json
{
  "additional_restrictions": {
    "scope": "company",
    "restricted_settings": ["system_critical", "billing", "security"]
  }
}
```

## Database Functions

### `create_default_tier_permissions(p_company_id UUID)`

Creates default tier 1-5 permissions for a company.

**Usage:**
```sql
SELECT create_default_tier_permissions('123e4567-e89b-12d3-a456-426614174000');
```

### `check_user_permission(p_user_tier INTEGER, p_company_id UUID, p_module VARCHAR, p_action VARCHAR)`

Checks if a user has permission for an action.

**Usage:**
```sql
SELECT check_user_permission(1, '123e4567-...', 'jobs', 'create');
-- Returns: true or false
```

**Parameters:**
- `p_user_tier`: User's tier level (0-5)
- `p_company_id`: User's company UUID (ignored for tier 0)
- `p_module`: Module name (e.g., 'jobs', 'users')
- `p_action`: Action type ('create', 'read', 'update', 'delete')

## Security Considerations

1. **Tier 0 Protection**: Tier 0 global permissions are **read-only** and cannot be modified through the API
2. **Audit Logging**: All permission changes are logged in `user_activity_log`
3. **Company Isolation**: Tier 1-5 users can only access permissions for their own company
4. **Middleware Enforcement**: All routes use `requirePermission()` middleware to enforce permissions

## Troubleshooting

### Issue: User gets "No permissions found for module"

**Possible Causes:**
1. Company doesn't have permissions created
2. Database migration wasn't run
3. Company_id mismatch

**Solution:**
```sql
-- Check if permissions exist for company
SELECT * FROM tier_permissions WHERE company_id = '<company_uuid>';

-- If empty, create default permissions
SELECT create_default_tier_permissions('<company_uuid>');
```

### Issue: New company doesn't have permissions

**Check if trigger is active:**
```sql
SELECT * FROM pg_trigger 
WHERE tgname = 'after_company_insert_create_permissions';
```

**Manually create permissions:**
```sql
SELECT create_default_tier_permissions('<company_uuid>');
```

### Issue: Changes not taking effect

1. **Clear any caches** in your application
2. **Verify update was successful:**
   ```sql
   SELECT * FROM tier_permissions WHERE id = <permission_id>;
   ```
3. **Check user_activity_log** for errors:
   ```sql
   SELECT * FROM user_activity_log 
   WHERE module = 'tier_permissions' 
   ORDER BY created_at DESC 
   LIMIT 10;
   ```

## Best Practices

1. **Test Changes**: Always test permission changes in a development environment first
2. **Document Customizations**: Keep a record of why certain permissions were customized
3. **Use Cloning**: When setting up similar companies, clone permissions from a template company
4. **Regular Audits**: Periodically review and audit tier permissions
5. **Reset Carefully**: Resetting permissions to defaults will **delete all customizations**

## Frontend Integration

For frontend developers, here's a sample API call:

```javascript
// Get company tier permissions
async function getCompanyPermissions(companyId, tierLevel) {
  const response = await fetch(
    `/tier0/tier-permissions/company/${companyId}/tier/${tierLevel}`,
    {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    }
  );
  return response.json();
}

// Update permission
async function updatePermission(permissionId, updates) {
  const response = await fetch(
    `/tier0/tier-permissions/${permissionId}`,
    {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(updates)
    }
  );
  return response.json();
}
```

## Support

For issues or questions:
1. Check the audit logs: `SELECT * FROM user_activity_log WHERE module = 'tier_permissions'`
2. Verify database schema: Ensure migration was run successfully
3. Test with Tier 0 account: Confirm API endpoints are accessible

---

**Last Updated**: October 6, 2025  
**Version**: 2.0 (Company-Specific Permissions)

