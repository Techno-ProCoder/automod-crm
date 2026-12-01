import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Persist the selected job in URL search params so Current Job survives refresh.
 * - embedded (tier 1/2/3 my-jobs panel): parent owns ?tab=my-jobs; this hook manages ?jobId=
 * - standalone (tier 4/5): also syncs ?tab=assigned-jobs|current-job
 */
export function useMyJobUrlState({ embedded = false } = {}) {
  const [searchParams, setSearchParams] = useSearchParams();

  const getJobIdFromUrl = useCallback(() => {
    const raw = searchParams.get("jobId") || searchParams.get("id");
    return raw != null && String(raw).trim() !== "" ? String(raw).trim() : null;
  }, [searchParams]);

  const syncJobSelectionToUrl = useCallback(
    (jobId, subTab = "current-job") => {
      const next = new URLSearchParams(searchParams);

      if (jobId != null && jobId !== "") {
        next.set("jobId", String(jobId));
        next.delete("id");
      } else {
        next.delete("jobId");
        next.delete("id");
      }

      if (!embedded) {
        const resolvedTab =
          subTab === "current-job" && jobId != null && jobId !== ""
            ? "current-job"
            : "assigned-jobs";
        next.set("tab", resolvedTab);
      } else if (jobId != null && jobId !== "") {
        next.set("tab", "my-jobs");
      }

      setSearchParams(next, { replace: true });
    },
    [embedded, searchParams, setSearchParams]
  );

  return { getJobIdFromUrl, syncJobSelectionToUrl };
}
