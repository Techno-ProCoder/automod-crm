import { REFRESH_INTERVALS } from "./refreshIntervals";

/** Global live-refresh tick interval (ms) while the tab is visible. */
export const CRM_LIVE_REFRESH_POLL_MS = REFRESH_INTERVALS.RELAXED;

/** Dispatched from layout shells; pages subscribe via useLiveRefresh. */
export const CRM_LIVE_REFRESH_EVENT = "crm-page-live-refresh";

export { REFRESH_INTERVALS };
