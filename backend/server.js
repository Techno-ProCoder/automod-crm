const path = require("path"); // salary-report v2
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
// Load .env from backend directory (works regardless of cwd)
require("dotenv").config({ path: path.join(__dirname, ".env") });
const { query, queryMaybeOne, insert, upsert, remove } = require("./utils/pg");

const app = express();

// Trust proxy for accurate IP detection (required for rate limiting behind proxies)
// For Hugging Face Spaces, trust only the first proxy
app.set('trust proxy', 1);

// Security middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  crossOriginEmbedderPolicy: false,
}));

const isDevelopment = process.env.NODE_ENV !== 'production';

// CORS configuration - restrict to known origins
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

const isLocalDevOrigin = (origin) =>
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    if (isDevelopment && isLocalDevOrigin(origin)) return cb(null, true);
    cb(new Error('CORS not allowed'));
  },
  credentials: true,
  optionsSuccessStatus: 200
}));

// Rate limiting for general API requests (excluding auth routes)
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: isDevelopment ? 5000 : 1000, // Much more lenient in development
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again later'
  },
  standardHeaders: true,
  legacyHeaders: false,
  // IP detection follows the app-level `trust proxy` setting (set to 1 above).
  // Disable only the express-rate-limit trust-proxy validation warning.
  validate: { trustProxy: false },
  skip: (req) => {
    // Skip rate limiting for auth routes - they have their own limiters
    return req.path.startsWith('/api/auth/');
  }
});

app.use(generalLimiter);
app.use(express.json({
  limit: '10mb',
  verify: (req, _res, buf) => { req.rawBody = buf; }
}));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

const PORT = process.env.PORT || 5000;

// import authentication routes
const authRoute = require("./routes/auth");
app.use("/api/auth", authRoute);

// Company logo for email HTML <img> (signed token; no Authorization header on image requests)
const customerConnectController = require("./controllers/tier1/customerConnectController");
app.get("/api/public/email-company-logo", customerConnectController.serveEmailCompanyLogo);

// Ensure Tier 1A, Tier 6 (Store Owner), Tier 7 (Command Station), and Tier 8 (Driver) exist in tiers lookup (to satisfy FK constraints)
(async () => {
  try {
    const tierRows = [
      { tier_level: 11, tier_name: 'Tier 1A', tier_code: 'T1A' },
      { tier_level: 6, tier_name: 'Store Owner', tier_code: 'T6', description: 'Warehouse/Store Owner - Manages inventory warehouses and supply chain' },
      { tier_level: 7, tier_name: 'Command Station', tier_code: 'T7', description: 'Read-only warehouse jobs display board' },
      { tier_level: 8, tier_name: 'Driver', tier_code: 'T8', description: 'Driver / Store Keeping House - vehicle relocation' }
    ];
    let tiersError = null;
    for (const tier of tierRows) {
      const { error } = await upsert('tiers', tier, ['tier_level']);
      if (error) tiersError = error;
    }
    if (tiersError) {
      console.warn("Tiers upsert warning:", tiersError.message || tiersError);
    } else {
      console.log("✅ Ensured Tier 1A, Tier 6, Tier 7, and Tier 8 (Driver) exist in tiers table");
    }

    const { data: tier6ProfilePerm } = await queryMaybeOne(
      `SELECT id FROM tier_permissions WHERE tier_level = $1 AND module = $2 LIMIT 1`,
      [6, 'profile']
    );

    if (!tier6ProfilePerm) {
      const { error: profilePermError } = await insert('tier_permissions', {
        tier_level: 6,
        module: 'profile',
        can_create: false,
        can_read: true,
        can_update: true,
        can_delete: false,
        additional_restrictions: { scope: 'own' }
      });
      if (profilePermError) {
        console.warn("Tier 6 profile permission insert warning:", profilePermError.message || profilePermError);
      } else {
        console.log("✅ Ensured Tier 6 profile permissions exist");
      }
    }

    const tier7Perms = [
      {
        tier_level: 7,
        module: 'jobs',
        can_create: false,
        can_read: true,
        can_update: false,
        can_delete: false,
        additional_restrictions: { scope: 'assigned_location', read_only: true }
      },
      {
        tier_level: 7,
        module: 'services',
        can_create: false,
        can_read: true,
        can_update: false,
        can_delete: false,
        additional_restrictions: { scope: 'assigned_location', read_only: true }
      },
      {
        tier_level: 7,
        module: 'profile',
        can_create: false,
        can_read: true,
        can_update: true,
        can_delete: false,
        additional_restrictions: { scope: 'own' }
      }
    ];

    for (const perm of tier7Perms) {
      const { data: existing } = await queryMaybeOne(
        `SELECT id FROM tier_permissions WHERE tier_level = $1 AND module = $2 LIMIT 1`,
        [perm.tier_level, perm.module]
      );

      if (!existing) {
        const { error: permError } = await insert('tier_permissions', perm);
        if (permError) {
          console.warn(`Tier 7 ${perm.module} permission insert warning:`, permError.message || permError);
        }
      }
    }

    const tier8Perms = [
      { tier_level: 8, module: 'jobs', can_create: false, can_read: true, can_update: true, can_delete: false, additional_restrictions: { scope: 'assigned_location' } },
      { tier_level: 8, module: 'attendance', can_create: true, can_read: true, can_update: true, can_delete: false, additional_restrictions: { scope: 'self' } },
      { tier_level: 8, module: 'messages', can_create: true, can_read: true, can_update: true, can_delete: false, additional_restrictions: { scope: 'own' } },
      { tier_level: 8, module: 'notifications', can_create: false, can_read: true, can_update: true, can_delete: false, additional_restrictions: { scope: 'own' } },
      { tier_level: 8, module: 'profile', can_create: false, can_read: true, can_update: true, can_delete: false, additional_restrictions: { scope: 'own' } }
    ];

    for (const perm of tier8Perms) {
      const { data: existing8 } = await queryMaybeOne(
        `SELECT id FROM tier_permissions WHERE tier_level = $1 AND module = $2 LIMIT 1`,
        [perm.tier_level, perm.module]
      );

      if (!existing8) {
        const { error: permError8 } = await insert('tier_permissions', perm);
        if (permError8) {
          console.warn(`Tier 8 ${perm.module} permission insert warning:`, permError8.message || permError8);
        }
      }
    }
  } catch (e) {
    console.warn("Tiers upsert failed:", e?.message || e);
  }
})();

// import password reset routes
const passwordResetRoute = require("./routes/passwordReset");
app.use("/api/password-reset", passwordResetRoute);

// Company locale (currency/country for frontend)
const companyLocaleRoute = require("./routes/companyLocale");
app.use("/api/company-locale", companyLocaleRoute);

// Web Push notifications (shared across all tiers)
const pushRoute = require("./routes/push");
app.use("/api/push", pushRoute);

// import customers route
const customersRoute = require("./routes/customers");
app.use("/api/customers", customersRoute);

// import staff route (shared for base and tier1)
const staffRoute = require("./routes/staff");
app.use("/api/staff", staffRoute);
app.use("/api/tier1/staff", staffRoute);

// import jobs route
const jobsRoute = require("./routes/jobs");
app.use("/api/jobs", jobsRoute);

// import job media route (for image/video uploads)
const jobMediaRoute = require("./routes/jobMedia");
app.use("/api/jobs", jobMediaRoute); // Base job media route

// import vehicles route
const vehiclesRoute = require("./routes/vehicles");
app.use("/api/vehicles", vehiclesRoute);

// import job billing route
const jobBillingRoute = require("./routes/jobBilling");
app.use("/api/job-billing", jobBillingRoute);

// Feedback routes (unified for all tiers, with Tier 0 admin view)
const feedbackRoute = require("./routes/feedback");
app.use("/api", feedbackRoute);

// import daily operations route (reviews, sheets, towels)
const dailyOperationsRoute = require("./routes/dailyOperations");
app.use("/api/operations", dailyOperationsRoute);
// Also alias for tier-specific access if frontend expects strict tier paths
app.use("/api/tier1/operations", dailyOperationsRoute);
app.use("/api/tier2/operations", dailyOperationsRoute);
app.use("/api/tier3/operations", dailyOperationsRoute);

// import refund routes
const refundsRoute = require("./routes/refunds");
app.use("/api/refunds", refundsRoute);

// import invoice PDF route
const invoicePdfRoute = require("./routes/invoicePdf");
app.use("/api/invoice-pdf", invoicePdfRoute);

// ========================================
// TIER 0 ROUTES (Superadmin)
// ========================================
const tier0CompaniesRoute = require("./routes/tier0/companies");
app.use("/api/tier0/companies", tier0CompaniesRoute);

const tier0LocationsRoute = require("./routes/tier0/locations");
app.use("/api/tier0/locations", tier0LocationsRoute);

