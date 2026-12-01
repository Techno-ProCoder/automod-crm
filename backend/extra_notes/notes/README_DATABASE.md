# Database Schema Setup Guide

This guide will help you set up the complete database structure for the AutoModCRM Backend.

## Database Structure Overview

The database consists of **35 tables** organized into the following categories:

### 📋 Core Tables
- **Users** - Core user accounts
- **Customers** - Customer information and contact details
- **Staff** - Employee and staff management

### 💬 Messaging & Notifications
- **Messages** - Inter-user messaging
- **Notifications** - System notifications

### 🚗 Vehicle & Job Management
- **Vehicles** - Customer vehicle information
- **Jobs** - Service jobs and work orders
- **dashboard_jobs** - Dashboard view of active jobs
- **job_staff_assignments** - Staff assignments to jobs

### 💰 Financial
- **Invoices** - Billing and invoice management

### 👥 Employee Management
- **Evaluation** - Employee performance evaluations
- **Attendance** - Employee attendance tracking
- **employee_performance** - Performance metrics

### 🔐 Profile & Authentication
- **Profile** - User profile information
- **password_resets** - Password reset management

### 📦 Inventory
- **Inventory_Items** - Parts and inventory management

### ⚙️ System Configuration
- **Media_Retention** - Media retention policies
- **Forms** - Dynamic form definitions
- **Settings** - System settings

### 📅 Scheduling
- **Schedule** - Appointment scheduling

### 📊 Reporting
- **Reports** - Report definitions
- **Report_Schedule** - Scheduled reports

### 📈 Analytics
- **KPIs** - Key Performance Indicators
- **Alerts** - System alerts

### 🏪 Store Management
- **Stores** - Store/Location information
- **Store_Ratings** - Store performance ratings
- **Reviews** - Customer reviews

## How to Apply the Schema

### Option 1: Using Supabase Dashboard (Recommended)

1. **Login to Supabase Dashboard**
   - Go to [https://app.supabase.com](https://app.supabase.com)
   - Select your project

2. **Open SQL Editor**
   - Navigate to "SQL Editor" in the left sidebar
   - Click "New Query"

3. **Copy and Execute Schema**
   - Open `database_schema.sql`
   - Copy the entire content
   - Paste it into the SQL Editor
   - Click "Run" or press `Ctrl+Enter`

4. **Verify Tables Created**
   - Navigate to "Table Editor" in the left sidebar
   - You should see all 35 tables listed

### Option 2: Using Node.js Migration Script

1. **Run the migration script**
   ```bash
   node migrate.js
   ```

2. **Check the output for any errors**

### Option 3: Using PostgreSQL Client (psql)

If you have direct PostgreSQL access:

```bash
psql -h your-supabase-host -U postgres -d your-database -f database_schema.sql
```

## Database Features

### 🔄 Auto-Updating Timestamps
All tables with `updated_at` columns automatically update when records are modified using database triggers.

### 🔗 Foreign Key Relationships
Proper relationships are established between tables:
- Jobs → Customers
- Vehicles → Customers
- Invoices → Jobs, Customers
- job_staff_assignments → Jobs, Staff
- And many more...

### 🚀 Performance Indexes
Key indexes created for:
- Foreign keys
- Frequently queried fields (email, phone, status)
- Date/timestamp fields
- Unique identifiers

### ✅ Data Validation
- CHECK constraints on rating fields (1-5 scale)
- UNIQUE constraints on important fields
- NOT NULL constraints on required fields
- DEFAULT values for status fields

## After Schema Creation

### 1. Update Environment Variables

Make sure your `.env` file contains:

```env
SUPABASE_URL=your-supabase-url
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
PORT=5000
```

### 2. Enable Row Level Security (Optional)

For production environments, consider enabling RLS:

```sql
-- Example for Customers table
ALTER TABLE Customers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Enable read access for authenticated users" ON Customers
  FOR SELECT
  USING (auth.role() = 'authenticated');
```

### 3. Create Initial Admin User

```sql
INSERT INTO Staff (first_name, last_name, role, email, status)
VALUES ('Admin', 'User', 'admin', 'admin@example.com', 'active');
```

### 4. Test Database Connection

Run your backend server:

```bash
npm run dev
```

You should see:
```
✅ Connected to Supabase successfully
✅ Server running on http://localhost:5000/api
```

## Common Issues & Solutions

### Issue: "relation already exists"
**Solution:** The tables already exist. You can:
- Drop existing tables using the DROP TABLE statements at the top of the schema
- Or modify the schema to only create missing tables

### Issue: "permission denied"
**Solution:** Make sure you're using the `SUPABASE_SERVICE_ROLE_KEY` (not the anon key) in your `.env` file.

### Issue: "column does not exist"
**Solution:** Clear your node modules cache and restart the server:
```bash
rm -rf node_modules
npm install
npm run dev
```

## Schema Maintenance

### Adding New Columns

```sql
ALTER TABLE table_name 
ADD COLUMN column_name data_type;
```

### Modifying Existing Columns

```sql
ALTER TABLE table_name 
ALTER COLUMN column_name TYPE new_data_type;
```

### Creating Backups

Before making changes, always backup:

```bash
# From Supabase Dashboard
# Settings → Database → Backups → Create Backup
```

## Next Steps

1. ✅ Apply the database schema
2. ✅ Test database connectivity
3. ✅ Update your controllers to use the new tables
4. ✅ Create seed data for testing
5. ✅ Set up proper authentication and authorization
6. ✅ Configure RLS policies for security

## Support

For issues or questions:
- Check Supabase documentation: [https://supabase.com/docs](https://supabase.com/docs)
- Review PostgreSQL documentation: [https://www.postgresql.org/docs/](https://www.postgresql.org/docs/)

---

**Last Updated:** October 4, 2025

