# Automod CRM Backend Integration and Regression Test Report

**Run date:** 2026-12-01 (Asia/Calcutta)  
**Target:** local `automod_crm_dev` PostgreSQL database and Express backend on `localhost:5000`  
**Scope:** existing repository routes and modules; all write tests used isolated `Codex` fixture companies, users and records. Fixture cleanup was run by each integration script. No existing business records were intentionally modified or deleted.

## Results at a glance

| Measure | Result |
| --- | ---: |
| Mounted route operations discovered from `server.js` and route files | 1,765 |
| GET declarations, including duplicated mounts | 897 |
| Unique GET probes (deduplicated by normalized path and tier) | 893 |
| GET probes without HTTP 5xx | 892 |
| GET probe failures | 1 (push key unavailable; see remaining issues) |
| Non-GET route declarations inventoried | 868 (863 unique method/path pairs) |
| Focused assertions passed | 153 |
| Focused assertions failed | 0 |
| Database parity check | Passed |
| Managed migration idempotence check | Passed |

The route sweep uses safe placeholder IDs and dates. A route returning 400, 403 or 404 for an absent placeholder record counts as exercised without a server error; those statuses are not represented as successful business CRUD. The complete per-path GET results and non-GET inventory are in [route-coverage-results.json](C:/Users/naman/Automod-Backend/route-coverage-results.json).

## Route coverage by mounted API prefix

| Prefix | Unique GET probes | No 5xx | Notes |
| --- | ---: | ---: | --- |
| `/` | 1 | 1 | Health endpoint |
| `/api/auth` | 3 | 3 | Login/profile/logout routes probed; authentication CRUD tests below |
| `/api/password-reset` | 2 | 2 | Invalid placeholder requests exercised |
| `/api/company-locale` | 1 | 1 | Locale lookup |
| `/api/push` | 1 | 0 | Public VAPID key route returned 503 because push is not configured |
| `/api/customers` | 3 | 3 | Customer CRUD separately verified |
| `/api/staff` | 1 | 1 | Staff CRUD separately verified |
| `/api/jobs` | 7 | 7 | Job reads probed; media writes separately verified |
| `/api/job-billing` | 4 | 4 | Billing reads probed |
| `/api/vehicles` | 3 | 3 | Safe placeholder reads |
| `/api/tier0` | 38 | 38 | Superadmin/company/location reads and explicit tier denial tested |
| `/api/tier1` | 175 | 175 | 94 HTTP 200, 37 HTTP 400, 3 HTTP 403, 41 HTTP 404; statuses below 500 |
| `/api/tier1a` | 168 | 168 | Tier 1A route probes |
| `/api/tier2` | 145 | 145 | 87 HTTP 200, 17 HTTP 400, 2 HTTP 403, 39 HTTP 404; statuses below 500 |
| `/api/tier3` | 129 | 129 | 76 HTTP 200, 14 HTTP 400, 3 HTTP 403, 36 HTTP 404; customer stats error fixed and rerun |
| `/api/tier4` | 55 | 55 | Attendance writes separately verified |
| `/api/tier5` | 37 | 37 | Tier 5 route probes |
| `/api/tier6` | 58 | 58 | Inventory and purchase order writes separately verified |
| `/api/tier7` | 8 | 8 | Read-only job board and route probes |
| `/api/tier8` | 39 | 39 | Driver job board and route probes |
| Other mounted APIs (feedback, operations, refunds, invoice PDF, tax rates, Meta callbacks/webhooks) | 15 | 15 | Placeholder/unauthorized statuses were 200, 400, 403 or 404; external callback credentials were not used |

The sweep executed all 893 unique GET probes. `route-coverage-results.json` contains each normalized probe path, tier, HTTP status, any 5xx body, and all inventoried non-GET method/path declarations.

## Focused API and regression tests

