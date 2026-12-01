const express = require("express");
const crypto = require("crypto");
const axios = require("axios");
const router = express.Router();
const integrationSettings = require("../../controllers/tier1/integrationSettingsController");
const escapeHtml = require("../../utils/escapeHtml");

/**
 * Verify Meta's X-Hub-Signature-256 header against the app secret.
 * Returns true when the HMAC matches, or when no app_secret is configured
 * (graceful degradation — the company hasn't set it up yet).
 */
function verifyHubSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret) return true;
  if (!signatureHeader) return false;
  const expected = 'sha256=' + crypto
    .createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(expected),
    Buffer.from(signatureHeader)
  );
}

/**
 * Verify Meta's signed_request parameter (used in deauth/data-delete callbacks).
 * Returns the decoded payload if valid, or null if verification fails.
 */
function verifySignedRequest(signedRequest, appSecret) {
  if (!signedRequest || !appSecret) return null;
  try {
    const [encodedSig, payload] = signedRequest.split('.');
    if (!encodedSig || !payload) return null;
    const sig = Buffer.from(encodedSig.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    const expectedSig = crypto.createHmac('sha256', appSecret).update(payload).digest();
    if (!crypto.timingSafeEqual(sig, expectedSig)) return null;
    return JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

// ========================================
// GET /meta/webhook — Meta verification handshake
// Register callback URL as: https://<host>/meta/webhook?company_id=<YOUR_COMPANY_UUID>
// Verify token must match the value saved in Integration Settings (Meta → Webhook verify token).
// ========================================
router.get("/webhook", async (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  const companyId = req.query.company_id;

  if (mode === "subscribe" && token && challenge && companyId) {
    try {
      const creds = await integrationSettings.getDecryptedCredentials(companyId, "meta", null);
      const expected = creds?.verify_token != null ? String(creds.verify_token).trim() : "";
      if (expected && token === expected) {
        console.log("✅ Meta webhook verified successfully");
        return res.status(200).send(challenge);
      }
    } catch (e) {
      console.error("Meta webhook verify error:", e.message);
    }
  }

  console.warn("❌ Meta webhook verification failed — check company_id query param and verify_token in Integration Settings");
  return res.sendStatus(403);
});

// ========================================
// POST /meta/webhook — Incoming events from Meta (lead ads, etc.)
// Validates X-Hub-Signature-256 when app_secret is configured.
// ========================================
router.post("/webhook", async (req, res) => {
  const companyId = req.query.company_id;
  const signature = req.headers["x-hub-signature-256"];

  if (companyId) {
    try {
      const creds = await integrationSettings.getDecryptedCredentials(companyId, "meta", null);
      const appSecret = creds?.app_secret != null ? String(creds.app_secret).trim() : "";
      if (appSecret && !verifyHubSignature(req.rawBody, signature, appSecret)) {
        console.warn("Meta webhook: invalid X-Hub-Signature-256 — rejecting");
        return res.sendStatus(403);
      }
    } catch (e) {
      console.error("Meta webhook signature check error:", e.message);
    }
  }

  const entryCount = req.body?.entry?.length || 0;
  console.log(`Meta webhook: ${entryCount} entries received`);

  res.sendStatus(200);
});

// ========================================
// GET /auth/meta/callback — OAuth Redirect URI
// Use: https://<host>/auth/meta/callback?company_id=<YOUR_COMPANY_UUID>
// ========================================
router.get("/callback", async (req, res) => {
  const { code, error, error_description, company_id } = req.query;

  if (error) {
    console.error("❌ Meta OAuth error:", error, error_description);
    return res.status(400).send(`
      <html><body style="font-family:sans-serif;text-align:center;padding:50px">
        <h2>Authorization Failed</h2>
        <p>${escapeHtml(error_description || error)}</p>
        <p>You can close this window.</p>
      </body></html>
    `);
  }

  if (!code) {
    return res.status(400).send(`
      <html><body style="font-family:sans-serif;text-align:center;padding:50px">
        <h2>Missing Authorization Code</h2>
        <p>No authorization code received from Meta.</p>
      </body></html>
    `);
  }

  if (!company_id) {
    return res.status(400).send(`
      <html><body style="font-family:sans-serif;text-align:center;padding:50px">
        <h2>Missing company_id</h2>
        <p>Add <code>?company_id=&lt;your company UUID&gt;</code> to the OAuth redirect URL in Meta app settings,
        and ensure App ID and App Secret are saved in CRM Integration Settings.</p>
      </body></html>
    `);
  }

  try {
    const creds = await integrationSettings.getDecryptedCredentials(company_id, "meta", null);
    const appId = creds?.app_id != null ? String(creds.app_id).trim() : "";
    const appSecret = creds?.app_secret != null ? String(creds.app_secret).trim() : "";

    if (!appId || !appSecret) {
      return res.status(400).send(`
        <html><body style="font-family:sans-serif;text-align:center;padding:50px">
          <h2>App credentials missing</h2>
          <p>Save <strong>App ID</strong> and <strong>App Secret</strong> under Integration Settings → Meta for this company.</p>
        </body></html>
      `);
    }

    const redirectUri = `${req.protocol}://${req.get("host")}/auth/meta/callback`;

    const tokenResponse = await axios.get("https://graph.facebook.com/v21.0/oauth/access_token", {
      params: {
        client_id: appId,
        client_secret: appSecret,
        redirect_uri: redirectUri,
        code,
      },
    });

    const { expires_in } = tokenResponse.data;
    console.log("✅ Meta OAuth token exchange OK, expires in:", expires_in, "seconds (store User access token in Integration Settings).");

    // Token should be persisted via Integration Settings (User access token); OAuth flow is for convenience.
    res.send(`
      <html><body style="font-family:sans-serif;text-align:center;padding:50px">
        <h2>✅ Meta Authorization Successful</h2>
        <p>Copy the token from server logs or complete the flow in CRM to store the User access token in Integration Settings.</p>
        <p>You can close this window and return to the CRM.</p>
      </body></html>
    `);
  } catch (err) {
    console.error("❌ Meta OAuth token exchange failed:", err.response?.data || err.message);
    res.status(500).send(`
      <html><body style="font-family:sans-serif;text-align:center;padding:50px">
        <h2>Authorization Error</h2>
        <p>Failed to exchange code for token. Please try again.</p>
      </body></html>
    `);
  }
});

// ========================================
// POST /meta-deauth — Deauthorize Callback URL
// Verifies signed_request from Meta before processing.
// ========================================
router.post("/deauth", async (req, res) => {
  const { signed_request, company_id } = req.body;
  let appSecret = "";
  if (company_id) {
    try {
      const creds = await integrationSettings.getDecryptedCredentials(company_id, "meta", null);
      appSecret = creds?.app_secret != null ? String(creds.app_secret).trim() : "";
    } catch (_) { /* continue without verification */ }
  }

  if (appSecret && signed_request) {
    const payload = verifySignedRequest(signed_request, appSecret);
    if (!payload) {
      console.warn("Meta deauth: signed_request verification failed");
      return res.sendStatus(403);
    }
    console.log("Meta deauth callback verified for user:", payload.user_id);
  } else {
    console.log("Meta deauth callback received (unverified — no app_secret or signed_request)");
  }

  res.json({
    url: `${req.protocol}://${req.get("host")}/meta-data-delete`,
    confirmation_code: crypto.randomUUID(),
  });
});

// ========================================
// GET/POST /meta-data-delete — Data Deletion Request URL
// ========================================
router.get("/data-delete", (req, res) => {
  res.send(`
    <html>
    <head><title>Data Deletion Request</title></head>
    <body style="font-family:sans-serif;max-width:600px;margin:50px auto;padding:20px">
      <h1>Data Deletion Request</h1>
      <p>If you would like to request the deletion of your data associated with our Meta integration, 
         please contact us:</p>
      <ul>
        <li>Email: <strong>support@yourcompany.com</strong></li>
      </ul>
      <p>We will process your request within 30 days in accordance with applicable data protection regulations.</p>
      <hr>
      <p style="color:#666;font-size:0.9em">This page exists to comply with Meta Platform Terms.</p>
    </body>
    </html>
  `);
});

router.post("/data-delete", async (req, res) => {
  const { signed_request, company_id } = req.body;
  let appSecret = "";
  if (company_id) {
    try {
      const creds = await integrationSettings.getDecryptedCredentials(company_id, "meta", null);
      appSecret = creds?.app_secret != null ? String(creds.app_secret).trim() : "";
    } catch (_) { /* continue without verification */ }
  }

  let userId = "unknown";
  if (appSecret && signed_request) {
    const payload = verifySignedRequest(signed_request, appSecret);
    if (!payload) {
      console.warn("Meta data-delete: signed_request verification failed");
      return res.sendStatus(403);
    }
    userId = payload.user_id;
  } else if (signed_request) {
    try {
      const [, payloadB64] = signed_request.split(".");
      const data = JSON.parse(Buffer.from(payloadB64, "base64").toString("utf8"));
      userId = data.user_id;
    } catch { /* ignore parse failures */ }
  }

  console.log("Meta data-delete request for user:", userId);
  const confirmationCode = crypto.randomUUID();
  res.json({
    url: `${req.protocol}://${req.get("host")}/meta/data-delete?code=${confirmationCode}`,
    confirmation_code: confirmationCode,
  });
});

module.exports = router;
