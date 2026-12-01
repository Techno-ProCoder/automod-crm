import React from "react";
import {
  SkRoot,
  SkCol,
  SkRow,
  SkBlock,
  SkCircle,
  SkPageHeader,
  SkToolbar,
  SkStatGrid,
  SkDataTable,
  SkTabs,
  SkTwoColumn,
  SkList,
  SkChatSplit,
  sk,
} from "./primitives";

export function Tier1DashboardSkeleton() {
  return (
    <SkRoot minHeight="calc(100vh - 64px)" pad={10}>
      <SkBlock w="38%" h={20} r={6} style={{ marginBottom: 10 }} />
      <SkStatGrid n={4} />
      <SkTwoColumn leftMinH={200} rightMinH={240} />
      <SkCol gap={10}>
        <SkBlock w="32%" h={14} r={5} />
        <div style={{ border: sk.border, borderRadius: sk.radius, padding: 12, background: "#fafafa" }}>
          <SkBlock w="100%" h={160} r={10} />
        </div>
      </SkCol>
      <div style={{ marginTop: 12 }}>
        <SkBlock w="36%" h={14} r={5} style={{ marginBottom: 10 }} />
        <SkList items={4} />
      </div>
    </SkRoot>
  );
}

export function Tier1TablePageSkeleton() {
  return (
    <SkRoot>
      <SkPageHeader />
      <SkToolbar chips={3} />
      <SkDataTable columns={7} rows={9} />
    </SkRoot>
  );
}

export function Tier1StaffPageSkeleton() {
  return (
    <SkRoot>
      <SkPageHeader actions={3} />
      <SkTabs n={4} />
      <SkToolbar chips={2} />
      <SkDataTable columns={11} rows={8} />
    </SkRoot>
  );
}

export function Tier1JobsPageSkeleton() {
  return (
    <SkRoot>
      <SkPageHeader />
      <SkToolbar searchWide chips={4} />
      <SkTwoColumn leftMinH={180} rightMinH={200} />
      <SkDataTable columns={8} rows={7} />
    </SkRoot>
  );
}

export function Tier1OffersPageSkeleton() {
  return (
    <SkRoot>
      <SkPageHeader />
      <SkTabs n={5} />
      <SkToolbar chips={2} />
      <SkDataTable columns={6} rows={8} />
    </SkRoot>
  );
}

export function Tier1BillingFullSkeleton() {
  return (
    <SkRoot>
      <SkPageHeader />
      <SkTabs n={6} />
      <SkToolbar chips={1} />
      <SkDataTable columns={8} rows={7} />
    </SkRoot>
  );
}

export function Tier1BillingTableSkeleton() {
  return (
    <SkCol gap={0} style={{ padding: "8px 0" }}>
      <SkDataTable columns={8} rows={6} />
    </SkCol>
  );
}

export function Tier1BillingSectionSkeleton() {
  return (
    <div style={{ padding: "16px 12px", width: "100%" }}>
      <SkDataTable columns={5} rows={5} />
    </div>
  );
}

export function Tier1AttendanceSkeleton() {
  return (
    <SkRoot>
      <SkPageHeader />
      <SkRow style={{ marginBottom: 12, gap: 10 }}>
        {Array.from({ length: 5 }).map((_, i) => (
          <SkBlock key={i} w={100} h={40} r={8} />
        ))}
      </SkRow>
      <SkDataTable columns={7} rows={10} />
    </SkRoot>
  );
}

export function Tier1ScheduleSkeleton() {
  return (
    <SkRoot>
      <SkPageHeader />
      <SkStatGrid n={4} />
      <SkCol gap={10} style={{ marginTop: 8 }}>
        <SkBlock w="100%" h={280} r={sk.radius} style={{ background: sk.bgMuted, border: sk.border }} />
      </SkCol>
    </SkRoot>
  );
}

export function Tier1MessagesSkeleton() {
  return (
    <SkRoot pad={0} minHeight="calc(100vh - 64px)">
      <div style={{ padding: 12 }}>
        <SkChatSplit />
      </div>
    </SkRoot>
  );
}

