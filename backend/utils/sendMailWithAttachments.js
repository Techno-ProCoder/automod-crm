const { sendEmailViaGoogleScript } = require('./sendMailGoogleScript');

/**
 * Send HTML email with optional PDF attachments via MAIL_SCRIPT (Google Apps Script).
 */
async function sendEmailWithAttachments(to, subject, htmlBody, attachments = null) {
  const attachmentList = Array.isArray(attachments) ? attachments : [];
  return sendEmailViaGoogleScript(to, subject, htmlBody, attachmentList);
}

module.exports = { sendEmailWithAttachments };
