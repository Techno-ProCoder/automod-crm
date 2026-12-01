const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const { query, queryOne, queryMaybeOne, insert, insertMany, updateOne, remove } = require("../../utils/pg");
const { isFranchiseScoped, appendSqlLocationScope } = require("../../utils/franchiseScope");
const { sanitizeSearchTerm } = require("../../utils/sanitizeSearchTerm");

const isTier3LocationScoped = (user) =>
  !!(user && (user.tierLevel === 3 || user.tier_level === 3) && user.locationId);

/** Franchise scope + Tier 3 own-location restriction for Customer Connect SQL WHERE clauses. */
const applyConnectLocationScope = (parts, params, user, field = 'location_id', alias = '') => {
  appendSqlLocationScope(parts, params, user, field, alias);
  if (isTier3LocationScoped(user)) {
    const col = alias ? `${alias}.${field}` : field;
    params.push(user.locationId);
    parts.push(`${col} = $${params.length}`);
  }
};

const getConnectLocationFilter = (user, requestedLocationId) => {
  if (isTier3LocationScoped(user)) {
    return String(user.locationId);
  }
  if (requestedLocationId && String(requestedLocationId).trim() !== '' && String(requestedLocationId) !== 'all') {
    return String(requestedLocationId);
  }
  return null;
};

const userCanAccessJobForConnect = (user, job) => {
  if (!job) return false;
  if (isFranchiseScoped(user) && user.locationId && String(job.location_id) !== String(user.locationId)) {
    return false;
  }
  if (isTier3LocationScoped(user) && String(job.location_id) !== String(user.locationId)) {
    return false;
  }
  return true;
};

// Same base dir as companyLogoController (Integration Settings → Company branding)
const COMPANY_LOGOS_DIR = path.join(__dirname, '..', '..', 'uploads', 'company-logos');

const escapeHtml = require('../../utils/escapeHtml');

const formatLocationDisplayLine = (loc) => {
  if (!loc) return '';
  const name = (loc.franchise_name || loc.name || '').trim();
  const addr = (loc.address || loc.street_address || '').trim();
  let fromJson = '';
  const aj = loc.address_json;
  if (!addr && aj && typeof aj === 'object') {
    fromJson = [aj.line1, aj.line2, aj.city, aj.state, aj.postal_code, aj.zip_code]
      .filter(Boolean)
      .join(', ')
      .trim();
  }
  const cityPart = [loc.city, loc.state, loc.zip_code].filter(Boolean).join(', ');
  const segments = [];
  if (name) segments.push(name);
  if (addr && addr !== name) segments.push(addr);
  if (fromJson && fromJson !== name) segments.push(fromJson);
  if (cityPart) segments.push(cityPart);
  const deduped = [];
  for (const s of segments) {
    if (s && !deduped.includes(s)) deduped.push(s);
  }
  return deduped.join(' · ') || name;
};

const mimeFromLogoPath = (filePath, company) => {
  const ext = path.extname(filePath || '').toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.svg' || ext === '.svgz') return 'image/svg+xml';
  if (ext === '.png') return 'image/png';
  return (company && company.logo_mime_type) || 'image/png';
};

/**
 * Same as invoice PDF: use companies.logo_file_path when the file exists on disk,
 * else uploads/company-logos/{companyId}/{logo_file_name} (companyLogoController layout).
 */
const getCompanyLogoAbsolutePath = (company, companyId) => {
  if (!company) return null;
  const fp = (company.logo_file_path || '').trim();
  if (fp && fs.existsSync(fp)) return fp;
  const cid = companyId || company.id;
  if (company.logo_file_name && cid) {
    const alt = path.join(COMPANY_LOGOS_DIR, String(cid), company.logo_file_name);
    if (fs.existsSync(alt)) return alt;
  }
  return null;
};

function getPublicApiBase(req) {
  const envBase = (process.env.API_PUBLIC_URL || process.env.BACKEND_PUBLIC_URL || '').trim().replace(/\/$/, '');
  if (envBase) return envBase;
  const host = req.get('host') || `127.0.0.1:${process.env.PORT || 5000}`;
  const rawProto = req.get('x-forwarded-proto') || req.protocol || 'http';
  const proto = String(rawProto).split(',')[0].trim();
  return `${proto}://${host}`;
}

function signEmailLogoToken(companyId) {
  if (!process.env.JWT_SECRET) return null;
  return jwt.sign(
    { purpose: 'email_logo', companyId: String(companyId) },
    process.env.JWT_SECRET,
    { expiresIn: '90d' }
  );
}

/**
 * Logo src for <img>: public https logo_url, else signed HTTP URL (works in iframe preview + many email clients),
 * else data URI fallback when JWT/base URL unavailable.
 */
const resolveCompanyLogoSrcForEmail = (company, companyId, req) => {
  if (!company) return null;
  const url = (company.logo_url || '').trim();
  if (url && /^https?:\/\//i.test(url)) {
    return url;
  }

  const absPath = getCompanyLogoAbsolutePath(company, companyId);
  if (!absPath) return null;

  if (req && process.env.JWT_SECRET) {
    try {
      const token = signEmailLogoToken(companyId || company.id);
      if (token) {
        const base = getPublicApiBase(req);
        return `${base}/api/public/email-company-logo?token=${encodeURIComponent(token)}`;
      }
    } catch (e) {
      console.error('resolveCompanyLogoSrcForEmail signed URL:', e.message);
    }
  }

  try {
    const buf = fs.readFileSync(absPath);
    const m = mimeFromLogoPath(absPath, company);
    return `data:${m};base64,${buf.toString('base64')}`;
  } catch (e) {
    console.error('resolveCompanyLogoSrcForEmail read:', e.message);
    return null;
  }
};

/**
 * Logo <img> + escaped display name for email headers.
 */
const getEmailLogoBlockAndCompanyName = (company, companyId, defaultDisplayName = 'Your service center', req) => {
  const companyNameRaw = (company?.name || '').trim();
  const companyName = companyNameRaw
    ? escapeHtml(companyNameRaw)
    : escapeHtml(defaultDisplayName);
  const logoSrc = resolveCompanyLogoSrcForEmail(company, companyId, req);
  const logoImgAttr = logoSrc ? escapeHtml(logoSrc) : '';
  const logoBlock = logoSrc
    ? `<img class="email-logo" src="${logoImgAttr}" alt="" width="180" border="0" style="display:block;width:100%;max-width:180px;height:auto;margin:0 auto 14px auto;border:0;outline:none;text-decoration:none;" />`
    : '';
  return { logoBlock, companyName };
};

