import React from "react";
import {
  Tier1DashboardSkeleton,
  Tier1TablePageSkeleton,
  Tier1StaffPageSkeleton,
  Tier1JobsPageSkeleton,
  Tier1OffersPageSkeleton,
  Tier1BillingFullSkeleton,
  Tier1BillingTableSkeleton,
  Tier1BillingSectionSkeleton,
  Tier1AttendanceSkeleton,
  Tier1ScheduleSkeleton,
  Tier1MessagesSkeleton,
  Tier1ProfileSkeleton,
  Tier1NotificationsSkeleton,
  Tier1ReportsSkeleton,
  Tier1PerformanceSkeleton,
  Tier1InventoryApprovalsSkeleton,
  Tier1ModalFormSkeleton,
  Tier1ModalLargeSkeleton,
  Tier1ModalListSkeleton,
  Tier1CardBlockSkeleton,
  Tier1InlineBarSkeleton,
  Tier1InlineTableSkeleton,
  Tier1MetaInlineSkeleton,
  Tier1MetaCardSkeleton,
  Tier1MetaFullSkeleton,
  Tier1CustomerConnectFullSkeleton,
  Tier1PreviewPaneSkeleton,
  Tier1IntegrationLogoSkeleton,
  Tier1IntegrationCredentialsSkeleton,
  Tier1LeadsAllottedSkeleton,
  Tier1LeadsPerformanceSkeleton,
  Tier1ActivityLogSkeleton,
  Tier1JobHistorySkeleton,
  Tier1HistoryBlockSkeleton,
} from "./tier1PageSkeletons";

/** Maps `layout` prop on `<CrmSkeleton layout="..." />` to section-specific fallbacks (tier 1). */
const TIER1_LAYOUTS = {
  "tier1-dashboard": Tier1DashboardSkeleton,
  "tier1-table-page": Tier1TablePageSkeleton,
  "tier1-staff-page": Tier1StaffPageSkeleton,
  "tier1-jobs": Tier1JobsPageSkeleton,
  "tier1-offers-page": Tier1OffersPageSkeleton,
  "tier1-billing-full": Tier1BillingFullSkeleton,
  "tier1-billing-table": Tier1BillingTableSkeleton,
  "tier1-billing-section": Tier1BillingSectionSkeleton,
  "tier1-attendance": Tier1AttendanceSkeleton,
  "tier1-schedule": Tier1ScheduleSkeleton,
  "tier1-messages": Tier1MessagesSkeleton,
  "tier1-messages-contacts": Tier1MessagesSkeleton,
  "tier1-profile": Tier1ProfileSkeleton,
  "tier1-notifications": Tier1NotificationsSkeleton,
  "tier1-reports": Tier1ReportsSkeleton,
  "tier1-performance": Tier1PerformanceSkeleton,
  "tier1-inventory-approvals": Tier1InventoryApprovalsSkeleton,
  "tier1-modal-form": Tier1ModalFormSkeleton,
  "tier1-modal-large": Tier1ModalLargeSkeleton,
  "tier1-modal-list": Tier1ModalListSkeleton,
  "tier1-card-block": Tier1CardBlockSkeleton,
  "tier1-inline-bar": Tier1InlineBarSkeleton,
  "tier1-inline-table": Tier1InlineTableSkeleton,
  "tier1-meta-inline": Tier1MetaInlineSkeleton,
  "tier1-meta-card": Tier1MetaCardSkeleton,
  "tier1-meta-full": Tier1MetaFullSkeleton,
  "tier1-connect-full": Tier1CustomerConnectFullSkeleton,
  "tier1-preview": Tier1PreviewPaneSkeleton,
  "tier1-integration-logo": Tier1IntegrationLogoSkeleton,
  "tier1-integration-table": Tier1IntegrationCredentialsSkeleton,
  "tier1-leads-allotted": Tier1LeadsAllottedSkeleton,
  "tier1-leads-performance": Tier1LeadsPerformanceSkeleton,
  "tier1-activity-log": Tier1ActivityLogSkeleton,
  "tier1-job-history": Tier1JobHistorySkeleton,
  "tier1-history-block": Tier1HistoryBlockSkeleton,
};

/** tier1-* → tier0|tier2|tier3|tier4|tier5|tier6|shared|tier1a-* (same skeleton components). */
const TIER_PREFIXES = ["tier0", "tier2", "tier3", "tier4", "tier5", "tier6", "shared", "tier1a"];
const TIER_ALIASES = {};
for (const prefix of TIER_PREFIXES) {
  for (const [k, Comp] of Object.entries(TIER1_LAYOUTS)) {
    if (k.startsWith("tier1-")) {
      TIER_ALIASES[k.replace(/^tier1-/, `${prefix}-`)] = Comp;
    }
  }
}

/**
 * Explicit keys that don't mirror tier1 names (e.g. *-profile-page, billing tab names, modals, shared components).
 */
