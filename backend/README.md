# Automod CRM – Backend API

The backend of **Automod CRM** is a modular **Node.js + Express** REST API powered by **PostgreSQL**, exposing 860+ route declarations across 116 route modules and 101 controllers with multi-tenant company/location isolation and tier-based RBAC.

## Key Capabilities
- **Authentication & Multi-Tenant RBAC:** JWT authentication with token blacklisting (`token_blacklist`), `bcryptjs` password hashing, and middleware (`authenticateToken`, `requireTier`, `requirePermission`) enforcing company, branch, and tier permissions.
- **Workshop & Job Engine:** Manages work orders, bay assignments, service step timings, delay approvals, and customer vehicle histories.
- **Inventory & Procurement:** Tracks multi-location SKUs, atomic stock deductions, vendor purchase orders, goods receipts, and inter-branch stock transfers.
- **Billing & Financial Controls:** Handles itemized invoices, tax/discount rules, PDF invoice/receipt generation, refunds, and daily cash reconciliation.
- **Media, Messaging & Integrations:** Supports multipart file/image processing (`Multer`, `Sharp`, `Archiver`), encrypted internal messaging, Web Push notifications (`VAPID`), email alerts, and Meta Leads webhooks.

## Tech Stack
- **Runtime & Framework:** Node.js, Express
- **Database:** PostgreSQL via `node-postgres` (`pg`) — supports `local` and `supabase` strategies
- **Security & Validation:** `jsonwebtoken`, `bcryptjs`, `express-validator`, Helmet, CORS allowlist, `express-rate-limit`
- **Media & Utilities:** Multer, Sharp, Archiver, Nodemailer, Web-Push, Google Generative AI

## Folder Structure
```text
backend/
├── server.js          # Express app setup, security middleware & API route mounts
├── db.js              # PostgreSQL connection pool configuration
├── migrate.js         # SQL migration runner
├── controllers/       # 101 domain & tier-specific business logic controllers
├── middleware/        # JWT verification, user context builder & permission guards
├── migrations/        # 110+ incremental & managed SQL schema migrations
├── routes/            # Shared and tier-prefixed Express routers (/api/auth, /api/jobs, /api/tier0–tier8)
├── scripts/           # Database smoke tests, schema audits & attendance verification scripts
├── utils/             # Parameterized SQL helpers, crypto, stock deduction, PDF & notification utilities
└── Dockerfile         # Container build configuration