/** Public: serve company logo bytes for signed token (used by email HTML <img src>). */
exports.serveEmailCompanyLogo = async (req, res) => {
  try {
    const token = req.query.token;
    if (!token || !process.env.JWT_SECRET) {
      return res.status(400).send('Bad request');
    }
    let payload;
    try {
      payload = jwt.verify(token, process.env.JWT_SECRET);
    } catch (e) {
      return res.status(403).send('Forbidden');
    }
    if (payload.purpose !== 'email_logo' || payload.companyId == null || payload.companyId === '') {
      return res.status(403).send('Forbidden');
    }
    const companyId = payload.companyId;
    const { data: company, error } = await queryMaybeOne(
      `SELECT logo_file_name, logo_file_path, logo_mime_type FROM companies WHERE id = $1`,
      [companyId]
    );
    if (error || !company) {
      return res.status(404).send('Not found');
    }
    const absPath = getCompanyLogoAbsolutePath(company, companyId);
    if (!absPath) {
      return res.status(404).send('Not found');
    }
    const mimeType = company.logo_mime_type || mimeFromLogoPath(absPath, company);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    const stream = fs.createReadStream(absPath);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
    });
    stream.pipe(res);
  } catch (err) {
    console.error('serveEmailCompanyLogo:', err);
    if (!res.headersSent) res.status(500).send('Error');
  }
};

async function fetchLocationForJobEmail(companyId, jobLocationId) {
  if (jobLocationId) {
    const { data, error } = await queryMaybeOne(
      `SELECT * FROM locations WHERE id = $1 AND company_id = $2`,
      [jobLocationId, companyId]
    );
    if (error) console.error('fetchLocationForJobEmail (job):', error.message);
    if (data) {
      if (!data.address && data.street_address) data.address = data.street_address;
      return data;
    }
  }
  const { data, error } = await queryMaybeOne(
    `SELECT * FROM locations WHERE company_id = $1 ORDER BY name ASC LIMIT 1`,
    [companyId]
  );
  if (error) console.error('fetchLocationForJobEmail (fallback):', error.message);
  if (data && !data.address && data.street_address) data.address = data.street_address;
  return data || null;
}

/**
 * Company row + logo (Integration Settings upload → companies.logo_*), location from job or fallback.
 */
async function loadJobEmailBranding(reqUser, job) {
  const tokenCompanyId = reqUser.companyId || reqUser.company_id;
  const resolvedCompanyId = job.company_id || tokenCompanyId;

  const { data: companyRow, error: cErr } = await queryMaybeOne(
    `SELECT * FROM companies WHERE id = $1`,
    [resolvedCompanyId]
  );
  if (cErr) console.error('loadJobEmailBranding companies:', cErr.message);

  let displayName = (companyRow?.name || '').trim();
  if (!displayName && companyRow?.subdomain) {
    displayName = String(companyRow.subdomain).replace(/-/g, ' ').trim();
  }
  if (!displayName && reqUser?.id) {
    const { data: uRow, error: uErr } = await queryMaybeOne(
      `SELECT company_id FROM users WHERE id = $1`,
      [reqUser.id]
    );
    if (uErr) console.error('loadJobEmailBranding users:', uErr.message);
    const uid = uRow?.company_id;
    if (uid) {
      const { data: c2 } = await queryMaybeOne(
        `SELECT name FROM companies WHERE id = $1`,
        [uid]
      );
      if (c2?.name) displayName = String(c2.name).trim();
    }
  }

  const companyForEmail = {
    id: resolvedCompanyId,
    ...(companyRow && typeof companyRow === 'object' ? companyRow : {}),
    name: displayName || companyRow?.name || ''
  };

  let location = await fetchLocationForJobEmail(resolvedCompanyId, job.location_id);

  const locHint = (reqUser.locationName || reqUser.location_name || '').trim();
  if (!formatLocationDisplayLine(location) && locHint) {
    location = { name: locHint, franchise_name: locHint };
  }

  return { company: companyForEmail, location };
}

// Send email using Google Apps Script (for job status emails)
const sendEmailViaGoogleScript = async (to, subject, htmlBody) => {
  const scriptUrl = process.env.MAIL_SCRIPT;
  
  if (!scriptUrl) {
    throw new Error('MAIL_SCRIPT environment variable is not configured');
  }

  const response = await fetch(scriptUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      to,
      subject,
      htmlBody
    }),
    redirect: 'follow' // Google Apps Script redirects on POST
  });

  // Google Apps Script returns a redirect, so we need to handle it
  if (!response.ok && response.status !== 302) {
    const errorText = await response.text();
    throw new Error(`Failed to send email: ${errorText}`);
  }

  // Try to parse JSON response
  try {
    const result = await response.json();
    if (result.status === 'error') {
      throw new Error(result.message || 'Email sending failed');
    }
    return result;
  } catch (e) {
    // If response is not JSON, assume success
    return { status: 'success' };
  }
};

// Send bulk marketing emails using Google Apps Script (BULK_MAIL_SCRIPT)
const sendBulkEmailViaGoogleScript = async (recipients, subject, htmlBody, companyName) => {
  const scriptUrl = process.env.BULK_MAIL_SCRIPT;
  
  if (!scriptUrl) {
    throw new Error('BULK_MAIL_SCRIPT environment variable is not configured');
  }

  const response = await fetch(scriptUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      recipients, // Array of { email, name } objects
      subject,
      htmlBody,
      companyName
    }),
    redirect: 'follow'
  });

  if (!response.ok && response.status !== 302) {
    const errorText = await response.text();
    throw new Error(`Failed to send bulk email: ${errorText}`);
  }

  // Try to parse JSON response
  try {
    const result = await response.json();
    if (result.status === 'error') {
      throw new Error(result.message || 'Email sending failed');
    }
    return result;
  } catch (e) {
    // If response is not JSON, assume success (Google Scripts often return HTML on success)
    return { status: 'success' };
  }
};

/** One line of delay history for job status emails (manual step delay or auto duration overrun). */
function formatDelayLogLineHtml(entry) {
  if (!entry || typeof entry !== 'object') return '';
  const whenRaw = entry.at ? new Date(entry.at) : null;
  const when =
    whenRaw && !Number.isNaN(whenRaw.getTime())
      ? escapeHtml(whenRaw.toLocaleString())
      : '';
  const whenSuffix = when ? ` <span style="color:#9CA3AF;">(${when})</span>` : '';

  if (entry.source === 'duration_exceeded') {
    const step = escapeHtml(String(entry.step_name || 'Service step'));
    const excess = Number(entry.excess_minutes);
    const actual = Number(entry.actual_duration_minutes);
    const est = Number(entry.estimated_duration_minutes);
    const buf = Number.isFinite(Number(entry.buffer_minutes)) ? Math.round(Number(entry.buffer_minutes)) : 18;
    const excessPart =
      Number.isFinite(excess) && excess > 0
        ? `This step ran about ${Math.round(excess)} minutes beyond the usual allowed window. `
        : '';
    const timingPart =
      Number.isFinite(actual) && Number.isFinite(est)
        ? `Actual time ~${Math.round(actual)} min (planned ~${Math.round(est)} min + ${buf} min allowance).`
        : '';
    return `<li style="margin:0 0 8px 0;font-size:13px;line-height:1.45;color:#1F2937;font-family:Arial,Helvetica,sans-serif;">${step}: ${excessPart}${timingPart}${whenSuffix}</li>`;
  }

  const step = escapeHtml(String(entry.step_name || 'Service step'));
  const mins = Math.max(0, Math.round(Number(entry.delay_minutes) || 0));
  const reason = escapeHtml(String(entry.reason || 'Step marked delayed'));
  return `<li style="margin:0 0 8px 0;font-size:13px;line-height:1.45;color:#1F2937;font-family:Arial,Helvetica,sans-serif;">${step}: +${mins} min — ${reason}${whenSuffix}</li>`;
}

