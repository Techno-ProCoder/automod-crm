const axios = require("axios");
const { getMetaCredentialsForRequest } = require("../../utils/metaCredentials");
const GRAPH_API = "https://graph.facebook.com/v21.0";

async function getCredentials(req) {
  return getMetaCredentialsForRequest(req, null);
}

function metaCacheKey(req, key) {
  const cid = req.user?.companyId ?? req.user?.company_id ?? "anon";
  return `${cid}:${key}`;
}

function ensureActPrefix(id) {
  if (!id) return null;
  const s = String(id).trim();
  return s.startsWith("act_") ? s : `act_${s}`;
}

const META_CACHE_MS = Number.parseInt(process.env.META_CACHE_MS || "", 10);
const META_CACHE_TTL_MS = Number.isFinite(META_CACHE_MS) && META_CACHE_MS > 0 ? META_CACHE_MS : 5 * 60 * 1000;
const metaCacheStore = {};

function metaCacheBypass(req) {
  const r = req.query?.refresh;
  return r === "1" || r === "true" || r === true;
}

function metaCacheGet(key) {
  const item = metaCacheStore[key];
  if (!item) return null;
  if (Date.now() - item.t > META_CACHE_TTL_MS) {
    delete metaCacheStore[key];
    return null;
  }
  return item.data;
}

function metaCacheSet(key, data) {
  metaCacheStore[key] = { data, t: Date.now() };
}

async function graphGet(endpoint, token, params = {}) {
  const res = await axios.get(`${GRAPH_API}${endpoint}`, {
    params: { access_token: token, ...params },
    timeout: 30000,
  });
  return res.data;
}

/** Paginate ad account insights (needed for daily time_increment — many rows). */
async function graphGetInsightsAll(actId, token, params, maxPages = 40) {
  let all = [];
  let url = `${GRAPH_API}/${actId}/insights`;
  let pageCount = 0;
  while (url && pageCount < maxPages) {
    const res = await axios.get(url, {
      params: pageCount === 0 ? { access_token: token, ...params } : { access_token: token },
      timeout: 45000,
    });
    const data = res.data;
    all = all.concat(data.data || []);
    url = data.paging?.next || null;
    pageCount += 1;
  }
  return all;
}

function metaErrorStatus(err) {
  const s = err.response?.status;
  if (s && s >= 400 && s < 500) return s;
  const code = err.response?.data?.error?.code;
  if (code === 190 || code === 100 || code === 200 || code === 10) return 400;
  return 500;
}

function metaErrorMsg(err) {
  return err.response?.data?.error?.message || err.message;
}

/** Meta Lead API returns platform as "ig" / "fb", not "instagram" / "messenger". */
function normalizeMetaPlatform(raw) {
  if (raw == null || raw === "") return null;
  const s = String(raw).toLowerCase().trim();
  if (s === "ig" || s === "instagram") return "instagram";
  if (s === "fb" || s === "facebook" || s === "messenger") return "messenger";
  return null;
}

function sendMetaError(res, err, fallbackMsg) {
  const status = metaErrorStatus(err);
  const msg = metaErrorMsg(err);
  console.error(`${fallbackMsg}:`, msg);
  res.status(status).json({ success: false, message: fallbackMsg, error: msg });
}

/**
 * Tokens for Page node calls — user access token FIRST.
 * If page_access_token is wrong/stale/corrupt, Meta returns OAuth error
 * "The access token could not be decrypted"; user token often still works.
 */
function pageGraphTokensInTryOrder(creds) {
  const list = [];
  if (creds.userAccessToken) list.push(creds.userAccessToken);
  if (creds.pageAccessToken) list.push(creds.pageAccessToken);
  return [...new Set(list)];
}

async function tryPageGraphWithTokenFallback(pageId, creds, callWithToken) {
  const tokens = pageGraphTokensInTryOrder(creds);
  if (tokens.length === 0) {
    const err = new Error("No page or user access token configured");
    err.statusCode = 400;
    throw err;
  }
  let lastErr = null;
  for (const tok of tokens) {
    try {
      return await callWithToken(tok);
    } catch (e) {
      lastErr = e;
    }
  }
  if (lastErr) throw lastErr;
  throw new Error("No valid token for this Page");
}

// GET /overview
exports.getOverview = async (req, res) => {
  try {
    if (!metaCacheBypass(req)) {
      const hit = metaCacheGet(metaCacheKey(req, "overview"));
      if (hit) return res.json(hit);
    }
    const creds = await getCredentials(req);
    const results = { user: null, page: null, adAccount: null, pixel: null, errors: [] };
    const tasks = [];

    if (creds.userAccessToken) {
      tasks.push(
        graphGet("/me", creds.userAccessToken, { fields: "id,name,email,picture.width(200).height(200)" })
          .then((d) => (results.user = d))
          .catch((e) => results.errors.push({ section: "user", error: metaErrorMsg(e) }))
      );
    }

    if (creds.pageId) {
      tasks.push(
        tryPageGraphWithTokenFallback(creds.pageId, creds, (pageToken) =>
          graphGet(`/${creds.pageId}`, pageToken, {
            fields:
              "id,name,about,category,fan_count,followers_count,picture.width(200).height(200),cover,website,phone,emails,link",
          })
        )
          .then((d) => {
            results.page = d;
          })
          .catch((e) => results.errors.push({ section: "page", error: metaErrorMsg(e) }))
      );
    }

    if (creds.userAccessToken && creds.adAccountId) {
      const actId = ensureActPrefix(creds.adAccountId);
      tasks.push(
        graphGet(`/${actId}`, creds.userAccessToken, { fields: "id,account_id,name,account_status,currency,timezone_name,amount_spent,balance" })
          .then((d) => (results.adAccount = d))
          .catch((e) => results.errors.push({ section: "adAccount", error: metaErrorMsg(e) }))
      );
    }

    if (creds.userAccessToken && creds.pixelId) {
      tasks.push(
        graphGet(`/${creds.pixelId}`, creds.userAccessToken, { fields: "id,name,creation_time,last_fired_time,is_unavailable" })
          .then((d) => (results.pixel = d))
          .catch((e) => results.errors.push({ section: "pixel", error: metaErrorMsg(e) }))
      );
    }

    await Promise.allSettled(tasks);
    const out = { success: true, ...results };
    metaCacheSet(metaCacheKey(req, "overview"), out);
    res.json(out);
  } catch (err) {
    sendMetaError(res, err, "Failed to fetch overview");
  }
};

// GET /user-profile
exports.getUserProfile = async (req, res) => {
  try {
    const { userAccessToken } = await getCredentials(req);
    if (!userAccessToken) return res.status(400).json({ success: false, message: "Meta access token not configured. Add it under Integration Settings." });
    const data = await graphGet("/me", userAccessToken, { fields: "id,name,email,picture.width(400).height(400)" });
    res.json({ success: true, data });
  } catch (err) {
    sendMetaError(res, err, "Failed to fetch user profile");
  }
};

// GET /pages
exports.getPages = async (req, res) => {
  try {
    const { userAccessToken } = await getCredentials(req);
    if (!userAccessToken) return res.status(400).json({ success: false, message: "Meta access token not configured. Add it under Integration Settings." });
    const data = await graphGet("/me/accounts", userAccessToken, { fields: "id,name,category,access_token,fan_count,picture.width(100).height(100)", limit: 100 });
    res.json({ success: true, pages: data.data || [] });
  } catch (err) {
    sendMetaError(res, err, "Failed to fetch pages");
  }
};

