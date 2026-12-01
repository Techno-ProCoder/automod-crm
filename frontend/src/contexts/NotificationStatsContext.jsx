import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import { getApiUrl } from "../utils/apiPrefix";
import { useAuthOptional } from "./AuthContext";
import { playNotificationSoundForType, NOTIFICATION_TYPE_JOB_DELAYED } from "../utils/notificationSounds";
import { showNotification } from "../components/shared/NotificationContainer";
import { formatAttendanceNotificationMessage } from "../utils/attendanceNotificationMessage";
import {
  showBrowserNotification,
  registerNotificationPermissionOnClick,
} from "../utils/browserNotifications";
import { initializePushSubscription } from "../utils/pushNotifications";
import { REFRESH_INTERVALS } from "../constants/refreshIntervals";

function formatNotificationTitle(type) {
  if (!type || typeof type !== "string") return "Notification";
  return type
    .split("_")
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : ""))
    .join(" ");
}

/** Maps a row from GET /notifications to the in-app toast (top-right NotificationContainer). */
function toastOptionsFromApiNotification(n) {
  const title = formatNotificationTitle(n.type);
  const message = formatAttendanceNotificationMessage((n.message || "").trim()) || "You have a new notification.";
  const severity = String(n.severity || "medium").toLowerCase();

  if (n.type === NOTIFICATION_TYPE_JOB_DELAYED) {
    return { type: "warning", title, message, duration: 8000 };
  }
  if (severity === "critical") {
    return { type: "error", title, message, duration: 9000 };
  }
  if (severity === "high") {
    return { type: "warning", title, message, duration: 7500 };
  }
  return { type: "info", title, message, duration: 6000 };
}

/** Dispatch on window to sync navbar badge from anywhere: window.dispatchEvent(new Event(CRM_NOTIFICATION_STATS_REFRESH)) */
export const CRM_NOTIFICATION_STATS_REFRESH = "crm-notification-stats-refresh";

const NotificationStatsContext = createContext(null);

export function NotificationStatsProvider({ children }) {
  const auth = useAuthOptional();
  const user = auth?.user ?? null;
  const [unreadCount, setUnreadCount] = useState(0);
  const processedNotificationIdsRef = useRef(new Set());
  const soundBaselineReadyRef = useRef(false);

  const refreshStats = useCallback(async () => {
    try {
      const tierLevel = user?.tierLevel ?? user?.tier_level;
      if (!user || tierLevel === 7) return;

      const token = localStorage.getItem("accessToken");
      if (!token) return;
      const headers = { Authorization: `Bearer ${token}` };
      const [unreadCountResponse, unreadResponse] = await Promise.all([
        axios.get(getApiUrl("notifications/unread-count"), { headers }),
        axios.get(getApiUrl("notifications?status=unread&limit=50"), { headers }).catch(() => null),
      ]);
      if (unreadCountResponse.data?.success) {
        setUnreadCount(unreadCountResponse.data.unreadCount ?? 0);
      }

      const unreadList =
        unreadResponse?.data?.success && Array.isArray(unreadResponse.data.notifications)
          ? unreadResponse.data.notifications
          : null;
      if (!unreadList) return;

      const sorted = [...unreadList].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );

      if (!soundBaselineReadyRef.current) {
        sorted.forEach((n) => {
          if (n?.id != null) processedNotificationIdsRef.current.add(n.id);
        });
        soundBaselineReadyRef.current = true;
        return;
      }

      const newOnes = sorted.filter((n) => n?.id != null && !processedNotificationIdsRef.current.has(n.id));
      if (newOnes.length === 0) return;

      for (const n of newOnes) {
        processedNotificationIdsRef.current.add(n.id);
      }
      const tabHidden = typeof document !== "undefined" && document.hidden;
      for (const n of newOnes) {
        const toastOpts = toastOptionsFromApiNotification(n);
        if (tabHidden) {
          showBrowserNotification({
            title: toastOpts.title,
            body: toastOpts.message,
            tag: `crm-notif-${n.id}`,
          });
        } else {
          showNotification(toastOpts);
        }
        void playNotificationSoundForType(n.type);
      }
    } catch (err) {
      if (err.response?.status !== 401 && err.response?.status !== 400) {
        console.error("Notification stats refresh failed:", err);
      }
    }
  }, [user]);

  useEffect(() => {
    const tierLevel = user?.tierLevel ?? user?.tier_level;
    if (!user || tierLevel === 7) {
      setUnreadCount(0);
      processedNotificationIdsRef.current = new Set();
      soundBaselineReadyRef.current = false;
      return;
    }
    const t = setTimeout(() => refreshStats(), 300);
    return () => clearTimeout(t);
  }, [user, refreshStats]);

  useEffect(() => {
    const tierLevel = user?.tierLevel ?? user?.tier_level;
    if (!user || tierLevel === 7) return;
    const cleanupPermission = registerNotificationPermissionOnClick();
    // Initialize Web Push subscription if permission already granted
    initializePushSubscription();
    const POLL_MS = REFRESH_INTERVALS.STANDARD;
    const id = setInterval(refreshStats, POLL_MS);
    const onFocus = () => refreshStats();
    const onVis = () => {
      if (!document.hidden) refreshStats();
    };
    const onCustom = () => refreshStats();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener(CRM_NOTIFICATION_STATS_REFRESH, onCustom);
    return () => {
      cleanupPermission();
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener(CRM_NOTIFICATION_STATS_REFRESH, onCustom);
    };
  }, [user, refreshStats]);

  const value = { unreadCount, setUnreadCount, refreshStats };
  return (
    <NotificationStatsContext.Provider value={value}>
      {children}
    </NotificationStatsContext.Provider>
  );
}

export function useNotificationStats() {
  const ctx = useContext(NotificationStatsContext);
  return ctx;
}

/** Call after notification list/stats change so the navbar badge updates immediately. */
export function notifyNavbarStatsRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CRM_NOTIFICATION_STATS_REFRESH));
  }
}