// Generate Job Status Email HTML
const generateJobStatusEmailHTML = (jobData, companyData, locationData, req) => {
  const { job, customer, vehicle, services, stages: stagesRaw } = jobData;
  const stages = Array.isArray(stagesRaw) ? stagesRaw : [];

  const { logoBlock, companyName } = getEmailLogoBlockAndCompanyName(
    companyData,
    companyData?.id || job.company_id,
    'Your service center',
    req
  );
  const locationLineRaw = formatLocationDisplayLine(locationData);
  const locationLine = escapeHtml(locationLineRaw);

  const jobRef = escapeHtml(String(job.job_code || job.job_id || 'N/A'));
  const vehicleStr = escapeHtml(String(vehicle || 'N/A'));
  const delays = Array.isArray(job.delays) ? job.delays : [];
  const delayTimeTotal = Math.max(0, Math.round(Number(job.delay_time) || 0));
  const jobDelayedFlag =
    !!job.delayed ||
    delays.length > 0 ||
    delayTimeTotal > 0 ||
    (job.status && String(job.status).toLowerCase() === 'delayed');
  const statusRaw = job.status || 'In Progress';
  const jobStatusStr = escapeHtml(String(statusRaw));
  const isCompletedJob = statusRaw === 'Completed';
  const jobStatusBg = isCompletedJob ? '#D1FAE5' : jobDelayedFlag ? '#FEE2E2' : '#FEF3C7';
  const jobStatusColor = isCompletedJob ? '#047857' : jobDelayedFlag ? '#B91C1C' : '#92400E';
  const jobStatusBorder = isCompletedJob ? '#6EE7B7' : jobDelayedFlag ? '#FECACA' : '#FCD34D';

  const stageIsFinished = (s) =>
    s &&
    (s.status === 'Completed' || s.status === 'Done' || s.status === 'Not Needed');
  // First step that is not finished (includes Delayed / In Progress / Waiting)
  const currentStepIndex = stages.findIndex((s) => !stageIsFinished(s));

  const stagesHTML = stages.map((stage, index) => {
    const isCurrentStep = index === currentStepIndex;
    const isCompleted = stage.status === 'Completed' || stage.status === 'Done';
    const isDelayedStep = stage.status === 'Delayed';

    let statusColor = '#4B5563';
    let statusBg = '#E5E7EB';
    let statusText = 'Pending';

    if (isCompleted) {
      statusColor = '#047857';
      statusBg = '#D1FAE5';
      statusText = 'Completed';
    } else if (isDelayedStep) {
      statusColor = '#B91C1C';
      statusBg = '#FEE2E2';
      statusText = 'Delayed';
    } else if (isCurrentStep) {
      statusColor = '#B45309';
      statusBg = '#FEF3C7';
      statusText = 'In Progress';
    }

    const stepNum = index + 1;
    const circleBg = isDelayedStep
      ? '#EF4444'
      : isCurrentStep
        ? '#FF7A00'
        : isCompleted
          ? '#10B981'
          : '#D1D5DB';
    const numColor = isCompleted || isCurrentStep || isDelayedStep ? '#FFFFFF' : '#1F2937';
    const border = isDelayedStep
      ? '2px solid #EF4444'
      : isCurrentStep
        ? '2px solid #FF7A00'
        : '1px solid #E5E7EB';
    const rowBg = isDelayedStep ? '#FEF2F2' : isCurrentStep ? '#FFFBF5' : '#FFFFFF';
    const stageTitle = escapeHtml(String(stage.name || 'Service Step'));
    const timeHtml = [
      stage.startTime
        ? `<div style="font-size:12px;color:#6B7280;margin:4px 0 0 0;line-height:1.4;font-family:Arial,Helvetica,sans-serif;">Started: ${escapeHtml(new Date(stage.startTime).toLocaleString())}</div>`
        : '',
      stage.endTime
        ? `<div style="font-size:12px;color:#6B7280;margin:2px 0 0 0;line-height:1.4;font-family:Arial,Helvetica,sans-serif;">Completed: ${escapeHtml(new Date(stage.endTime).toLocaleString())}</div>`
        : ''
    ].join('');

    const stageNameNorm = String(stage.name || '').trim().toLowerCase();
    const delaysThisIndex = delays.filter(
      (d) => d && (d.stage_index === index || d.stage_index === String(index))
    );
    const durationForStep = delays.filter((d) => {
      if (!d || d.source !== 'duration_exceeded') return false;
      const sn = String(d.step_name || '').trim().toLowerCase();
      return stageNameNorm && sn && sn === stageNameNorm;
    });
    const delayDetailParts = [];
    for (const d of delaysThisIndex) {
      if (!d || d.source === 'duration_exceeded') continue;
      const mins = Math.max(0, Math.round(Number(d.delay_minutes) || 0));
      const reason = escapeHtml(String(d.reason || 'Delayed'));
      const atStr =
        d.at && !Number.isNaN(new Date(d.at).getTime())
          ? escapeHtml(new Date(d.at).toLocaleString())
          : '';
      delayDetailParts.push(
        `<div style="font-size:12px;color:#B91C1C;margin:6px 0 0 0;line-height:1.45;font-family:Arial,Helvetica,sans-serif;font-weight:600;">Delay: +${mins} min — ${reason}${atStr ? ` <span style="color:#6B7280;font-weight:500;">(${atStr})</span>` : ''}</div>`
      );
    }
    for (const d of durationForStep) {
      const excess = Number(d.excess_minutes);
      const actual = Number(d.actual_duration_minutes);
      const est = Number(d.estimated_duration_minutes);
      const line =
        Number.isFinite(excess) && excess > 0
          ? `Ran over estimate by ~${Math.round(excess)} min (actual ~${Number.isFinite(actual) ? Math.round(actual) : '?'} min vs planned ~${Number.isFinite(est) ? Math.round(est) : '?'} min).`
          : 'This step took longer than the planned window.';
      delayDetailParts.push(
        `<div style="font-size:12px;color:#B91C1C;margin:6px 0 0 0;line-height:1.45;font-family:Arial,Helvetica,sans-serif;font-weight:600;">${escapeHtml(line)}</div>`
      );
    }
    const delayDetailHtml = delayDetailParts.join('');

    return `
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;margin:0 0 10px 0;table-layout:fixed;">
  <tr>
    <td style="background-color:${rowBg};border:${border};padding:14px 12px;font-family:Arial,Helvetica,sans-serif;word-break:break-word;overflow-wrap:break-word;">
      <table class="stage-inner" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;table-layout:fixed;">
        <tr>
          <td class="stage-num" width="52" valign="top" align="center" style="padding:2px 10px 0 0;width:52px;max-width:52px;vertical-align:top;">
            <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="border-collapse:collapse;">
              <tr>
                <td align="center" valign="middle" bgcolor="${circleBg}" style="width:44px;height:44px;min-width:44px;max-width:44px;background-color:${circleBg};font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:bold;color:${numColor};line-height:44px;text-align:center;mso-line-height-rule:exactly;">
                  ${stepNum}
                </td>
              </tr>
            </table>
          </td>
          <td class="stage-main" valign="top" style="font-size:15px;line-height:1.45;color:#1F2937;font-weight:600;font-family:Arial,Helvetica,sans-serif;padding:8px 8px 0 0;word-break:break-word;overflow-wrap:break-word;">
            ${stageTitle}
            ${timeHtml}
            ${delayDetailHtml}
          </td>
          <td class="stage-badge" width="128" valign="top" align="right" style="width:128px;max-width:128px;padding:6px 0 0 4px;white-space:nowrap;font-family:Arial,Helvetica,sans-serif;vertical-align:top;">
            <span style="display:inline-block;padding:6px 10px;background-color:${statusBg};color:${statusColor};font-weight:600;font-size:12px;line-height:1.2;font-family:Arial,Helvetica,sans-serif;border:1px solid ${statusColor === '#4B5563' ? '#D1D5DB' : statusBg};">${statusText}</span>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`;
  }).join('');

  const servicesHTML = Array.isArray(services) && services.length
    ? services
        .map(
          (service) =>
            `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;margin:0 0 8px 0;table-layout:fixed;"><tr><td style="font-family:Arial,Helvetica,sans-serif;word-break:break-word;"><span style="display:inline-block;max-width:100%;box-sizing:border-box;background-color:#FEF3C7;color:#92400E;padding:6px 12px;font-size:13px;font-weight:600;border:1px solid #F59E0B;">${escapeHtml(String(service.name || service))}</span></td></tr></table>`
        )
        .join('')
    : '';

  const contactPhone = locationData?.phone ? escapeHtml(String(locationData.phone)) : '';
  const contactEmail = locationData?.email ? escapeHtml(String(locationData.email)) : '';
  const contactLines = [
    contactPhone ? `Tel: ${contactPhone}` : '',
    contactEmail ? `Email: ${contactEmail}` : ''
  ]
    .filter(Boolean)
    .join('<br />');

  const etaRow = job.eta
    ? `<tr>
            <td class="jf-label" style="padding:8px 0;font-size:14px;color:#6B7280;font-family:Arial,Helvetica,sans-serif;vertical-align:top;">Estimated completion</td>
            <td class="jf-value" align="right" style="padding:8px 0;font-size:14px;color:#1F2937;font-weight:600;font-family:Arial,Helvetica,sans-serif;vertical-align:top;text-align:right;">${escapeHtml(new Date(job.eta).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }))}</td>
          </tr>`
    : '';

  const delayFactsRow =
    delayTimeTotal > 0
      ? `<tr>
            <td class="jf-label" style="padding:8px 0;font-size:14px;color:#6B7280;font-family:Arial,Helvetica,sans-serif;vertical-align:top;">Total delay time</td>
            <td class="jf-value" align="right" style="padding:8px 0;font-size:14px;color:#B91C1C;font-weight:600;font-family:Arial,Helvetica,sans-serif;vertical-align:top;text-align:right;">${delayTimeTotal} min</td>
          </tr>`
      : '';

  const delayListHtml = delays.map((d) => formatDelayLogLineHtml(d)).join('');
  const delaySummaryBlock =
    delays.length > 0 || (jobDelayedFlag && !isCompletedJob)
      ? `<table class="delay-summary-wrap" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;background-color:#FEF2F2;border:1px solid #FECACA;margin:0 0 22px 0;">
                <tr>
                  <td class="mobile-wordbreak" style="padding:16px 16px;border-left:4px solid #EF4444;word-break:break-word;overflow-wrap:break-word;">
                    <p style="margin:0 0 8px 0;font-size:15px;line-height:1.3;color:#991B1B;font-weight:bold;font-family:Arial,Helvetica,sans-serif;">Delay update</p>
                    <p style="margin:0 0 12px 0;font-size:13px;line-height:1.5;color:#6B7280;font-family:Arial,Helvetica,sans-serif;">Below is a summary of any extra time or schedule changes recorded for this job.</p>
                    ${
                      delays.length > 0
                        ? `<ul style="margin:0;padding:0 0 0 18px;font-family:Arial,Helvetica,sans-serif;word-break:break-word;overflow-wrap:break-word;">${delayListHtml}</ul>`
                        : `<p style="margin:0;font-size:13px;line-height:1.5;color:#1F2937;font-family:Arial,Helvetica,sans-serif;">One or more service steps are currently delayed. Please see the progress section for details.</p>`
                    }
                  </td>
                </tr>
              </table>`
      : '';

  const jobEmailResponsiveCss = `<style type="text/css">
    html, body { margin:0 !important; padding:0 !important; width:100% !important; }
    img { -ms-interpolation-mode:bicubic; border:0; outline:none; text-decoration:none; }
    .email-logo { height:auto !important; }
    @media only screen and (max-width: 600px) {
      .email-shell { padding:12px 8px !important; }
      .email-root { width:100% !important; max-width:100% !important; }
      .mobile-header-pad { padding:18px 14px 16px 14px !important; }
      .mobile-body-pad { padding:18px 14px 20px 14px !important; }
      .mobile-h1 { font-size:20px !important; line-height:1.25 !important; }
      .mobile-loc { font-size:13px !important; line-height:1.45 !important; }
      .mobile-intro-head { font-size:17px !important; }
      .mobile-intro { font-size:15px !important; line-height:1.5 !important; }
      .mobile-section-title { font-size:16px !important; }
      .job-facts-pad { padding:14px 12px !important; }
      .jf-label,
      .jf-value {
        display:block !important;
        width:100% !important;
        max-width:100% !important;
        box-sizing:border-box !important;
        text-align:left !important;
      }
      .jf-label { padding:10px 0 2px 0 !important; font-size:13px !important; }
      .jf-value { padding:0 0 12px 0 !important; font-size:15px !important; }
      .jf-value .job-status-pill { margin-top:4px !important; }
      .stage-inner .stage-num,
      .stage-inner .stage-main,
      .stage-inner .stage-badge {
        display:block !important;
        width:100% !important;
        max-width:100% !important;
        box-sizing:border-box !important;
      }
      .stage-inner .stage-num { text-align:left !important; padding:0 0 8px 0 !important; }
      .stage-inner .stage-num table { margin:0 !important; }
      .stage-inner .stage-main { padding:0 0 4px 0 !important; font-size:15px !important; }
      .stage-inner .stage-badge {
        text-align:left !important;
        white-space:normal !important;
        padding:8px 0 0 0 !important;
      }
      .delay-summary-wrap td.mobile-wordbreak { padding:14px 12px !important; }
      .footer-pad { padding:16px 10px !important; font-size:11px !important; }
    }
  </style>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="x-apple-disable-message-reformatting" />
  <title>Job Status Update - ${jobRef}</title>
  ${jobEmailResponsiveCss}
</head>
<body style="margin:0;padding:0;background-color:#F3F4F6;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;background-color:#F3F4F6;">
    <tr>
      <td class="email-shell" align="center" style="padding:20px 12px;">
        <!--[if mso]>
        <table role="presentation" align="center" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td>
        <![endif]-->
        <table class="email-root" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;max-width:600px;width:100%;margin:0 auto;">
          <tr>
            <td class="mobile-header-pad" align="center" bgcolor="#E56B00" style="background-color:#E56B00;padding:22px 20px 20px 20px;">
              ${logoBlock}
              <h1 class="mobile-h1" style="margin:0 0 6px 0;font-size:22px;line-height:1.3;color:#FFFFFF;font-weight:bold;font-family:Arial,Helvetica,sans-serif;">${companyName}</h1>
              ${locationLine ? `<p class="mobile-loc" style="margin:0;font-size:14px;line-height:1.4;color:#FFF5EB;font-family:Arial,Helvetica,sans-serif;word-break:break-word;">Location: ${locationLine}</p>` : ''}
            </td>
          </tr>
          <tr>
            <td class="mobile-body-pad" bgcolor="#FFFFFF" style="background-color:#FFFFFF;padding:24px 20px;border-left:1px solid #E5E7EB;border-right:1px solid #E5E7EB;border-bottom:1px solid #E5E7EB;font-family:Arial,Helvetica,sans-serif;word-break:break-word;overflow-wrap:break-word;">
              <p class="mobile-intro-head" style="margin:0 0 6px 0;font-size:18px;line-height:1.35;color:#1F2937;font-weight:bold;font-family:Arial,Helvetica,sans-serif;">Hello ${escapeHtml(customer?.name || 'Valued Customer')},</p>
              <p class="mobile-intro" style="margin:0 0 22px 0;font-size:14px;line-height:1.5;color:#6B7280;font-family:Arial,Helvetica,sans-serif;">Here is the latest update on your vehicle service:</p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;background-color:#F9FAFB;border:1px solid #E5E7EB;margin:0 0 22px 0;">
                <tr>
                  <td class="job-facts-pad" style="padding:16px 16px;">
                    <table class="job-facts-table" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;table-layout:fixed;">
                      <tr>
                        <td class="jf-label" style="padding:8px 0;font-size:14px;color:#6B7280;font-family:Arial,Helvetica,sans-serif;vertical-align:top;">Job reference</td>
                        <td class="jf-value" align="right" style="padding:8px 0;font-size:15px;color:#E56B00;font-weight:bold;font-family:Arial,Helvetica,sans-serif;vertical-align:top;text-align:right;word-break:break-word;">${jobRef}</td>
                      </tr>
                      <tr>
                        <td class="jf-label" style="padding:8px 0;font-size:14px;color:#6B7280;font-family:Arial,Helvetica,sans-serif;vertical-align:top;">Vehicle</td>
                        <td class="jf-value" align="right" style="padding:8px 0;font-size:14px;color:#1F2937;font-weight:600;font-family:Arial,Helvetica,sans-serif;vertical-align:top;text-align:right;word-break:break-word;">${vehicleStr}</td>
                      </tr>
                      <tr>
                        <td class="jf-label" style="padding:8px 0;font-size:14px;color:#6B7280;font-family:Arial,Helvetica,sans-serif;vertical-align:top;">Status</td>
                        <td class="jf-value" align="right" style="padding:8px 0;vertical-align:top;text-align:right;">
                          <span class="job-status-pill" style="display:inline-block;padding:5px 12px;background-color:${jobStatusBg};color:${jobStatusColor};font-weight:600;font-size:12px;font-family:Arial,Helvetica,sans-serif;border:1px solid ${jobStatusBorder};">${jobStatusStr}</span>
                        </td>
                      </tr>
                      ${etaRow}
                      ${delayFactsRow}
                    </table>
                  </td>
                </tr>
              </table>

              ${delaySummaryBlock}

              <p class="mobile-section-title" style="margin:0 0 10px 0;font-size:15px;line-height:1.3;color:#1F2937;font-weight:bold;font-family:Arial,Helvetica,sans-serif;">Services being performed</p>
              ${servicesHTML || '<p style="margin:0 0 22px 0;font-size:14px;color:#6B7280;font-family:Arial,Helvetica,sans-serif;">No services listed.</p>'}
              <p class="mobile-section-title" style="margin:22px 0 12px 0;font-size:15px;line-height:1.3;color:#1F2937;font-weight:bold;font-family:Arial,Helvetica,sans-serif;">Service progress</p>
              ${stagesHTML || '<p style="margin:0;font-size:14px;color:#6B7280;font-family:Arial,Helvetica,sans-serif;">No progress information available.</p>'}

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;background-color:#F9FAFB;border:1px solid #E5E7EB;margin-top:22px;">
                <tr>
                  <td align="center" style="padding:18px 16px;font-family:Arial,Helvetica,sans-serif;">
                    <p style="margin:0 0 8px 0;font-size:14px;color:#6B7280;font-family:Arial,Helvetica,sans-serif;">Questions about your service?</p>
                    ${contactLines ? `<p style="margin:0;font-size:14px;color:#1F2937;font-weight:600;line-height:1.5;font-family:Arial,Helvetica,sans-serif;">${contactLines}</p>` : '<p style="margin:0;font-size:14px;color:#6B7280;font-family:Arial,Helvetica,sans-serif;">Please contact your service center.</p>'}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="footer-pad" align="center" style="padding:20px 12px;font-size:12px;line-height:1.5;color:#9CA3AF;font-family:Arial,Helvetica,sans-serif;">
              <p style="margin:0 0 6px 0;word-break:break-word;">This is an automated update from ${companyName}</p>
              <p style="margin:0;">&copy; ${new Date().getFullYear()} All rights reserved.</p>
            </td>
          </tr>
        </table>
        <!--[if mso]>
        </td></tr></table>
        <![endif]-->
      </td>
    </tr>
  </table>
</body>
</html>`;
};