// GET /page-details
exports.getPageDetails = async (req, res) => {
  try {
    if (!metaCacheBypass(req)) {
      const hit = metaCacheGet(metaCacheKey(req, "page-details"));
      if (hit) return res.json(hit);
    }
    const creds = await getCredentials(req);
    if (!creds?.pageId) return res.status(400).json({ success: false, message: "Page ID not configured. Add it under Integration Settings." });

    const data = await tryPageGraphWithTokenFallback(creds.pageId, creds, (token) =>
      graphGet(`/${creds.pageId}`, token, {
        fields:
          "id,name,about,category,description,fan_count,followers_count,picture.width(400).height(400),cover,website,phone,emails,link,single_line_address,verification_status,overall_star_rating,rating_count",
      })
    );
    const out = { success: true, data };
    metaCacheSet(metaCacheKey(req, "page-details"), out);
    res.json(out);
  } catch (err) {
    sendMetaError(res, err, "Failed to fetch page details");
  }
};

// GET /page-posts — tries page token first, falls back to user token
exports.getPagePosts = async (req, res) => {
  try {
    const creds = await getCredentials(req);
    if (!creds?.pageId) return res.status(400).json({ success: false, message: "Page ID not configured. Add it under Integration Settings." });

    const limit = Math.min(parseInt(req.query.limit) || 25, 100);
    const after = req.query.after || undefined;

    const params = {
      fields: "id,message,story,created_time,updated_time,full_picture,permalink_url,shares,type,is_published",
      limit,
    };
    if (after) params.after = after;

    const tokensToTry = pageGraphTokensInTryOrder(creds);
    let data = null;
    let lastErr = null;

    for (const tok of tokensToTry) {
      try {
        data = await graphGet(`/${creds.pageId}/posts`, tok, params);
        break;
      } catch (e) {
        lastErr = e;
        console.warn("Page posts attempt failed:", metaErrorMsg(e));
      }
    }

    if (!data && lastErr) throw lastErr;
    if (!data) return res.status(400).json({ success: false, message: "No valid token to fetch page posts" });

    const posts = (data.data || []).map((p) => ({
      id: p.id,
      message: p.message || p.story || "",
      created_time: p.created_time,
      updated_time: p.updated_time,
      full_picture: p.full_picture,
      permalink_url: p.permalink_url,
      type: p.type,
      is_published: p.is_published,
      likes_count: p.likes?.summary?.total_count ?? 0,
      comments_count: p.comments?.summary?.total_count ?? 0,
      shares_count: p.shares?.count ?? 0,
    }));

    res.json({ success: true, count: posts.length, posts, paging: data.paging || null });
  } catch (err) {
    sendMetaError(res, err, "Failed to fetch page posts");
  }
};

// GET /page-insights — uses only metrics valid for the requested period
exports.getPageInsights = async (req, res) => {
  try {
    const creds = await getCredentials(req);
    if (!creds?.pageId) return res.status(400).json({ success: false, message: "Page ID not configured. Add it under Integration Settings." });

    let token;
    try {
      token = await tryPageGraphWithTokenFallback(creds.pageId, creds, async (tok) => {
        await graphGet(`/${creds.pageId}`, tok, { fields: "id" });
        return tok;
      });
    } catch (e) {
      return sendMetaError(res, e, "Failed to fetch page insights");
    }

    const period = req.query.period || "day";
    const datePreset = req.query.date_preset || "last_28d";

    const dayMetrics = [
      "page_impressions",
      "page_impressions_unique",
      "page_engaged_users",
      "page_post_engagements",
      "page_fan_adds",
      "page_views_total",
    ];

    const weekMetrics = [
      "page_impressions",
      "page_impressions_unique",
      "page_engaged_users",
      "page_post_engagements",
    ];

    const days28Metrics = [
      "page_impressions",
      "page_impressions_unique",
      "page_engaged_users",
    ];

    let metrics;
    if (period === "day") metrics = dayMetrics;
    else if (period === "week") metrics = weekMetrics;
    else metrics = days28Metrics;

    const allInsights = {};
    let lastError = null;

    // Fetch metrics in small batches so one bad metric doesn't kill the whole request
    const batchSize = 3;
    for (let i = 0; i < metrics.length; i += batchSize) {
      const batch = metrics.slice(i, i + batchSize);
      try {
        const data = await graphGet(`/${creds.pageId}/insights`, token, {
          metric: batch.join(","),
          period,
          date_preset: datePreset,
        });
        (data.data || []).forEach((metric) => {
          allInsights[metric.name] = {
            title: metric.title,
            description: metric.description,
            period: metric.period,
            values: metric.values || [],
          };
        });
      } catch (e) {
        lastError = e;
        console.warn(`Page insights batch [${batch.join(",")}] failed:`, metaErrorMsg(e));
      }
    }

    // Also try to get lifetime page_fans separately
    try {
      const fansData = await graphGet(`/${creds.pageId}/insights`, token, { metric: "page_fans", period: "day", date_preset: datePreset });
      (fansData.data || []).forEach((metric) => {
        allInsights[metric.name] = { title: metric.title, description: metric.description, period: metric.period, values: metric.values || [] };
      });
    } catch (_) {
      // page_fans might not be available — ignore
    }

    if (Object.keys(allInsights).length === 0 && lastError) {
      throw lastError;
    }

    res.json({ success: true, period, date_preset: datePreset, insights: allInsights });
  } catch (err) {
    sendMetaError(res, err, "Failed to fetch page insights");
  }
};

// GET /ad-account
exports.getAdAccount = async (req, res) => {
  try {
    const { userAccessToken, adAccountId } = (await getCredentials(req)) || {};
    if (!userAccessToken || !adAccountId) return res.status(400).json({ success: false, message: "User access token and Ad Account ID not configured. Add them under Integration Settings." });
    const actId = ensureActPrefix(adAccountId);
    const data = await graphGet(`/${actId}`, userAccessToken, {
      fields: "id,account_id,name,account_status,currency,timezone_name,amount_spent,balance,owner,business_name,created_time",
    });
    res.json({ success: true, data });
  } catch (err) {
    sendMetaError(res, err, "Failed to fetch ad account");
  }
};

// GET /campaigns
exports.getCampaigns = async (req, res) => {
  try {
    const { userAccessToken, adAccountId } = await getCredentials(req);
    if (!userAccessToken || !adAccountId) return res.status(400).json({ success: false, message: "Credentials not configured. Add Meta integration under Settings." });
    const actId = ensureActPrefix(adAccountId);
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const cacheKey = metaCacheKey(req, `campaigns:${limit}`);
    if (!metaCacheBypass(req)) {
      const hit = metaCacheGet(cacheKey);
      if (hit) return res.json(hit);
    }
    const params = { fields: "id,name,status,effective_status,objective,created_time,start_time,stop_time,daily_budget,lifetime_budget,budget_remaining", limit };
    const data = await graphGet(`/${actId}/campaigns`, userAccessToken, params);
    const out = { success: true, count: (data.data || []).length, campaigns: data.data || [], paging: data.paging || null };
    metaCacheSet(cacheKey, out);
    res.json(out);
  } catch (err) {
    sendMetaError(res, err, "Failed to fetch campaigns");
  }
};

