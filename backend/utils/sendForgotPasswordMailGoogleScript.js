/**
 * Forgot-password emails via dedicated Google Apps Script (MAIL_FORGOT_PASSWORD).
 */
async function sendForgotPasswordEmailViaGoogleScript(to, subject, htmlBody) {
  const scriptUrl = process.env.MAIL_FORGOT_PASSWORD;

  if (!scriptUrl) {
    throw new Error("MAIL_FORGOT_PASSWORD environment variable is not configured");
  }

  const response = await fetch(scriptUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ to, subject, htmlBody }),
    redirect: "follow",
  });

  if (!response.ok && response.status !== 302) {
    const errorText = await response.text();
    throw new Error(`Failed to send forgot-password email: ${errorText}`);
  }

  try {
    const result = await response.json();
    if (result.status === "error") {
      throw new Error(result.message || "Forgot-password email sending failed");
    }
    return result;
  } catch {
    return { status: "success" };
  }
}

function buildForgotPasswordEmailHtml({ name, otp, expiryMinutes }) {
  const displayName = name || "there";
  return `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #1a1a1a;">
      <h2 style="color: #FF7A00; margin-bottom: 8px;">AutoModCRM — Password reset</h2>
      <p>Hi ${displayName},</p>
      <p>We received a request to reset your password. Use this one-time code:</p>
      <p style="font-size: 28px; font-weight: 700; letter-spacing: 6px; margin: 24px 0; color: #0f172a;">${otp}</p>
      <p style="color: #4b4b4b;">This code expires in <strong>${expiryMinutes} minutes</strong>. If you did not request a reset, you can ignore this email.</p>
      <hr style="border: none; border-top: 1px solid #e5e5e5; margin: 24px 0;" />
      <p style="font-size: 12px; color: #9ca3af;">AutoModCRM — do not share this code with anyone.</p>
    </div>
  `;
}

module.exports = {
  sendForgotPasswordEmailViaGoogleScript,
  buildForgotPasswordEmailHtml,
};
