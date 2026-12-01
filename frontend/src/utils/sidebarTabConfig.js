/**
 * Maps sidebar routes to page tab options for hover dropdowns.
 * Keys match the last segment of each menu item path (e.g. /tier1/staff → staff).
 */

const STAFF_TABS = {
  1: [
    { id: "staff", label: "Staff" },
    { id: "groups", label: "Group Allocation" },
    { id: "schedule", label: "Manage Schedule" },
    { id: "employee-feedback", label: "Employee Feedback" },
    { id: "salary", label: "Salary" },
  ],
  "1a": [
    { id: "staff", label: "Staff" },
    { id: "groups", label: "Group Allocation" },
    { id: "schedule", label: "Manage Schedule" },
    { id: "employee-feedback", label: "Employee Feedback" },
    { id: "salary", label: "Salary" },
    { id: "approvals", label: "Approvals" },
  ],
  2: [
    { id: "staff", label: "Staff" },
    { id: "groups", label: "Group Allocation" },
    { id: "schedule", label: "Manage Schedule" },
    { id: "employee-feedback", label: "Employee Feedback" },
  ],
  3: [
    { id: "staff", label: "Staff" },
    { id: "groups", label: "Group Allocation" },
    { id: "schedule", label: "Manage Schedule" },
  ],
};

const INVENTORY_TABS_TIER1 = [
  { id: "skus", label: "SKUs" },
  { id: "stock", label: "Stock Levels" },
  { id: "purchase-orders", label: "Warehouse Orders" },
  { id: "transfers", label: "Stock Transfers" },
];

const INVENTORY_TABS_TIER1A = [
  ...INVENTORY_TABS_TIER1,
  { id: "approvals", label: "Approvals" },
];

const JOBS_TABS = [
  { id: "all", label: "All Jobs" },
  { id: "my-jobs", label: "My Jobs" },
  { id: "delays", label: "Delay Approvals" },
];

const JOBS_TABS_TIER4_5 = [
  { id: "assigned-jobs", label: "Assigned Jobs" },
  { id: "current-job", label: "Current Job" },
];

const JOBS_TABS_TIER8 = [
  { id: "assigned-jobs", label: "Assigned Jobs" },
  { id: "current-job", label: "Current Job" },
  { id: "driving-jobs", label: "Driver Job" },
];

const ATTENDANCE_TABS_TIER1 = [
  { id: "all", label: "Company Attendance" },
  { id: "pending", label: "Pending Approval" },
  { id: "late-checkins", label: "Late Check-ins" },
];

const BILLING_TABS_TIER1 = [
  { id: "invoices", label: "All Invoices" },
  { id: "pending", label: "Pending Payments" },
  { id: "due", label: "Due Payments" },
  { id: "refunds", label: "Refunds" },
  { id: "expenses", label: "Expenses" },
  { id: "reconciliation-logs", label: "Reconciliation Logs" },
  { id: "cash-collection", label: "Cash Collection (Skim)" },
];

const LEADS_TABS_ADMIN = [
  { id: "leads", label: "Leads" },
  { id: "assigned", label: "Assigned Leads" },
  { id: "mine", label: "My Assigned Leads" },
  { id: "followups", label: "Follow-ups" },
  { id: "performance", label: "Performance" },
];

const LEADS_TABS_STAFF = [
  { id: "leads", label: "My Leads" },
  { id: "followups", label: "Follow-ups" },
  { id: "performance", label: "Performance" },
];

export const PAGE_TABS = {
  staff: { tiers: STAFF_TABS },
  inventory: {
    tiers: {
      1: INVENTORY_TABS_TIER1,
      "1a": INVENTORY_TABS_TIER1A,
      2: INVENTORY_TABS_TIER1,
      3: [
        { id: "skus", label: "SKUs" },
        { id: "stock", label: "Stock Levels" },
        { id: "warehouse-orders", label: "Warehouse Orders" },
        { id: "transfers", label: "Stock Transfers" },
      ],
      6: [
        { id: "skus", label: "Company SKUs" },
        { id: "stock", label: "Warehouse Stock" },
      ],
    },
  },
  jobs: {
    tiers: {
      1: JOBS_TABS,
      "1a": JOBS_TABS,
      2: JOBS_TABS,
      3: JOBS_TABS,
      4: JOBS_TABS_TIER4_5,
      5: JOBS_TABS_TIER4_5,
      8: JOBS_TABS_TIER8,
    },
  },
  attendance: {
    tiers: {
      1: ATTENDANCE_TABS_TIER1,
      "1a": ATTENDANCE_TABS_TIER1,
      2: [
        { id: "all", label: "Regional Attendance" },
        { id: "pending", label: "Pending Approval" },
        { id: "late-checkins", label: "Late Check-ins" },
      ],
      3: [
        { id: "all", label: "Store Attendance" },
        { id: "pending", label: "Pending Approval" },
      ],
    },
  },
  billing: {
    tiers: {
      1: BILLING_TABS_TIER1,
      "1a": BILLING_TABS_TIER1,
      2: BILLING_TABS_TIER1,
      3: BILLING_TABS_TIER1.filter((t) => t.id !== "reconciliation-logs"),
    },
  },
  "leads-allotted": {
    tiers: {
      1: LEADS_TABS_ADMIN,
      "1a": LEADS_TABS_ADMIN,
      2: LEADS_TABS_STAFF,
      3: LEADS_TABS_STAFF,
    },
  },
  "meta-dashboard": {
    tabs: [
      { id: "overview", label: "Overview" },
      { id: "ads", label: "Ads & Campaigns" },
      { id: "leads", label: "Leads" },
    ],
  },
  offers: {
    tabs: [
      { id: "offers", label: "Offers" },
      { id: "taxes", label: "Taxes" },
    ],
  },
  "customer-connect": {
    tabs: [
      { id: "jobs", label: "Jobs Mails" },
      { id: "marketing", label: "Marketing Mails" },
    ],
  },
  "integration-settings": {
    tabs: [
      { id: "integrations", label: "Integrations" },
      { id: "company", label: "Company Branding" },
    ],
  },
  notifications: {
    tabs: [
      { id: "notifications", label: "Notifications" },
      { id: "settings", label: "Settings" },
    ],
  },
  "internal-orders": {
    tabs: [
      { id: "orders", label: "Orders" },
      { id: "pricing", label: "Define Order Pricing" },
    ],
  },
  onboarding: {
    tabs: [
      { id: "company", label: "Company" },
      { id: "locations", label: "Locations" },
      { id: "staff", label: "Staff" },
      { id: "sku", label: "SKU" },
      { id: "expertise", label: "Expertise" },
      { id: "services", label: "Services" },
    ],
  },
};

export function getRouteSegment(path) {
  const parts = String(path || "").split("/").filter(Boolean);
  return parts[parts.length - 1] || "";
}

export function getTabsForMenuItem(path, tier) {
  const segment = getRouteSegment(path);
  const config = PAGE_TABS[segment];
  if (!config) return null;

  const tierKey = String(tier);
  if (config.tiers) {
    return config.tiers[tierKey] || config.tiers[tier] || null;
  }
  return config.tabs || null;
}

export function menuItemHasTabs(path, tier) {
  const tabs = getTabsForMenuItem(path, tier);
  return Array.isArray(tabs) && tabs.length > 0;
}