// GET /adsets
exports.getAdSets = async (req, res) => {
  try {
    const { userAccessToken, adAccountId } = (await getCredentials(req)) || {};
    if (!userAccessToken || !adAccountId) return res.status(400).json({ success: false, message: "Credentials not configured. Add Meta integration under Settings." });
    const actId = ensureActPrefix(adAccountId);
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const cacheKey = metaCacheKey(req, `adsets:${limit}`);
    if (!metaCacheBypass(req)) {
      const hit = metaCacheGet(cacheKey);
      if (hit) return res.json(hit);
    }
    const data = await graphGet(`/${actId}/adsets`, userAccessToken, {
      fields: "id,name,status,effective_status,campaign_id,daily_budget,lifetime_budget,budget_remaining,start_time,end_time,optimization_goal,billing_event,created_time",
      limit,
    });
    const out = { success: true, count: (data.data || []).length, adsets: data.data || [], paging: data.paging || null };
    metaCacheSet(cacheKey, out);
    res.json(out);
  } catch (err) {
    sendMetaError(res, err, "Failed to fetch ad sets");
  }
};

// GET /ads
exports.getAds = async (req, res) => {
  try {
    const { userAccessToken, adAccountId } = (await getCredentials(req)) || {};
    if (!userAccessToken || !adAccountId) return res.status(400).json({ success: false, message: "Credentials not configured. Add Meta integration under Settings." });
    const actId = ensureActPrefix(adAccountId);
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const cacheKey = metaCacheKey(req, `ads:${limit}`);
    if (!metaCacheBypass(req)) {
      const hit = metaCacheGet(cacheKey);
      if (hit) return res.json(hit);
    }
    const data = await graphGet(`/${actId}/ads`, userAccessToken, {
      fields: "id,name,status,effective_status,campaign_id,adset_id,created_time",
      limit,
    });
    const out = { success: true, count: (data.data || []).length, ads: data.data || [], paging: data.paging || null };
    metaCacheSet(cacheKey, out);
    res.json(out);
  } catch (err) {
    sendMetaError(res, err, "Failed to fetch ads");
  }
};

function mapInsightApiRow(row) {
  const actions = row.actions || [];
  const leadAction = actions.find((a) => a.action_type === "lead" || a.action_type === "onsite_conversion.lead_grouped");
  const linkClickAction = actions.find((a) => a.action_type === "link_click");
  const costPerAction = row.cost_per_action_type || [];
  const costPerLead = costPerAction.find((c) => c.action_type === "lead" || c.action_type === "onsite_conversion.lead_grouped");

  return {
    ...row,
    leads: leadAction ? parseInt(leadAction.value, 10) : 0,
    link_clicks: linkClickAction ? parseInt(linkClickAction.value, 10) : 0,
    cost_per_lead: costPerLead ? parseFloat(costPerLead.value) : null,
    reach: parseInt(row.reach || 0, 10),
    impressions: parseInt(row.impressions || 0, 10),
    clicks: parseInt(row.clicks || 0, 10),
    spend: parseFloat(row.spend || 0),
    cpc: parseFloat(row.cpc || 0),
    cpm: parseFloat(row.cpm || 0),
    ctr: parseFloat(row.ctr || 0),
    frequency: parseFloat(row.frequency || 0),
  };
}

// GET /ad-insights
exports.getAdInsights = async (req, res) => {
  try {
    const { userAccessToken, adAccountId } = (await getCredentials(req)) || {};
    if (!userAccessToken || !adAccountId) return res.status(400).json({ success: false, message: "Credentials not configured. Add Meta integration under Settings." });
    const actId = ensureActPrefix(adAccountId);
    const datePreset = req.query.date_preset || "last_7d";
    const breakdown = req.query.breakdown || undefined;
    const level = req.query.level || "account";
    const timeIncRaw = req.query.time_increment;
    const isDaily = timeIncRaw === "1" || timeIncRaw === 1;
    const cacheKey = metaCacheKey(req, `ad-insights:${datePreset}:${level}:${breakdown || ""}:${isDaily ? "d1" : "agg"}`);
    if (!metaCacheBypass(req)) {
      const hit = metaCacheGet(cacheKey);
      if (hit) return res.json(hit);
    }

    const params = {
      fields: "campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,date_start,date_stop,reach,impressions,clicks,spend,cpc,cpm,ctr,frequency,actions,cost_per_action_type",
      date_preset: datePreset,
      level,
      limit: isDaily ? 500 : 200,
    };
    if (breakdown) params.breakdowns = breakdown;
    if (isDaily) params.time_increment = 1;

    let rawRows;
    let pagingMeta = null;
    if (isDaily) {
      rawRows = await graphGetInsightsAll(actId, userAccessToken, params);
    } else {
      const data = await graphGet(`/${actId}/insights`, userAccessToken, params);
      rawRows = data.data || [];
      pagingMeta = data.paging || null;
    }

    const rows = rawRows.map(mapInsightApiRow);

    const out = {
      success: true,
      date_preset: datePreset,
      level,
      breakdown: breakdown || null,
      time_increment: isDaily ? 1 : null,
      count: rows.length,
      insights: rows,
      paging: pagingMeta,
    };
    metaCacheSet(cacheKey, out);
    res.json(out);
  } catch (err) {
    sendMetaError(res, err, "Failed to fetch ad insights");
  }
};

// Helper: get a real Page Access Token from the user token via /me/accounts
async function getRealPageToken(userToken, pageId) {
  const res = await graphGet("/me/accounts", userToken, { fields: "id,access_token", limit: 100 });
  const page = (res.data || []).find((p) => p.id === pageId);
  return page?.access_token || null;
}

// GET /leads — gather conversations, form leads, and insights in parallel
exports.getLeads = async (req, res) => {
  try {
    const { userAccessToken, adAccountId, pageId, pageAccessToken } = await getCredentials(req);
    const { date_from, date_to, limit: qLimitRaw } = req.query;
    const qLimit = parseInt(qLimitRaw, 10) || 500;
    const leadsCacheKey = metaCacheKey(req, `leads:${date_from || ""}:${date_to || ""}:${qLimit}`);
    if (!metaCacheBypass(req)) {
      const hit = metaCacheGet(leadsCacheKey);
      if (hit) return res.json(hit);
    }
    const filters = { date_from, date_to };

    if (!userAccessToken) {
      return res.status(400).json({ success: false, message: "Meta user or system access token is required. Configure Integration Settings." });
    }

    let realPageToken = null;
    if (pageId) {
      try {
        realPageToken = await getRealPageToken(userAccessToken, pageId);
      } catch (e) {
        console.warn("Could not get real page token:", metaErrorMsg(e));
      }
    }
    const effectivePageToken = realPageToken || pageAccessToken;
    const actId = adAccountId ? ensureActPrefix(adAccountId) : null;
    const strategyErrors = [];

    const promises = {};

    if (pageId && effectivePageToken) {
      promises.conversations = fetchLeadsFromConversations(pageId, effectivePageToken, filters, qLimit)
        .catch((e) => { strategyErrors.push({ method: "conversations", error: metaErrorMsg(e) }); return null; });
      promises.formLeads = fetchLeadsFromPageForms(pageId, effectivePageToken, filters, userAccessToken)
        .catch((e) => { strategyErrors.push({ method: "page_leadgen_forms", error: metaErrorMsg(e) }); return null; });
    }
    if (actId) {
      // Always use last_30d for insights — ad reporting is delayed ~24h so date
      // filtering here would hide campaigns/ads. Individual lead details (form
      // leads + conversations) are already date-filtered above.
      promises.insights = fetchLeadInsightsFromAds(actId, userAccessToken, "last_30d")
        .catch((e) => { strategyErrors.push({ method: "ad_insights", error: metaErrorMsg(e) }); return null; });
    }

    const keys = Object.keys(promises);
    const values = await Promise.all(Object.values(promises));
    const results = {};
    keys.forEach((k, i) => { results[k] = values[i]; });

    const convResult = results.conversations;
    const formResult = results.formLeads;
    const insightsResult = results.insights;

    const conversationLeads = convResult?.leads || [];
    const formLeads = formResult?.leads || [];
    const campaignSummary = insightsResult?.campaign_summary || [];
    const adDetails = insightsResult?.ad_details || [];
    const totalInsightLeads = insightsResult?.leads_count || 0;
    const totalSpend = insightsResult?.total_spend || 0;

    if (conversationLeads.length === 0 && formLeads.length === 0 && campaignSummary.length === 0 && adDetails.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Failed to fetch leads via all available methods",
        errors: strategyErrors,
      });
    }

    const leadsOut = {
      success: true,
      method: "combined",
      conversation_leads: conversationLeads,
      form_leads: formLeads,
      leads_count: conversationLeads.length,
      form_leads_count: formLeads.length,
      total_insight_leads: totalInsightLeads,
      total_spend: totalSpend,
      campaign_summary: campaignSummary,
      ad_details: adDetails,
      conversation_based: conversationLeads.length > 0,
      has_form_leads: formLeads.length > 0,
      forms_count: formResult?.forms_count || 0,
      forms: formResult?.forms || [],
      strategy_errors: strategyErrors.length > 0 ? strategyErrors : undefined,
    };
    metaCacheSet(leadsCacheKey, leadsOut);
    return res.json(leadsOut);
  } catch (err) {
    sendMetaError(res, err, "Failed to fetch leads");
  }
};

