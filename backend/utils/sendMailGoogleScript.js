/**
 * Single-recipient email via Google Apps Script (MAIL_SCRIPT).
 * Same contract as customerConnect job-status emails; optional PDF attachments.
 */
async function sendEmailViaGoogleScript(to, subject, htmlBody, attachments = null) {
  const scriptUrl = process.env.MAIL_SCRIPT;

  if (!scriptUrl) {
    throw new Error('MAIL_SCRIPT environment variable is not configured');
  }

  const payload = { to, subject, htmlBody };
  if (Array.isArray(attachments) && attachments.length > 0) {
    payload.attachments = attachments;
  }

  const controller = new AbortController();
  const timeoutMs = Number(process.env.MAIL_SCRIPT_TIMEOUT_MS) || 120000;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetch(scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Email service timed out while sending. Please try again.');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok && response.status !== 302) {
    const errorText = await response.text();
    throw new Error(`Failed to send email: ${errorText}`);
  }

  try {
    const result = await response.json();
    if (result.status === 'error') {
      throw new Error(result.message || 'Email sending failed');
    }
    return result;
  } catch (err) {
    if (err instanceof SyntaxError) {
      return { status: 'success' };
    }
    throw err;
  }
}

module.exports = { sendEmailViaGoogleScript };
