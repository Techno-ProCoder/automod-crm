import axios from "axios";
import { getApiUrl } from "./apiPrefix";

let vapidPublicKey = null;
const VAPID_STORAGE_KEY = "crm_push_vapid_key";

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isPushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export async function getVapidPublicKey() {
  if (vapidPublicKey) return vapidPublicKey;
  try {
    const token = localStorage.getItem("accessToken");
    if (!token) return null;
    const response = await axios.get(getApiUrl("../push/vapid-public-key"), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.data?.success && response.data.publicKey) {
      vapidPublicKey = response.data.publicKey;
      return vapidPublicKey;
    }
    return null;
  } catch (err) {
    console.warn("Failed to get VAPID public key:", err.message);
    return null;
  }
}

export async function subscribeToPush() {
  if (!isPushSupported()) {
    return { success: false, reason: "not_supported" };
  }

  if (Notification.permission !== "granted") {
    return { success: false, reason: "permission_denied" };
  }

  try {
    const publicKey = await getVapidPublicKey();
    if (!publicKey) {
      return { success: false, reason: "no_vapid_key" };
    }

    const registration = await navigator.serviceWorker.ready;

    // Drop stale browser subscriptions (e.g. after VAPID key rotation)
    let subscription = await registration.pushManager.getSubscription();
    const storedVapidKey = localStorage.getItem(VAPID_STORAGE_KEY);
    if (subscription && storedVapidKey !== publicKey) {
      await subscription.unsubscribe();
      subscription = null;
    }

    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
      localStorage.setItem(VAPID_STORAGE_KEY, publicKey);
    }

    // Send subscription to backend
    const token = localStorage.getItem("accessToken");
    if (!token) {
      return { success: false, reason: "not_authenticated" };
    }

    await axios.post(
      getApiUrl("../push/subscribe"),
      { subscription: subscription.toJSON() },
      { headers: { Authorization: `Bearer ${token}` } }
    );

    return { success: true, subscription };
  } catch (err) {
    console.error("Failed to subscribe to push:", err);
    return { success: false, reason: "error", error: err.message };
  }
}

export async function unsubscribeFromPush() {
  if (!isPushSupported()) return { success: true };

  try {
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("service worker ready timeout")), 2500)
      ),
    ]);
    const subscription = await registration.pushManager.getSubscription();

    if (subscription) {
      const endpoint = subscription.endpoint;
      await subscription.unsubscribe();
      localStorage.removeItem(VAPID_STORAGE_KEY);

      // Notify backend to remove subscription
      const token = localStorage.getItem("accessToken");
      if (token) {
        try {
          await axios.delete(getApiUrl("../push/subscribe"), {
            headers: { Authorization: `Bearer ${token}` },
            data: { endpoint },
          });
        } catch {
          // Ignore backend errors during logout
        }
      }
    }

    return { success: true };
  } catch (err) {
    console.warn("Failed to unsubscribe from push:", err.message);
    return { success: false, error: err.message };
  }
}

// Call this after notification permission is granted
export async function initializePushSubscription() {
  if (!isPushSupported()) return;
  if (Notification.permission !== "granted") return;

  // Small delay to ensure service worker is ready
  setTimeout(() => {
    subscribeToPush().catch((err) => {
      console.warn("Background push subscription failed:", err);
    });
  }, 1000);
}