// Get Customer Connect Stats
exports.getStats = async (req, res) => {
  try {
    const companyId = req.user.companyId || req.user.company_id;
    
    const { data: totalCustomersRow, error: customersError } = await queryOne(
      `SELECT COUNT(*)::int AS count FROM customers WHERE company_id = $1`,
      [companyId]
    );
    
    if (customersError) throw customersError;

    const activeJobsParts = [
      'company_id = $1',
      "status <> 'Completed'",
      "status <> 'Cancelled'"
    ];
    const activeJobsParams = [companyId];
    applyConnectLocationScope(activeJobsParts, activeJobsParams, req.user);
    
    const { data: activeJobsRow, error: jobsError } = await queryOne(
      `SELECT COUNT(*)::int AS count FROM jobs WHERE ${activeJobsParts.join(' AND ')}`,
      activeJobsParams
    );
    
    if (jobsError) throw jobsError;

    let totalEmailsSent = 0;
    let emailsThisMonth = 0;
    
    try {
      const { data: emailCountRow, error: emailError } = await queryOne(
        `SELECT COUNT(*)::int AS count FROM email_logs WHERE company_id = $1`,
        [companyId]
      );
      
      if (!emailError) {
        totalEmailsSent = emailCountRow?.count || 0;
      }

      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);
      
      const { data: monthCountRow, error: monthError } = await queryOne(
        `SELECT COUNT(*)::int AS count FROM email_logs WHERE company_id = $1 AND sent_at >= $2`,
        [companyId, startOfMonth.toISOString()]
      );
      
      if (!monthError) {
        emailsThisMonth = monthCountRow?.count || 0;
      }
    } catch (e) {
      console.log('Email logs table may not exist:', e.message);
    }

    res.json({
      success: true,
      stats: {
        totalCustomers: totalCustomersRow?.count || 0,
        activeJobs: activeJobsRow?.count || 0,
        totalEmailsSent,
        emailsThisMonth
      }
    });
  } catch (error) {
    console.error('Error fetching customer connect stats:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch stats',
      error: error.message
    });
  }
};