/**
 * Same lead sources as GET /meta/leads: page conversations + page leadgen_forms.
 * Does not call GET /act_xxx/leads (many tokens cannot access that edge).
 * @param {object} integrationCreds - { access_token, page_id, page_access_token? }
 * @param {object} options - { days?, date_from?, date_to?, limit? }
 */
exports.fetchLeadsForCrmSync = async (integrationCreds = {}, options = {}) => {
  const userAccessToken = (
    integrationCreds.user_access_token ||
    integrationCreds.access_token ||
    ""
  ).trim();
  const pageId = integrationCreds.page_id != null ? String(integrationCreds.page_id).trim() : "";
  const pageAccessToken = (integrationCreds.page_access_token || "").trim() || null;

  if (!userAccessToken) {
    throw new Error("Meta access token is required (User or System token in Integration Settings).");
  }
  if (!pageId) {
    throw new Error(
      "Meta page_id is required to sync (same as dashboard Conversations & Form Leads). Add it in Integration Settings."
    );
  }

  const qLimit = Math.min(parseInt(options.limit, 10) || 500, 500);
  const nDays = Math.min(Math.max(parseInt(options.days, 10) || 30, 1), 90);
  let date_from = options.date_from;
  let date_to = options.date_to;
  if (!date_from || !date_to) {
    const end = new Date();
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - (nDays - 1));
    date_from = start.toISOString().slice(0, 10);
    date_to = end.toISOString().slice(0, 10);
  }
  const filters = { date_from, date_to };

  let realPageToken = null;
  try {
    realPageToken = await getRealPageToken(userAccessToken, pageId);
  } catch (e) {
    console.warn("fetchLeadsForCrmSync getRealPageToken:", metaErrorMsg(e));
  }
  const effectivePageToken = realPageToken || pageAccessToken || userAccessToken;

  const strategy_errors = {};
  const [convResult, formResult] = await Promise.all([
    fetchLeadsFromConversations(pageId, effectivePageToken, filters, qLimit).catch((e) => {
      const msg = metaErrorMsg(e);
      strategy_errors.conversations = msg;
      console.warn("fetchLeadsForCrmSync conversations:", msg);
      return { leads: [], leads_count: 0 };
    }),
    fetchLeadsFromPageForms(pageId, effectivePageToken, filters, userAccessToken).catch((e) => {
      const msg = metaErrorMsg(e);
      strategy_errors.forms = msg;
      console.warn("fetchLeadsForCrmSync page forms:", msg);
      return { leads: [], leads_count: 0, forms_count: 0 };
    }),
  ]);

  return {
    date_from,
    date_to,
    conversation_leads: convResult?.leads || [],
    form_leads: formResult?.leads || [],
    forms_count: formResult?.forms_count ?? 0,
    strategy_errors: Object.keys(strategy_errors).length ? strategy_errors : undefined,
  };
};

function parseLeadFromApi(l, form) {
  const fields = {};
  (l.field_data || []).forEach((f) => (fields[f.name] = f.values?.[0] || null));
  return {
    id: l.id,
    form_id: form?.id || null,
    form_name: form?.name || null,
    created_time: l.created_time,
    name: fields.full_name || fields.name || null,
    email: fields.email || null,
    phone: fields.phone_number || fields.phone || null,
    city: fields.city || null,
    state: fields.state || null,
    zip_code: fields.zip_code || fields.zip || fields.post_code || null,
    ad_id: l.ad_id || null,
    ad_name: l.ad_name || null,
    adset_id: l.adset_id || null,
    adset_name: l.adset_name || null,
    campaign_id: l.campaign_id || null,
    campaign_name: l.campaign_name || null,
    platform: normalizeMetaPlatform(l.platform),
    is_organic: l.is_organic || false,
    field_data: fields,
  };
}

function filterLeadsByDate(leads, date_from, date_to) {
  if (!date_from && !date_to) return leads;
  return leads.filter((l) => {
    if (!l.created_time) return true;
    const t = new Date(l.created_time).getTime();
    if (date_from && t < new Date(date_from).getTime()) return false;
    if (date_to && t > new Date(date_to).setHours(23, 59, 59, 999)) return false;
    return true;
  });
}

// Paginate through all pages of a Graph API list endpoint
async function graphGetAll(endpoint, token, params = {}, maxPages = 10) {
  let all = [];
  let url = `${GRAPH_API}${endpoint}`;
  let pageCount = 0;
  while (url && pageCount < maxPages) {
    const res = await axios.get(url, { params: pageCount === 0 ? { access_token: token, ...params } : { access_token: token }, timeout: 30000 });
    const data = res.data;
    all = all.concat(data.data || []);
    url = data.paging?.next || null;
    pageCount++;
  }
  return all;
}

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const PHONE_RE = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/;

/** First email/phone found in messages not sent by the page / IG business account (customer side). */
function extractContactFromCustomerMessages(messages, pageIdStr, igIdStr) {
  let email = null;
  let phone = null;
  for (const m of messages || []) {
    const fromId = m.from?.id != null ? String(m.from.id) : "";
    if (!fromId || fromId === pageIdStr) continue;
    if (igIdStr && fromId === igIdStr) continue;
    const text = m.message || "";
    if (!email) {
      const em = text.match(EMAIL_RE);
      if (em) email = em[0];
    }
    if (!phone) {
      const ph = text.match(PHONE_RE);
      if (ph) phone = ph[0].replace(/\s+/g, " ").trim();
    }
    if (email && phone) break;
  }
  return { email, phone };
}

