/**
 * Google Apps Script - Forgot Password Email Sender for CRM
 *
 * SETUP INSTRUCTIONS:
 * 1. Go to https://script.google.com/
 * 2. Create a new project (separate from MAIL_SCRIPT job emails)
 * 3. Copy this code into the script editor
 * 4. Click "Deploy" > "New deployment"
 * 5. Select type: "Web app"
 * 6. Set "Execute as": "Me (your email)"
 * 7. Set "Who has access": "Anyone"
 * 8. Click "Deploy" and authorize the app
 * 9. Copy the Web app URL and add to your .env as MAIL_FORGOT_PASSWORD=<url>
 */

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const { to, subject, htmlBody } = data;

    if (!to || !subject || !htmlBody) {
      return ContentService
        .createTextOutput(JSON.stringify({
          status: 'error',
          message: 'Missing required fields: to, subject, or htmlBody'
        }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    GmailApp.sendEmail(to, subject, '', {
      htmlBody: htmlBody,
      name: 'AutoModCRM'
    });

    return ContentService
      .createTextOutput(JSON.stringify({
        status: 'success',
        message: 'Forgot-password email sent successfully',
        to: to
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
      message: 'Forgot-password email service is running. Use POST to send emails.',
      usage: {
        method: 'POST',
        contentType: 'application/json',
        body: {
          to: 'recipient@example.com',
          subject: 'Your AutoModCRM password reset code',
          htmlBody: '<p>Your OTP is <strong>123456</strong></p>'
        }
      }
    }))
    .setMimeType(ContentService.MimeType.JSON);
}

function testSendForgotPasswordEmail() {
  const testData = {
    postData: {
      contents: JSON.stringify({
        to: 'your-test-email@example.com',
        subject: 'Test — AutoModCRM password reset code',
        htmlBody: '<h1>Test</h1><p>OTP: <strong>123456</strong></p>'
      })
    }
  };

  const result = doPost(testData);
  Logger.log(result.getContent());
}
