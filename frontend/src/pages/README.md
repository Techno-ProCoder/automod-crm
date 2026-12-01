# Pages Directory Structure

This directory is organized by tier level for better code organization and access control.

## Folder Structure

```
pages/
├── tier0/          # Superadmin (Full system access)
├── tier1/          # Admin (Company-wide access)
├── tier2/          # Area Manager (Multi-location access)
├── tier3/          # Store Manager (Single location access)
├── tier4/          # Sales Representative (Sales focused)
├── tier5/          # Operations Staff (Job execution)
├── shared/         # Shared components across tiers
└── [legacy files]  # To be migrated to tier folders
```

## Tier System Overview

### Tier 0 - Superadmin
- **Access**: Full system access across all companies
- **Pages**: Dashboard, Companies, Locations, Users, Analytics, Audit Logs
- **Permissions**: Complete CRUD on all modules

### Tier 1 - Admin
- **Access**: Complete portal access within their company
- **Permissions**: Full CRUD operations on all modules (except system config)
- **Limitations**: Cannot modify Tier 0 users

### Tier 2 - Area Manager
- **Access**: All locations within the company
- **Permissions**: Read-only for financials and sales, full access to other areas
- **Limitations**: Cannot update/delete financial or sales data

### Tier 3 - Store Manager
- **Access**: Limited to their assigned store only
- **Permissions**: Same as Area Manager but location-scoped
- **Limitations**: Cannot access other locations

### Tier 4 - Sales Representative
- **Access**: Job creation, customer portal, sales portal
- **Permissions**: Create/update jobs and customers, view sales data
- **Limitations**: No access to financials, inventory, or staff management

### Tier 5 - Operations Staff
- **Access**: Attendance and assigned jobs only
- **Permissions**: Mark attendance, update job status for assigned tasks
- **Limitations**: Cannot create jobs or access other modules

## Database Schema Reference

See `car-crm-backend/database_schema_with_tiers.sql` for:
- Complete tier permissions table
- Helper functions for permission checking
- User accessible locations logic
- Tier-based views and queries

## Migration Plan

Legacy files in the root `pages/` directory should be:
1. Analyzed for tier-appropriate features
2. Refactored to match the new structure
3. Moved to appropriate tier folders
4. Updated with proper permission checks

### Legacy Files to Migrate:
- AdminDashboard.jsx → tier1/Dashboard.jsx
- Jobs.jsx → Needs tier-specific versions
- Staff.jsx → tier1/, tier2/, tier3/ versions
- Customers.jsx → Multiple tier versions
- Inventory.jsx → tier1/, tier2/, tier3/ versions
- Reports.jsx → Tier-specific reporting
- And more...

## Routing Structure

Routes should be organized by tier:

```javascript
// Example routing structure
<Route path="/tier0" element={<Tier0Layout />}>
  <Route path="dashboard" element={<Tier0Dashboard />} />
  <Route path="companies" element={<Companies />} />
  {/* ... more tier0 routes */}
</Route>

<Route path="/tier1" element={<Tier1Layout />}>
  <Route path="dashboard" element={<Tier1Dashboard />} />
  {/* ... tier1 routes */}
</Route>
```

## Best Practices

1. **Separation of Concerns**: Keep tier-specific logic in respective folders
2. **Shared Components**: Use `shared/` for common UI elements
3. **Permission Checks**: Always verify tier permissions server-side
4. **Consistent Naming**: Use descriptive names that indicate purpose
5. **Documentation**: Each tier folder should have a README.md

## Styling Guidelines

- Use Tailwind CSS for all styling
- Maintain consistent color schemes per tier
- Ensure responsive design for all components
- Use Lucide React for icons
- Follow accessibility best practices