/** Latest job row per customer by jobs.updated_at (matches “last activity” on that job). */
function buildLatestJobByCustomer(jobRows) {
  const m = new Map();
  for (const row of jobRows || []) {
    const cid = row.customer_id;
    if (!cid) continue;
    const t = row.updated_at ? new Date(row.updated_at).getTime() : 0;
    const prev = m.get(cid);
    if (!prev || t > prev.t) {
      m.set(cid, {
        t,
        updated_at: row.updated_at,
        location_id: row.location_id,
        vehicle: row.vehicle != null ? String(row.vehicle) : ''
      });
    }
  }
  return m;
}

function daysSinceCalendarUtc(isoDate, now = new Date()) {
  if (!isoDate) return null;
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return null;
  const a = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const b = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((b - a) / 86400000);
}

function parseIntOrNull(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = parseInt(String(v), 10);
  return Number.isFinite(n) ? n : null;
}

function customerTypeMatches(filter, row) {
  const beh = String(row.behaviour || '');
  const tag = String(row.tag || '');
  if (!filter || filter === 'all') return true;
  if (filter === 'vip') return beh === 'VIP';
  if (filter === 'regular') return tag === 'normal';
  return true;
}

function passesDaysSinceFilter(daysSince, daysMin, daysMax) {
  const lo = parseIntOrNull(daysMin);
  const hi = parseIntOrNull(daysMax);
  if (lo == null && hi == null) return true;
  if (daysSince == null) return false;
  if (lo != null && daysSince < lo) return false;
  if (hi != null && daysSince > hi) return false;
  return true;
}