const tier0UserManagementRoute = require("./routes/tier0/userManagement");
app.use("/api/tier0/users", tier0UserManagementRoute);

const tier0AnalyticsRoute = require("./routes/tier0/analytics");
app.use("/api/tier0/analytics", tier0AnalyticsRoute);

const tier0AuditLogsRoute = require("./routes/tier0/auditLogs");
app.use("/api/tier0/audit-logs", tier0AuditLogsRoute);


const tier0SystemHealthRoute = require("./routes/tier0/systemHealth");
app.use("/api/tier0/system-health", tier0SystemHealthRoute);

const tier0DatabaseAdminRoute = require("./routes/tier0/databaseAdmin");
app.use("/api/tier0/database", tier0DatabaseAdminRoute);

const tier0TierPermissionsRoute = require("./routes/tier0/tierPermissions");
app.use("/api/tier0/tier-permissions", tier0TierPermissionsRoute);

const tier0OnboardingRoute = require("./routes/tier0/onboarding");
app.use("/api/tier0/onboarding", tier0OnboardingRoute);

// ========================================
// TIER 1 ROUTES (Admin)
// ========================================
const tier1InvoicesRoute = require("./routes/tier1/invoices");
const companyExpensesRoute = require("./routes/companyExpenses");
app.use("/api/tier1/invoices", tier1InvoicesRoute);
app.use("/api/tier1/company-expenses", companyExpensesRoute);

const tier1InventoryRoute = require("./routes/tier1/inventory");
app.use("/api/tier1/inventory", tier1InventoryRoute);

const tier1ReportsRoute = require("./routes/tier1/reports");
app.use("/api/tier1/reports", tier1ReportsRoute);

const tier1AnalyticsRoute = require("./routes/tier1/analytics");
app.use("/api/tier1/analytics", tier1AnalyticsRoute);

const tier1AttendanceRoute = require("./routes/tier1/attendance");
app.use("/api/tier1/attendance", tier1AttendanceRoute);


const tier1ScheduleRoute = require("./routes/tier1/schedule");
app.use("/api/tier1/schedule", tier1ScheduleRoute);

const tier1MessagesRoute = require("./routes/tier1/messages");
app.use("/api/tier1/messages", tier1MessagesRoute);

const tier1PerformanceRoute = require("./routes/tier1/performance");
app.use("/api/tier1/performance", tier1PerformanceRoute);

const tier1NotificationsRoute = require("./routes/tier1/notifications");
app.use("/api/tier1/notifications", tier1NotificationsRoute);

const tier1ProfileRoute = require("./routes/tier1/profile");
app.use("/api/tier1/profile", tier1ProfileRoute);

const tier1LocationsRoute = require("./routes/tier1/locations");
app.use("/api/tier1/locations", tier1LocationsRoute);

const tier1BaysRoute = require("./routes/tier1/bays");
app.use("/api/tier1/bays", tier1BaysRoute);

const tier1ServicesRoute = require("./routes/tier1/services");
app.use("/api/tier1/services", tier1ServicesRoute);

const tier1ExpertiseRoute = require("./routes/tier1/expertise");
app.use("/api/tier1/expertise", tier1ExpertiseRoute);

const tier1StaffGroupsRoute = require("./routes/tier1/staffGroups");
app.use("/api/tier1/staff-groups", tier1StaffGroupsRoute);

// New Inventory Management Routes
const tier1SKUsRoute = require("./routes/tier1/skus");
app.use("/api/tier1/skus", tier1SKUsRoute);

const tier1StockRoute = require("./routes/tier1/stock");
app.use("/api/tier1/stock", tier1StockRoute);

const tier1VendorsRoute = require("./routes/tier1/vendors");
app.use("/api/tier1/vendors", tier1VendorsRoute);

const tier1PurchaseOrdersRoute = require("./routes/tier1/purchaseOrders");
app.use("/api/tier1/purchase-orders", tier1PurchaseOrdersRoute);

const tier1GoodsReceiptsRoute = require("./routes/tier1/goodsReceipts");
app.use("/api/tier1/goods-receipts", tier1GoodsReceiptsRoute);

const tier1StockTransfersRoute = require("./routes/tier1/stockTransfers");
app.use("/api/tier1/stock-transfers", tier1StockTransfersRoute);

const tier1InternalOrdersRoute = require("./routes/tier1/internalOrders");
app.use("/api/tier1/internal-orders", tier1InternalOrdersRoute);

const tier1VendorInvoicesRoute = require("./routes/tier1/vendorInvoices");
app.use("/api/tier1/vendor-invoices", tier1VendorInvoicesRoute);

const tier1LeadsAllottedRoute = require("./routes/tier1/leadsAllotted");
app.use("/api/tier1/leads-allotted", tier1LeadsAllottedRoute);

const tier1MetaRoute = require("./routes/tier1/meta");
app.use("/api/tier1/meta", tier1MetaRoute);

const tier1IntegrationSettingsRoute = require("./routes/tier1/integrationSettings");
app.use("/api/tier1/integration-settings", tier1IntegrationSettingsRoute);

const tier1CustomerConnectRoute = require("./routes/tier1/customerConnect");
app.use("/api/tier1/customer-connect", tier1CustomerConnectRoute);

const tier1OffersRoute = require("./routes/tier1/offers");
app.use("/api/tier1/offers", tier1OffersRoute);

// Staff Documents route (accessible by all tiers for own documents, tier1+ for staff documents)
const staffDocumentsRoute = require("./routes/staffDocuments");
app.use("/api/tier1/staff-documents", staffDocumentsRoute);
app.use("/api/tier1a/staff-documents", staffDocumentsRoute);
app.use("/api/tier2/staff-documents", staffDocumentsRoute);
app.use("/api/tier3/staff-documents", staffDocumentsRoute);
app.use("/api/tier4/staff-documents", staffDocumentsRoute);
app.use("/api/tier5/staff-documents", staffDocumentsRoute);

// Tax rates route (accessible by all tiers for reading, tier1/tier1a for write)
const taxRatesRoute = require("./routes/taxRates");
app.use("/api/tax-rates", taxRatesRoute);
app.use("/api/tier1/tax-rates", taxRatesRoute);
app.use("/api/tier1a/tax-rates", taxRatesRoute);
// Alias tax rate routes for other tiers so getApiUrl('tax-rates') works everywhere
app.use("/api/tier2/tax-rates", taxRatesRoute);
app.use("/api/tier3/tax-rates", taxRatesRoute);
app.use("/api/tier4/tax-rates", taxRatesRoute);
app.use("/api/tier5/tax-rates", taxRatesRoute);
app.use("/api/tier6/tax-rates", taxRatesRoute);

// Manuals route (shared across all tiers)
const manualsRoute = require("./routes/manuals");
const myAssignedJobsWorkerRoutes = require("./routes/shared/myAssignedJobsWorkerRoutes");
app.use("/api/tier1/manuals", manualsRoute);
app.use("/api/tier1/jobs", myAssignedJobsWorkerRoutes);
app.use("/api/tier1/jobs", jobMediaRoute); // Job media uploads for tier1

// ========================================
// TIER 1A ROUTES (Superior to Tier1 - Final Approvals)
// Tier1A uses all Tier1 routes plus has its own approval routes
// ========================================
// IMPORTANT: Tier1A-specific approval routes must be registered FIRST
// These routes handle final approval workflows for purchase orders and stock transfers
const tier1aPurchaseOrdersRoute = require("./routes/tier1a/purchaseOrders");
app.use("/api/tier1a/purchase-orders", tier1aPurchaseOrdersRoute);
const tier1aStockTransfersRoute = require("./routes/tier1a/stockTransfers");
app.use("/api/tier1a/stock-transfers", tier1aStockTransfersRoute);
const tier1aStaffApprovalsRoute = require("./routes/tier1a/staffApprovals");
app.use("/api/tier1a/staff-approvals", tier1aStaffApprovalsRoute);

// Tier1A uses same staff route as Tier1
app.use("/api/tier1a/staff", staffRoute);
const tier1aSkuApprovalsRoute = require("./routes/tier1a/skuApprovals");
app.use("/api/tier1a/sku-approvals", tier1aSkuApprovalsRoute);

