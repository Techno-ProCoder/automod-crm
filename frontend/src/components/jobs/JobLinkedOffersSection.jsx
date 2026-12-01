import React, { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { FiGift } from "react-icons/fi";
import { getApiUrl } from "../../utils/apiPrefix";
import { jobBillingAPI } from "../../services/api";

const APPLIED_PREFIX = /^offer applied:\s*/i;

function normalizeInvoiceItems(invoice) {
  if (!invoice) return [];
  const raw = invoice.invoice_items ?? invoice.invoiceItems ?? [];
  if (Array.isArray(raw)) return raw;
  return [];
}

/** @returns {{ applied: string[], rewarded: { name: string, quantity: number }[] }} */
function parseOfferLinesFromInvoiceItems(invoiceItems) {
  const applied = [];
  const rewarded = [];
  for (const item of invoiceItems || []) {
    const d = String(item?.description ?? item?.Description ?? "").trim();
    if (APPLIED_PREFIX.test(d)) {
      applied.push(d.replace(APPLIED_PREFIX, "").trim());
    } else if (/^offer rewarded:/i.test(d)) {
      const withQty = d.match(/^offer rewarded:\s*(.+?)\s*\((\d+)\s+rewarded\)\s*$/i);
      if (withQty) {
        rewarded.push({
          name: withQty[1].trim(),
          quantity: Math.max(1, parseInt(withQty[2], 10) || 1),
        });
      } else {
        rewarded.push({
          name: d.replace(/^offer rewarded:\s*/i, "").trim(),
          quantity: 1,
        });
      }
    }
  }
  return { applied, rewarded };
}

function pathAllowsOfferFetch() {
  if (typeof window === "undefined") return false;
  const p = window.location.pathname;
  return (
    p.includes("/tier1/") ||
    p.includes("/tier1a/") ||
    p.includes("/tier2/") ||
    p.includes("/tier3/") ||
    p.includes("/tier4/")
  );
}

function resolveCustomerId(job) {
  if (!job) return null;
  return job.customer_id ?? job.customers?.id ?? null;
}

/**
 * Used on job: invoice + job_offer_redemptions.
 * Rewarded: job_offer_rewards (DB) + invoice line + customer_offers fallback — shows quantity rewarded, not wallet remaining.
 * Wallet: customer_offers include_depleted (remaining balances).
 */
export default function JobLinkedOffersSection({
  job,
  billingInvoice = null,
  reloadNonce = 0,
  compact = false,
  /** "column" = modal sidebar; "wide" = full-width grid; compact prop overrides both */
  layout = "wide",
  /** When true, render as a grey section card matching JobDetailsModal sections */
  asSectionCard = false,
  sectionCardStyle = null,
  theme = {
    border: "#E5E5E5",
    surface: "#ffffff",
    textPrimary: "#2E2E2E",
    textSecondary: "#6B7280",
    primary: "#FF7A00",
    mutedBg: "#f8fafc",
  },
}) {
  const customerId = resolveCustomerId(job);
  const jobId = job?.id;

  const [invoiceLocal, setInvoiceLocal] = useState(null);
  const [redemptions, setRedemptions] = useState([]);
  const [jobRewards, setJobRewards] = useState([]);
  const [rewardedFromDb, setRewardedFromDb] = useState([]);
  const [walletOffers, setWalletOffers] = useState([]);

  const effectiveInvoice = billingInvoice ?? invoiceLocal;
  const invoiceItems = useMemo(
    () => normalizeInvoiceItems(effectiveInvoice),
    [effectiveInvoice]
  );
  const invoiceParsed = useMemo(
    () => parseOfferLinesFromInvoiceItems(invoiceItems),
    [invoiceItems]
  );

  // Parent passes billing when JobDetailsModal already loaded it — avoid duplicate fetch
  useEffect(() => {
    if (billingInvoice != null || !jobId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await jobBillingAPI.getJobBilling(jobId);
        if (cancelled) return;
        if (res?.success && res?.hasBilling && res.invoice) {
          setInvoiceLocal(res.invoice);
        } else {
          setInvoiceLocal(null);
        }
      } catch {
        // Keep previous invoice on silent refresh failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [jobId, billingInvoice, reloadNonce]);

  useEffect(() => {
    if (!jobId || !pathAllowsOfferFetch()) return;
    let cancelled = false;
    (async () => {
      try {
        const token = localStorage.getItem("accessToken");
        const res = await axios.get(getApiUrl(`offers/job/${jobId}/redemptions`), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (cancelled) return;
        setRedemptions(Array.isArray(res.data?.redemptions) ? res.data.redemptions : []);
      } catch {
        // Keep previous redemptions on silent refresh failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [jobId, reloadNonce]);

  useEffect(() => {
    if (!jobId || !pathAllowsOfferFetch()) return;
    let cancelled = false;
    (async () => {
      try {
        const token = localStorage.getItem("accessToken");
        const res = await axios.get(getApiUrl(`offers/job/${jobId}/rewards`), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (cancelled) return;
        setJobRewards(Array.isArray(res.data?.rewards) ? res.data.rewards : []);
      } catch {
        // Keep previous rewards on silent refresh failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [jobId, reloadNonce]);

  useEffect(() => {
    if (!jobId || !customerId || !pathAllowsOfferFetch()) return;
    let cancelled = false;
    (async () => {
      try {
        const token = localStorage.getItem("accessToken");
        const res = await axios.get(getApiUrl(`offers/customer/${customerId}`), {
          headers: { Authorization: `Bearer ${token}` },
          params: { include_depleted: "1" },
        });
        const list = res.data?.customer_offers || [];
        if (cancelled) return;
        const jid = jobId;
        const jidNum = Number(jid);
        setRewardedFromDb(
          list.filter(
            (co) =>
              co.earned_from_job_id === jid ||
              co.earned_from_job_id === jidNum ||
              String(co.earned_from_job_id) === String(jid)
          )
        );
        setWalletOffers(list);
      } catch {
        // Keep previous wallet on silent refresh failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [jobId, customerId, reloadNonce]);

  useEffect(() => {
    setInvoiceLocal(null);
    setRedemptions([]);
    setJobRewards([]);
    setRewardedFromDb([]);
    setWalletOffers([]);
  }, [jobId]);

  const usedOnJobLines = useMemo(() => {
    const names = new Map();
    const add = (label, sub) => {
      const key = label.trim().toLowerCase();
      if (!key || names.has(key)) return;
      names.set(key, { label: label.trim(), sub });
    };

    invoiceParsed.applied.forEach((n) => add(n, "On invoice"));
    (redemptions || []).forEach((r) => {
      if (r.offer_name) add(r.offer_name, "Applied on this job");
    });

    return Array.from(names.values());
  }, [invoiceParsed.applied, redemptions]);

  const rewardedDisplay = useMemo(() => {
    const rows = [];
    const nameQtyKey = (name, q) => `${String(name || "").toLowerCase()}|${q}`;

    const nameQtyFromRewards = new Set(
      (jobRewards || []).map((r) =>
        nameQtyKey(r.offer_name, Math.max(1, parseInt(r.quantity, 10) || 1))
      )
    );

    (jobRewards || []).forEach((r) => {
      const name = r.offer_name || "Offer";
      const q = Math.max(1, parseInt(r.quantity, 10) || 1);
      rows.push({
        label: name,
        sub: `${q} rewarded on this job`,
      });
    });

    (invoiceParsed.rewarded || []).forEach(({ name, quantity }) => {
      const q = Math.max(1, parseInt(quantity, 10) || 1);
      if (nameQtyFromRewards.has(nameQtyKey(name, q))) return;
      nameQtyFromRewards.add(nameQtyKey(name, q));
      rows.push({
        label: name,
        sub: `${q} rewarded on this job`,
      });
    });

    const coIdsFromRewards = new Set(
      (jobRewards || []).map((r) => r.customer_offer_id).filter(Boolean)
    );

    rewardedFromDb.forEach((co) => {
      if (coIdsFromRewards.has(co.id)) return;
      const name = co.name || "Offer";
      const q = Math.max(1, parseInt(co.quantity, 10) || 1);
      rows.push({
        label: name,
        sub: `${q} rewarded on this job`,
      });
    });

    return rows;
  }, [jobRewards, invoiceParsed.rewarded, rewardedFromDb]);

  const walletLines = useMemo(() => {
    if (!walletOffers.length) return [];
    return walletOffers.map((co) => ({
      label: co.name || "Offer",
      sub:
        co.remaining != null
          ? `${co.remaining} remaining${co.remaining === 0 ? " (used up)" : ""}`
          : "",
    }));
  }, [walletOffers]);

  if (!pathAllowsOfferFetch() || !jobId) {
    return null;
  }

  const effectiveLayout = compact ? "compact" : layout;
  const isColumn = effectiveLayout === "column";
  const isWide = effectiveLayout === "wide";

  const pad = compact ? "10px 12px" : isColumn ? "8px" : "12px 14px";
  const sectionTitleSize = compact ? 12 : isColumn ? 16 : 14;
  const subsectionTitleSize = compact ? 11 : 12;
  const bodySize = compact ? 11 : isColumn ? 13 : 13;

  const usedEmptyHint =
    effectiveInvoice || redemptions.length > 0
      ? "No offers used on this job."
      : "Applied offers appear here after billing.";

  const showUsedBlock =
    usedOnJobLines.length > 0 ||
    redemptions.length > 0;

  const showRewardedBlock = Boolean(rewardedDisplay.length > 0);

  const showWalletBlock = Boolean(customerId);

  const ListBlock = ({ title, lines, emptyHint }) => (
    <div style={{ minWidth: 0 }}>
      <div
        style={{
          fontSize: subsectionTitleSize,
          fontWeight: 600,
          color: theme.textSecondary,
          marginBottom: 4,
        }}
      >
        {title}
      </div>
      {lines.length === 0 ? (
        <div
          style={{
            fontSize: bodySize,
            color: theme.textSecondary,
            lineHeight: 1.4,
          }}
        >
          {emptyHint}
        </div>
      ) : (
        <ul style={{ margin: 0, paddingLeft: 16, color: theme.textPrimary, fontSize: bodySize }}>
          {lines.map((line, i) => (
            <li key={i} style={{ marginBottom: 3 }}>
              <span style={{ fontWeight: 600 }}>{line.label || line}</span>
              {line.sub && (
                <span style={{ fontSize: bodySize - 1, color: theme.textSecondary, fontWeight: 400 }}>
                  {" "}
                  ({line.sub})
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  const blocks = [];

  if (showUsedBlock) {
    blocks.push(
      <ListBlock
        key="used"
        title="Used on this job"
        lines={usedOnJobLines}
        emptyHint={usedEmptyHint}
      />
    );
  }

  if (showRewardedBlock) {
    blocks.push(
      <ListBlock
        key="rewarded"
        title="Rewarded from this job"
        lines={rewardedDisplay}
        emptyHint="No offers granted from this job yet."
      />
    );
  }

  if (showWalletBlock) {
    blocks.push(
      <ListBlock
        key="wallet"
        title="Customer offer wallet"
        lines={walletLines}
        emptyHint="No offers on file for this customer."
      />
    );
  }

  const nothingToShow = blocks.length === 0;

  const cardStyle = sectionCardStyle?.card ?? {
    background: "#f3f4f6",
    borderRadius: 8,
    padding: "12px 14px",
    border: "1px solid #E5E7EB",
  };
  const cardTitleStyle = sectionCardStyle?.title ?? {
    margin: "0 0 8px 0",
    color: theme.textPrimary,
    fontSize: 16,
    fontWeight: 600,
  };
  const cardInsetStyle = sectionCardStyle?.inset ?? {
    padding: 8,
    background: "#ffffff",
    borderRadius: 6,
    border: "1px solid #E5E7EB",
    fontSize: 13,
  };

  const titleEl = (
    <h3
      style={{
        ...(asSectionCard ? cardTitleStyle : {
          marginBottom: 8,
          color: theme.textPrimary,
          fontSize: sectionTitleSize,
          fontWeight: 600,
          display: "flex",
          alignItems: "center",
          gap: 6,
        }),
      }}
    >
      {!asSectionCard && !isColumn && !compact && (
        <FiGift size={compact ? 14 : 16} color={theme.primary} />
      )}
      Offers on this job
    </h3>
  );

  const contentEl = (
    <div
      style={{
        ...(asSectionCard
          ? cardInsetStyle
          : {
              background: theme.mutedBg,
              borderRadius: compact ? 6 : 4,
              padding: pad,
              fontSize: bodySize,
            }),
      }}
    >
      {nothingToShow ? (
        <div style={{ color: theme.textSecondary, lineHeight: 1.4 }}>
          No offers linked to this job yet.
        </div>
      ) : (
        <div
          style={{
            display: isWide && !compact && !asSectionCard ? "grid" : "flex",
            gridTemplateColumns: isWide && !compact && !asSectionCard ? "repeat(3, minmax(0, 1fr))" : undefined,
            flexDirection: isWide && !compact && !asSectionCard ? undefined : "column",
            gap: isWide && !compact && !asSectionCard ? 16 : compact ? 8 : 10,
          }}
        >
          {blocks.map((block, index) => (
            <React.Fragment key={block.key}>
              {index > 0 && !(isWide && !compact && !asSectionCard) ? (
                <div style={{ height: 1, background: theme.border, margin: "2px 0" }} />
              ) : null}
              {block}
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );

  if (asSectionCard) {
    return (
      <div style={cardStyle}>
        {titleEl}
        {contentEl}
      </div>
    );
  }

  return (
    <div>
      {titleEl}
      {contentEl}
    </div>
  );
}