// Fetch leads from Page Conversations (Messenger + Instagram) with pagination
async function fetchLeadsFromConversations(pageId, pageToken, filters = {}, limit = 500) {
  const convFields =
    "id,updated_time,participants,message_count,snippet,can_reply,link,messages.limit(40){message,from}";
  const maxPages = Math.ceil(limit / 100);
  const pageIdStr = String(pageId);

  let igBusinessAccountId = null;
  try {
    const pageInfo = await graphGet(`/${pageId}`, pageToken, { fields: "instagram_business_account" });
    igBusinessAccountId = pageInfo.instagram_business_account?.id || null;
  } catch (e) {
    console.warn("Could not load instagram_business_account for page:", metaErrorMsg(e));
  }
  const igIdStr = igBusinessAccountId ? String(igBusinessAccountId) : null;

  const fetchPlatformPaginated = async (platform) => {
    try {
      const convs = await graphGetAll(`/${pageId}/conversations`, pageToken, {
        fields: convFields, limit: 100, platform,
      }, maxPages);
      return convs.map((c) => ({ ...c, _platform: platform }));
    } catch (e) {
      console.warn(`${platform} conversations failed:`, metaErrorMsg(e));
      return [];
    }
  };

  const fetchInstagram = async () => {
    const direct = await fetchPlatformPaginated("instagram");
    const byId = new Map((direct || []).map((c) => [c.id, c]));
    // Also merge IG business account threads (some leads only appear here vs Page platform=instagram)
    if (igBusinessAccountId) {
      try {
        const convs = await graphGetAll(`/${igBusinessAccountId}/conversations`, pageToken, {
          fields: "id,updated_time,participants,messages.limit(40){message,from,created_time}", limit: 100,
        }, maxPages);
        for (const c of convs || []) {
          if (byId.has(c.id)) continue;
          byId.set(c.id, {
            ...c,
            _platform: "instagram",
            message_count: c.message_count ?? c.messages?.data?.length ?? 0,
            snippet: c.snippet || c.messages?.data?.[0]?.message || null,
          });
        }
      } catch (e2) {
        console.warn("Instagram IG business account conversations failed:", metaErrorMsg(e2));
      }
    }
    return Array.from(byId.values());
  };

  const [messengerConvs, instagramConvs] = await Promise.all([
    fetchPlatformPaginated("messenger"),
    fetchInstagram(),
  ]);
  const allConversations = [...messengerConvs, ...instagramConvs];

  /** Pick the human participant; exclude Page and Instagram Business Account (Graph often lists both). */
  const findCustomerParticipant = (participants) =>
    participants.find((p) => {
      const pid = String(p.id);
      if (pid === pageIdStr) return false;
      if (igIdStr && pid === igIdStr) return false;
      return true;
    });

  const leads = [];
  for (const conv of allConversations) {
    const participants = conv.participants?.data || [];
    const customer = findCustomerParticipant(participants);
    if (!customer) continue;

    const snippetText = conv.snippet || "";
    const msgs = conv.messages?.data || [];
    const { email: contactEmail, phone: contactPhone } = extractContactFromCustomerMessages(msgs, pageIdStr, igIdStr);

    leads.push({
      id: conv.id,
      created_time: conv.updated_time,
      name: customer.name || null,
      email: contactEmail,
      phone: contactPhone,
      platform: normalizeMetaPlatform(conv._platform),
      message_count: conv.message_count || 0,
      snippet: snippetText || null,
      facebook_id: customer.id,
      can_reply: conv.can_reply ?? null,
      link: conv.link || null,
      is_organic: false,
    });
  }

  const filteredLeads = filterLeadsByDate(leads, filters.date_from, filters.date_to);

  return {
    forms_count: 0,
    forms: [],
    leads_count: filteredLeads.length,
    leads: filteredLeads,
    conversation_based: true,
  };
}

async function fetchLeadsForSingleForm(res, formId, token, filters = {}) {
  const leadsRes = await graphGet(`/${formId}/leads`, token, {
    fields: "id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,platform,is_organic",
    limit: 500,
  });
  let leads = (leadsRes.data || []).map((l) => parseLeadFromApi(l, { id: formId }));
  leads = filterLeadsByDate(leads, filters.date_from, filters.date_to);
  res.json({ success: true, method: "direct_form", forms_count: 1, forms: [{ id: formId }], leads_count: leads.length, leads });
}

// Strategy 1: Get lead form IDs from adsets + ads promoted_object, then read leads via /{form_id}/leads
async function fetchLeadsViaAds(actId, userToken, pageToken, filters = {}) {
  const formMap = new Map();

  // Check adsets first — promoted_object.leadgen_form_id is most commonly on adsets
  try {
    const adsetsRes = await graphGet(`/${actId}/adsets`, userToken, {
      fields: "id,name,campaign_id,campaign{name},promoted_object",
      limit: 200,
    });
    for (const adset of (adsetsRes.data || [])) {
      const formId = adset.promoted_object?.leadgen_form_id;
      if (formId && !formMap.has(formId)) {
        formMap.set(formId, { id: formId, ad_ids: [], campaign_name: adset.campaign?.name || null, campaign_id: adset.campaign_id || null });
      }
    }
  } catch (e) {
    console.warn("Adsets promoted_object check failed:", metaErrorMsg(e));
  }

  // Also check ads for promoted_object
  try {
    const adsRes = await graphGet(`/${actId}/ads`, userToken, {
      fields: "id,name,campaign_id,campaign{name},adset_id,promoted_object",
      limit: 200,
    });
    for (const ad of (adsRes.data || [])) {
      const formId = ad.promoted_object?.leadgen_form_id;
      if (formId && !formMap.has(formId)) {
        formMap.set(formId, { id: formId, ad_ids: [], campaign_name: ad.campaign?.name || null, campaign_id: ad.campaign_id || null });
      }
      if (formId) formMap.get(formId).ad_ids.push(ad.id);
    }
  } catch (e) {
    console.warn("Ads promoted_object check failed:", metaErrorMsg(e));
  }

  console.log(`Strategy 1: Found ${formMap.size} lead form(s) from ads/adsets`);

  if (formMap.size === 0) {
    return { forms_count: 0, forms: [], leads_count: 0, leads: [], form_errors: [] };
  }

  const tokenForLeads = pageToken || userToken;
  const allLeads = [];
  const forms = [];
  const formErrors = [];

  for (const [formId, formInfo] of formMap) {
    // Try to get form name
    let formName = null;
    try {
      const formDetail = await graphGet(`/${formId}`, tokenForLeads, { fields: "id,name,status,leads_count" });
      formName = formDetail.name;
      forms.push({
        id: formId,
        name: formDetail.name || null,
        status: formDetail.status || null,
        leads_count: formDetail.leads_count ?? null,
        campaign_name: formInfo.campaign_name,
      });
    } catch (_) {
      forms.push({ id: formId, name: null, status: null, leads_count: null, campaign_name: formInfo.campaign_name });
    }

    // Read leads from this form
    try {
      const leadsRes = await graphGet(`/${formId}/leads`, tokenForLeads, {
        fields: "id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,platform,is_organic",
        limit: 500,
      });
      const leads = (leadsRes.data || []).map((l) => parseLeadFromApi(l, { id: formId, name: formName }));
      allLeads.push(...leads);
    } catch (e) {
      const msg = metaErrorMsg(e);
      formErrors.push({ form_id: formId, form_name: formName, error: msg });
      console.warn(`Failed to read leads from form ${formId}:`, msg);
    }
  }

  const filteredLeads = filterLeadsByDate(allLeads, filters.date_from, filters.date_to);

  return {
    forms_count: forms.length,
    forms,
    leads_count: filteredLeads.length,
    total_leads_unfiltered: allLeads.length,
    leads: filteredLeads,
    form_errors: formErrors.length > 0 ? formErrors : undefined,
  };
}