// Tier1A uses all Tier1 routes for general operations (with permission checks that treat tier1a as tier1)
// NOTE: purchase-orders and stock-transfers are NOT included here - they use tier1a-specific routes above
app.use("/api/tier1a/invoices", tier1InvoicesRoute);
app.use("/api/tier1a/company-expenses", companyExpensesRoute);
app.use("/api/tier1a/inventory", tier1InventoryRoute);
app.use("/api/tier1a/reports", tier1ReportsRoute);
app.use("/api/tier1a/analytics", tier1AnalyticsRoute);
app.use("/api/tier1a/attendance", tier1AttendanceRoute);
app.use("/api/tier1a/schedule", tier1ScheduleRoute);
app.use("/api/tier1a/messages", tier1MessagesRoute);
app.use("/api/tier1a/performance", tier1PerformanceRoute);
app.use("/api/tier1a/notifications", tier1NotificationsRoute);
app.use("/api/tier1a/profile", tier1ProfileRoute);
app.use("/api/tier1a/locations", tier1LocationsRoute);
app.use("/api/tier1a/bays", tier1BaysRoute);
app.use("/api/tier1a/services", tier1ServicesRoute);
app.use("/api/tier1a/expertise", tier1ExpertiseRoute);
app.use("/api/tier1a/staff-groups", tier1StaffGroupsRoute);
app.use("/api/tier1a/skus", tier1SKUsRoute);
app.use("/api/tier1a/stock", tier1StockRoute);
app.use("/api/tier1a/vendors", tier1VendorsRoute);
app.use("/api/tier1a/goods-receipts", tier1GoodsReceiptsRoute);
app.use("/api/tier1a/leads-allotted", tier1LeadsAllottedRoute);
app.use("/api/tier1a/meta", tier1MetaRoute);
app.use("/api/tier1a/integration-settings", tier1IntegrationSettingsRoute);
app.use("/api/tier1a/customer-connect", tier1CustomerConnectRoute);
app.use("/api/tier1a/offers", tier1OffersRoute);
app.use("/api/tier1a/manuals", manualsRoute);
app.use("/api/tier1a/jobs", myAssignedJobsWorkerRoutes);
app.use("/api/tier1a/jobs", jobMediaRoute);
app.use("/api/tier1a/internal-orders", tier1InternalOrdersRoute);

// ========================================
// TIER 2 ROUTES (Area Manager)
// ========================================
// Tier 2 mostly reuses Tier 1 routes, but has its own staff controller for enriched responses
app.use("/api/tier2/analytics", tier1AnalyticsRoute);
const tier2ProfileRoute = require("./routes/tier2/profile");
app.use("/api/tier2/profile", tier2ProfileRoute);
app.use("/api/tier2/locations", tier1LocationsRoute);
// Tier 2 Invoices - uses own controller with full billing functionality
const tier2InvoicesRoute = require("./routes/tier2/invoices");
app.use("/api/tier2/invoices", tier2InvoicesRoute);
app.use("/api/tier2/company-expenses", companyExpensesRoute);
const tier2AttendanceRoute = require("./routes/tier2/attendance");
app.use("/api/tier2/attendance", tier2AttendanceRoute);
const tier2ScheduleRoute = require("./routes/tier2/schedule");
app.use("/api/tier2/schedule", tier2ScheduleRoute);
// Tier 2 staff uses tier2-specific routes (enriched responses + expertise-only updates)
const tier2StaffRoute = require("./routes/tier2/staff");
app.use("/api/tier2/staff", tier2StaffRoute);
app.use("/api/tier2/services", tier1ServicesRoute);
const tier2MessagesRoute = require("./routes/tier2/messages");
app.use("/api/tier2/messages", tier2MessagesRoute);
const tier2NotificationsRoute = require("./routes/tier2/notifications");
app.use("/api/tier2/notifications", tier2NotificationsRoute);
app.use("/api/tier2/schedule", tier1ScheduleRoute);
const tier2ReportsRoute = require("./routes/tier2/reports");
app.use("/api/tier2/reports", tier2ReportsRoute);
app.use("/api/tier2/performance", tier1PerformanceRoute);
app.use("/api/tier2/inventory", tier1InventoryRoute);
app.use("/api/tier2/bays", tier1BaysRoute);
app.use("/api/tier2/staff-groups", tier1StaffGroupsRoute); // Tier 2 uses Tier 1 staff groups
app.use("/api/tier2/expertise", tier1ExpertiseRoute);
// Tier 2 Inventory Management (uses Tier 1 routes with permission checks)
app.use("/api/tier2/skus", tier1SKUsRoute);
app.use("/api/tier2/stock", tier1StockRoute);
app.use("/api/tier2/vendors", tier1VendorsRoute);
app.use("/api/tier2/purchase-orders", tier1PurchaseOrdersRoute);
app.use("/api/tier2/goods-receipts", tier1GoodsReceiptsRoute);
app.use("/api/tier2/stock-transfers", tier1StockTransfersRoute);
app.use("/api/tier2/internal-orders", tier1InternalOrdersRoute);
const tier2LeadsAllottedRoute = require("./routes/tier2/leadsAllotted");
app.use("/api/tier2/leads-allotted", tier2LeadsAllottedRoute);

const tier3LeadsAllottedRoute = require("./routes/tier3/leadsAllotted");
app.use("/api/tier3/leads-allotted", tier3LeadsAllottedRoute);
app.use("/api/tier2/manuals", manualsRoute);
app.use("/api/tier2/jobs", myAssignedJobsWorkerRoutes);
app.use("/api/tier2/jobs", jobMediaRoute); // Job media access for tier2
const offersGrantOnlyRoute = require("./routes/offersGrantOnly");
app.use("/api/tier2/offers", offersGrantOnlyRoute);
app.use("/api/tier2/customer-connect", tier1CustomerConnectRoute);

// ========================================
// TIER 3 ROUTES (Store Reps - Location Restricted)
// ========================================
const tier3AttendanceRoute = require("./routes/tier3/attendance");
app.use("/api/tier3/attendance", tier3AttendanceRoute);

const tier3InvoicesRoute = require("./routes/tier3/invoices");
app.use("/api/tier3/invoices", tier3InvoicesRoute);
app.use("/api/tier3/company-expenses", companyExpensesRoute);

const tier3LocationsRoute = require("./routes/tier3/locations");
app.use("/api/tier3/locations", tier3LocationsRoute);

const tier3StaffRoute = require("./routes/tier3/staff");
app.use("/api/tier3/staff", tier3StaffRoute);

const tier3JobsRoute = require("./routes/tier3/jobs");
app.use("/api/tier3/jobs", tier3JobsRoute);

const tier3CustomersRoute = require("./routes/tier3/customers");
app.use("/api/tier3/customers", tier3CustomersRoute);

const tier3VehiclesRoute = require("./routes/tier3/vehicles");
app.use("/api/tier3/vehicles", tier3VehiclesRoute);

const tier3AnalyticsRoute = require("./routes/tier3/analytics");
app.use("/api/tier3/analytics", tier3AnalyticsRoute);

const tier3ReportsRoute = require("./routes/tier3/reports");
app.use("/api/tier3/reports", tier3ReportsRoute);

const tier3InventoryRoute = require("./routes/tier3/inventory");
app.use("/api/tier3/inventory", tier3InventoryRoute);

const tier3MessagesRoute = require("./routes/tier3/messages");
app.use("/api/tier3/messages", tier3MessagesRoute);

const tier3NotificationsRoute = require("./routes/tier3/notifications");
app.use("/api/tier3/notifications", tier3NotificationsRoute);

const tier3PerformanceRoute = require("./routes/tier3/performance");
app.use("/api/tier3/performance", tier3PerformanceRoute);

const tier3ProfileRoute = require("./routes/tier3/profile");
app.use("/api/tier3/profile", tier3ProfileRoute);

const tier3ScheduleRoute = require("./routes/tier3/schedule");
app.use("/api/tier3/schedule", tier3ScheduleRoute);
// Tier 3 staff schedules (check-in/check-out for T4/T5) - same as Tier 1
app.use("/api/tier3/staff-schedules", tier1ScheduleRoute);

const tier3ServicesRoute = require("./routes/tier3/services");
app.use("/api/tier3/services", tier3ServicesRoute);

const tier3StaffGroupsRoute = require("./routes/tier3/staffGroups");
app.use("/api/tier3/staff-groups", tier3StaffGroupsRoute);

// Tier 3 uses Tier 1 routes for shared functionality
app.use("/api/tier3/expertise", tier1ExpertiseRoute);
app.use("/api/tier3/bays", tier1BaysRoute);  // Tier 3 can read bays (restrictTo middleware allows tier 3)
// Tier 3 Inventory Management (uses Tier 1 routes with permission checks)
// NOTE: Tier 3 can read SKUs, stock levels, and request transfers (own location only)
app.use("/api/tier3/skus", tier1SKUsRoute);
app.use("/api/tier3/stock", tier1StockRoute);
app.use("/api/tier3/stock-transfers", tier1StockTransfersRoute);
app.use("/api/tier3/vendors", tier1VendorsRoute);
app.use("/api/tier3/jobs", jobMediaRoute); // Job media access for tier3

