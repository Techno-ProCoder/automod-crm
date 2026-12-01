# Automod CRM – Frontend

The frontend of **Automod CRM** is a Progressive Web Application (PWA) built with **React 18** and **Vite 7**, delivering role-specific dashboards and workshop management interfaces across 10 access tiers (`tier0` through `tier8` and `tier1A`).

## Key Capabilities
- **10-Tier Role-Based Dashboards:** Dedicated interfaces for Platform Admins (`tier0`), Company Admins (`tier1`/`tier1A`), Managers & Sales (`tier2`–`tier4`), Service Technicians (`tier5`), Warehouse/Store Owners (`tier6`), Command Station (`tier7`), and Drivers (`tier8`).
- **Interactive Job & Bay Workflows:** Kanban boards, job detail modals, pre-inspection checklists, step-by-step service timers, delay approval panels, and multipart job media uploads.
- **Billing, Inventory & Workforce UI:** Itemized invoice & payment modals, SKU/stock history views, purchase order tracking, shift schedules, attendance logs, and internal staff chat.
- **PWA & Offline Support:** Configured with `vite-plugin-pwa`, service worker registration, offline status banner, and install prompt.

## Tech Stack
- **Core:** React 18.3, Vite 7.1, React Router DOM 6.30
- **Styling & UI:** Tailwind CSS, Framer Motion, Lottie Animations, Lucide React
- **Data & Charts:** Axios (with JWT Bearer token interceptors), Recharts, Plotly

## Folder Structure
```text
src/
├── components/      # 105+ reusable components (Kanban boards, billing modals, SKU forms, chat)
├── constants/       # Polling & live-refresh interval settings
├── contexts/        # AuthContext, CompanyLocaleContext, MessageStatsContext, NotificationStatsContext
├── hooks/           # Custom hooks for live refresh, silent polling, URL state & viewport sizing
├── pages/           # 111+ screens organized by tier (tier0–tier8, tier1A) and shared views
├── services/        # Centralized Axios client, auth interceptors & API wrappers (api.js)
├── styles/          # Shared modal, mobile inventory & public page stylesheets
└── utils/           # Job stage helpers, pricing calculators, timezone formatters & push utilities