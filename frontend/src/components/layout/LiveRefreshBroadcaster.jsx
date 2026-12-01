import { useLocation } from "react-router-dom";
import { useSilentPoll } from "../../hooks/useSilentPoll";
import { CRM_LIVE_REFRESH_EVENT } from "../../constants/liveRefresh";
import { getRefreshIntervalForPath } from "../../constants/refreshIntervals";

/** Emits a global live-refresh event on an interval (and when the tab becomes visible). */
export default function LiveRefreshBroadcaster() {
  const { pathname } = useLocation();
  const pollMs = getRefreshIntervalForPath(pathname);

  useSilentPoll(() => {
    window.dispatchEvent(new CustomEvent(CRM_LIVE_REFRESH_EVENT));
  }, pollMs);

  return null;
}
