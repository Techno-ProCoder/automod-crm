/**
 * Google Apps Script - Bulk Email Sender for CRM Marketing
 * Supports HTML content with images (base64 or URLs)
 * 
 * SETUP INSTRUCTIONS:
 * 1. Go to https://script.google.com/
 * 2. Create a new project
 * 3. Copy this code into the script editor
 * 4. Click "Deploy" > "New deployment"
 * 5. Select type: "Web app"
 * 6. Set "Execute as": "Me (your email)"
 * 7. Set "Who has access": "Anyone"
 * 8. Click "Deploy" and authorize the app
 * 9. Copy the Web app URL and add to your .env as BULK_MAIL_SCRIPT=<url>
 */

// Configuration
const CONFIG = {
  // Maximum emails per batch (Gmail has daily limits)
  MAX_BATCH_SIZE: 100,
  // Delay between emails in milliseconds (to avoid rate limits)
  DELAY_BETWEEN_EMAILS: 100,
  // Default sender name if not provided
  DEFAULT_SENDER_NAME: 'Auto Service Center'
};

// Handle POST requests
function doPost(e) {
  try {
    // Parse the incoming JSON data
    const data = JSON.parse(e.postData.contents);
    
    const { recipients, subject, htmlBody, companyName } = data;
    
    // Validate required fields
    if (!recipients || !Array.isArray(recipients) || recipients.length === 0) {
      return createResponse({
        status: 'error',
        message: 'Missing or invalid recipients array'
      });
    }
    
    if (!subject) {
      return createResponse({
        status: 'error',
        message: 'Missing subject'
      });
    }
    
    if (!htmlBody) {
      return createResponse({
        status: 'error',
        message: 'Missing htmlBody'
      });
    }
    
    // Limit batch size
    const recipientsToProcess = recipients.slice(0, CONFIG.MAX_BATCH_SIZE);
    
    // Track results
    const results = {
      success: [],
      failed: []
    };
    
    // Process each recipient
    for (let i = 0; i < recipientsToProcess.length; i++) {
      const recipient = recipientsToProcess[i];
      
      try {
        // Validate recipient email
        if (!recipient.email || !isValidEmail(recipient.email)) {
          results.failed.push({
            email: recipient.email || 'unknown',
            name: recipient.name,
            error: 'Invalid email address'
          });
          continue;
        }
        
        // Personalize the content
        const personalizedSubject = personalizeContent(subject, recipient);
        const personalizedBody = personalizeContent(htmlBody, recipient);
        
        // Build the final HTML
        const finalHtml = buildEmailHtml(personalizedBody, recipient, companyName);
        
        // Send the email
        GmailApp.sendEmail(recipient.email, personalizedSubject, '', {
          htmlBody: finalHtml,
          name: companyName || CONFIG.DEFAULT_SENDER_NAME
        });
        
        results.success.push({
          email: recipient.email,
          name: recipient.name
        });
        
        // Small delay between emails to avoid rate limiting
        if (i < recipientsToProcess.length - 1 && CONFIG.DELAY_BETWEEN_EMAILS > 0) {
          Utilities.sleep(CONFIG.DELAY_BETWEEN_EMAILS);
        }
        
      } catch (emailError) {
        results.failed.push({
          email: recipient.email,
          name: recipient.name,
          error: emailError.toString()
        });
      }
    }
    
    // Return success response with results
    return createResponse({
      status: 'success',
      message: `Sent ${results.success.length} emails, ${results.failed.length} failed`,
      success: results.success,
      failed: results.failed,
      totalProcessed: recipientsToProcess.length,
      totalRequested: recipients.length
    });
    
  } catch (error) {
    // Return error response
    return createResponse({
      status: 'error',
      message: error.toString()
    });
  }
}

// Handle GET requests (for testing)
function doGet(e) {
  return createResponse({
    status: 'ok',
    message: 'Bulk Email Service is running. Use POST to send emails.',
    usage: {
      method: 'POST',
      contentType: 'application/json',
      body: {
        recipients: [
          { email: 'customer1@example.com', name: 'John Doe' },
          { email: 'customer2@example.com', name: 'Jane Smith' }
        ],
        subject: 'Hello {{name}}!',
        htmlBody: '<h1>Welcome!</h1><p>Hello {{name}}, this is your message.</p><img src="https://example.com/image.jpg" />',
        companyName: 'Your Company Name'
      }
    },
    limits: {
      maxBatchSize: CONFIG.MAX_BATCH_SIZE,
      note: 'Gmail has daily sending limits. Check Google Workspace quotas.'
    }
  });
}

