# Sales & Leads Management Module - Setup Guide

## Overview
A comprehensive Sales & Leads Management system has been added to your CRM. This module allows you to:
1. Sync leads from Meta & Google Ads
2. Create leads manually
3. Assign leads to team members (Tier 2 & Tier 3)
4. Track lead status, heat, and conversions
5. Group leads by location and service
6. Schedule and track follow-ups
7. Automatically detect conversions when bookings are created

## Files Created/Updated

### Frontend
- `car_crm/src/pages/tier1/Sales.jsx` - Main Sales page component
- Updated `car_crm/src/services/api.js` - Added salesAPI functions
- Updated `car_crm/src/App.jsx` - Added Sales routes for tier1, tier1a, and tier2
- Updated `car_crm/src/components/layout/UnifiedSidebar.jsx` - Added Sales menu item

### Backend
- `car_crm_backend/controllers/tier1/salesController.js` - Tier 1 sales controller
- `car_crm_backend/controllers/tier2/salesController.js` - Tier 2 sales controller
- `car_crm_backend/routes/tier1/sales.js` - Tier 1 sales routes
- `car_crm_backend/routes/tier2/sales.js` - Tier 2 sales routes
- `car_crm_backend/migrations/create_sales_leads_tables.sql` - Database migration
- Updated `car_crm_backend/server.js` - Registered sales routes

## Database Setup

### Step 1: Run the Migration
Execute the SQL migration file in your Supabase SQL editor:

```sql
-- Copy and run the contents of:
car_crm_backend/migrations/create_sales_leads_tables.sql
```

This will create:
- `leads` table – CRM enquiries with heat, source, assigned user, follow-up metadata
- `lead_history` table – Status changes and comments timeline
- `followups` table – Scheduled follow-ups (calls, SMS, WhatsApp, visits, etc.)

It also creates these enum types:
- `lead_status` – new, contacted, in_progress, qualified, converted, lost, invalid
- `lead_heat` – cold, warm, hot
- `comm_channel` – call, sms, whatsapp, email, visit, other
- `followup_status` – pending, sent, done, skipped

### Step 2: Verify Tables
After running the migration, verify the tables were created:
```sql
SELECT * FROM leads LIMIT 1;
SELECT * FROM lead_history LIMIT 1;
SELECT * FROM followups LIMIT 1;
```

## Environment Variables Required

Add these to your `.env` file in the `car_crm_backend` directory:

### Meta Ads Integration (Optional)
```env
# Meta/Facebook Ads API
META_ACCESS_TOKEN=your_meta_access_token_here
META_AD_ACCOUNT_ID=your_ad_account_id_here
```

