# Automod CRM – Automotive Customer Relationship Management & Workshop Operations System

**Automod CRM** is a multi-tenant, role-tiered full-stack web application built to centralize automotive service center and workshop operations. It unifies customer & vehicle records, work-order/job lifecycles, bay scheduling, staff attendance, inventory & warehouse procurement, invoicing, internal messaging, and multi-tier analytics under a single platform.

## Key Features
- **Multi-Tenant & 10-Tier RBAC Architecture:** Enforces company- and branch-level isolation with granular role-based access across `tier0` (Platform Admin), `tier1`/`tier1A` (Company Admin & Approvals), `tier2`–`tier5` (Area/Store Managers, Sales & Service Staff), `tier6` (Warehouse/Store Owners), `tier7` (Command Station), and `tier8` (Drivers).
- **End-to-End Job & Bay Management:** Tracks vehicle intake, pre-inspection checklists, multi-step service assignments, delay approval workflows, before/after media uploads, and real-time progress boards (Kanban & table views).
- **Inventory, SKU & Warehouse Procurement:** Manages multi-location stock levels, atomic stock deductions, low-stock alerts, vendor purchase orders, goods receipts, and inter-branch stock transfers.
- **Billing, Invoicing & Cash Reconciliation:** Generates itemized service invoices with tax/discount rules, PDF receipts, refund tracking, promotional offers, and daily cash reconciliation logs.
- **Workforce Attendance & Performance:** Supports shift scheduling, check-in/check-out tracking, late check-in reviews, leave management, automated absence checks, and KPI evaluations.
- **Real-Time Communication & Integrations:** Includes direct/group staff chat (with message encryption support), Web Push notifications (PWA), email alerts, Meta Leads webhook sync, and AI service utilities.

## Tech Stack
- **Frontend:** React 18, Vite 7, React Router 6, Tailwind CSS, Axios, Recharts, Plotly, PWA (`vite-plugin-pwa`)
- **Backend:** Node.js, Express, JWT Authentication (`jsonwebtoken`, `bcryptjs`), `express-validator`, Helmet, Express Rate Limit, Multer, Sharp, Archiver
- **Database:** PostgreSQL (`pg` connection pool supporting local PostgreSQL and Supabase)

## Repository Structure
- [`/frontend`](./frontend) — React + Vite Single-Page Application (SPA) & PWA
- [`/backend`](./backend) — Node.js + Express REST API, middleware, controllers & SQL migrations
- [`/docs`](./docs) — Full technical documentation, ER diagrams, data dictionary & project report