const tier3InternalOrdersRoute = require("./routes/tier3/internalOrders");
app.use("/api/tier3/internal-orders", tier3InternalOrdersRoute);
app.use("/api/tier3/manuals", manualsRoute);
app.use("/api/tier3/offers", offersGrantOnlyRoute);
app.use("/api/tier3/customer-connect", tier1CustomerConnectRoute);

// ========================================
// TIER 4 ROUTES (Sales Representative)
// ========================================
const tier4AttendanceRoute = require("./routes/tier4/attendance");
app.use("/api/tier4/attendance", tier4AttendanceRoute);

const tier4MessagesRoute = require("./routes/tier4/messages");
app.use("/api/tier4/messages", tier4MessagesRoute);

const tier4ScheduleRoute = require("./routes/tier4/schedule");
app.use("/api/tier4/schedule", tier4ScheduleRoute);
app.use("/api/tier4/customers", customersRoute);
app.use("/api/tier4/locations", tier1LocationsRoute);
app.use("/api/tier4/services", tier1ServicesRoute); // Map Tier 4 services to Tier 1

const tier4JobsRoute = require("./routes/tier4/jobs");
app.use("/api/tier4/jobs", tier4JobsRoute);

const tier4ProfileRoute = require("./routes/tier4/profile");
app.use("/api/tier4/profile", tier4ProfileRoute);

const tier4NotificationsRoute = require("./routes/tier4/notifications");
app.use("/api/tier4/notifications", tier4NotificationsRoute);
app.use("/api/tier4/manuals", manualsRoute);
app.use("/api/tier4/offers", offersGrantOnlyRoute);
app.use("/api/tier4/jobs", jobMediaRoute); // Job media uploads for tier4

// ========================================
// TIER 5 ROUTES (Operations Staff)
// ========================================
const tier5AttendanceRoute = require("./routes/tier5/attendance");
app.use("/api/tier5/attendance", tier5AttendanceRoute);

const tier5JobsRoute = require("./routes/tier5/jobs");
app.use("/api/tier5/jobs", tier5JobsRoute);

const tier5MessagesRoute = require("./routes/tier5/messages");
app.use("/api/tier5/messages", tier5MessagesRoute);

const tier5ProfileRoute = require("./routes/tier5/profile");
app.use("/api/tier5/profile", tier5ProfileRoute);

const tier5NotificationsRoute = require("./routes/tier5/notifications");
app.use("/api/tier5/notifications", tier5NotificationsRoute);
app.use("/api/tier5/locations", tier1LocationsRoute);
app.use("/api/tier5/manuals", manualsRoute);
app.use("/api/tier5/jobs", jobMediaRoute); // Job media uploads for tier5

// ========================================
// TIER 6 ROUTES (Store Owner - Warehouse Management)
// ========================================
const tier6DashboardRoute = require("./routes/tier6/dashboard");
app.use("/api/tier6/dashboard", tier6DashboardRoute);

const tier6InventoryRoute = require("./routes/tier6/inventory");
app.use("/api/tier6/inventory", tier6InventoryRoute);

const tier6PurchaseOrdersRoute = require("./routes/tier6/purchaseOrders");
app.use("/api/tier6/purchase-orders", tier6PurchaseOrdersRoute);

const tier6StockRoute = require("./routes/tier6/stock");
app.use("/api/tier6/stock", tier6StockRoute);

const tier6VendorsRoute = require("./routes/tier6/vendors");
app.use("/api/tier6/vendors", tier6VendorsRoute);

const tier6GoodsReceiptsRoute = require("./routes/tier6/goodsReceipts");
app.use("/api/tier6/goods-receipts", tier6GoodsReceiptsRoute);

const tier6StockTransfersRoute = require("./routes/tier6/stockTransfers");
app.use("/api/tier6/stock-transfers", tier6StockTransfersRoute);

const tier6WarehouseBillsRoute = require("./routes/tier6/warehouseBills");
app.use("/api/tier6/warehouse-bills", tier6WarehouseBillsRoute);

const tier6InternalOrdersRoute = require("./routes/tier6/internalOrders");
app.use("/api/tier6/internal-orders", tier6InternalOrdersRoute);

const tier6OrderPriorityPricingRoute = require("./routes/tier6/orderPriorityPricing");
app.use("/api/tier6/order-priority-pricing", tier6OrderPriorityPricingRoute);

// Tier 6 uses shared routes for common functionality
app.use("/api/tier6/skus", tier1SKUsRoute);
app.use("/api/tier6/services", tier1ServicesRoute);
app.use("/api/tier6/profile", tier1ProfileRoute);
app.use("/api/tier6/notifications", tier1NotificationsRoute);
app.use("/api/tier6/messages", tier1MessagesRoute);
app.use("/api/tier6/manuals", manualsRoute);

const tier7JobsRoute = require("./routes/tier7/jobs");
app.use("/api/tier7/jobs", tier7JobsRoute);

const tier7StaffGroupsRoute = require("./routes/tier7/staffGroups");
app.use("/api/tier7/staff-groups", tier7StaffGroupsRoute);
app.use("/api/tier7/services", tier1ServicesRoute);

// ========================================
// TIER 8 ROUTES (Driver / SKH)
// ========================================
const tier8JobsRoute = require("./routes/tier8/jobs");
app.use("/api/tier8/jobs", tier8JobsRoute);
app.use("/api/tier8/jobs", jobMediaRoute);

app.use("/api/tier8/attendance", tier5AttendanceRoute);
app.use("/api/tier8/messages", tier5MessagesRoute);
app.use("/api/tier8/profile", tier5ProfileRoute);
app.use("/api/tier8/notifications", tier5NotificationsRoute);
app.use("/api/tier8/locations", tier1LocationsRoute);
app.use("/api/tier8/manuals", manualsRoute);
app.use("/api/tier8/staff-documents", staffDocumentsRoute);
app.use("/api/tier8/tax-rates", taxRatesRoute);

// ========================================
// META ROUTES (Webhook, OAuth, Data Deletion, Deauth)
// ========================================
const metaRoutes = require("./routes/meta/webhook");
app.use("/meta", metaRoutes);          // /meta/webhook, /meta/deauth, /meta/data-delete
app.use("/auth/meta", metaRoutes);     // /auth/meta/callback (OAuth redirect)
app.use("/meta-data-delete", (req, res) => res.redirect("/meta/data-delete"));
app.use("/meta-deauth", (req, res, next) => { req.url = "/deauth"; metaRoutes(req, res, next); });

// test route
app.get("/", (req, res) => {
  res.send("🚀 Backend is running and connected to DB!");
});

// ========================================
// NOTIFICATION AUTO-CLEANUP SCHEDULER
// Runs every 6 hours to delete notifications older than 2 days
// ========================================
const notificationHelper = require("./utils/notificationHelper");