**How to get Meta credentials:**
1. Go to [Facebook Developers](https://developers.facebook.com/)
2. Create an app or use existing one
3. Get an access token with `ads_read` permission
4. Get your Ad Account ID from Meta Ads Manager

### Google Ads Integration (Optional)
```env
# Google Ads API
GOOGLE_ADS_DEVELOPER_TOKEN=your_developer_token_here
GOOGLE_ADS_CLIENT_ID=your_client_id_here
GOOGLE_ADS_CLIENT_SECRET=your_client_secret_here
GOOGLE_ADS_REFRESH_TOKEN=your_refresh_token_here
GOOGLE_ADS_CUSTOMER_ID=your_customer_id_here
```

**How to get Google Ads credentials:**
1. Go to [Google Ads API Center](https://ads.google.com/aw/apicenter)
2. Apply for API access
3. Create OAuth 2.0 credentials in Google Cloud Console
4. Generate refresh token using OAuth 2.0 Playground

**Note:** If you don't set these environment variables, the sync feature will skip those sources. Manual leads can still be created.

## Features Implemented

### 1. Leads List from Meta & Google Ads
- Automatic syncing of leads from Meta Ads and Google Ads
- Manual lead creation option
- Lead grouping by location and service
- Filtering and search capabilities

### 2. Lead Assignment
- Tier 1 & Tier 2 admins can assign leads to Tier 2 & Tier 3 team members
- Tier 2 can assign leads to Tier 3 in their location
- Assignment with optional comments
- Bulk assignment support

### 3. New Lead Protection
- New leads remain untouched before allocation
- Only `new` leads can be assigned
- Grouping via Location (from Meta & Google data)
- Grouping via Services

### 4. Lead Heat Tracking
- Track lead interest level: Hot, Warm, Cold
- Visual heat badges in UI
- Filter leads by heat level

### 5. Status Updates & Comments
- Assigned users can update lead status
- Status options: New, Contacted, In Progress, Qualified, Converted, Lost, Invalid
- Comments can be added with each status update
- Full activity history tracking

### 6. Follow-ups & Reminders
- Schedule follow-ups with due date/time and preferred channel
- Channels: Call, SMS, WhatsApp, Email, Visit, Other
- Track pending vs completed follow-ups
- Auto-log follow-up completion in the history timeline

### 7. Conversion Detection
- Automatic conversion when booking is created with same mobile number
- Mobile number validation during booking creation
- Lead status automatically updated to "converted"
- Conversion history tracked

## API Endpoints

### Tier 1 & Tier 1A
- `GET /api/tier1/sales/leads` - Get all leads
- `GET /api/tier1/sales/leads/:id` - Get lead by ID
- `GET /api/tier1/sales/leads/:id/history` - Get lead history
- `GET /api/tier1/sales/leads/:id/followups` - List scheduled follow-ups
- `POST /api/tier1/sales/leads` - Create a new lead manually
- `POST /api/tier1/sales/leads/:id/followups` - Schedule a follow-up
- `PATCH /api/tier1/sales/followups/:followupId` - Update follow-up status/outcome
- `POST /api/tier1/sales/leads/sync` - Sync leads from Meta & Google
- `POST /api/tier1/sales/leads/assign` - Assign leads to team members
- `PUT /api/tier1/sales/leads/:id/status` - Update lead status/heat
- `GET /api/tier1/sales/team-members` - Get available team members
- `GET /api/tier1/sales/stats` - Get sales statistics
- `GET /api/tier1/sales/check-conversion` - Check for conversion

### Tier 2
- Same endpoints as Tier 1 (including follow-ups), but with location-based restrictions
- Can only see leads from their location or assigned to them
- Can only assign to Tier 3 members in their location

## Usage

### Accessing the Sales Page
1. Navigate to `/tier1/sales` or `/tier2/sales`
2. The page is also accessible from the sidebar menu "Sales & Leads"

### Syncing Leads
1. Click the "Sync Leads" button
2. System will fetch leads from Meta & Google Ads (if configured)
3. Newly synced leads will appear in the "New" tab

### Creating Leads Manually
1. Click the "Add Lead" button
2. Fill in lead details (name, mobile, email, service interest, etc.)
3. Select location and service if applicable
4. Set initial heat level
5. Save the lead

### Assigning Leads
1. Select one or more **new** leads using checkboxes
2. Click "Assign" button
3. Select team member from dropdown
4. Add optional comment
5. Click "Assign Leads"

### Updating Lead Status
1. Click "View Details" on any lead
2. If you're the assigned user (or Admin), you'll see status update section
3. Select new status and/or heat level
4. Add optional comment
5. Click "Update Status"

### Scheduling Follow-ups
1. Open lead details
2. In the Follow-ups section, set due date/time
3. Select channel (call, SMS, WhatsApp, email, visit, other)
4. Add optional message/notes
5. Click "Schedule Follow-up"

### Completing Follow-ups
1. Open lead details
2. Find the pending follow-up
3. Click "Mark Done" and optionally add outcome notes

### Checking Conversions
- Conversions are automatically detected when:
  - A booking is created with a mobile number
  - That mobile number matches an active lead
  - The system validates the customer and booking exist

## Permissions

The sales module uses the existing permission system:
- **Tier 1 & Tier 1A**: Full access to all leads, can assign to Tier 2 & Tier 3
- **Tier 2**: Can see leads from their location, can assign to Tier 3 in their location
- **Tier 3**: Can see leads assigned to them, can update status

## UI Features

- Modern, responsive design matching other pages
- Real-time statistics dashboard
- Advanced filtering (location, service, source, heat, date range)
- Search functionality
- Lead details modal with full history and follow-ups
- Heat badges (Hot/Warm/Cold) and status badges
- Source indicators (Meta, Google, Manual, etc.)
- Bulk operations support

## Troubleshooting

### SQL Error: type "citext" does not exist
The migration uses standard `TEXT` type instead of `CITEXT`. This should not occur with the updated migration.

### Leads not syncing
- Check environment variables are set correctly
- Verify API tokens are valid and have required permissions
- Check backend logs for errors

### Cannot assign leads
- Ensure leads are in "new" status
- Verify assignee is Tier 2 or Tier 3
- Check company and location permissions

### Conversion not detected
- Verify mobile number matches exactly (including country code format)
- Ensure customer exists with that mobile number
- Check that booking was created for that customer

### Join errors in Supabase
- The updated controllers use simplified join syntax that auto-detects FK relationships
- Ensure the migration has been run successfully with all foreign keys created

## Next Steps

1. Run the database migration in Supabase SQL editor
2. Set up Meta/Google Ads API credentials (optional)
3. Restart the backend server
4. Test the sync functionality
5. Train team members on lead assignment workflow
6. Monitor conversion rates and optimize

## Support

For issues or questions:
- Check backend logs: `car_crm_backend` console
- Check browser console for frontend errors
- Verify database tables exist and have correct structure
- Ensure all routes are registered in `server.js`
