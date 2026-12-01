/**
 * Google Apps Script - Email Sender for CRM (MAIL_SCRIPT)
 *
 * DEPLOY (required after every code change):
 * Deploy → Manage deployments → Edit (pencil) → Version: New version → Deploy
 *
 * Supports:
 * - HTML job status emails (no attachments)
 * - Invoice / refund PDF emails (attachments array with base64 PDF)
 */

function buildAttachmentBlobs(attachments) {
  if (!attachments || !Array.isArray(attachments) || attachments.length === 0) {
    return [];
  }

  return attachments.map(function (att) {
    var fileName = att.fileName || 'attachment.pdf';
    var contentType = att.contentType || 'application/pdf';
    var base64 = att.contentBase64 || '';

    if (!base64) {
      throw new Error('Attachment missing contentBase64 for ' + fileName);
    }

    var bytes = Utilities.base64Decode(base64);
    if (!bytes || bytes.length === 0) {
      throw new Error('Attachment decoded to empty bytes for ' + fileName);
    }

    return Utilities.newBlob(bytes, contentType, fileName);
  });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error('Empty POST body');
    }

    var data = JSON.parse(e.postData.contents);
    var to = data.to;
    var subject = data.subject;
    var htmlBody = data.htmlBody;
    var attachments = data.attachments;

    if (!to || !subject || !htmlBody) {
      return ContentService
        .createTextOutput(JSON.stringify({
          status: 'error',
          message: 'Missing required fields: to, subject, or htmlBody'
        }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var blobs = buildAttachmentBlobs(attachments);

    // GmailApp (same as job-status / bulk scripts) — MailApp needs a separate send_mail scope.
    GmailApp.sendEmail(to, subject, 'Please view this email in HTML format.', {
      htmlBody: htmlBody,
      name: 'Auto Service Center',
      attachments: blobs
    });

    return ContentService
      .createTextOutput(JSON.stringify({
        status: 'success',
        message: 'Email sent successfully',
        to: to,
        attachmentCount: blobs.length
      }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    return ContentService
      .createTextOutput(JSON.stringify({
        status: 'error',
        message: error.toString()
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet(e) {
  return ContentService
    .createTextOutput(JSON.stringify({
      status: 'ok',
      message: 'Email service is running. Use POST to send emails.',
      supportsAttachments: true,
      attachmentFormat: 'attachments: [{ fileName, contentType, contentBase64 }]'
    }))
    .setMimeType(ContentService.MimeType.JSON);
}

function testSendEmail() {
  var result = doPost({
    postData: {
      contents: JSON.stringify({
        to: 'your-test-email@example.com',
        subject: 'Test Email from CRM',
        htmlBody: '<h1>Test</h1><p>No attachment.</p>'
      })
    }
  });
  Logger.log(result.getContent());
}

function testSendEmailWithPdfAttachment() {
  var sampleBytes = Utilities.newBlob('Sample PDF bytes for test').getBytes();
  var samplePdfBase64 = Utilities.base64Encode(sampleBytes);

  var result = doPost({
    postData: {
      contents: JSON.stringify({
        to: 'your-test-email@example.com',
        subject: 'Test invoice PDF attachment',
        htmlBody: '<p>Test invoice PDF attached.</p>',
        attachments: [{
          fileName: 'test-invoice.pdf',
          contentType: 'application/pdf',
          contentBase64: samplePdfBase64
        }]
      })
    }
  });
  Logger.log(result.getContent());
}