// Strategy 2: Page-level leadgen_forms (needs pages_manage_ads)
async function fetchLeadsFromPageForms(pageId, pageToken, filters = {}, userToken = null) {
  const formsRes = await graphGet(`/${pageId}/leadgen_forms`, pageToken, {
    fields: "id,name,status,leads_count,created_time",
    limit: 100,
  });

  const forms = formsRes.data || [];
  const allLeads = [];
  const formErrors = [];
  const leadsFields = "id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,platform,is_organic";

  for (const form of forms.slice(0, 20)) {
    let fetched = false;
    // Try page token first, then user token (needs leads_retrieval permission)
    for (const tok of [pageToken, userToken].filter(Boolean)) {
      try {
        const leadsRes = await graphGet(`/${form.id}/leads`, tok, { fields: leadsFields, limit: 500 });
        allLeads.push(...(leadsRes.data || []).map((l) => parseLeadFromApi(l, form)));
        fetched = true;
        break;
      } catch (_) {}
    }
    if (!fetched) {
      formErrors.push({ form_id: form.id, form_name: form.name, error: "Could not fetch leads with any token" });
    }
  }

  const filteredLeads = filterLeadsByDate(allLeads, filters.date_from, filters.date_to);

  return {
    forms_count: forms.length,
    forms: forms.map((f) => ({ id: f.id, name: f.name, status: f.status, leads_count: f.leads_count, created_time: f.created_time })),
    leads_count: filteredLeads.length,
    total_leads_unfiltered: allLeads.length,
    leads: filteredLeads,
    form_errors: formErrors.length > 0 ? formErrors : undefined,
  };
}

// Strategy 3: Get lead form IDs from ad creatives' call_to_action or object_story_spec
async function fetchLeadsViaCreatives(actId, userToken, pageToken, filters = {}) {
  const adsRes = await graphGet(`/${actId}/ads`, userToken, {
    fields: "id,name,campaign_id,campaign{name},creative{id,name,object_story_spec,asset_feed_spec}",
    limit: 200,
  });

  const formIds = new Set();
  const formCampaignMap = {};

  for (const ad of (adsRes.data || [])) {
    const creative = ad.creative;
    if (!creative) continue;

    // Check object_story_spec for lead_gen_form_id
    const spec = creative.object_story_spec;
    if (spec) {
      const formId = spec.lead_gen_form_id || spec.link_data?.call_to_action?.value?.lead_gen_form_id;
      if (formId) {
        formIds.add(formId);
        formCampaignMap[formId] = ad.campaign?.name || null;
      }
    }

    // Check asset_feed_spec for lead_gen_form_id
    const assetSpec = creative.asset_feed_spec;
    if (assetSpec?.call_to_action_types) {
      for (const cta of (assetSpec.call_to_actions || [])) {
        const formId = cta?.value?.lead_gen_form_id;
        if (formId) {
          formIds.add(formId);
          formCampaignMap[formId] = ad.campaign?.name || null;
        }
      }
    }
  }

  console.log(`Strategy 3 (creatives): Found ${formIds.size} lead form(s) from ad creatives`);

  if (formIds.size === 0) {
    return { forms_count: 0, forms: [], leads_count: 0, leads: [], form_errors: [] };
  }

  const tokenForLeads = pageToken || userToken;
  const allLeads = [];
  const forms = [];
  const formErrors = [];

  for (const formId of formIds) {
    let formName = null;
    try {
      const formDetail = await graphGet(`/${formId}`, tokenForLeads, { fields: "id,name,status,leads_count" });
      formName = formDetail.name;
      forms.push({ id: formId, name: formDetail.name, status: formDetail.status, leads_count: formDetail.leads_count, campaign_name: formCampaignMap[formId] });
    } catch (_) {
      forms.push({ id: formId, name: null, status: null, leads_count: null, campaign_name: formCampaignMap[formId] });
    }

    try {
      const leadsRes = await graphGet(`/${formId}/leads`, tokenForLeads, {
        fields: "id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,platform,is_organic",
        limit: 500,
      });
      allLeads.push(...(leadsRes.data || []).map((l) => parseLeadFromApi(l, { id: formId, name: formName })));
    } catch (e) {
      formErrors.push({ form_id: formId, form_name: formName, error: metaErrorMsg(e) });
      console.warn(`Strategy 3: Failed to read leads from form ${formId}:`, metaErrorMsg(e));
    }
  }

  const filteredLeads = filterLeadsByDate(allLeads, filters.date_from, filters.date_to);
  return {
    forms_count: forms.length, forms,
    leads_count: filteredLeads.length, total_leads_unfiltered: allLeads.length,
    leads: filteredLeads,
    form_errors: formErrors.length > 0 ? formErrors : undefined,
  };
}

// Strategy 4: Fallback — get lead counts from ad insights (always works with ads_read)
async function fetchLeadInsightsFromAds(actId, token, dateParams) {
  const insightsParams = {
    fields: "campaign_name,campaign_id,adset_name,adset_id,ad_name,ad_id,reach,impressions,clicks,spend,cpc,ctr,actions,cost_per_action_type",
    level: "ad",
    limit: 200,
  };
  if (typeof dateParams === "string") {
    insightsParams.date_preset = dateParams;
  } else if (dateParams && typeof dateParams === "object") {
    Object.assign(insightsParams, dateParams);
  }

  // Fetch insights + campaign/ad metadata in parallel
  const [insightsData, campaignsData, adsData] = await Promise.all([
    graphGet(`/${actId}/insights`, token, insightsParams),
    graphGet(`/${actId}/campaigns`, token, {
      fields: "id,name,status,effective_status,objective,created_time,start_time,stop_time",
      limit: 200,
    }).catch(() => ({ data: [] })),
    graphGet(`/${actId}/ads`, token, {
      fields: "id,name,status,effective_status,created_time",
      limit: 200,
    }).catch(() => ({ data: [] })),
  ]);

  const campaignMeta = {};
  for (const c of (campaignsData.data || [])) {
    campaignMeta[c.id] = { status: c.effective_status || c.status, objective: c.objective, created_time: c.created_time, start_time: c.start_time, stop_time: c.stop_time };
  }
  const adMeta = {};
  for (const a of (adsData.data || [])) {
    adMeta[a.id] = { status: a.effective_status || a.status, created_time: a.created_time };
  }

  const LEAD_ACTIONS = [
    "lead", "onsite_conversion.lead_grouped",
    "onsite_conversion.messaging_conversation_started_7d",
    "onsite_conversion.messaging_first_reply",
    "messaging_conversation_started_7d",
  ];
  const isLeadAction = (type) => LEAD_ACTIONS.includes(type);

  const rows = (insightsData.data || []).map((row) => {
    const actions = row.actions || [];
    const leadAction = actions.find((a) => isLeadAction(a.action_type));
    const costPerAction = row.cost_per_action_type || [];
    const costPerLead = costPerAction.find((c) => isLeadAction(c.action_type));
    const messagingActions = actions.filter((a) => a.action_type.includes("messaging"));
    const messagingLeads = messagingActions.reduce((s, a) => s + parseInt(a.value || 0, 10), 0);
    const directLeads = leadAction ? parseInt(leadAction.value, 10) : 0;
    const am = adMeta[row.ad_id] || {};
    return {
      campaign_name: row.campaign_name, campaign_id: row.campaign_id,
      adset_name: row.adset_name, adset_id: row.adset_id,
      ad_name: row.ad_name, ad_id: row.ad_id,
      leads: directLeads || messagingLeads,
      cost_per_lead: costPerLead ? parseFloat(costPerLead.value) : null,
      spend: parseFloat(row.spend || 0),
      reach: parseInt(row.reach || 0, 10),
      impressions: parseInt(row.impressions || 0, 10),
      clicks: parseInt(row.clicks || 0, 10),
      ad_status: am.status || null,
      ad_created_time: am.created_time || null,
    };
  });

  const totalLeads = rows.reduce((s, r) => s + r.leads, 0);
  const totalSpend = rows.reduce((s, r) => s + r.spend, 0);

  const campaignMap = {};
  for (const r of rows) {
    if (!campaignMap[r.campaign_id]) {
      const cm = campaignMeta[r.campaign_id] || {};
      campaignMap[r.campaign_id] = {
        campaign_id: r.campaign_id, campaign_name: r.campaign_name,
        leads: 0, spend: 0, reach: 0, impressions: 0, clicks: 0,
        status: cm.status || null, objective: cm.objective || null,
        created_time: cm.created_time || null, start_time: cm.start_time || null, stop_time: cm.stop_time || null,
      };
    }
    const c = campaignMap[r.campaign_id];
    c.leads += r.leads; c.spend += r.spend; c.reach += r.reach; c.impressions += r.impressions; c.clicks += r.clicks;
  }

  return {
    is_insights_only: true,
    date_preset: typeof dateParams === "string" ? dateParams : "custom",
    forms_count: 0,
    forms: [],
    leads_count: totalLeads,
    total_spend: totalSpend,
    leads: [],
    campaign_summary: Object.values(campaignMap).sort((a, b) => b.leads - a.leads || b.spend - a.spend),
    ad_details: rows.sort((a, b) => b.leads - a.leads || b.spend - a.spend),
  };
}

