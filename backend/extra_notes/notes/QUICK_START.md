# 🚀 Quick Start Guide

Get your AutoModCRM Backend up and running in minutes!

## Prerequisites

- Node.js (v14 or higher)
- A Supabase account (free tier works fine)
- Git (optional)

## Step-by-Step Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Set Up Environment Variables

Copy the example environment file:

```bash
cp .env.example .env
```

Then edit `.env` and add your Supabase credentials:

```env
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
PORT=5000
```

**Where to find these values:**
1. Go to [https://app.supabase.com](https://app.supabase.com)
2. Select your project (or create a new one)
3. Go to Settings → API
4. Copy the `URL` and `service_role` key

### 3. Set Up Database Schema

**Option A: Using Supabase Dashboard (Recommended)**

1. Open [Supabase SQL Editor](https://app.supabase.com)
2. Click on "SQL Editor" in the left sidebar
3. Click "New Query"
4. Open `database_schema.sql` from this project
5. Copy all contents and paste into the SQL Editor
6. Click "Run" (or press Ctrl+Enter)
7. Wait for completion (you'll see "Success" message)

**Option B: Using the Migration Script**

```bash
npm run migrate
```

Note: This has limitations due to Supabase client restrictions. Use Option A for best results.

### 4. Add Sample Data (Optional)

To populate your database with test data:

1. Open Supabase SQL Editor
2. Click "New Query"
3. Open `seed_data.sql` from this project
4. Copy all contents and paste into the SQL Editor
5. Click "Run"

Or use:
```bash
npm run db:seed
```

### 5. Start the Server

**Development mode (with auto-reload):**
```bash
npm run dev
```

**Production mode:**
```bash
npm start
```

You should see:
```
✅ Connected to Supabase successfully
✅ Server running on http://localhost:5000/api
```

### 6. Test the API

Open your browser or use curl:

```bash
# Test the root endpoint
curl http://localhost:5000/api

# Test customers endpoint
curl http://localhost:5000/customers

# Test staff endpoint
curl http://localhost:5000/staff

# Test jobs endpoint
curl http://localhost:5000/jobs
```

## 📁 Project Structure

```
car-crm-backend/
├── src/
│   ├── controllers/         # Business logic
│   │   ├── customersController.js
│   │   ├── jobsController.js
│   │   └── staffController.js
│   ├── routes/             # API routes
│   │   ├── customers.js
│   │   ├── jobs.js
│   │   └── staff.js
│   ├── db.js               # Database connection
│   └── server.js           # Express server
├── database_schema.sql     # Complete database schema
├── seed_data.sql          # Sample data
├── migrate.js             # Migration script
├── .env                   # Environment variables (create this)
├── .env.example           # Environment template
└── package.json           # Dependencies
```

## 🛠️ Available Scripts

| Command | Description |
|---------|-------------|
| `npm start` | Start the server in production mode |
| `npm run dev` | Start with auto-reload (development) |
| `npm run migrate` | Run database migration |
| `npm run db:setup` | Show database setup instructions |
| `npm run db:seed` | Show seed data instructions |

## 📊 Database Tables

Your database now includes **35 tables**:

### Core
- Users, Customers, Staff

### Operations
- Jobs, Vehicles, Invoices, Schedule

### Employee Management
- Attendance, Evaluation, employee_performance

### Communication
- Messages, Notifications

### Analytics
- KPIs, Alerts, Reports, Store_Ratings

### And more...

See `README_DATABASE.md` for complete documentation.

## 🔒 Security Notes

1. **Never commit `.env` file** - It contains sensitive credentials
2. **Use service_role key carefully** - It bypasses Row Level Security
3. **Enable RLS in production** - Protect your data properly
4. **Rotate keys regularly** - Change credentials periodically

## 🐛 Troubleshooting

### "Cannot connect to database"
- Check your `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`
- Verify your internet connection
- Ensure your Supabase project is active

### "Table does not exist"
- Make sure you ran the `database_schema.sql` file
- Check Supabase Table Editor to verify tables were created

### "Module not found"
- Run `npm install` to install all dependencies
- Delete `node_modules` folder and run `npm install` again

### Port already in use
- Change the `PORT` in your `.env` file
- Or kill the process using that port:
  ```bash
  # Windows
  netstat -ano | findstr :5000
  taskkill /PID <PID> /F
  
  # Mac/Linux
  lsof -ti:5000 | xargs kill -9
  ```

## 📚 Next Steps

1. ✅ Set up authentication endpoints
2. ✅ Add input validation and error handling
3. ✅ Implement Row Level Security (RLS)
4. ✅ Add API documentation (Swagger/OpenAPI)
5. ✅ Set up testing (Jest, Supertest)
6. ✅ Configure CORS for your frontend
7. ✅ Add logging and monitoring
8. ✅ Set up CI/CD pipeline

## 🆘 Need Help?

- **Supabase Docs:** [https://supabase.com/docs](https://supabase.com/docs)
- **Express.js Docs:** [https://expressjs.com](https://expressjs.com)
- **PostgreSQL Docs:** [https://www.postgresql.org/docs/](https://www.postgresql.org/docs/)

## 📝 API Endpoints

### Customers
- `GET /customers` - List all customers
- `GET /customers/:id` - Get customer by ID
- `POST /customers` - Create new customer
- `PUT /customers/:id` - Update customer
- `DELETE /customers/:id` - Delete customer

### Staff
- `GET /staff` - List all staff
- `GET /staff/:id` - Get staff by ID
- `POST /staff` - Create new staff
- `PUT /staff/:id` - Update staff
- `DELETE /staff/:id` - Delete staff

### Jobs
- `GET /jobs` - List all jobs
- `GET /jobs/:id` - Get job by ID
- `POST /jobs` - Create new job
- `PUT /jobs/:id` - Update job
- `DELETE /jobs/:id` - Delete job

---

**Happy Coding! 🎉**

