const { query, remove } = require("./pg");
const fs = require("fs");
const { rebuildJobMediaZip } = require("../controllers/jobMediaController");

const safeUnlinkSync = (filePath) => {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (e) {
    if (e.code === "EPERM" || e.code === "EBUSY" || e.code === "ENOENT") {
      console.warn("⚠️ Could not delete job media file:", filePath, e.code);
    } else {
      throw e;
    }
  }
};

/**
 * Deletes job_media rows (and files on disk) older than retentionDays.
 * Applies to all step types (receiving, pre_inspection, ready_for_pickup, after_job, general).
 */
async function purgeExpiredJobMedia(retentionDays) {
  const days =
    Number.isFinite(retentionDays) && retentionDays > 0
      ? retentionDays
      : parseInt(process.env.JOB_MEDIA_RETENTION_DAYS || "30", 10) || 30;

  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const batchSize = 500;
  let totalDeleted = 0;
  const jobsToRebuild = new Map();

  try {
    while (true) {
      const { data: rows, error } = await query(
        `SELECT id, company_id, job_id, file_path FROM job_media
         WHERE created_at < $1
         LIMIT $2`,
        [cutoff, batchSize]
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
      const ph = ids.map((_, i) => `$${i + 1}`).join(", ");
      const { error: delErr } = await remove("job_media", `id IN (${ph})`, ids);
      if (delErr) {
        return { success: false, error: delErr.message, deletedCount: totalDeleted };
      }
      totalDeleted += ids.length;
    }

    for (const { company_id, job_id } of jobsToRebuild.values()) {
      try {
        await rebuildJobMediaZip(company_id, job_id);
      } catch (zipErr) {
        console.warn(`⚠️ job media zip rebuild failed for job ${job_id}:`, zipErr.message || zipErr);
      }
    }

    return {
      success: true,
      deletedCount: totalDeleted,
      jobsZipRebuilt: jobsToRebuild.size,
      retentionDays: days,
      cutoff,
    };
  } catch (err) {
    return { success: false, error: err.message || String(err), deletedCount: totalDeleted };
  }
}

module.exports = { purgeExpiredJobMedia };
