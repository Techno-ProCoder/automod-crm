const webpush = require("web-push");
const { query, queryOne, upsert, remove } = require("./pg");

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || "mailto:admin@automod.com";

let vapidConfigured = false;

/** Push services return these when the subscription is invalid or was created with different VAPID keys. */
function isStalePushError(statusCode) {
  return statusCode === 404 || statusCode === 410 || statusCode === 400 || statusCode === 401 || statusCode === 403;
}

function ensureVapidConfigured() {
  if (vapidConfigured) return true;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    console.warn("Web Push: VAPID keys not configured. Push notifications disabled.");
    return false;
  }
  try {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    vapidConfigured = true;
    return true;
  } catch (err) {
    console.error("Web Push: Failed to set VAPID details:", err.message);
    return false;
  }
}

function getVapidPublicKey() {
  return VAPID_PUBLIC_KEY || null;
}

async function saveSubscription(userId, subscription, userAgent = null) {
  if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    return { success: false, error: "Invalid subscription object" };
  }

  try {
    const { data, error } = await upsert(
      "push_subscriptions",
      {
        user_id: userId,
        endpoint: subscription.endpoint,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
        user_agent: userAgent,
        updated_at: new Date().toISOString(),
      },
      ["endpoint"]
    );

    if (error) throw error;
    return { success: true, subscription: data };
  } catch (err) {
    console.error("saveSubscription error:", err.message);
    return { success: false, error: err.message };
  }
}

async function removeSubscription(userId, endpoint) {
  try {
    const { error } = endpoint
      ? await remove("push_subscriptions", "endpoint = $1", [endpoint])
      : await remove("push_subscriptions", "user_id = $1", [userId]);
    if (error) throw error;
    return { success: true };
  } catch (err) {
    console.error("removeSubscription error:", err.message);
    return { success: false, error: err.message };
  }
}

async function removeSubscriptionByEndpoint(endpoint) {
  try {
    const { error } = await remove("push_subscriptions", "endpoint = $1", [endpoint]);
    if (error) throw error;
    return { success: true };
  } catch (err) {
    console.error("removeSubscriptionByEndpoint error:", err.message);
    return { success: false, error: err.message };
  }
}

async function sendPushToUser(userId, payload) {
  if (!ensureVapidConfigured()) return { success: false, sent: 0, reason: "VAPID not configured" };

  try {
    const { data: subscriptions, error } = await query(
      `SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1`,
      [userId]
    );

    if (error) throw error;
    if (!subscriptions || subscriptions.length === 0) {
      return { success: true, sent: 0, reason: "No subscriptions for user" };
    }

    const payloadStr = JSON.stringify(payload);
    let sent = 0;
    const staleEndpoints = [];

    for (const sub of subscriptions) {
      const pushSubscription = {
        endpoint: sub.endpoint,
        keys: { p256dh: sub.p256dh, auth: sub.auth },
      };

      try {
        await webpush.sendNotification(pushSubscription, payloadStr);
        sent++;
      } catch (err) {
        if (isStalePushError(err.statusCode)) {
          staleEndpoints.push(sub.endpoint);
        } else {
          console.warn(`Push to ${sub.endpoint.slice(0, 50)}... failed:`, err.statusCode || err.message);
        }
      }
    }

    if (staleEndpoints.length > 0) {
      const ph = staleEndpoints.map((_, i) => `$${i + 1}`).join(", ");
      await remove("push_subscriptions", `endpoint IN (${ph})`, staleEndpoints);
      console.log(`Removed ${staleEndpoints.length} invalid push subscription(s)`);
    }

    return { success: true, sent };
  } catch (err) {
    console.error("sendPushToUser error:", err.message);
    return { success: false, sent: 0, error: err.message };
  }
}

async function sendPushToUsers(userIds, payload) {
  if (!ensureVapidConfigured()) return { success: false, sent: 0, reason: "VAPID not configured" };
  if (!userIds || userIds.length === 0) return { success: true, sent: 0 };

  try {
    const ph = userIds.map((_, i) => `$${i + 1}`).join(", ");
    const { data: subscriptions, error } = await query(
      `SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id IN (${ph})`,
      userIds
    );

    if (error) throw error;
    if (!subscriptions || subscriptions.length === 0) {
      return { success: true, sent: 0, reason: "No subscriptions for users" };
    }

    const payloadStr = JSON.stringify(payload);
    let sent = 0;
    const staleEndpoints = [];

    for (const sub of subscriptions) {
      const pushSubscription = {
        endpoint: sub.endpoint,
        keys: { p256dh: sub.p256dh, auth: sub.auth },
      };

      try {
        await webpush.sendNotification(pushSubscription, payloadStr);
        sent++;
      } catch (err) {
        if (isStalePushError(err.statusCode)) {
          staleEndpoints.push(sub.endpoint);
        } else {
          console.warn(`Push failed:`, err.statusCode || err.message);
        }
      }
    }

    if (staleEndpoints.length > 0) {
      const eph = staleEndpoints.map((_, i) => `$${i + 1}`).join(", ");
      await remove("push_subscriptions", `endpoint IN (${eph})`, staleEndpoints);
      console.log(`Removed ${staleEndpoints.length} invalid push subscription(s)`);
    }

    return { success: true, sent };
  } catch (err) {
    console.error("sendPushToUsers error:", err.message);
    return { success: false, sent: 0, error: err.message };
  }
}

module.exports = {
  ensureVapidConfigured,
  getVapidPublicKey,
  saveSubscription,
  removeSubscription,
  removeSubscriptionByEndpoint,
  sendPushToUser,
  sendPushToUsers,
};