// Get Jobs for email selection
exports.getJobsForEmail = async (req, res) => {
  try {
    const companyId = req.user.companyId || req.user.company_id;
    const {
      status,
      location_id,
      vehicle,
      customer_type,
      days_min,
      days_max,
      search
    } = req.query;

    const jobParts = ['company_id = $1'];
    const jobParams = [companyId];

    applyConnectLocationScope(jobParts, jobParams, req.user);

    if (status && status !== 'all') {
      if (status === 'active') {
        jobParts.push("status <> 'Completed'", "status <> 'Cancelled'");
      } else {
        jobParams.push(status);
        jobParts.push(`status = $${jobParams.length}`);
      }
    }

    if (location_id && String(location_id).trim() !== '' && String(location_id) !== 'all') {
      jobParams.push(location_id);
      jobParts.push(`location_id = $${jobParams.length}`);
    }

    const vterm = vehicle && String(vehicle).trim() ? String(vehicle).trim() : '';
    if (vterm) {
      jobParams.push(`%${vterm}%`);
      jobParts.push(`vehicle ILIKE $${jobParams.length}`);
    }

    const sterm = search && String(search).trim() ? String(search).trim() : '';
    if (sterm) {
      const safe = sterm.replace(/%/g, '');
      const pattern = `%${safe}%`;
      jobParams.push(pattern);
      const p = `$${jobParams.length}`;
      jobParts.push(
        `(job_code ILIKE ${p} OR human_code ILIKE ${p} OR customer_name ILIKE ${p} OR vehicle ILIKE ${p})`
      );
    }

    const { data: jobs, error } = await query(
      `SELECT
        id,
        job_code,
        human_code,
        customer_id,
        customer_name,
        vehicle,
        status,
        services,
        stages,
        eta,
        progress,
        delays,
        delay_time,
        delayed,
        location_id,
        created_at,
        updated_at
      FROM jobs
      WHERE ${jobParts.join(' AND ')}
      ORDER BY created_at DESC
      LIMIT 400`,
      jobParams
    );
    if (error) throw error;

    let list = jobs || [];
    const customerIds = [...new Set(list.map((j) => j.customer_id).filter(Boolean))];

    let customersMap = {};
    let lastByCust = new Map();

    if (customerIds.length > 0) {
      const { data: customers, error: customersError } = await query(
      `SELECT id, email, name, phone, behavior AS behaviour, tag FROM customers WHERE id = ANY($1)`,
        [customerIds]
      );

      if (!customersError && customers) {
        customersMap = customers.reduce((acc, c) => {
          acc[c.id] = c;
          return acc;
        }, {});
      }

      const jqParts = ['company_id = $1', 'customer_id = ANY($2)'];
      const jqParams = [companyId, customerIds];
      applyConnectLocationScope(jqParts, jqParams, req.user);
      const { data: jobAgg } = await query(
        `SELECT customer_id, updated_at, location_id, vehicle FROM jobs WHERE ${jqParts.join(' AND ')}`,
        jqParams
      );
      lastByCust = buildLatestJobByCustomer(jobAgg);
    }

    const ctype = customer_type && customer_type !== 'all' ? customer_type : 'all';

    list = list
      .map((job) => {
        const cust = customersMap[job.customer_id];
        const last = lastByCust.get(job.customer_id);
        const daysSince = last ? daysSinceCalendarUtc(last.updated_at) : null;
        return {
          ...job,
          customer_email: cust?.email || null,
          customer_phone: cust?.phone || null,
          days_since_last_job: daysSince,
          last_job_at: last?.updated_at || null
        };
      })
      .filter((job) => {
        const cust = customersMap[job.customer_id] || {};
        if (!customerTypeMatches(ctype, cust)) return false;
        const last = lastByCust.get(job.customer_id);
        const daysSince = last ? daysSinceCalendarUtc(last.updated_at) : null;
        return passesDaysSinceFilter(daysSince, days_min, days_max);
      });

    res.json({
      success: true,
      jobs: list
    });
  } catch (error) {
    console.error('Error fetching jobs for email:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch jobs',
      error: error.message
    });
  }
};

