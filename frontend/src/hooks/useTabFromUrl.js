import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Sync page tab state from ?tab= URL query param (e.g. sidebar dropdown links).
 * Only reacts when the URL tab value changes — not on every render.
 */
export function useTabFromUrl(setActiveTab, validTabs, aliases = null) {
  const [searchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");

  const validTabsRef = useRef(validTabs);
  const aliasesRef = useRef(aliases);
  validTabsRef.current = validTabs;
  aliasesRef.current = aliases;

  useEffect(() => {
    if (!tabParam) return;

    const resolvedTab = aliasesRef.current?.[tabParam] ?? tabParam;
    const tabs = validTabsRef.current;
    if (tabs && !tabs.includes(resolvedTab)) return;

    setActiveTab(resolvedTab);
  }, [tabParam, setActiveTab]);
}