// GET /leads/ad/:adId — fetch individual leads (with contact details) for a specific ad
exports.getAdLeads = async (req, res) => {
  try {
    const { userAccessToken, pageId } = await getCredentials(req);
    if (!userAccessToken) return res.status(400).json({ success: false, message: "Meta access token required. Configure Integration Settings." });

    const adId = req.params.adId;
    if (!adId) return res.status(400).json({ success: false, message: "Ad ID required" });

    let pageToken = null;
    if (pageId) {
      try { pageToken = await getRealPageToken(userAccessToken, pageId); } catch (_) {}
    }

    // Try user token first (needs leads_retrieval + ads_management), fallback to page token
    const tokens = [userAccessToken, pageToken].filter(Boolean);
    let leads = [];
    let lastErr = null;
    for (const tok of tokens) {
      try {
        const data = await graphGet(`/${adId}/leads`, tok, {
          fields: "id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,platform,is_organic",
          limit: 500,
        });
        leads = (data.data || []).map((l) => parseLeadFromApi(l, null));
        lastErr = null;
        break;
      } catch (e) {
        lastErr = metaErrorMsg(e);
      }
    }

    if (lastErr && leads.length === 0) {
      return res.status(400).json({ success: false, message: lastErr });
    }

    return res.json({ success: true, ad_id: adId, count: leads.length, leads });
  } catch (err) {
    sendMetaError(res, err, "Failed to fetch leads for ad");
  }
};

// GET /leads/campaign/:campaignId — fetch individual leads for all ads in a campaign
exports.getCampaignLeads = async (req, res) => {
  try {
    const { userAccessToken, adAccountId, pageId } = await getCredentials(req);
    if (!userAccessToken) return res.status(400).json({ success: false, message: "Meta access token required. Configure Integration Settings." });

    const campaignId = req.params.campaignId;
    if (!campaignId) return res.status(400).json({ success: false, message: "Campaign ID required" });

    const actId = adAccountId ? ensureActPrefix(adAccountId) : null;
    if (!actId) return res.status(400).json({ success: false, message: "Ad Account ID required. Configure Integration Settings." });

    let pageToken = null;
    if (pageId) {
      try { pageToken = await getRealPageToken(userAccessToken, pageId); } catch (_) {}
    }
    const tokenForLeads = pageToken || userAccessToken;

    // Get all ads for this campaign
    const adsData = await graphGet(`/${actId}/ads`, userAccessToken, {
      fields: "id,name",
      filtering: JSON.stringify([{ field: "campaign.id", operator: "EQUAL", value: campaignId }]),
      limit: 200,
    });

    const adIds = (adsData.data || []).map((a) => a.id);
    const allLeads = [];
    const errors = [];

    for (const id of adIds) {
      try {
        const data = await graphGet(`/${id}/leads`, tokenForLeads, {
          fields: "id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,platform,is_organic",
          limit: 500,
        });
        allLeads.push(...(data.data || []).map((l) => parseLeadFromApi(l, null)));
      } catch (e) {
        // Try with user token if page token failed
        try {
          const data = await graphGet(`/${id}/leads`, userAccessToken, {
            fields: "id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,platform,is_organic",
            limit: 500,
          });
          allLeads.push(...(data.data || []).map((l) => parseLeadFromApi(l, null)));
        } catch (e2) {
          errors.push({ ad_id: id, error: metaErrorMsg(e2) });
        }
      }
    }

    return res.json({ success: true, campaign_id: campaignId, ads_checked: adIds.length, count: allLeads.length, leads: allLeads, errors: errors.length > 0 ? errors : undefined });
  } catch (err) {
    sendMetaError(res, err, "Failed to fetch leads for campaign");
  }
};

// GET /conversations/:id/messages
exports.getConversationMessages = async (req, res) => {
  try {
    const { userAccessToken, pageId } = await getCredentials(req);
    if (!userAccessToken || !pageId) return res.status(400).json({ success: false, message: "Credentials not configured. Add page ID and access token in Integration Settings." });

    const conversationId = req.params.id;
    if (!conversationId) return res.status(400).json({ success: false, message: "Conversation ID required" });

    let pageToken = null;
    try { pageToken = await getRealPageToken(userAccessToken, pageId); } catch (_) {}
    const token = pageToken || userAccessToken;

    const data = await graphGet(`/${conversationId}/messages`, token, {
      fields: "id,message,created_time,from,to,attachments",
      limit: 200,
    });

    const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
    const phoneRegex = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/;
    let extractedEmail = null;
    let extractedPhone = null;

    const messages = (data.data || []).map((m) => {
      const text = m.message || "";
      const isPage = m.from?.id === pageId;
      // Extract email/phone from customer messages
      if (!isPage && text) {
        if (!extractedEmail) { const em = text.match(emailRegex); if (em) extractedEmail = em[0]; }
        if (!extractedPhone) { const ph = text.match(phoneRegex); if (ph) extractedPhone = ph[0]; }
      }
      return {
        id: m.id,
        message: text,
        created_time: m.created_time,
        from: m.from ? { id: m.from.id, name: m.from.name } : null,
        is_page: isPage,
        attachments: m.attachments?.data?.map((a) => ({
          type: a.mime_type || a.type || "unknown",
          url: a.image_data?.url || a.video_data?.url || a.file_url || null,
          name: a.name || null,
          size: a.size || null,
        })) || [],
      };
    });

    res.json({
      success: true, conversation_id: conversationId, count: messages.length, messages,
      extracted_email: extractedEmail, extracted_phone: extractedPhone,
    });
  } catch (err) {
    sendMetaError(res, err, "Failed to fetch conversation messages");
  }
};