// Get Customers for marketing emails
exports.getCustomersForEmail = async (req, res) => {
  try {
    const companyId = req.user.companyId || req.user.company_id;
    const {
      search,
      filter,
      location_id,
      vehicle,
      days_min,
      days_max
    } = req.query;

    const custParts = ['company_id = $1', 'email IS NOT NULL'];
    const custParams = [companyId];

    const s = sanitizeSearchTerm(search);
    if (s) {
      custParams.push(`%${s}%`);
      const p = `$${custParams.length}`;
      custParts.push(`(name ILIKE ${p} OR email ILIKE ${p} OR phone ILIKE ${p})`);
    }

    if (filter && filter !== 'all') {
      if (filter === 'vip') {
        custParts.push("behavior = 'VIP'");
      } else if (filter === 'regular') {
        custParts.push("tag = 'normal'");
      }
    }

    const { data: customers, error } = await query(
      `SELECT
        id,
        name,
        email,
        phone,
        behavior AS behaviour,
        tag,
        created_at
      FROM customers
      WHERE ${custParts.join(' AND ')}
      ORDER BY name ASC
      LIMIT 500`,
      custParams
    );
    if (error) throw error;
    const base = customers || [];

    const ids = base.map((c) => c.id);
    if (ids.length === 0) {
      return res.json({ success: true, customers: [] });
    }

    const jqParts = ['company_id = $1', 'customer_id = ANY($2)'];
    const jqParams = [companyId, ids];
    applyConnectLocationScope(jqParts, jqParams, req.user);
    const { data: jobAgg, error: jobErr } = await query(
      `SELECT customer_id, updated_at, location_id, vehicle FROM jobs WHERE ${jqParts.join(' AND ')}`,
      jqParams
    );
    if (jobErr) throw jobErr;

    const lastByCust = buildLatestJobByCustomer(jobAgg);

    const locFilter = getConnectLocationFilter(req.user, location_id);
    const vehFilter = vehicle && String(vehicle).trim() ? String(vehicle).trim().toLowerCase() : null;

    const enriched = base.map((c) => {
      const last = lastByCust.get(c.id);
      const daysSince = last ? daysSinceCalendarUtc(last.updated_at) : null;
      return {
        ...c,
        last_job_at: last?.updated_at || null,
        days_since_last_job: daysSince,
        last_job_location_id: last?.location_id ?? null,
        last_job_vehicle: last?.vehicle ?? null
      };
    });

    const filtered = enriched.filter((c) => {
      const last = lastByCust.get(c.id);
      if (locFilter != null) {
        if (!last || String(last.location_id) !== locFilter) return false;
      }
      if (vehFilter) {
        const v = (last?.vehicle || '').toLowerCase();
        if (!v.includes(vehFilter)) return false;
      }
      const daysSince = last ? daysSinceCalendarUtc(last.updated_at) : null;
      if (!passesDaysSinceFilter(daysSince, days_min, days_max)) return false;
      return true;
    });

    res.json({
      success: true,
      customers: filtered
    });
  } catch (error) {
    console.error('Error fetching customers for email:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch customers',
      error: error.message
    });
  }
};

// Preview Job Status Email
exports.previewJobEmail = async (req, res) => {
  try {
    const companyId = req.user.companyId || req.user.company_id;
    const { jobId } = req.params;

    const { data: job, error: jobError } = await queryOne(
      `SELECT * FROM jobs WHERE id = $1 AND company_id = $2`,
      [jobId, companyId]
    );
    
    if (jobError || !job) {
      return res.status(404).json({
        success: false,
        message: 'Job not found'
      });
    }

    if (!userCanAccessJobForConnect(req.user, job)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied for this job'
      });
    }

    const { company, location } = await loadJobEmailBranding(req.user, job);

    let customer = null;
    if (job.customer_id) {
      const { data: cust } = await queryOne(
        `SELECT id, name, email, phone FROM customers WHERE id = $1`,
        [job.customer_id]
      );
      customer = cust;
    }

    let services = [];
    if (job.services && job.services.length > 0) {
      const serviceIds = job.services.map(s => typeof s === 'string' ? s : s.id).filter(Boolean);
      if (serviceIds.length > 0) {
        const { data: svcData } = await query(
          `SELECT id, name FROM services WHERE id = ANY($1)`,
          [serviceIds]
        );
        services = svcData || [];
      }
    }

    const jobData = {
      job: {
        ...job,
        job_code: job.job_code || job.human_code || `JOB-${job.id}`
      },
      customer: customer || { name: job.customer_name },
      vehicle: job.vehicle,
      services,
      stages: job.stages || []
    };

    const htmlContent = generateJobStatusEmailHTML(jobData, company, location, req);

    res.json({
      success: true,
      preview: {
        html: htmlContent,
        to: customer?.email || null,
        subject: `Job Status Update - ${job.job_code || job.human_code || `JOB-${job.id}`}`
      }
    });
  } catch (error) {
    console.error('Error generating email preview:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to generate preview',
      error: error.message
    });
  }
};

// Send Job Status Email (using Google Apps Script)
exports.sendJobEmail = async (req, res) => {
  try {
    const companyId = req.user.companyId || req.user.company_id;
    const { jobId } = req.params;
    const { customEmail } = req.body; // Optional: override customer email

    // Check Google Script URL
    if (!process.env.MAIL_SCRIPT) {
      return res.status(500).json({
        success: false,
        message: 'Email service not configured. Please set MAIL_SCRIPT environment variable.'
      });
    }

    // Fetch job details
    const { data: job, error: jobError } = await queryOne(
      `SELECT * FROM jobs WHERE id = $1 AND company_id = $2`,
      [jobId, companyId]
    );
    
    if (jobError || !job) {
      return res.status(404).json({
        success: false,
        message: 'Job not found'
      });
    }

    if (!userCanAccessJobForConnect(req.user, job)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied for this job'
      });
    }

    const { company, location } = await loadJobEmailBranding(req.user, job);

    let customer = null;
    if (job.customer_id) {
      const { data: cust } = await queryOne(
        `SELECT id, name, email, phone FROM customers WHERE id = $1`,
        [job.customer_id]
      );
      customer = cust;
    }

    const recipientEmail = customEmail || customer?.email;
    if (!recipientEmail) {
      return res.status(400).json({
        success: false,
        message: 'No email address found for this customer'
      });
    }

    let services = [];
    if (job.services && job.services.length > 0) {
      const serviceIds = job.services.map(s => typeof s === 'string' ? s : s.id).filter(Boolean);
      if (serviceIds.length > 0) {
        const { data: svcData } = await query(
          `SELECT id, name FROM services WHERE id = ANY($1)`,
          [serviceIds]
        );
        services = svcData || [];
      }
    }

    const jobData = {
      job: {
        ...job,
        job_code: job.job_code || job.human_code || `JOB-${job.id}`
      },
      customer: customer || { name: job.customer_name },
      vehicle: job.vehicle,
      services,
      stages: job.stages || []
    };

    const htmlContent = generateJobStatusEmailHTML(jobData, company, location, req);
    const emailSubject = `Job Status Update - ${job.job_code || job.human_code || `JOB-${job.id}`}`;

    // Send email via Google Apps Script
    await sendEmailViaGoogleScript(recipientEmail, emailSubject, htmlContent);

    try {
      await insert('email_logs', {
        company_id: companyId,
        location_id: job.location_id,
        job_id: job.id,
        customer_id: job.customer_id,
        recipient_email: recipientEmail,
        email_type: 'job_status',
        subject: emailSubject,
        sent_at: new Date().toISOString(),
        sent_by: req.user.id
      });
    } catch (logError) {
      console.log('Could not log email (table may not exist):', logError.message);
    }

    res.json({
      success: true,
      message: 'Email sent successfully',
      to: recipientEmail
    });
  } catch (error) {
    console.error('Error sending job email:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to send email',
      error: error.message
    });
  }
};

