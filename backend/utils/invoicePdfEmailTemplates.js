function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildDocumentEmailHtml({
  companyName,
  customerName,
  jobCode,
  documentLabel,
  documentNumber,
  introLine,
}) {
  const safeCompany = escapeHtml(companyName || 'Our team');
  const safeCustomer = escapeHtml(customerName || 'Customer');
  const safeJob = escapeHtml(jobCode || '—');
  const safeDocLabel = escapeHtml(documentLabel);
  const safeDocNumber = escapeHtml(documentNumber);
  const safeIntro = escapeHtml(introLine);

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #1A1A1A; max-width: 600px; margin: 0 auto; padding: 20px;">
  <div style="background: #FF7A00; color: white; padding: 20px; border-radius: 8px 8px 0 0;">
    <h1 style="margin: 0; font-size: 22px;">${safeDocLabel}</h1>
    <p style="margin: 8px 0 0; opacity: 0.95;">${safeDocNumber}</p>
  </div>
  <div style="background: #F9FAFB; padding: 24px; border: 1px solid #E5E7EB; border-top: none; border-radius: 0 0 8px 8px;">
    <p>Dear ${safeCustomer},</p>
    <p>${safeIntro}</p>
    <p style="margin: 16px 0;"><strong>Job:</strong> ${safeJob}</p>
    <p style="margin: 0;">The ${safeDocLabel.toLowerCase()} is attached as a PDF to this email.</p>
    <p style="margin-top: 24px; color: #6B7280; font-size: 14px;">Thank you for choosing ${safeCompany}.</p>
  </div>
</body>
</html>`;
}

function buildInvoiceEmailHtml({ companyName, customerName, jobCode, invoiceNumber, isProforma }) {
  const label = isProforma ? 'Proforma invoice' : 'Invoice';
  const intro = isProforma
    ? 'Please find your proforma invoice attached. Final billing details will apply once payment is recorded.'
    : 'Please find your invoice attached for your recent service.';

  return buildDocumentEmailHtml({
    companyName,
    customerName,
    jobCode,
    documentLabel: label,
    documentNumber: invoiceNumber,
    introLine: intro,
  });
}

function buildRefundEmailHtml({ companyName, customerName, jobCode, refundNumber }) {
  return buildDocumentEmailHtml({
    companyName,
    customerName,
    jobCode,
    documentLabel: 'Refund receipt',
    documentNumber: refundNumber,
    introLine: 'Please find your refund receipt attached for your records.',
  });
}

function buildJobCardEmailHtml({ companyName, customerName, jobCode, jobCardLabel }) {
  return buildDocumentEmailHtml({
    companyName,
    customerName,
    jobCode,
    documentLabel: 'Service job card',
    documentNumber: jobCardLabel || jobCode || 'Job card',
    introLine: 'Please find your service job card attached for your records.',
  });
}

module.exports = {
  buildInvoiceEmailHtml,
  buildRefundEmailHtml,
  buildJobCardEmailHtml,
};