export function Tier1ProfileSkeleton() {
  return (
    <SkRoot>
      <SkRow gap={16} style={{ marginBottom: 20 }}>
        <SkBlock w={96} h={96} r={48} />
        <SkCol gap={10} style={{ flex: 1 }}>
          <SkBlock w="40%" h={22} />
          <SkBlock w="55%" h={14} />
        </SkCol>
      </SkRow>
      {Array.from({ length: 6 }).map((_, i) => (
        <SkRow key={i} style={{ marginBottom: 14, alignItems: "center" }}>
          <SkBlock w="22%" h={12} style={{ marginRight: 16 }} />
          <SkBlock w="55%" h={38} r={8} />
        </SkRow>
      ))}
    </SkRoot>
  );
}

export function Tier1NotificationsSkeleton() {
  return (
    <SkRoot>
      <SkPageHeader actions={1} />
      <SkList items={8} />
    </SkRoot>
  );
}

export function Tier1ReportsSkeleton() {
  return (
    <SkRoot>
      <SkPageHeader />
      <SkToolbar chips={3} />
      <SkStatGrid n={3} />
      <SkTwoColumn />
      <SkDataTable columns={5} rows={6} />
    </SkRoot>
  );
}

export function Tier1PerformanceSkeleton() {
  return (
    <SkRoot>
      <SkPageHeader />
      <SkStatGrid n={4} />
      <SkBlock w="100%" h={220} r={sk.radius} style={{ marginBottom: 12, background: sk.bgMuted, border: sk.border }} />
      <SkDataTable columns={6} rows={7} />
    </SkRoot>
  );
}

export function Tier1InventoryApprovalsSkeleton() {
  return (
    <SkRoot>
      <SkPageHeader actions={1} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div style={{ border: sk.border, borderRadius: sk.radius, padding: 14, minHeight: 200 }}>
          <SkBlock w="55%" h={14} style={{ marginBottom: 12 }} />
          <SkDataTable columns={3} rows={4} />
        </div>
        <div style={{ border: sk.border, borderRadius: sk.radius, padding: 14, minHeight: 200 }}>
          <SkBlock w="55%" h={14} style={{ marginBottom: 12 }} />
          <SkDataTable columns={3} rows={4} />
        </div>
      </div>
    </SkRoot>
  );
}

export function Tier1ModalFormSkeleton() {
  return (
    <SkCol gap={14} style={{ padding: "8px 4px", width: "100%" }}>
      {Array.from({ length: 5 }).map((_, i) => (
        <SkCol key={i} gap={6}>
          <SkBlock w="32%" h={11} />
          <SkBlock w="100%" h={40} r={8} />
        </SkCol>
      ))}
    </SkCol>
  );
}

export function Tier1ModalLargeSkeleton() {
  return (
    <SkCol gap={12} style={{ padding: 12, width: "100%" }}>
      <SkBlock w="48%" h={16} />
      <SkBlock w="100%" h={120} r={10} />
      <SkDataTable columns={4} rows={5} />
    </SkCol>
  );
}

export function Tier1ModalListSkeleton() {
  return (
    <SkCol gap={10} style={{ padding: 8, width: "100%" }}>
      {Array.from({ length: 6 }).map((_, i) => (
        <SkRow key={i} gap={10} style={{ padding: "12px 0", borderBottom: "1px solid rgba(15,23,42,0.06)" }}>
          <SkCircle size={40} />
          <SkCol gap={6} style={{ flex: 1 }}>
            <SkBlock w="65%" h={13} />
            <SkBlock w="40%" h={10} />
          </SkCol>
        </SkRow>
      ))}
    </SkCol>
  );
}

export function Tier1CardBlockSkeleton() {
  return (
    <SkCol gap={10} style={{ padding: 12, width: "100%" }}>
      <SkBlock w="45%" h={14} />
      <SkBlock w="100%" h={56} r={10} />
      <SkBlock w="100%" h={56} r={10} />
    </SkCol>
  );
}

