const { hashPassword, verifyPassword } = require("./auth");
const { query, queryOne, queryMaybeOne, updateOne } = require("./pg");

/**
 * Login checks `users.password`. Legacy flows only updated `staff.password`.
 * Accept the current password if it matches either stored hash.
 */
async function verifyPasswordAgainstStaffAndUser(plain, userPasswordHash, staffPasswordHash) {
  if (userPasswordHash) {
    try {
      if (await verifyPassword(plain, userPasswordHash)) return true;
    } catch {
      /* non-bcrypt value in DB */
    }
  }
  if (staffPasswordHash) {
    try {
      if (await verifyPassword(plain, staffPasswordHash)) return true;
    } catch {
      /* non-bcrypt value in DB */
    }
  }
  return false;
}

/**
 * Keep `users.password` aligned with staff password updates (same hash as login uses).
 * Prefer `user_id`; fall back to `users.email` when staff row has no user_id.
 *
 * Uses a two-step approach: first FIND the user, then UPDATE by their confirmed id.
 * This avoids silently succeeding on 0-row updates.
 */
async function syncUsersTablePassword({ userId, email, passwordHash }) {
  if (!passwordHash) return { error: null };

  let targetUserId = null;

  // Step 1: Find the user record
  if (userId) {
    const { data: userRow, error: lookupErr } = await queryMaybeOne(
      `SELECT id FROM users WHERE id = $1`,
      [userId]
    );

    if (lookupErr) {
      console.error("syncUsersTablePassword: lookup by user_id failed:", lookupErr);
    } else if (userRow && userRow.id) {
      targetUserId = userRow.id;
    }
  }

  // Fall back to email lookup if user_id didn't match
  if (!targetUserId && email && String(email).trim()) {
    const normalizedEmail = String(email).toLowerCase().trim();
    const { data: userRow, error: lookupErr } = await queryMaybeOne(
      `SELECT id FROM users WHERE email = $1`,
      [normalizedEmail]
    );

    if (lookupErr) {
      console.error("syncUsersTablePassword: lookup by email failed:", lookupErr);
    } else if (userRow && userRow.id) {
      targetUserId = userRow.id;
    }
  }

  if (!targetUserId) {
    const detail = userId
      ? `user_id="${userId}" not found, email="${email || ""}" also not found`
      : `No user_id provided, email="${email || ""}" not found`;
    console.error("syncUsersTablePassword: no matching user.", detail);
    return { error: new Error(`Cannot sync password: ${detail}`) };
  }

  // Step 2: Update password on the confirmed user
  const { error: updateErr } = await updateOne(
    "users",
    { password: passwordHash },
    "id = $1",
    [targetUserId]
  );

  if (updateErr) {
    console.error("syncUsersTablePassword: update failed for user", targetUserId, updateErr);
    return { error: updateErr };
  }

  // Step 3: Verify the password was actually written
  const { data: verify, error: verifyErr } = await queryOne(
    `SELECT password FROM users WHERE id = $1`,
    [targetUserId]
  );

  if (verifyErr || !verify) {
    console.error("syncUsersTablePassword: verification read failed:", verifyErr);
    return { error: verifyErr || new Error("Could not verify password was saved") };
  }

  if (verify.password !== passwordHash) {
    console.error("syncUsersTablePassword: MISMATCH - password in DB does not match what was written!");
    return { error: new Error("Password verification failed after update") };
  }

  console.log("syncUsersTablePassword: SUCCESS - password synced for user", targetUserId);
  return { error: null };
}

/**
 * Tier 1–4 profile change-password: verify like login + staff, hash with auth.js, update both tables.
 */
async function runStaffLinkedChangePassword({ userId, companyId, current_password, new_password }) {
  if (!current_password || !new_password) {
    return { ok: false, status: 400, message: "Current password and new password are required" };
  }
  if (new_password.length < 6) {
    return { ok: false, status: 400, message: "New password must be at least 6 characters long" };
  }
  if (companyId == null || companyId === "") {
    return {
      ok: false,
      status: 400,
      message: "Company context missing. Please log in again.",
    };
  }

  const { data: userRow } = await queryOne(`SELECT password FROM users WHERE id = $1`, [userId]);

  const { data: staff, error: staffError } = await queryOne(
    `SELECT id, password, email FROM staff WHERE user_id = $1 AND company_id = $2`,
    [userId, companyId]
  );

  if (staffError || !staff) {
    return { ok: false, status: 404, message: "User not found" };
  }

  const valid = await verifyPasswordAgainstStaffAndUser(
    current_password,
    userRow?.password,
    staff?.password
  );
  if (!valid) {
    return { ok: false, status: 400, message: "Current password is incorrect" };
  }

  const newPasswordHash = await hashPassword(new_password);

  const { error: staffUpdErr } = await updateOne(
    "staff",
    { password: newPasswordHash, updated_at: new Date().toISOString() },
    "id = $1 AND company_id = $2",
    [staff.id, companyId]
  );

  if (staffUpdErr) {
    return { ok: false, status: 500, message: staffUpdErr.message };
  }

  const { error: syncErr } = await syncUsersTablePassword({
    userId,
    email: staff.email,
    passwordHash: newPasswordHash,
  });
  if (syncErr) {
    return {
      ok: false,
      status: 500,
      message: "Password was not fully synced for login. Please try again or contact support.",
    };
  }

  return { ok: true };
}

module.exports = {
  verifyPasswordAgainstStaffAndUser,
  syncUsersTablePassword,
  runStaffLinkedChangePassword,
};
