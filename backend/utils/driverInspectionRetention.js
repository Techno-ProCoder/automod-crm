const { query, remove } = require("./pg");
const fs = require("fs");
const { rebuildJobMediaZip } = require("../controllers/jobMediaController");

const INSPECTION_STEP_TYPES = ["entry", "exit"];

const safeUnlinkSync = (filePath) => {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (e) {
    if (e.code === "EPERM" || e.code === "EBUSY" || e.code === "ENOENT") {
      console.warn("⚠️ Could not delete driver inspection file:", filePath, e.code);
    } else {
      throw e;
    }
  }
};

/**
 * Deletes entry/exit inspection media older than retentionDays (default 10).
 */
async function purgeExpiredInspectionMedia(retentionDays) {
  const days =
    Number.isFinite(retentionDays) && retentionDays > 0
      ? retentionDays
      : parseInt(process.env.DRIVER_INSPECTION_RETENTION_DAYS || "10", 10) || 10;

  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const batchSize = 500;
  let totalDeleted = 0;
  const jobsToRebuild = new Map();

  try {
    while (true) {
      const { data: rows, error } = await query(
        `SELECT id, company_id, job_id, file_path, step_type
         FROM job_media
         WHERE step_type = ANY($1) AND created_at < $2
         LIMIT $3`,
        [INSPECTION_STEP_TYPES, cutoff, batchSize]
      );

      if (error) {
        return { success: false, error: error.message, deletedCount: totalDeleted };
      }
      if (!rows || rows.length === 0) {
        break;
      }

      for (const row of rows) {
        safeUnlinkSync(row.file_path);
        jobsToRebuild.set(`${row.company_id}|${row.job_id}`, {
          company_id: row.company_id,
          job_id: row.job_id,
        });
      }

      const ids = rows.map((r) => r.id);
      const { error: delErr } = await remove("job_media", "id = ANY($1)", [ids]);
      if (delErr) {
        return { success: false, error: delErr.message, deletedCount: totalDeleted };
      }
      totalDeleted += ids.length;
    }

    for (const { company_id, job_id } of jobsToRebuild.values()) {
      try {
        await rebuildJobMediaZip(company_id, job_id);
      } catch (zipErr) {
        console.warn(`⚠️ driver inspection zip rebuild failed for job ${job_id}:`, zipErr.message || zipErr);
      }
    }

    return {
      success: true,
      deletedCount: totalDeleted,
      jobsZipRebuilt: jobsToRebuild.size,
      retentionDays: days,
      cutoff,
      stepTypes: INSPECTION_STEP_TYPES,
    };
  } catch (err) {
    return { success: false, error: err.message || String(err), deletedCount: totalDeleted };
  }
}

module.exports = { purgeExpiredInspectionMedia, INSPECTION_STEP_TYPES };