/**
 * Personalize content by replacing placeholders
 * Supported placeholders: {{name}}, {{customer_name}}, {{email}}
 */
function personalizeContent(content, recipient) {
  if (!content) return content;
  
  let personalized = content;
  const name = recipient.name || 'Valued Customer';
  
  // Replace all supported placeholders (case insensitive)
  personalized = personalized.replace(/\{\{name\}\}/gi, name);
  personalized = personalized.replace(/\{\{customer_name\}\}/gi, name);
  personalized = personalized.replace(/\{\{email\}\}/gi, recipient.email || '');
  
  return personalized;
}

/**
 * Build the final email HTML
 * If the body already contains <!DOCTYPE or <html, use it as is
 * Otherwise, wrap in a basic template
 */
function buildEmailHtml(body, recipient, companyName) {
  // Check if body is already a full HTML document
  if (body.toLowerCase().includes('<!doctype') || body.toLowerCase().includes('<html')) {
    return body;
  }
  
  // Check if body contains {{BODY_CONTENT}} placeholder (plain text mode)
  if (body.includes('{{BODY_CONTENT}}')) {
    // This shouldn't happen as we're receiving raw body, but handle it just in case
    return body.replace('{{BODY_CONTENT}}', body);
  }
  
  // Convert line breaks to <br> for plain text
  const formattedBody = body.replace(/\n/g, '<br>');
  
  // Wrap in a styled template
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #F3F4F6; line-height: 1.6;">
  <div style="max-width: 640px; margin: 0 auto; padding: 24px;">
    <!-- Header -->
    <div style="background: linear-gradient(135deg, #FF7A00, #E56B00); border-radius: 16px 16px 0 0; padding: 32px; text-align: center;">
      <h1 style="color: white; margin: 0; font-size: 28px; font-weight: 700;">${companyName || CONFIG.DEFAULT_SENDER_NAME}</h1>
    </div>
    
    <!-- Main Content -->
    <div style="background: white; padding: 32px; border-radius: 0 0 16px 16px; box-shadow: 0 4px 20px rgba(0,0,0,0.08);">
      <div style="color: #1F2937; font-size: 15px;">${formattedBody}</div>
    </div>
    
    <!-- Footer -->
    <div style="text-align: center; padding: 24px; color: #9CA3AF; font-size: 13px;">
      <p style="margin: 0 0 8px 0;">This email was sent by ${companyName || CONFIG.DEFAULT_SENDER_NAME}</p>
      <p style="margin: 0;">© ${new Date().getFullYear()} All rights reserved.</p>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Validate email address format
 */
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Create JSON response
 */
function createResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Test function - run manually to test sending
 */
function testSendBulkEmail() {
  const testData = {
    postData: {
      contents: JSON.stringify({
        recipients: [
          { email: 'your-test-email@example.com', name: 'Test User' }  // Change this!
        ],
        subject: 'Test Marketing Email - Hello {{name}}!',
        htmlBody: `
          <h2 style="color: #FF7A00;">Special Offer for You!</h2>
          <p>Dear {{name}},</p>
          <p>We have an exclusive offer just for you. Check out our latest services!</p>
          <img src="https://via.placeholder.com/400x200/FF7A00/FFFFFF?text=Special+Offer" alt="Special Offer" style="max-width: 100%; height: auto; border-radius: 8px;" />
          <p style="margin-top: 16px;">Best regards,<br>Your Service Team</p>
        `,
        companyName: 'Test Auto Service'
      })
    }
  };
  
  const result = doPost(testData);
  Logger.log(result.getContent());
}

/**
 * Test single email with image
 */
function testSingleEmailWithImage() {
  const testData = {
    postData: {
      contents: JSON.stringify({
        recipients: [
          { email: 'your-test-email@example.com', name: 'Test User' }  // Change this!
        ],
        subject: 'Image Test Email',
        htmlBody: `
          <div>
            <p>Hello {{name}},</p>
            <p>This email contains an image:</p>
            <img src="https://via.placeholder.com/300x150/FF7A00/FFFFFF?text=CRM+Image+Test" alt="Test Image" />
            <p>If you can see the image above, the email is working correctly!</p>
          </div>
        `,
        companyName: 'Test Company'
      })
    }
  };
  
  const result = doPost(testData);
  Logger.log(result.getContent());
}