| Module / test | Coverage run | Result |
| --- | --- | --- |
| Authentication and tier authorization | Health; login; profile; logout and revoked-token rejection; Tier 1 denied Tier 0 management; Tier 6 denied Tier 1 invoice creation | 17 customer/auth checks passed; 2 focused authorization denials passed |
| Companies and locations | Tier 0 create/read/stats/update/delete; company deletion after location deletion | 10 CRUD assertions passed |
| Customers and reviews | Customer create/list/read/update/delete; customer review creation | 6 focused assertions passed across both suites |
| Staff and groups | Staff create/list/status transitions/delete tested. Staff-group GET routes probed; group mutations not exercised (require two eligible staff members and group membership transitions) | Staff checks passed; group mutations untested |
| Attendance and schedules | Tier 4 own-records/check-in/check-out/summary; automatic checkout unit/runtime logic across 12 time zones; schedule GET routes probed | 4 attendance API assertions and 79/79 checkout assertions passed; schedule mutations untested |
| Jobs and assignments | Job GET routes probed; isolated job fixture used by media test. Tier 7/8 job boards probed. Job create/update/delete and assignment transitions not run | Reads probed; job/assignment mutations untested |
| Job media | Small PNG upload; database row and on-disk file; list; original download; JPEG thumbnail; ZIP download; delete and row removal | 8 checks passed |
| Services and inspections | Service create/list/update/delete including workflow step. Inspection-related GET routes probed | Service CRUD checks passed; inspection mutations untested |
| Inventory and stock deduction | Tier 6 vendor/SKU create, SKU list, stock initialize/adjust/list, atomic `deduct_stock` (10 → 12 → 9) | 7 assertions passed |
| Warehouse and purchase orders | PO create/detail/update draft/submit; fixture cleanup | 4 PO assertions passed |
| Billing, invoices and payments | Tier 6 invoice denial; Tier 1 invoice create/generated number/read/update; isolated payment row; payment balance; invoice delete | 7 billing assertions passed |
| Sales leads and follow-ups | Lead create/read/update; follow-up create/read/status update | 6 assertions passed |
| Notifications and messaging | GET routes probed across mounted tiers; server scheduler initialization checked. Message send and notification mutations were not invoked to avoid delivery or broad notification side effects | Reads probed; writes untested |
| Reports and analytics | GET report/analytics routes probed; Tier 3 customer stats specifically rerun after SQL repair | Route probes passed without HTTP 5xx |
| Tier-specific permissions | Route probes with fixture users at tiers 0–8 and 1A (11); explicit Tier 1→Tier 0 and Tier 6→Tier 1 denial checks | All sampled authorization outcomes passed |

**Focused check totals:** customer/auth 17 + company/staff/service/review/lead/attendance 31 + media 8 + inventory/PO/billing 18 + attendance checkout 79 = **153 passed, 0 failed**. This count includes API assertions and checkout logic assertions; it is not a count of distinct HTTP routes.

## Bugs fixed during this integration pass

1. Added `invoices.invoice_number` with a forward-only migration, backfilled existing invoices with company-scoped sequential display numbers, and added a unique `(company_id, invoice_number)` index. This repaired invoice create/read behavior without changing financial data.
2. Fixed Tier 6 stock adjustment to accept its route’s `:id` parameter as well as the Tier 1 route’s `:stock_id` parameter.
3. Fixed Tier 3 customer statistics’ SQL parameter numbering. The old query supplied an unused `$2` and used `$3`, causing PostgreSQL’s “could not determine data type of parameter $2” error.
4. Fixed Tier 6 dashboard’s recent purchase order query to derive its display `order_number` from the existing PO ID; `purchase_orders.order_number` is not a schema column.
5. Earlier integration-discovered compatibility repairs exercised in this pass include `service_steps.created_by`, attendance checkout feedback columns/nullability, and `customers.customer_type`.

The invoice migration ran after a pre-migration PostgreSQL custom-format backup was created at `%LOCALAPPDATA%\Temp\automod-crm-backups\automod_crm_dev-before-migration-2026-11-30T18-27-57-821Z.dump`. A subsequent `npm run migrate` reported the schema up to date.

## Untested routes and reasons