// GET /pixel
exports.getPixel = async (req, res) => {
  try {
    const { userAccessToken, pixelId } = await getCredentials(req);
    if (!userAccessToken || !pixelId) return res.status(400).json({ success: false, message: "Pixel ID and access token not configured. Add them under Integration Settings." });

    const data = await graphGet(`/${pixelId}`, userAccessToken, {
      fields: "id,name,creation_time,last_fired_time,is_unavailable",
    });

    let stats = null;
    try {
      const statsRes = await graphGet(`/${pixelId}/stats`, userAccessToken, {});
      stats = statsRes.data || statsRes;
    } catch (_) { /* stats may not be available */ }

    res.json({ success: true, pixel: data, stats });
  } catch (err) {
    sendMetaError(res, err, "Failed to fetch pixel");
  }
};

// GET /connection-test
exports.testConnection = async (req, res) => {
  try {
    if (!metaCacheBypass(req)) {
      const hit = metaCacheGet(metaCacheKey(req, "connection-test"));
      if (hit) return res.json(hit);
    }
    const creds = await getCredentials(req);
    const checks = {
      user_token: { configured: !!creds.userAccessToken, valid: false, detail: null },
      page_token: {
        configured: !!(creds.pageId && (creds.userAccessToken || creds.pageAccessToken)),
        valid: false,
        detail: null,
      },
      ad_account: { configured: !!creds.adAccountId, valid: false, detail: null },
      pixel: { configured: !!creds.pixelId, valid: false, detail: null },
    };

    const tasks = [];

    if (creds.userAccessToken) {
      tasks.push(
        graphGet("/me", creds.userAccessToken, { fields: "id,name" })
          .then((d) => { checks.user_token.valid = true; checks.user_token.detail = d; })
          .catch((e) => { checks.user_token.detail = metaErrorMsg(e); })
      );
    }

    if (checks.page_token.configured) {
      tasks.push(
        tryPageGraphWithTokenFallback(creds.pageId, creds, (tok) =>
          graphGet(`/${creds.pageId}`, tok, { fields: "id,name" })
        )
          .then((d) => {
            checks.page_token.valid = true;
            checks.page_token.detail = d;
          })
          .catch((e) => {
            checks.page_token.detail = metaErrorMsg(e);
          })
      );
    }

    if (creds.userAccessToken && creds.adAccountId) {
      const actId = ensureActPrefix(creds.adAccountId);
      tasks.push(
        graphGet(`/${actId}`, creds.userAccessToken, { fields: "id,name,account_status" })
          .then((d) => { checks.ad_account.valid = true; checks.ad_account.detail = d; })
          .catch((e) => { checks.ad_account.detail = metaErrorMsg(e); })
      );
    }

    if (creds.userAccessToken && creds.pixelId) {
      tasks.push(
        graphGet(`/${creds.pixelId}`, creds.userAccessToken, { fields: "id,name" })
          .then((d) => { checks.pixel.valid = true; checks.pixel.detail = d; })
          .catch((e) => { checks.pixel.detail = metaErrorMsg(e); })
      );
    }

    await Promise.allSettled(tasks);
    const allValid = Object.values(checks).every((c) => !c.configured || c.valid);

    const connOut = {
      success: true,
      all_valid: allValid,
      configured_count: Object.values(checks).filter((c) => c.configured).length,
      valid_count: Object.values(checks).filter((c) => c.valid).length,
      checks,
    };
    metaCacheSet(metaCacheKey(req, "connection-test"), connOut);
    res.json(connOut);
  } catch (err) {
    sendMetaError(res, err, "Connection test failed");
  }
};

/** Run a meta route handler and capture { status, body } (for dashboard bundle). */
function invokeMetaHandler(handler, baseReq, extraQuery = {}) {
  const refresh = metaCacheBypass(baseReq);
  const baseQ = refresh ? { refresh: "1" } : {};
  const mergedReq = {
    ...baseReq,
    query: { ...baseReq.query, ...extraQuery, ...baseQ },
    params: baseReq.params || {},
  };
  return new Promise((resolve, reject) => {
    let settled = false;
    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        if (settled) return;
        settled = true;
        resolve({ status: this.statusCode, body });
      },
    };
    Promise.resolve(handler(mergedReq, res)).catch(reject);
  });
}

/**
 * GET /dashboard-bundle — one HTTP call for Meta dashboard: overview, connection test,
 * page details, campaigns/adsets/ads, both ad-insights levels, and leads.
 * Cached as a whole (key: date_preset + leads date range). Query: refresh=1 bypasses cache.
 */
function utcYmd(d) {
  return d.toISOString().slice(0, 10);
}

/** Inclusive last N calendar days in UTC (for leads date filter on Graph). */
function lastNDaysUtcInclusive(n) {
  const end = new Date();
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - (n - 1));
  return { date_from: utcYmd(start), date_to: utcYmd(end) };
}

exports.getDashboardBundle = async (req, res) => {
  try {
    const refresh = metaCacheBypass(req);
    const bundleKey = metaCacheKey(req, "dashboard-bundle:last30-daily:v1");

    if (!refresh) {
      const hit = metaCacheGet(bundleKey);
      if (hit) return res.json(hit);
    }

    const { date_from: leadsFrom, date_to: leadsTo } = lastNDaysUtcInclusive(30);
    const leadsQuery = { limit: 500, date_from: leadsFrom, date_to: leadsTo };

    const [
      overviewR,
      connectionR,
      pageR,
      campaignsR,
      adsetsR,
      adsR,
      insCampR,
      insAdR,
      leadsR,
    ] = await Promise.all([
      invokeMetaHandler(exports.getOverview, req, {}),
      invokeMetaHandler(exports.testConnection, req, {}),
      invokeMetaHandler(exports.getPageDetails, req, {}),
      invokeMetaHandler(exports.getCampaigns, req, {}),
      invokeMetaHandler(exports.getAdSets, req, {}),
      invokeMetaHandler(exports.getAds, req, {}),
      invokeMetaHandler(exports.getAdInsights, req, { date_preset: "last_30d", level: "campaign", time_increment: "1" }),
      invokeMetaHandler(exports.getAdInsights, req, { date_preset: "last_30d", level: "ad", time_increment: "1" }),
      invokeMetaHandler(exports.getLeads, req, leadsQuery),
    ]);

    const partial_errors = [];
    const sections = [
      ["overview", overviewR],
      ["connection_test", connectionR],
      ["page_details", pageR],
      ["campaigns", campaignsR],
      ["adsets", adsetsR],
      ["ads", adsR],
      ["ad_insights_campaign", insCampR],
      ["ad_insights_ad", insAdR],
      ["leads", leadsR],
    ];
    for (const [name, r] of sections) {
      if (r.status >= 400) partial_errors.push({ section: name, status: r.status, body: r.body });
    }

    const payload = {
      success: true,
      cached_at: Date.now(),
      fetch_window: {
        leads_date_from: leadsFrom,
        leads_date_to: leadsTo,
        insights_date_preset: "last_30d",
        insights_daily: true,
      },
      overview: overviewR.body,
      connection_test: connectionR.body,
      page_details: pageR.body,
      campaigns: campaignsR.body,
      adsets: adsetsR.body,
      ads: adsR.body,
      ad_insights_campaign: insCampR.body,
      ad_insights_ad: insAdR.body,
      leads: leadsR.body,
      partial_errors: partial_errors.length ? partial_errors : undefined,
    };

    metaCacheSet(bundleKey, payload);
    return res.json(payload);
  } catch (err) {
    sendMetaError(res, err, "Failed to load Meta dashboard bundle");
  }
};