const EXTRA_LAYOUTS = {
  "tier3-reports-old-premium": Tier1ReportsSkeleton,
  "tier3-profile-page": Tier1ProfileSkeleton,
  "tier4-profile-page": Tier1ProfileSkeleton,
  "tier4-settings-page": Tier1TablePageSkeleton,
  "tier4-schedule-page": Tier1ScheduleSkeleton,
  "tier4-jobs-details": Tier1JobsPageSkeleton,
  "tier4-jobs-job-summary": Tier1JobsPageSkeleton,
  "tier5-job-details": Tier1JobsPageSkeleton,
  "tier5-myjobs": Tier1JobsPageSkeleton,
  "tier5-myjobs-details": Tier1JobsPageSkeleton,
  "tier5-myjobs-job-summary": Tier1JobsPageSkeleton,
  "tier3-inventory-warehouse-orders": Tier1TablePageSkeleton,
  "tier3-inventory-bill": Tier1ModalFormSkeleton,
  "tier3-inventory-page": Tier1TablePageSkeleton,
  "tier6-sku-discounts-table": Tier1TablePageSkeleton,
  "tier6-internal-orders-pricing": Tier1TablePageSkeleton,
  "tier6-internal-orders-table": Tier1TablePageSkeleton,
  "tier6-internal-orders-view": Tier1ModalLargeSkeleton,
  "tier6-internal-orders-inventory": Tier1TablePageSkeleton,
  "tier6-internal-orders-bill": Tier1ModalFormSkeleton,
  "tier6-purchase-orders-table": Tier1TablePageSkeleton,
  "tier6-vendors-table": Tier1TablePageSkeleton,
  "tier6-inventory-skus": Tier1TablePageSkeleton,
  "tier6-inventory-table": Tier1TablePageSkeleton,
  "tier3-internal-orders-table": Tier1TablePageSkeleton,
  "tier3-internal-orders-bill": Tier1ModalFormSkeleton,
  "tier0-locations-modal-list": Tier1ModalListSkeleton,
  "tier0-permissions-modal": Tier1ModalListSkeleton,
  "tier0-feedback-tickets": Tier1TablePageSkeleton,
  "tier0-onboarding-companies": Tier1TablePageSkeleton,
  "tier0-onboarding-locations": Tier1TablePageSkeleton,
  "tier0-onboarding-staff": Tier1TablePageSkeleton,
  "tier0-onboarding-sku": Tier1TablePageSkeleton,
  "tier0-onboarding-expertise": Tier1TablePageSkeleton,
  "tier0-onboarding-services": Tier1TablePageSkeleton,
  "tier0-system-analytics": Tier1DashboardSkeleton,
  "tier0-users": Tier1TablePageSkeleton,
  "tier0-database-admin": Tier1TablePageSkeleton,
  "tier0-system-health": Tier1PerformanceSkeleton,
  "tier0-locations": Tier1TablePageSkeleton,
  "tier0-companies": Tier1TablePageSkeleton,
  "tier0-dashboard": Tier1DashboardSkeleton,
  "shared-feedback-list": Tier1TablePageSkeleton,
  "shared-manual-dump": Tier1TablePageSkeleton,
  "shared-profile-page": Tier1ProfileSkeleton,
  "shared-attendance-history": Tier1AttendanceSkeleton,
  "shared-messages-conversations": Tier1MessagesSkeleton,
  "shared-notifications": Tier1NotificationsSkeleton,
  "tier1a-staff-approval": Tier1StaffPageSkeleton,
  "tier1a-inventory-approval": Tier1InventoryApprovalsSkeleton,
  "pending-assignment": Tier1TablePageSkeleton,
  "job-media-upload-grid": Tier1TablePageSkeleton,
  "staff-doc-upload-list": Tier1ModalListSkeleton,
  "salary-tab-report": Tier1TablePageSkeleton,
  "customer-offers-apply-table": Tier1TablePageSkeleton,
  "payment-billing-sku-stock": Tier1InlineTableSkeleton,
  "payment-billing-offers-select": Tier1InlineTableSkeleton,
  "add-job-form-prev-jobs": Tier1TablePageSkeleton,
  "direct-job-form-prev-jobs-inline": Tier1TablePageSkeleton,
  "direct-job-form-prev-jobs": Tier1TablePageSkeleton,
  "job-details-modal-services": Tier1CardBlockSkeleton,
  "job-details-billing-modal": Tier1BillingSectionSkeleton,
  "job-details-grant-offers": Tier1ModalFormSkeleton,
  "job-details-refund-billing": Tier1BillingSectionSkeleton,
  "app-bootstrap": Tier1DashboardSkeleton,
  "auth-bootstrap": Tier1DashboardSkeleton,
  "tier3-messages-placeholder": Tier1MessagesSkeleton,
  "tier3-schedule-bookings": Tier1ScheduleSkeleton,
  "tier4-messages-placeholder": Tier1MessagesSkeleton,
  "tier3-billing-page": Tier1BillingFullSkeleton,
  "tier3-billing-pending": Tier1BillingTableSkeleton,
  "tier3-billing-due": Tier1BillingTableSkeleton,
  "tier3-billing-refunds": Tier1BillingTableSkeleton,
  "tier3-billing-refund-modal": Tier1ModalFormSkeleton,
  "tier3-billing-cash-collection": Tier1BillingSectionSkeleton,
  "tier3-customers-table": Tier1TablePageSkeleton,
  "tier3-services": Tier1TablePageSkeleton,
  "tier3-staff-table": Tier1TablePageSkeleton,
  "tier3-staff-documents": Tier1ModalListSkeleton,
  "tier3-inventory-skus": Tier1TablePageSkeleton,
  "tier3-inventory-stock": Tier1TablePageSkeleton,
  "tier3-inventory-transfers": Tier1TablePageSkeleton,
  "tier4-customers-table": Tier1TablePageSkeleton,
};

const LAYOUT_FALLBACK_MAP = { ...TIER1_LAYOUTS, ...TIER_ALIASES, ...EXTRA_LAYOUTS };

/**
 * Resolves `layout` for any tier (tier1-*, tier2-*, tier0-*, shared-*, …) to structured fallbacks.
 * @param {string} [layout]
 * @returns {React.ReactNode | null}
 */
export function getTier1LayoutFallback(layout) {
  if (!layout || typeof layout !== "string") return null;
  const Comp = LAYOUT_FALLBACK_MAP[layout];
  if (!Comp) return null;
  return <Comp />;
}