// Cleanup function
const runNotificationCleanup = async () => {
  try {
    console.log("🔔 Running scheduled notification cleanup...");
    const result = await notificationHelper.cleanupOldNotifications(2);
    if (result.success) {
      console.log(`✅ Notification cleanup completed: ${result.deletedCount} notifications deleted`);
    } else {
      console.error("❌ Notification cleanup failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Notification cleanup error:", err.message);
  }
};

// Run cleanup on server start (after a short delay to ensure DB is ready)
setTimeout(runNotificationCleanup, 10000); // 10 seconds after start

// Schedule cleanup every 6 hours (6 * 60 * 60 * 1000 ms)
const CLEANUP_INTERVAL = 6 * 60 * 60 * 1000; // 6 hours
setInterval(runNotificationCleanup, CLEANUP_INTERVAL);

console.log("📅 Notification auto-cleanup scheduled (every 6 hours)");

// Token blacklist cleanup — remove expired entries
const runTokenBlacklistCleanup = async () => {
  try {
    const { data } = await remove(
      'token_blacklist',
      'expires_at < $1',
      [new Date().toISOString()],
      'id'
    );
    if (data?.length) console.log(`Token blacklist cleanup: ${data.length} expired entries removed`);
  } catch (err) {
    console.error('Token blacklist cleanup error:', err.message);
  }
};
setTimeout(runTokenBlacklistCleanup, 15000);
setInterval(runTokenBlacklistCleanup, CLEANUP_INTERVAL);

// ========================================
// JOB MEDIA RETENTION (30 days default)
// Deletes uploaded job photos/videos (all step types) from DB and disk; rebuilds ZIPs per job.
// ========================================
const jobMediaRetention = require("./utils/jobMediaRetention");

const runJobMediaRetention = async () => {
  try {
    console.log("🗑️ Running scheduled job media retention purge...");
    const result = await jobMediaRetention.purgeExpiredJobMedia();
    if (result.success) {
      console.log(
        `✅ Job media retention: ${result.deletedCount} file(s) removed (${result.retentionDays} day retention, ${result.jobsZipRebuilt} job zip(s) refreshed)`
      );
    } else {
      console.error("❌ Job media retention failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Job media retention error:", err.message);
  }
};

setTimeout(runJobMediaRetention, 20000);
const JOB_MEDIA_RETENTION_INTERVAL = 6 * 60 * 60 * 1000;
setInterval(runJobMediaRetention, JOB_MEDIA_RETENTION_INTERVAL);
console.log(
  "📅 Job media auto-deletion scheduled (every 6 hours; files older than JOB_MEDIA_RETENTION_DAYS or 30 days)"
);

// ========================================
// DRIVER INSPECTION RETENTION (10 days default)
// Deletes entry/exit inspection photos only
// ========================================
const driverInspectionRetention = require("./utils/driverInspectionRetention");

const runDriverInspectionRetention = async () => {
  try {
    console.log("🗑️ Running scheduled driver inspection retention purge...");
    const result = await driverInspectionRetention.purgeExpiredInspectionMedia();
    if (result.success) {
      console.log(
        `✅ Driver inspection retention: ${result.deletedCount} entry/exit file(s) removed (${result.retentionDays} day retention, ${result.jobsZipRebuilt} job zip(s) refreshed)`
      );
    } else {
      console.error("❌ Driver inspection retention failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Driver inspection retention error:", err.message);
  }
};

setTimeout(runDriverInspectionRetention, 25000);
const DRIVER_INSPECTION_RETENTION_INTERVAL = 6 * 60 * 60 * 1000;
setInterval(runDriverInspectionRetention, DRIVER_INSPECTION_RETENTION_INTERVAL);
console.log(
  "📅 Driver entry/exit inspection auto-deletion scheduled (every 6 hours; files older than DRIVER_INSPECTION_RETENTION_DAYS or 10 days)"
);

// ========================================
// ATTENDANCE AUTO-ABSENCE MARKING SCHEDULER
// Runs daily to mark absent employees who didn't check in
// ========================================
const attendanceHelper = require("./utils/attendanceHelper");

// Absence marking function
const runAbsenceMarking = async () => {
  try {
    console.log("📊 Running scheduled absence marking...");
    const result = await attendanceHelper.markAbsentEmployees();
    if (result.success) {
      console.log(`✅ Absence marking completed:`);
      console.log(`   - Total staff: ${result.totalStaff}`);
      console.log(`   - Marked absent: ${result.markedAbsent}`);
      console.log(`   - Already marked: ${result.alreadyMarked}`);
      if (result.errors > 0) {
        console.log(`   - Errors: ${result.errors}`);
      }
    } else {
      console.error("❌ Absence marking failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Absence marking error:", err.message);
  }
};

// Calculate time until next run (runs at 1:00 AM every day)
const calculateNextRun = () => {
  const now = new Date();
  const nextRun = new Date();
  nextRun.setHours(1, 0, 0, 0); // Set to 1:00 AM

  // If 1 AM has already passed today, schedule for tomorrow
  if (now > nextRun) {
    nextRun.setDate(nextRun.getDate() + 1);
  }

  return nextRun.getTime() - now.getTime();
};

// Run absence marking on server start (after DB is ready)
// Comment out this line if you don't want it to run on startup
setTimeout(runAbsenceMarking, 15000); // 15 seconds after start

// Schedule to run daily at 1:00 AM
const scheduleAbsenceMarking = () => {
  const timeUntilNextRun = calculateNextRun();
  console.log(`📅 Next absence marking scheduled in ${Math.round(timeUntilNextRun / 1000 / 60)} minutes`);

  setTimeout(() => {
    runAbsenceMarking();
    // After running, schedule the next one (24 hours later)
    setInterval(runAbsenceMarking, 24 * 60 * 60 * 1000); // 24 hours
  }, timeUntilNextRun);
};

scheduleAbsenceMarking();
console.log("📅 Attendance auto-absence marking scheduled (daily at 1:00 AM)");

// ========================================
// ATTENDANCE REMINDER NOTIFICATIONS SCHEDULER
// Runs daily at 9:00 AM to remind staff who haven't checked in
// ========================================

// Attendance reminder function
const runAttendanceReminders = async () => {
  try {
    console.log("📢 Running attendance reminder notifications...");
    const result = await attendanceHelper.sendAttendanceReminders();
    if (result.success) {
      console.log(`✅ Attendance reminders completed:`);
      console.log(`   - Total staff: ${result.totalStaff}`);
      console.log(`   - Notifications sent: ${result.notificationsSent}`);
      console.log(`   - Already marked: ${result.alreadyMarked}`);
      if (result.errors > 0) {
        console.log(`   - Errors: ${result.errors}`);
      }
    } else {
      console.error("❌ Attendance reminders failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Attendance reminder error:", err.message);
  }
};

// Calculate time until next reminder run (runs at 9:50 AM every day)
const calculateNextReminderRun = () => {
  const now = new Date();
  const nextRun = new Date();
  nextRun.setHours(9, 50, 0, 0); // Set to 9:50 AM

  // If 9:50 AM has already passed today, schedule for tomorrow
  if (now > nextRun) {
    nextRun.setDate(nextRun.getDate() + 1);
  }

  return nextRun.getTime() - now.getTime();
};

// Run reminder on server start (after DB is ready) - optional, comment out if not needed
// setTimeout(runAttendanceReminders, 20000); // 20 seconds after start

// Schedule to run daily at 9:50 AM
const scheduleAttendanceReminders = () => {
  const timeUntilNextRun = calculateNextReminderRun();
  console.log(`📅 Next attendance reminder scheduled in ${Math.round(timeUntilNextRun / 1000 / 60)} minutes (at 9:50 AM)`);

  setTimeout(() => {
    runAttendanceReminders();
    // After running, schedule the next one (24 hours later)
    setInterval(runAttendanceReminders, 24 * 60 * 60 * 1000); // 24 hours
  }, timeUntilNextRun);
};

scheduleAttendanceReminders();
console.log("📅 Attendance reminder notifications scheduled (daily at 9:50 AM)");

// ========================================
// ATTENDANCE AUTO CHECK-OUT (FORGOT TO CHECK OUT)
// Closes open sessions at 11:59:59.999 PM on the same local day as check-in
// ========================================

const runAutoCheckout = async () => {
  try {
    console.log("🕚 Running automatic end-of-day attendance check-out...");
    const result = await attendanceHelper.autoCheckoutOpenSessions();
    if (result.success) {
      console.log(`✅ Auto check-out completed: closed=${result.closed}, skipped (not yet EOD)=${result.skippedNotDue}`);
      if (result.errors > 0) {
        console.log(`   - Errors: ${result.errors}`);
      }
    } else {
      console.error("❌ Auto check-out failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Auto check-out error:", err.message);
  }
};

const calculateNextAutoCheckoutRun = () => {
  const now = new Date();
  const nextRun = new Date();
  nextRun.setHours(23, 59, 0, 0);

  if (now > nextRun) {
    nextRun.setDate(nextRun.getDate() + 1);
  }

  return nextRun.getTime() - now.getTime();
};

const scheduleAutoCheckout = () => {
  const timeUntilNextRun = calculateNextAutoCheckoutRun();
  console.log(
    `📅 Next attendance auto check-out scheduled in ${Math.round(timeUntilNextRun / 1000 / 60)} minutes (at 11:59 PM server local)`
  );

  setTimeout(() => {
    runAutoCheckout();
    setInterval(runAutoCheckout, 24 * 60 * 60 * 1000);
  }, timeUntilNextRun);
};

scheduleAutoCheckout();
// Safety net for missed 11:59 PM runs and multi-timezone locations
const AUTO_CHECKOUT_INTERVAL_MS = 30 * 60 * 1000;
setInterval(runAutoCheckout, AUTO_CHECKOUT_INTERVAL_MS);
console.log(
  `📅 Attendance auto check-out scheduled (daily at 11:59 PM + every ${AUTO_CHECKOUT_INTERVAL_MS / 60000} min safety pass)`
);

// ========================================
// MID SERVICE INSPECTION SCHEDULER
// Runs every 1 minute to process pending 50% task notifications
// ========================================

// MID inspection processing function
const runMidInspectionCheck = async () => {
  try {
    const result = await notificationHelper.processPendingMidInspections();
    if (result.success) {
      if (result.processed > 0) {
        console.log(`🔍 MID Inspection check completed:`);
        console.log(`   - Processed: ${result.processed}`);
        console.log(`   - Sent: ${result.sent}`);
        if (result.errors > 0) {
          console.log(`   - Errors: ${result.errors}`);
        }
      }
      // Don't log anything if nothing to process (reduce log noise)
    } else if (!result.transient) {
      console.error("❌ MID Inspection check failed:", result.error);
    }
  } catch (err) {
    console.error("❌ MID Inspection check error:", err.message);
  }
};

// Run MID inspection check on server start (after DB is ready)
setTimeout(runMidInspectionCheck, 25000); // 25 seconds after start

// Schedule MID inspection check every 1 minute
const MID_INSPECTION_INTERVAL = 1 * 60 * 1000; // 1 minute
setInterval(runMidInspectionCheck, MID_INSPECTION_INTERVAL);

console.log("📅 MID Service Inspection scheduler started (checks every 1 minute for 50% task pending notifications)");

// ========================================
// LEAD FOLLOW-UP REMINDERS (in-app notifications for assignee)
// ========================================
const runLeadFollowupReminderCheck = async () => {
  try {
    const result = await notificationHelper.processLeadFollowupReminders();
    if (result.success && result.sent > 0) {
      console.log(`📞 Lead follow-up reminders: sent ${result.sent}`);
    }
    if (!result.success && !result.transient) {
      console.error("❌ Lead follow-up reminder check failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Lead follow-up reminder check error:", err.message);
  }
};

setTimeout(runLeadFollowupReminderCheck, 28000);
setInterval(runLeadFollowupReminderCheck, MID_INSPECTION_INTERVAL);

console.log("📅 Lead follow-up reminder scheduler started (checks every 1 minute)");

// ========================================
// REQUESTED JOB DELIVERY REMINDERS (3h, 2h, 1h before) — tiers 1–5
// ========================================
const runJobDeliveryReminderCheck = async () => {
  try {
    const result = await notificationHelper.processJobDeliveryReminders();
    if (result.success && result.sent > 0) {
      console.log(`🚗 Job delivery reminders: sent ${result.sent}`);
    }
    if (!result.success && !result.transient) {
      console.error("❌ Job delivery reminder check failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Job delivery reminder check error:", err.message);
  }
};

setTimeout(runJobDeliveryReminderCheck, 29000);
setInterval(runJobDeliveryReminderCheck, MID_INSPECTION_INTERVAL);

console.log("📅 Job delivery reminder scheduler started (3h / 2h / 1h before, every 1 minute)");

// ========================================
// OPENING SHEET / CLOSING SHEET REMINDERS SCHEDULER
// Runs daily at 9:50 AM for Tiers 2 & 3
// ========================================
const runOpeningClosingSheetReminders = async () => {
  try {
    console.log("📋 Running Opening/Closing Sheet reminders...");
    const result = await notificationHelper.processOpeningClosingSheetReminders();
    if (result.success) {
      console.log(`✅ Opening/Closing Sheet reminders sent: ${result.sentCount}`);
    } else {
      console.error("❌ Opening/Closing Sheet reminders failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Opening/Closing Sheet reminder error:", err.message);
  }
};

// Calculate time until 9:50 AM
const calculateTimeUntil950AM = () => {
  const now = new Date();
  const target = new Date();
  target.setHours(9, 50, 0, 0); // 9:50 AM

  if (now > target) {
    target.setDate(target.getDate() + 1);
  }

  return target.getTime() - now.getTime();
};

// Schedule Opening/Closing Sheet reminders at 9:50 AM
const scheduleOpeningClosingReminders = () => {
  const timeUntilRun = calculateTimeUntil950AM();
  console.log(`📅 Opening/Closing Sheet reminders scheduled in ${Math.round(timeUntilRun / 1000 / 60)} minutes (at 9:50 AM)`);

  setTimeout(() => {
    runOpeningClosingSheetReminders();
    setInterval(runOpeningClosingSheetReminders, 24 * 60 * 60 * 1000); // Daily
  }, timeUntilRun);
};

scheduleOpeningClosingReminders();

// ========================================
// LATE ARRIVAL CHECK SCHEDULER
// Runs daily at 10:00 AM to check for late arrivals (Tiers 1 & 2)
// ========================================
const runLateArrivalCheck = async () => {
  try {
    console.log("⏰ Running Late Arrival checks...");
    const result = await notificationHelper.processLateArrivalChecks(9, 15); // 9:15 AM expected with grace
    if (result.success) {
      console.log(`✅ Late Arrival notifications sent: ${result.notificationCount}`);
    } else {
      console.error("❌ Late Arrival check failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Late Arrival check error:", err.message);
  }
};

// Calculate time until 10:00 AM
const calculateTimeUntil10AM = () => {
  const now = new Date();
  const target = new Date();
  target.setHours(10, 0, 0, 0);

  if (now > target) {
    target.setDate(target.getDate() + 1);
  }

  return target.getTime() - now.getTime();
};

// Schedule Late Arrival check at 10:00 AM
const scheduleLateArrivalCheck = () => {
  const timeUntilRun = calculateTimeUntil10AM();
  console.log(`📅 Late Arrival check scheduled in ${Math.round(timeUntilRun / 1000 / 60)} minutes (at 10:00 AM)`);

  setTimeout(() => {
    runLateArrivalCheck();
    setInterval(runLateArrivalCheck, 24 * 60 * 60 * 1000); // Daily
  }, timeUntilRun);
};

scheduleLateArrivalCheck();

// ========================================
// ABSENT STATUS ALERTS SCHEDULER
// Runs daily at 11:00 AM to alert T1/T2 when scheduled staff never checked in
// ========================================
const runAbsentStatusAlerts = async () => {
  try {
    console.log("📋 Running Absent Status alerts...");
    const result = await notificationHelper.processAbsentStatusAlerts();
    if (result.success && result.alertCount > 0) {
      console.log(`✅ Absent Status alerts sent: ${result.alertCount}`);
    }
  } catch (err) {
    console.error("❌ Absent Status alert error:", err.message);
  }
};

const calculateTimeUntil11AM = () => {
  const now = new Date();
  const target = new Date();
  target.setHours(11, 0, 0, 0);

  if (now > target) {
    target.setDate(target.getDate() + 1);
  }

  return target.getTime() - now.getTime();
};

const scheduleAbsentStatusAlerts = () => {
  const timeUntilRun = calculateTimeUntil11AM();
  console.log(`📅 Absent Status alerts scheduled in ${Math.round(timeUntilRun / 1000 / 60)} minutes (at 11:00 AM)`);

  setTimeout(() => {
    runAbsentStatusAlerts();
    setInterval(runAbsentStatusAlerts, 24 * 60 * 60 * 1000);
  }, timeUntilRun);
};

scheduleAbsentStatusAlerts();

// ========================================
// SCHEDULE-BASED LATE CHECK-IN NOTIFICATIONS
// Processes late_checkins rows (from DB triggers) and notifies T1/T2 via notifyLateArrival
// ========================================
const LATE_CHECKIN_NOTIFICATION_INTERVAL_MS = 2 * 60 * 1000;
const runLateCheckinNotifications = async () => {
  try {
    const result = await notificationHelper.processLateCheckinNotifications();
    if (result?.success && result.notificationCount > 0) {
      console.log(`✅ Late check-in (schedule) notifications sent: ${result.notificationCount}`);
    }
  } catch (err) {
    console.error("❌ Late check-in notification job error:", err.message);
  }
};
runLateCheckinNotifications();
setInterval(runLateCheckinNotifications, LATE_CHECKIN_NOTIFICATION_INTERVAL_MS);
console.log(
  `📅 Late check-in notification worker started (every ${LATE_CHECKIN_NOTIFICATION_INTERVAL_MS / 60000} min)`
);

// ========================================
// CONSECUTIVE DAYS WORKED (7TH DAY) SCHEDULER
// Runs daily at 8:00 AM to check for staff working 6+ consecutive days (Tiers 2 & 3)
// ========================================
const runConsecutiveDaysCheck = async () => {
  try {
    console.log("📅 Running Consecutive Days Worked checks...");
    const result = await notificationHelper.processConsecutiveDaysWorkedChecks();
    if (result.success) {
      console.log(`✅ Consecutive Days alerts sent: ${result.notificationCount}`);
    } else {
      console.error("❌ Consecutive Days check failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Consecutive Days check error:", err.message);
  }
};

// Calculate time until 8:00 AM
const calculateTimeUntil8AM = () => {
  const now = new Date();
  const target = new Date();
  target.setHours(8, 0, 0, 0);

  if (now > target) {
    target.setDate(target.getDate() + 1);
  }

  return target.getTime() - now.getTime();
};

// Schedule Consecutive Days check at 8:00 AM
const scheduleConsecutiveDaysCheck = () => {
  const timeUntilRun = calculateTimeUntil8AM();
  console.log(`📅 Consecutive Days check scheduled in ${Math.round(timeUntilRun / 1000 / 60)} minutes (at 8:00 AM)`);

  setTimeout(() => {
    runConsecutiveDaysCheck();
    setInterval(runConsecutiveDaysCheck, 24 * 60 * 60 * 1000); // Daily
  }, timeUntilRun);
};

scheduleConsecutiveDaysCheck();

// ========================================
// WASHROOM CLEANLINESS SCHEDULER
// Runs every 4 hours for Tiers 2 & 3
// ========================================
const runWashroomCleanlinessReminder = async () => {
  try {
    const result = await notificationHelper.processWashroomCleanlinessReminders();
    if (result.success && result.sentCount > 0) {
      console.log(`🚿 Washroom Cleanliness reminders sent: ${result.sentCount}`);
    }
  } catch (err) {
    console.error("❌ Washroom Cleanliness reminder error:", err.message);
  }
};

// Schedule every 4 hours (at 6 AM, 10 AM, 2 PM, 6 PM, 10 PM)
const WASHROOM_INTERVAL = 4 * 60 * 60 * 1000; // 4 hours
setTimeout(runWashroomCleanlinessReminder, 30000); // Run 30s after start
setInterval(runWashroomCleanlinessReminder, WASHROOM_INTERVAL);

console.log("📅 Washroom Cleanliness reminders scheduled (every 4 hours)");

// ========================================
// TRAVEL PATH CHECK SCHEDULER
// Runs based on settings from database
// ========================================
const runTravelPathReminder = async () => {
  try {
    // Single run: processor iterates companies and respects per-company travel_path.enabled.
    // (Previously this loop called the processor once per company, re-sending for every company each time.)
    const result = await notificationHelper.processTravelPathCheckReminders();
    if (result.success && result.sentCount > 0) {
      console.log(`🛤️ Travel Path reminders sent: ${result.sentCount}`);
    }
  } catch (err) {
    console.error("❌ Travel Path reminder error:", err.message);
  }
};

// Schedule based on settings (default 2 hours)
const scheduleTravelPathReminder = async () => {
  try {
    const { data: companies } = await query(
      `SELECT id FROM companies WHERE is_active = true LIMIT 1`
    );

    if (companies && companies.length > 0) {
      const settings = await notificationHelper.getNotificationSettings(companies[0].id);
      const intervalHours = settings.travel_path.enabled ? settings.travel_path.interval_hours : 2;
      const TRAVEL_PATH_INTERVAL = intervalHours * 60 * 60 * 1000;

      setTimeout(runTravelPathReminder, 35000); // Run 35s after start
      setInterval(runTravelPathReminder, TRAVEL_PATH_INTERVAL);

      console.log(`📅 Travel Path reminders scheduled (every ${intervalHours} hours)`);
    } else {
      // Default to 2 hours if no companies
      const TRAVEL_PATH_INTERVAL = 2 * 60 * 60 * 1000;
      setTimeout(runTravelPathReminder, 35000);
      setInterval(runTravelPathReminder, TRAVEL_PATH_INTERVAL);
      console.log("📅 Travel Path reminders scheduled (every 2 hours - default)");
    }
  } catch (err) {
    console.error("Error scheduling travel path reminders:", err);
    // Fallback to default
    const TRAVEL_PATH_INTERVAL = 2 * 60 * 60 * 1000;
    setTimeout(runTravelPathReminder, 35000);
    setInterval(runTravelPathReminder, TRAVEL_PATH_INTERVAL);
    console.log("📅 Travel Path reminders scheduled (every 2 hours - fallback)");
  }
};

scheduleTravelPathReminder();

// ========================================
// VENDOR PAYMENT DUE SCHEDULER
// Runs daily at 8:30 AM for Tiers 2 & 3
// ========================================
const runVendorPaymentReminders = async () => {
  try {
    console.log("💰 Running Vendor Payment Due reminders...");
    const result = await notificationHelper.processVendorPaymentReminders();
    if (result.success) {
      console.log(`✅ Vendor Payment reminders sent: ${result.sentCount}`);
    } else {
      console.error("❌ Vendor Payment reminders failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Vendor Payment reminder error:", err.message);
  }
};

// Calculate time until 8:30 AM
const calculateTimeUntil830AM = () => {
  const now = new Date();
  const target = new Date();
  target.setHours(8, 30, 0, 0);

  if (now > target) {
    target.setDate(target.getDate() + 1);
  }

  return target.getTime() - now.getTime();
};

// Schedule Vendor Payment reminders at 8:30 AM
const scheduleVendorPaymentReminders = () => {
  const timeUntilRun = calculateTimeUntil830AM();
  console.log(`📅 Vendor Payment reminders scheduled in ${Math.round(timeUntilRun / 1000 / 60)} minutes (at 8:30 AM)`);

  setTimeout(() => {
    runVendorPaymentReminders();
    setInterval(runVendorPaymentReminders, 24 * 60 * 60 * 1000); // Daily
  }, timeUntilRun);
};

scheduleVendorPaymentReminders();

// ========================================
// CUSTOMER PAYMENT DUE SCHEDULER
// Runs daily at 8:30 AM for Tiers 2 & 3
// ========================================
const runCustomerPaymentReminders = async () => {
  try {
    console.log("💰 Running Customer Payment Due reminders...");
    const result = await notificationHelper.processCustomerPaymentReminders();
    if (result.success) {
      console.log(`✅ Customer Payment reminders sent: ${result.sentCount}`);
    } else {
      console.error("❌ Customer Payment reminders failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Customer Payment reminder error:", err.message);
  }
};

// Calculate time until 8:30 AM
const calculateTimeUntil830AMForCustomer = () => {
  const now = new Date();
  const target = new Date();
  target.setHours(8, 30, 0, 0);
  if (target <= now) {
    target.setDate(target.getDate() + 1);
  }
  return target.getTime() - now.getTime();
};

// Schedule Customer Payment reminders at 8:30 AM
const scheduleCustomerPaymentReminders = () => {
  const timeUntilRun = calculateTimeUntil830AMForCustomer();
  console.log(`📅 Customer Payment reminders scheduled in ${Math.round(timeUntilRun / 1000 / 60)} minutes (at 8:30 AM)`);

  setTimeout(() => {
    runCustomerPaymentReminders();
    setInterval(runCustomerPaymentReminders, 24 * 60 * 60 * 1000); // Daily
  }, timeUntilRun);
};

scheduleCustomerPaymentReminders();

// ========================================
// PPF & CERAMIC COATING MAINTENANCE SCHEDULER
// Runs daily at 9:00 AM for Tiers 2 & 3 (+ CX)
// ========================================
const runMaintenanceServiceReminders = async () => {
  try {
    console.log("🛡️ Running PPF/Ceramic Coating maintenance reminders...");
    const result = await notificationHelper.processMaintenanceServiceReminders();
    if (result.success) {
      console.log(`✅ Maintenance Service reminders sent: ${result.sentCount}`);
    } else {
      console.error("❌ Maintenance Service reminders failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Maintenance Service reminder error:", err.message);
  }
};

// Calculate time until 9:00 AM (same as attendance reminder)
const calculateTimeUntil9AMForMaintenance = () => {
  const now = new Date();
  const target = new Date();
  target.setHours(9, 0, 0, 0);

  if (now > target) {
    target.setDate(target.getDate() + 1);
  }

  return target.getTime() - now.getTime();
};

// Schedule Maintenance Service reminders at 9:00 AM
const scheduleMaintenanceServiceReminders = () => {
  const timeUntilRun = calculateTimeUntil9AMForMaintenance();
  console.log(`📅 PPF/Ceramic maintenance reminders scheduled in ${Math.round(timeUntilRun / 1000 / 60)} minutes (at 9:00 AM)`);

  setTimeout(() => {
    runMaintenanceServiceReminders();
    setInterval(runMaintenanceServiceReminders, 24 * 60 * 60 * 1000); // Daily
  }, timeUntilRun);
};

scheduleMaintenanceServiceReminders();

// ========================================
// SERVICE TIME EXCEEDED (ESCALATION) SCHEDULER
// Runs every 1 minute to check for service delays - Tier 2 (5min/10min/15min alerts)
// ========================================
const runServiceTimeExceededCheck = async () => {
  try {
    const result = await notificationHelper.processServiceTimeExceededChecks();
    if (result.success && result.notificationCount > 0) {
      console.log(`⏱️ Service Time Exceeded alerts sent: ${result.notificationCount}`);
    } else if (!result.success && !result.transient) {
      console.error("❌ Service Time Exceeded check failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Service Time Exceeded check error:", err.message);
  }
};

// Schedule every 1 minute (along with MID inspection)
const SERVICE_TIME_CHECK_INTERVAL = 1 * 60 * 1000; // 1 minute
setTimeout(runServiceTimeExceededCheck, 40000); // Run 40s after start
setInterval(runServiceTimeExceededCheck, SERVICE_TIME_CHECK_INTERVAL);

console.log("📅 Service Time Exceeded escalation scheduler started (checks every 1 minute)");

// ========================================
// ELECTRICAL MAINTENANCE SCHEDULER
// Runs daily at 7:00 AM to check if 2 months passed - Tiers 1 & 2
// ========================================
const runElectricalMaintenanceReminder = async () => {
  try {
    console.log("🔌 Running Electrical Maintenance reminders...");
    const result = await notificationHelper.processElectricalMaintenanceReminders();
    if (result.success) {
      console.log(`✅ Electrical Maintenance reminders sent: ${result.sentCount}`);
    } else {
      console.error("❌ Electrical Maintenance reminders failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Electrical Maintenance reminder error:", err.message);
  }
};

// Calculate time until 7:00 AM
const calculateTimeUntil7AM = () => {
  const now = new Date();
  const target = new Date();
  target.setHours(7, 0, 0, 0);

  if (now > target) {
    target.setDate(target.getDate() + 1);
  }

  return target.getTime() - now.getTime();
};

// Schedule Electrical Maintenance reminders at 7:00 AM
const scheduleElectricalMaintenanceReminders = () => {
  const timeUntilRun = calculateTimeUntil7AM();
  console.log(`📅 Electrical Maintenance reminders scheduled in ${Math.round(timeUntilRun / 1000 / 60)} minutes (at 7:00 AM)`);

  setTimeout(() => {
    runElectricalMaintenanceReminder();
    setInterval(runElectricalMaintenanceReminder, 24 * 60 * 60 * 1000); // Daily
  }, timeUntilRun);
};

scheduleElectricalMaintenanceReminders();

// ========================================
// YELLOW TOWELS EXPIRY SCHEDULER
// Runs based on settings from database
// Weekly reminder to change towels and all related items
// ========================================
const runYellowTowelsExpiryCheck = async () => {
  try {
    // Get all companies and their settings
    const { data: companies, error } = await query(
      `SELECT id FROM companies WHERE is_active = true`
    );

    if (error) throw error;

    for (const company of (companies || [])) {
      const settings = await notificationHelper.getNotificationSettings(company.id);

      if (settings.yellow_towels.enabled) {
        const today = new Date();
        const dayOfWeek = today.getDay();
        const [hours, minutes] = settings.yellow_towels.time.split(':').map(Number);

        // Check if today is the scheduled day and time
        if (dayOfWeek === settings.yellow_towels.day_of_week) {
          const now = new Date();
          const scheduledTime = new Date();
          scheduledTime.setHours(hours, minutes, 0, 0);

          // Run if it's the scheduled time (within 1 minute window)
          if (Math.abs(now - scheduledTime) < 60000) {
            console.log(`🟡 Running Yellow Towels weekly reminder for company ${company.id}...`);
            const result = await notificationHelper.processYellowTowelsExpiryChecks();
            if (result.success) {
              console.log(`✅ Yellow Towels reminders sent: ${result.sentCount}`);
            }
          }
        }
      }
    }

    // Reschedule for next check (check every hour)
    scheduleYellowTowelsCheck();
  } catch (err) {
    console.error("❌ Yellow Towels check error:", err.message);
    // Reschedule even on error
    scheduleYellowTowelsCheck();
  }
};

// Calculate time until next scheduled check (check every hour)
const calculateTimeUntilNextCheck = () => {
  const now = new Date();
  const nextHour = new Date(now);
  nextHour.setHours(now.getHours() + 1, 0, 0, 0);
  return nextHour.getTime() - now.getTime();
};

// Schedule Yellow Towels check (runs every hour to check if it's time)
const scheduleYellowTowelsCheck = () => {
  const timeUntilRun = calculateTimeUntilNextCheck();
  const minutesUntil = Math.floor(timeUntilRun / (1000 * 60));

  setTimeout(runYellowTowelsExpiryCheck, timeUntilRun);

  // Also set up hourly interval
  if (!global.yellowTowelsInterval) {
    global.yellowTowelsInterval = setInterval(runYellowTowelsExpiryCheck, 60 * 60 * 1000); // Every hour
    console.log(`📅 Yellow Towels reminder scheduler started (checks every hour)`);
  }
};

scheduleYellowTowelsCheck();

// ========================================
// SCHEDULE EXPIRY ALERTS SCHEDULER
// Runs daily at 8:00 AM to check for schedules expiring in 1-2 days (Tiers 1 & 2)
// ========================================
const runScheduleExpiryCheck = async () => {
  try {
    console.log("📅 Running Schedule Expiry checks...");
    const result = await notificationHelper.processScheduleExpiryAlerts();
    if (result.success) {
      console.log(`✅ Schedule Expiry alerts sent: ${result.alertCount}`);
    } else {
      console.error("❌ Schedule Expiry check failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Schedule Expiry check error:", err.message);
  }
};

// Calculate time until 8:00 AM
const calculateTimeUntil8AMForSchedule = () => {
  const now = new Date();
  const target = new Date();
  target.setHours(8, 0, 0, 0);

  if (now > target) {
    target.setDate(target.getDate() + 1);
  }

  return target.getTime() - now.getTime();
};

// Schedule Schedule Expiry check at 8:00 AM
const scheduleScheduleExpiryCheck = () => {
  const timeUntilRun = calculateTimeUntil8AMForSchedule();
  console.log(`📅 Schedule Expiry check scheduled in ${Math.round(timeUntilRun / 1000 / 60)} minutes (at 8:00 AM)`);

  setTimeout(() => {
    runScheduleExpiryCheck();
    setInterval(runScheduleExpiryCheck, 24 * 60 * 60 * 1000); // Daily
  }, timeUntilRun);
};

scheduleScheduleExpiryCheck();

// ========================================
// CASH SKIM EVENING REMINDERS SCHEDULER
// Runs daily in the evening (6:00 PM) to remind about pending cash skim entries
// ========================================
const runCashSkimReminders = async () => {
  try {
    console.log("💰 Running Cash Skim Evening Reminders...");
    const result = await notificationHelper.processCashSkimReminders();
    if (result.success) {
      console.log(`✅ Cash Skim reminders sent: ${result.sentCount}`);
    } else {
      console.error("❌ Cash Skim reminders failed:", result.error);
    }
  } catch (err) {
    console.error("❌ Cash Skim reminder error:", err.message);
  }
};

// Calculate time until 6:00 PM (18:00)
const calculateTimeUntil6PM = () => {
  const now = new Date();
  const target = new Date();
  target.setHours(18, 0, 0, 0);

  // If it's already past 6 PM today, schedule for tomorrow
  if (now >= target) {
    target.setDate(target.getDate() + 1);
  }

  return target.getTime() - now.getTime();
};

// Schedule Cash Skim reminders
const scheduleCashSkimReminders = () => {
  const timeUntilRun = calculateTimeUntil6PM();
  const minutesUntil = Math.floor(timeUntilRun / (1000 * 60));
  console.log(`📅 Cash Skim reminder scheduled in ${minutesUntil} minutes (at 6:00 PM)`);

  setTimeout(() => {
    runCashSkimReminders();
    // After running, schedule the next one (24 hours later)
    setInterval(runCashSkimReminders, 24 * 60 * 60 * 1000); // 24 hours
  }, timeUntilRun);
};

scheduleCashSkimReminders();

// ========================================
// STAFF SCHEDULE EMAIL PUBLISHER
// Emails each Tier 4/5 staff member their NEXT-day schedule at 8 PM in their
// work location's timezone. Polls every 15 minutes; duplicates are prevented by
// staff_schedules.email_sent_at (only new/changed schedules are auto-sent).
// ========================================
const scheduleEmailPublisher = require("./utils/scheduleEmail");

const runScheduleEmailPublish = async () => {
  try {
    const result = await scheduleEmailPublisher.runScheduledScheduleEmails();
    if (result.sent > 0 || result.failed > 0) {
      console.log(
        `📧 Schedule emails sent: ${result.sent}${result.failed ? `, failed: ${result.failed}` : ""}`
      );
    }
  } catch (err) {
    console.error("❌ Schedule email publish error:", err.message);
  }
};

const SCHEDULE_EMAIL_POLL_MS = 15 * 60 * 1000; // every 15 minutes
setTimeout(runScheduleEmailPublish, 45000); // first run 45s after start
setInterval(runScheduleEmailPublish, SCHEDULE_EMAIL_POLL_MS);
console.log(
  "📅 Staff schedule email publisher scheduled (8 PM local per work location; polls every 15 min)"
);

console.log("✅ All notification schedulers initialized successfully!");

app.listen(PORT, () => {
  console.log(`✅ Server running on http://localhost:${PORT} — Meta routes v2 loaded`);
});
