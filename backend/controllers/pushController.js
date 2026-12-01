const {
  getVapidPublicKey,
  saveSubscription,
  removeSubscription,
} = require("../utils/webPushHelper");

exports.getPublicKey = async (req, res) => {
  try {
    const publicKey = getVapidPublicKey();
    if (!publicKey) {
      return res.status(503).json({
        success: false,
        message: "Push notifications not configured on server",
      });
    }
    res.json({ success: true, publicKey });
  } catch (err) {
    console.error("getPublicKey error:", err);
    res.status(500).json({ success: false, message: "Failed to get public key" });
  }
};

exports.subscribe = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const { subscription } = req.body;
    if (!subscription?.endpoint || !subscription?.keys) {
      return res.status(400).json({
        success: false,
        message: "Invalid subscription: must include endpoint and keys",
      });
    }

    const userAgent = req.headers["user-agent"] || null;
    const result = await saveSubscription(userId, subscription, userAgent);

    if (!result.success) {
      return res.status(500).json({ success: false, message: result.error });
    }

    res.json({ success: true, message: "Push subscription saved" });
  } catch (err) {
    console.error("subscribe error:", err);
    res.status(500).json({ success: false, message: "Failed to save subscription" });
  }
};

exports.unsubscribe = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const { endpoint } = req.body;
    const result = await removeSubscription(userId, endpoint || null);

    if (!result.success) {
      return res.status(500).json({ success: false, message: result.error });
    }

    res.json({ success: true, message: "Push subscription removed" });
  } catch (err) {
    console.error("unsubscribe error:", err);
    res.status(500).json({ success: false, message: "Failed to remove subscription" });
  }
};