// Send Marketing Email (using Google Apps Script - per-recipient send)
exports.sendMarketingEmail = async (req, res) => {
  try {
    const companyId = req.user.companyId || req.user.company_id;
    const { customerIds, subject, body, isHtml } = req.body;

    // Validate input
    if (!customerIds || !Array.isArray(customerIds) || customerIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please select at least one customer'
      });
    }

    if (!subject || !body) {
      return res.status(400).json({
        success: false,
        message: 'Subject and body are required'
      });
    }

    // Fetch customers with emails (customers.id is the primary key)
    const { data: customers, error: customersError } = await query(
      `SELECT id, name, email FROM customers
       WHERE company_id = $1 AND id = ANY($2) AND email IS NOT NULL`,
      [companyId, customerIds]
    );

    if (customersError) throw customersError;

    if (!customers || customers.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid email addresses found for selected customers'
      });
    }

    let allowedCustomers = customers;
    if (isTier3LocationScoped(req.user)) {
      const ids = customers.map((c) => c.id);
      const jqParts = ['company_id = $1', 'customer_id = ANY($2)'];
      const jqParams = [companyId, ids];
      applyConnectLocationScope(jqParts, jqParams, req.user);
      const { data: jobRows, error: jobRowsError } = await query(
        `SELECT customer_id, updated_at, location_id FROM jobs WHERE ${jqParts.join(' AND ')}`,
        jqParams
      );
      if (jobRowsError) throw jobRowsError;

      const lastByCust = buildLatestJobByCustomer(jobRows);
      const locId = String(req.user.locationId);
      allowedCustomers = customers.filter((c) => {
        const last = lastByCust.get(c.id);
        return last && String(last.location_id) === locId;
      });

      if (allowedCustomers.length === 0) {
        return res.status(403).json({
          success: false,
          message: 'No selected customers are associated with your location'
        });
      }
    }

    const { data: companyRow } = await queryOne(
      `SELECT * FROM companies WHERE id = $1`,
      [companyId]
    );

    const companyForEmail = {
      id: companyId,
      ...(companyRow && typeof companyRow === 'object' ? companyRow : {}),
      name: (companyRow?.name || '').trim() || 'Auto Service Center'
    };
    const { logoBlock, companyName } = getEmailLogoBlockAndCompanyName(
      companyForEmail,
      companyId,
      'Auto Service Center',
      req
    );

    // Send emails one-by-one using the single MAIL_SCRIPT sender.
    // This avoids permission issues with the BULK_MAIL_SCRIPT Google Apps Script.
    let successCount = 0;
    let failedCount = 0;
    const failedRecipients = [];

    for (const customer of allowedCustomers) {
      const recipientEmail = customer.email;
      const recipientName = customer.name || 'Valued Customer';

      const personalizedSubject = subject.replace(/\{\{name\}\}/gi, recipientName);

      let htmlContent;
      if (isHtml) {
        // Rich HTML mode: wrap provided HTML body in a branded layout and personalize {{name}}
        const personalizedBody = body.replace(/\{\{name\}\}/gi, recipientName);
        htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #F3F4F6; line-height: 1.6;">
  <div style="max-width: 640px; margin: 0 auto; padding: 24px;">
    <div style="background: linear-gradient(135deg, #FF7A00, #E56B00); border-radius: 16px 16px 0 0; padding: 32px; text-align: center;">
      ${logoBlock}
      <h1 style="color: white; margin: 0; font-size: 28px; font-weight: 700;">${companyName}</h1>
    </div>
    <div style="background: white; padding: 32px; border-radius: 0 0 16px 16px; box-shadow: 0 4px 20px rgba(0,0,0,0.08);">
      ${personalizedBody}
    </div>
    <div style="text-align: center; padding: 24px; color: #9CA3AF; font-size: 13px;">
      <p style="margin: 0 0 8px 0;">This email was sent by ${companyName}</p>
      <p style="margin: 0;">© ${new Date().getFullYear()} All rights reserved.</p>
    </div>
  </div>
</body>
</html>`;
      } else {
        // Plain text mode: convert text (with {{name}} personalized) into simple HTML
        const personalizedBody = body.replace(/\{\{name\}\}/gi, recipientName);
        const htmlBody = personalizedBody
          .split('\n')
          .map(line => line === '' ? '&nbsp;' : line)
          .join('<br />');

        htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #F3F4F6; line-height: 1.6;">
  <div style="max-width: 640px; margin: 0 auto; padding: 24px;">
    <div style="background: linear-gradient(135deg, #FF7A00, #E56B00); border-radius: 16px 16px 0 0; padding: 32px; text-align: center;">
      ${logoBlock}
      <h1 style="color: white; margin: 0; font-size: 28px; font-weight: 700;">${companyName}</h1>
    </div>
    <div style="background: white; padding: 32px; border-radius: 0 0 16px 16px; box-shadow: 0 4px 20px rgba(0,0,0,0.08);">
      <div style="white-space: pre-wrap; color: #1F2937; font-size: 15px;">${htmlBody}</div>
    </div>
    <div style="text-align: center; padding: 24px; color: #9CA3AF; font-size: 13px;">
      <p style="margin: 0 0 8px 0;">This email was sent by ${companyName}</p>
      <p style="margin: 0;">© ${new Date().getFullYear()} All rights reserved.</p>
    </div>
  </div>
</body>
</html>`;
      }

      try {
        await sendEmailViaGoogleScript(recipientEmail, personalizedSubject, htmlContent);
        successCount += 1;

        // Log successful email send
        try {
          await insert('email_logs', {
            company_id: companyId,
            customer_id: customer.id,
            recipient_email: customer.email,
            email_type: 'marketing',
            subject: personalizedSubject,
            sent_at: new Date().toISOString(),
            sent_by: req.user.id
          });
        } catch (logError) {
          console.log('Could not log email:', logError.message);
        }
      } catch (sendError) {
        failedCount += 1;
        failedRecipients.push(recipientEmail);
        console.error(`Failed to send marketing email to ${recipientEmail}:`, sendError.message);
      }
    }

    if (successCount === 0) {
      return res.status(500).json({
        success: false,
        message: 'Failed to send emails. Please check email configuration.',
        error: failedRecipients.length ? `Failed recipients: ${failedRecipients.join(', ')}` : undefined
      });
    }

    res.json({
      success: true,
      message: `Sent ${successCount} emails successfully${failedCount > 0 ? `, ${failedCount} failed` : ''}`,
      results: {
        success: successCount,
        failed: failedCount,
        failedRecipients
      }
    });
  } catch (error) {
    console.error('Error sending marketing emails:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to send emails',
      error: error.message
    });
  }
};

// Get Email Logs
exports.getEmailLogs = async (req, res) => {
  try {
    const companyId = req.user.companyId || req.user.company_id;
    const { type, limit = 50 } = req.query;

    const logParts = ['company_id = $1'];
    const logParams = [companyId];

    if (type) {
      logParams.push(type);
      logParts.push(`email_type = $${logParams.length}`);
    }

    if (isTier3LocationScoped(req.user)) {
      logParams.push(req.user.locationId);
      logParts.push(`location_id = $${logParams.length}`);
    } else if (isFranchiseScoped(req.user) && req.user.locationId) {
      logParams.push(req.user.locationId);
      logParts.push(`location_id = $${logParams.length}`);
    }

    logParams.push(parseInt(limit, 10));
    const limitParam = `$${logParams.length}`;

    const { data: logs, error } = await query(
      `SELECT * FROM email_logs WHERE ${logParts.join(' AND ')} ORDER BY sent_at DESC LIMIT ${limitParam}`,
      logParams
    );

    if (error) throw error;

    res.json({
      success: true,
      logs: logs || []
    });
  } catch (error) {
    console.error('Error fetching email logs:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch email logs',
      error: error.message
    });
  }
};

