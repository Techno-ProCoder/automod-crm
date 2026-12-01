const PERMISSION_REQUESTED_KEY = "crm-notification-permission-requested";

export function isBrowserNotificationSupported() {
  return typeof window !== "undefined" && "Notification" in window;
}

/**
 * Request browser notification permission once per session.
 * @returns {Promise<NotificationPermission | "unsupported">}
 */
export function ensureNotificationPermission() {
  if (!isBrowserNotificationSupported()) return Promise.resolve("unsupported");
  if (Notification.permission === "granted") return Promise.resolve("granted");
  if (Notification.permission === "denied") return Promise.resolve("denied");
  if (sessionStorage.getItem(PERMISSION_REQUESTED_KEY)) return Promise.resolve("default");
  sessionStorage.setItem(PERMISSION_REQUESTED_KEY, "1");
  return Notification.requestPermission();
}

/**
 * Show an OS-level browser notification. No-op if unsupported or permission denied.
 * @param {{ title?: string, body?: string, tag?: string }} options
 * @returns {Notification | null}
 */
export function showBrowserNotification({ title, body, tag } = {}) {
  if (!isBrowserNotificationSupported()) return null;
  if (Notification.permission !== "granted") return null;
  try {
    return new Notification(title || "Notification", {
      body: body || "",
      tag: tag || undefined,
    });
  } catch {
    return null;
  }
}

/**
 * Register a one-time click listener to request notification permission after login.
 * When permission is granted, also initializes Web Push subscription.
 * @returns {() => void} cleanup function
 */
export function registerNotificationPermissionOnClick() {
  if (!isBrowserNotificationSupported()) return () => {};
  if (Notification.permission !== "default") return () => {};

  const handler = async () => {
    document.removeEventListener("click", handler, true);
    const permission = await ensureNotificationPermission();
    if (permission === "granted") {
      // Dynamically import to avoid circular dependency
      const { initializePushSubscription } = await import("./pushNotifications");
      initializePushSubscription();
    }
  };

  document.addEventListener("click", handler, true);
  return () => document.removeEventListener("click", handler, true);
}
