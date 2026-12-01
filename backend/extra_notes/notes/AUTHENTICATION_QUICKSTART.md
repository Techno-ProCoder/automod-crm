# Authentication Quick Start Guide

## 🚀 Get Started in 5 Minutes

### Step 1: Install Dependencies (Backend)

```bash
cd car-crm-backend
npm install
```

### Step 2: Setup Environment Variables

Create `.env` file:
```bash
# Copy from template
cp env.template .env
```

Edit `.env` with your values:
```env
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_ROLE_KEY=your_supabase_key
JWT_SECRET=generate_with_command_below
JWT_EXPIRES_IN=24h
PORT=5000
FRONTEND_URL=http://localhost:5173
```

Generate JWT Secret:
```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

### Step 3: Setup Database

1. Go to your Supabase dashboard
2. Open SQL Editor
3. Run the `database_schema_with_tiers.sql` file
4. Verify tables are created

### Step 4: Start Backend

```bash
npm run dev
```

You should see:
```
✅ Server running on http://localhost:5000/api
✅ Connected to Supabase successfully
```

### Step 5: Setup Frontend

```bash
cd ../car-crm
npm install
```

Create `.env` file:
```bash
cp env.template .env
```

Edit with:
```env
VITE_API_URL=http://localhost:5000/api
```

### Step 6: Start Frontend

```bash
npm run dev
```

### Step 7: Test Authentication

1. Open browser: `http://localhost:5173`
2. Click "Sign up for free"
3. Fill the signup form:
   - First Name: John
   - Last Name: Doe
   - Email: john@example.com
   - Phone: +1234567890
   - Business Name: John's Auto Shop
   - Password: SecurePass123!
   - Confirm Password: SecurePass123!
   - ✅ Agree to terms
4. Click "Create Account"
5. You should be redirected to the dashboard!

### Step 8: Test Login

1. Logout (if needed)
2. Go to Login page
3. Enter:
   - Email: john@example.com
   - Password: SecurePass123!
4. Click "Sign In"
5. You should be redirected to the dashboard!

## ✅ That's It!

Your authentication system is now fully functional with:
- ✅ Secure password hashing (bcrypt)
- ✅ JWT token authentication
- ✅ Rate limiting
- ✅ Input validation
- ✅ Activity logging
- ✅ Tier-based access control

## 🔧 Common Commands

```bash
# Start backend in dev mode
cd car-crm-backend
npm run dev

# Start backend in production
npm start

# Start frontend
cd car-crm
npm run dev

# Build frontend for production
npm run build
```

## 🧪 Test API with curl

```bash
# Test signup
curl -X POST http://localhost:5000/auth/signup \
  -H "Content-Type: application/json" \
  -d '{
    "firstName": "Test",
    "lastName": "User",
    "email": "test@example.com",
    "phone": "+1234567890",
    "businessName": "Test Business",
    "password": "TestPass123!",
    "confirmPassword": "TestPass123!",
    "agreeToTerms": true
  }'

# Test login
curl -X POST http://localhost:5000/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "TestPass123!"
  }'
```

## 📝 Next Steps

1. Customize password requirements (if needed)
2. Configure email service for password resets
3. Adjust rate limits based on your needs
4. Add more protected routes
5. Implement refresh token mechanism
6. Set up HTTPS for production

## 🐛 Troubleshooting

**Backend not starting?**
- Check if PORT 5000 is available
- Verify environment variables are set
- Check Supabase credentials

**Frontend can't connect?**
- Verify backend is running
- Check VITE_API_URL in frontend .env
- Open browser console for errors

**Login/Signup not working?**
- Check backend logs
- Verify database tables exist
- Test API directly with curl

For detailed documentation, see `README_AUTHENTICATION.md`

