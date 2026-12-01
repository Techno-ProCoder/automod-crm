const { query, queryOne, insert, update, updateOne } = require('../utils/pg');
const {
  hashPassword,
  verifyPassword,
  generatePasswordResetOtp,
  validatePasswordStrength,
  validateEmail
} = require('../utils/auth');
const {
  sendForgotPasswordEmailViaGoogleScript,
  buildForgotPasswordEmailHtml
} = require('../utils/sendForgotPasswordMailGoogleScript');
const { normalizeEmail } = require('../utils/emailNormalize');

const OTP_EXPIRY_MINUTES = 15;

async function syncStaffPasswordByUser(userId, email, passwordHash) {
  const now = new Date().toISOString();
  if (userId) {
    const { error } = await update(
      'staff',
      { password: passwordHash, updated_at: now },
      'user_id = $1',
      [userId]
    );
    if (!error) return;
  }
  if (email) {
    await update(
      'staff',
      { password: passwordHash, updated_at: now },
      'email = $1',
      [normalizeEmail(email)]
    );
  }
}

const requestPasswordReset = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email || !validateEmail(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address' });
    }

    const normalizedEmail = normalizeEmail(email);

    const { data: user, error: userError } = await queryOne(
      'SELECT id, email, name, status FROM users WHERE email = $1',
      [normalizedEmail]
    );

    if (userError || !user) {
      return res.json({
        success: true,
        message: 'If an account with that email exists, a verification code has been sent'
      });
    }

    if (user.status === 'inactive' || user.status === 'deactivated') {
      return res.json({
        success: true,
        message: 'If an account with that email exists, a verification code has been sent'
      });
    }

    if (!process.env.MAIL_FORGOT_PASSWORD) {
      return res.status(503).json({
        success: false,
        message: 'Password reset email is not configured. Please set MAIL_FORGOT_PASSWORD.'
      });
    }

    const otp = generatePasswordResetOtp();
    const resetExpiry = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

    const { error: tokenError } = await update(
      'users',
      { password_reset_token: otp, password_reset_expire: resetExpiry.toISOString() },
      'id = $1',
      [user.id]
    );

    if (tokenError) {
      console.error('OTP storage error:', tokenError);
      return res.status(500).json({
        success: false,
        message: 'Failed to generate verification code. Ensure users table has password_reset_token columns.'
      });
    }

    const htmlBody = buildForgotPasswordEmailHtml({
      name: user.name,
      otp,
      expiryMinutes: OTP_EXPIRY_MINUTES
    });

    try {
      await sendForgotPasswordEmailViaGoogleScript(
        normalizedEmail,
        'Your AutoModCRM password reset code',
        htmlBody
      );
    } catch (mailErr) {
      console.error('Forgot-password email error:', mailErr);
      await update(
        'users',
        { password_reset_token: null, password_reset_expire: null },
        'id = $1',
        [user.id]
      );
      return res.status(503).json({
        success: false,
        message: 'Failed to send verification email. Please try again later.'
      });
    }

    await insert('user_activity_log', {
      user_id: user.id,
      activity_type: 'password_reset_requested',
      module: 'authentication',
      action: 'request_reset',
      ip_address: req.ip || req.connection.remoteAddress,
      user_agent: req.get('User-Agent')
    });

    res.json({
      success: true,
      message: 'If an account with that email exists, a verification code has been sent'
    });
  } catch (error) {
    console.error('Password reset request error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

const verifyResetOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !validateEmail(email) || !otp) {
      return res.status(400).json({ success: false, message: 'Email and verification code are required' });
    }

    const normalizedEmail = normalizeEmail(email);
    const code = String(otp).trim();

    const { data: user, error } = await queryOne(
      `SELECT id FROM users
       WHERE email = $1 AND password_reset_token = $2 AND password_reset_expire > $3`,
      [normalizedEmail, code, new Date().toISOString()]
    );

    if (error || !user) {
      return res.status(400).json({ success: false, message: 'Invalid or expired verification code' });
    }

    res.json({ success: true, message: 'Verification code is valid' });
  } catch (error) {
    console.error('Verify OTP error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

const resetPassword = async (req, res) => {
  try {
    const { email, token, password, confirmPassword } = req.body;
    const otp = token || req.body.otp;

    if (!email || !validateEmail(email) || !otp || !password || !confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Email, verification code, password, and confirmation are required'
      });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'Passwords do not match' });
    }

    const passwordValidation = validatePasswordStrength(password);
    if (!passwordValidation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Password does not meet requirements',
        errors: passwordValidation.errors
      });
    }

    const normalizedEmail = normalizeEmail(email);
    const code = String(otp).trim();

    const { data: user, error: tokenError } = await queryOne(
      `SELECT id, email, name, status FROM users
       WHERE email = $1 AND password_reset_token = $2 AND password_reset_expire > $3`,
      [normalizedEmail, code, new Date().toISOString()]
    );

    if (tokenError || !user) {
      return res.status(400).json({ success: false, message: 'Invalid or expired verification code' });
    }
    if (user.status === 'inactive' || user.status === 'deactivated') {
      return res.status(400).json({ success: false, message: 'Account is deactivated' });
    }

    const hashedPassword = await hashPassword(password);

    const { error: passwordError } = await update(
      'users',
      {
        password: hashedPassword,
        password_reset_token: null,
        password_reset_expire: null,
        failed_login_attempts: 0,
        locked_until: null
      },
      'id = $1',
      [user.id]
    );

    if (passwordError) {
      console.error('Password update error:', passwordError);
      return res.status(500).json({ success: false, message: 'Failed to update password' });
    }

    await syncStaffPasswordByUser(user.id, user.email, hashedPassword);

    await insert('user_activity_log', {
      user_id: user.id,
      activity_type: 'password_reset_completed',
      module: 'authentication',
      action: 'reset_password',
      ip_address: req.ip || req.connection.remoteAddress,
      user_agent: req.get('User-Agent')
    });

    res.json({ success: true, message: 'Password has been reset successfully' });
  } catch (error) {
    console.error('Password reset error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;

    if (!currentPassword || !newPassword || !confirmPassword) {
      return res.status(400).json({ success: false, message: 'All password fields are required' });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'New passwords do not match' });
    }

    const passwordValidation = validatePasswordStrength(newPassword);
    if (!passwordValidation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'New password does not meet requirements',
        errors: passwordValidation.errors
      });
    }

    const { data: user, error: userError } = await queryOne(
      'SELECT password, email FROM users WHERE id = $1',
      [req.user.id]
    );

    if (userError || !user || !user.password) {
      return res.status(400).json({ success: false, message: 'Unable to verify current password' });
    }

    const isCurrentPasswordValid = await verifyPassword(currentPassword, user.password);
    if (!isCurrentPasswordValid) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect' });
    }

    const hashedNewPassword = await hashPassword(newPassword);

    const { error: updateError } = await update(
      'users',
      { password: hashedNewPassword },
      'id = $1',
      [req.user.id]
    );

    if (updateError) {
      console.error('Password update error:', updateError);
      return res.status(500).json({ success: false, message: 'Failed to update password' });
    }

    await syncStaffPasswordByUser(req.user.id, user.email, hashedNewPassword);

    await insert('user_activity_log', {
      user_id: req.user.id,
      activity_type: 'password_changed',
      module: 'authentication',
      action: 'change_password',
      ip_address: req.ip || req.connection.remoteAddress,
      user_agent: req.get('User-Agent'),
      tier_level: req.user.tierLevel
    });

    res.json({ success: true, message: 'Password has been changed successfully' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

const verifyResetToken = async (req, res) => {
  try {
    const { token } = req.params;
    const email = req.query.email;

    if (!token) {
      return res.status(400).json({ success: false, message: 'Verification code is required' });
    }

    let sql = `SELECT id, password_reset_expire FROM users
               WHERE password_reset_token = $1 AND password_reset_expire > $2`;
    const params = [String(token).trim(), new Date().toISOString()];

    if (email && validateEmail(email)) {
      sql += ' AND email = $3';
      params.push(normalizeEmail(email));
    }

    const { data: resetData, error: tokenError } = await queryOne(sql, params);

    if (tokenError || !resetData) {
      return res.status(400).json({ success: false, message: 'Invalid or expired verification code' });
    }

    res.json({ success: true, message: 'Verification code is valid' });
  } catch (error) {
    console.error('Verify reset token error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

module.exports = {
  requestPasswordReset,
  verifyResetOtp,
  resetPassword,
  changePassword,
  verifyResetToken
};