- All 868 non-GET mounted operation declarations were inventoried; 863 are distinct method/path pairs after duplicate mounts. The complete inventory is in `route-coverage-results.json`. The focused tests above exercise representative CRUD and business flows; the remaining mutation routes are **not** claimed as tested.
- Remaining job creation, editing, assignment/status workflows and job billing payment endpoints were not invoked because they can trigger inventory consumption, notifications, emails, invoice state changes or other downstream business effects. Read routes and media operations were tested.
- Staff-group writes require two eligible staff members and affect membership/history; schedule bulk/publish actions can notify staff or send email. These workflows were left untriggered in this pass. Basic schedule reads and attendance check-in/out were exercised.
- Inspection writes, messaging sends, broad notification creation/deletion, and report-generation POST endpoints were not run because they can create user-visible records, send messages, or invoke external integrations. Their GET routes were included in the safe route sweep.
- Purchase-order document extraction was not tested because it requires an external Gemini API configuration and would incur an external request. PO CRUD/submission and job-media upload/download were tested locally.
- Scheduled jobs were verified for clean initialization during backend startup, and attendance auto-checkout logic passed its 79-case test suite. Long-running timers and external email/push delivery were not awaited or asserted.

## Remaining issues

1. `GET /api/push/vapid-public-key` returns **503** with “Push notifications not configured on server.” Web Push logs confirm VAPID keys are absent. Push delivery therefore remains unavailable until valid VAPID configuration is provided.
2. This pass is comprehensive for GET route execution and the focused business flows above, but does not cover every mutation among the 863 unique non-GET routes. Those operations need additional fixture-specific workflows before asserting their behavior.
3. External email, Meta, and Gemini integration behavior was not validated against third-party services. Placeholder Meta verification probes correctly returned authorization/client errors; no external requests were sent by the tests.

## Exact reproduction commands

From PowerShell in `C:\Users\naman\Automod-Backend`:

```powershell
# Apply pending additive migrations (creates a database backup if any migration is pending)
npm run migrate

# In a separate terminal, start the backend
npm start

# In another terminal, run the coverage and regression suites
node scripts/test-route-coverage.js
node scripts/test-customer-api-crud.js
node scripts/test-backend-module-crud.js
node scripts/test-job-media-integration.js
node scripts/test-inventory-billing-po.js
npm run test:attendance-auto-checkout
node scripts/verify-db-parity.js
```

**Backend start command:** `npm start` (or `npm run dev` for nodemon). The focused scripts default to `http://localhost:5000`; set `API_BASE_URL` if the backend uses another local port.

## Fresh regression rerun (2026-12-01)

The existing integration suites were rerun against the live local backend and `automod_crm_dev` after the preceding repair phase. These are fresh execution results for this report, not inferred from earlier logs.

| Command | Result |
| --- | --- |
| `node scripts/test-route-coverage.js` | 893 unique GET probes executed; 892 returned below 500; 1 returned 503 at `/api/push/vapid-public-key` because VAPID configuration is absent. The command exits 1 for this known failure. |
| `node scripts/test-customer-api-crud.js` | Passed, 17 checks. |
| `node scripts/test-backend-module-crud.js` | Passed, 31 checks. |
| `node scripts/test-job-media-integration.js` | Passed, 8 checks; upload existed on disk and download, thumbnail, ZIP and deletion were verified. |
| `node scripts/test-inventory-billing-po.js` | Passed, 18 checks. |
| `npm run test:attendance-auto-checkout` | Passed, 79 assertions across 12 time zones and midnight cases. |
| `node scripts/verify-db-parity.js` | Passed; required tables and database functions were present and callable. |

Focused regression assertions rerun: **153 passed, 0 failed**. Route sweep count: **893 unique GET probes**, with the single push configuration failure above. The Express process started successfully, connected to PostgreSQL, and initialized the scheduled workers. Its short startup observation included expected test-probe “not found” messages and missing-VAPID warnings; no other HTTP 5xx was recorded by the route sweep. The test fixtures were cleaned; a read-only post-run check found zero matching Codex test companies, users, customers, or job-media rows.

Non-GET endpoints remain inventoried rather than comprehensively executed: broad generic mutation calls are unsafe because their side effects vary, and not all have dedicated fixture workflows. The focused assertions above identify the exact mutations actually run. In particular, staff-group writes, schedule mutations, job create/edit/assignment flows, inspection writes, messaging sends, notification mutation/settings flows, and report-generation POSTs remain untested. The test commands do not assert long-running external delivery (email/push/Meta/Gemini) or scheduled timer completion.