export function Tier1InlineBarSkeleton() {
  return <SkBlock w="100%" h={36} r={6} />;
}

export function Tier1InlineTableSkeleton() {
  return (
    <div style={{ padding: "8px 0" }}>
      <SkDataTable columns={4} rows={3} />
    </div>
  );
}

export function Tier1MetaInlineSkeleton() {
  return (
    <SkCol gap={10} style={{ padding: 16, width: "100%" }}>
      <SkRow gap={10}>
        <SkCircle size={48} />
        <SkCol gap={6} style={{ flex: 1 }}>
          <SkBlock w="50%" h={16} />
          <SkBlock w="70%" h={11} />
        </SkCol>
      </SkRow>
      <SkBlock w="100%" h={80} r={10} />
    </SkCol>
  );
}

export function Tier1MetaCardSkeleton() {
  return (
    <div style={{ padding: 20, textAlign: "center" }}>
      <SkBlock w="60%" h={14} style={{ margin: "0 auto 12px" }} />
      <SkBlock w="100%" h={100} r={12} />
    </div>
  );
}

export function Tier1MetaFullSkeleton() {
  return (
    <SkRoot>
      <SkPageHeader actions={2} />
      <SkTabs n={4} />
      <SkStatGrid n={3} />
      <SkTwoColumn />
      <SkDataTable columns={5} rows={5} />
    </SkRoot>
  );
}

export function Tier1CustomerConnectFullSkeleton() {
  return (
    <SkRoot>
      <SkTabs n={4} />
      <SkPageHeader />
      <SkToolbar chips={3} />
      <SkDataTable columns={7} rows={8} />
    </SkRoot>
  );
}

export function Tier1PreviewPaneSkeleton() {
  return (
    <SkCol gap={0} style={{ width: "100%", minHeight: 400, border: sk.border, borderRadius: sk.radius, overflow: "hidden" }}>
      <div style={{ padding: 10, borderBottom: sk.border, background: "#f9fafb" }}>
        <SkBlock w="35%" h={12} />
      </div>
      <SkBlock w="100%" h={360} r={0} style={{ borderRadius: 0 }} />
    </SkCol>
  );
}

export function Tier1IntegrationLogoSkeleton() {
  return (
    <SkCol gap={12} style={{ alignItems: "center", padding: 20 }}>
      <SkBlock w={200} h={120} r={12} />
      <SkBlock w={140} h={36} r={8} />
    </SkCol>
  );
}

export function Tier1IntegrationCredentialsSkeleton() {
  return (
    <div style={{ padding: "20px 16px" }}>
      <SkDataTable columns={4} rows={5} />
    </div>
  );
}

export function Tier1LeadsAllottedSkeleton() {
  return (
    <SkRoot>
      <SkPageHeader />
      <SkStatGrid n={4} />
      <SkToolbar chips={4} />
      <SkTwoColumn leftMinH={160} rightMinH={160} />
      <SkDataTable columns={6} rows={8} />
    </SkRoot>
  );
}

export function Tier1LeadsPerformanceSkeleton() {
  return (
    <SkCol gap={10} style={{ padding: 12 }}>
      <SkStatGrid n={3} />
      <SkBlock w="100%" h={180} r={sk.radius} />
    </SkCol>
  );
}

export function Tier1ActivityLogSkeleton() {
  return (
    <SkCol gap={8} style={{ padding: 8 }}>
      <SkList items={7} />
    </SkCol>
  );
}

export function Tier1JobHistorySkeleton() {
  return (
    <SkCol gap={8} style={{ padding: 4 }}>
      {Array.from({ length: 4 }).map((_, i) => (
        <SkRow key={i} gap={8} style={{ padding: "10px 0" }}>
          <SkBlock w={72} h={11} />
          <SkBlock w="55%" h={12} />
        </SkRow>
      ))}
    </SkCol>
  );
}

export function Tier1HistoryBlockSkeleton() {
  return <Tier1JobHistorySkeleton />;
}
