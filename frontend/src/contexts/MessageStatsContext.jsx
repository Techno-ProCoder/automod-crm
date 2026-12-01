import React, { createContext, useContext, useState, useEffect, useCallback } from "react";

import axios from "axios";

import { getApiUrl } from "../utils/apiPrefix";

import { useAuthOptional } from "./AuthContext";

import { processLatestInbound, resetMessageInboundBaseline } from "../utils/messageInboundSync";
import { registerNotificationPermissionOnClick } from "../utils/browserNotifications";
import { REFRESH_INTERVALS } from "../constants/refreshIntervals";



export const CRM_MESSAGE_STATS_REFRESH = "crm-message-stats-refresh";



const MessageStatsContext = createContext(null);



export function MessageStatsProvider({ children }) {

  const auth = useAuthOptional();

  const user = auth?.user ?? null;

  const [unreadChatsCount, setUnreadChatsCount] = useState(0);



  const refreshStats = useCallback(async () => {

    try {

      const tierLevel = user?.tierLevel ?? user?.tier_level;

      if (!user || tierLevel === 7) return;

      const token = localStorage.getItem("accessToken");

      if (!token) return;

      const response = await axios.get(getApiUrl("messages/unread-count"), {

        headers: { Authorization: `Bearer ${token}` },

      });

      if (response.data?.success) {

        setUnreadChatsCount(response.data.unreadCount ?? 0);

        processLatestInbound(response.data.latestInbound);

      }

    } catch (err) {

      if (err.response?.status !== 401 && err.response?.status !== 400) {

        console.error("Message stats refresh failed:", err);

      }

    }

  }, [user]);



  useEffect(() => {

    const tierLevel = user?.tierLevel ?? user?.tier_level;

    if (!user || tierLevel === 7) {

      setUnreadChatsCount(0);

      resetMessageInboundBaseline();

      return;

    }

    const t = setTimeout(() => refreshStats(), 300);

    return () => clearTimeout(t);

  }, [user, refreshStats]);



  useEffect(() => {

    const tierLevel = user?.tierLevel ?? user?.tier_level;

    if (!user || tierLevel === 7) return;

    const cleanupPermission = registerNotificationPermissionOnClick();

    const POLL_MS = REFRESH_INTERVALS.STANDARD;

    const id = setInterval(refreshStats, POLL_MS);

    const onFocus = () => refreshStats();

    const onVis = () => {

      if (!document.hidden) refreshStats();

    };

    const onCustom = () => refreshStats();

    window.addEventListener("focus", onFocus);

    document.addEventListener("visibilitychange", onVis);

    window.addEventListener(CRM_MESSAGE_STATS_REFRESH, onCustom);

    return () => {

      cleanupPermission();

      clearInterval(id);

      window.removeEventListener("focus", onFocus);

      document.removeEventListener("visibilitychange", onVis);

      window.removeEventListener(CRM_MESSAGE_STATS_REFRESH, onCustom);

    };

  }, [user, refreshStats]);



  const value = { unreadChatsCount, setUnreadChatsCount, refreshStats };

  return (

    <MessageStatsContext.Provider value={value}>{children}</MessageStatsContext.Provider>

  );

}



export function useMessageStats() {

  return useContext(MessageStatsContext);

}



export function notifyMessageStatsRefresh() {

  if (typeof window !== "undefined") {

    window.dispatchEvent(new Event(CRM_MESSAGE_STATS_REFRESH));

  }

}

