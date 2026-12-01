const integrationSettings = require("../controllers/tier1/integrationSettingsController");

/**
 * Maps decrypted integration_credentials JSON (integration_type "meta") to the shape
 * used by metaController. Uses user_access_token, then access_token (system token).
 */
function normalizeMetaCreds(db) {
  if (!db || typeof db !== "object") return null;
  const t = (k) => {
    const v = db[k];
    return v != null && String(v).trim() !== "" ? String(v).trim() : null;
  };
  const userAccessToken = t("user_access_token") || t("access_token");
  return {
    userAccessToken,
    userId: t("user_id"),
    pageAccessToken: t("page_access_token"),
    pageId: t("page_id"),
    adAccountId: t("ad_account_id"),
    pixelId: t("pixel_id"),
    appId: t("app_id"),
    appSecret: t("app_secret"),
    verifyToken: t("verify_token"),
  };
}

async function getMetaCredentialsForCompany(companyId, locationId = null) {
  if (!companyId) return null;
  const raw = await integrationSettings.getDecryptedCredentials(companyId, "meta", locationId);
  if (!raw) return null;
  const norm = normalizeMetaCreds(raw);
  return {
    ...raw,
    access_token: norm?.userAccessToken || "",
  };
}

const EMPTY_META = Object.freeze({
  userAccessToken: null,
  userId: null,
  pageAccessToken: null,
  pageId: null,
  adAccountId: null,
  pixelId: null,
  appId: null,
  appSecret: null,
  verifyToken: null,
});

async function getMetaCredentialsForRequest(req, locationId = null) {
  const companyId = req.user?.companyId ?? req.user?.company_id;
  if (!companyId) return { ...EMPTY_META };
  const raw = await integrationSettings.getDecryptedCredentials(companyId, "meta", locationId);
  if (!raw) return { ...EMPTY_META };
  const n = normalizeMetaCreds(raw);
  return n || { ...EMPTY_META };
}

module.exports = {
  normalizeMetaCreds,
  getMetaCredentialsForCompany,
  getMetaCredentialsForRequest,
};
