const { queryMaybeOne } = require("./pg");

function normalizeLogs(logs) {
  if (!logs) return {};
  if (typeof logs === "string") {
    try {
      return JSON.parse(logs);
    } catch {
      return {};
    }
  }
  if (typeof logs === "object") return { ...logs };
  return {};
}

async function resolveActorName(userId, companyId) {
  if (!userId) return "Unknown user";

  const { data: staff } = await queryMaybeOne(
    `SELECT first_name, last_name FROM staff WHERE user_id = $1 AND company_id = $2`,
    [userId, companyId]
  );

  if (staff) {
    const name = `${staff.first_name || ""} ${staff.last_name || ""}`.trim();
    if (name) return name;
  }

  const { data: user } = await queryMaybeOne(
    `SELECT name, email FROM users WHERE id = $1`,
    [userId]
  );

  return (user?.name || user?.email || "Unknown user").trim();
}

function appendActionHistory(logs, entry) {
  const base = normalizeLogs(logs);
  const history = Array.isArray(base.action_history) ? [...base.action_history] : [];
  history.push({
    ...entry,
    at: entry.at || new Date().toISOString(),
  });
  return { ...base, action_history: history };
}

function buildEditChanges(existing, updates) {
  const changes = {};
  if (updates.status != null && updates.status !== existing.status) {
    changes.status = { from: existing.status, to: updates.status };
  }
  if (updates.check_in_time != null && updates.check_in_time !== existing.in_time) {
    changes.check_in_time = { from: existing.in_time, to: updates.check_in_time };
  }
  if (updates.check_out_time != null && updates.check_out_time !== existing.out_time) {
    changes.check_out_time = { from: existing.out_time, to: updates.check_out_time };
  }
  if (updates.local_in_time != null && updates.local_in_time !== existing.local_in_time) {
    changes.local_in_time = { from: existing.local_in_time, to: updates.local_in_time };
  }
  if (updates.local_out_time != null && updates.local_out_time !== existing.local_out_time) {
    changes.local_out_time = { from: existing.local_out_time, to: updates.local_out_time };
  }
  if (updates.notes != null) {
    const prevNotes = normalizeLogs(existing.logs).notes;
    if (updates.notes !== prevNotes) {
      changes.notes = { from: prevNotes || "", to: updates.notes };
    }
  }
  return changes;
}

module.exports = {
  normalizeLogs,
  resolveActorName,
  appendActionHistory,
  buildEditChanges,
};
