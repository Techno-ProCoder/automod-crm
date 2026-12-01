import React from "react";
import {
  CRM_PAGE_HEADER,
  CRM_PAGE_HEADER_BAR,
  CRM_PAGE_HEADER_INNER,
  CRM_PAGE_HEADER_TEXT,
  CRM_PAGE_HEADER_TITLE,
  CRM_PAGE_HEADER_SUBTITLE,
  CRM_PAGE_HEADER_ACTIONS,
} from "../../utils/pageHeaderStyles";

/**
 * Unified page header used across all CRM tiers.
 * @param {"card"|"bar"} variant — card (default) for tier 1–8 pages; bar for tier 0 full-width strip
 */
export default function PageHeader({
  title,
  subtitle,
  icon = null,
  actions = null,
  variant = "card",
  className = "",
  style = {},
}) {
  const rootClass =
    variant === "bar"
      ? `${CRM_PAGE_HEADER_BAR} page-header-row ${className}`.trim()
      : `${CRM_PAGE_HEADER} page-header-row ${className}`.trim();

  return (
    <div className={rootClass} style={style}>
      <div className={CRM_PAGE_HEADER_INNER}>
        <div className={CRM_PAGE_HEADER_TEXT}>
          {icon ? <div className="crm-page-header__icon">{icon}</div> : null}
          <div>
            <h1 className={CRM_PAGE_HEADER_TITLE}>{title}</h1>
            {subtitle ? <p className={CRM_PAGE_HEADER_SUBTITLE}>{subtitle}</p> : null}
          </div>
        </div>
        {actions ? <div className={CRM_PAGE_HEADER_ACTIONS}>{actions}</div> : null}
      </div>
    </div>
  );
}
