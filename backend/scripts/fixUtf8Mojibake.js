/**
 * Fix weird dash characters in service step names and job stage names.
 *
 * What you see as "â€“" is usually either:
 *   1) A real Unicode en-dash "–" (U+2013) mis-displayed, or
 *   2) Classic UTF-8 mojibake of that en-dash (â + € + “).
 *
 * This script:
 *   - repairs known mojibake sequences
 *   - normalizes en-dashes (–) to ASCII " - "
 *   - keeps em-dash (—) used in "Service — Step" stage names
 *
 * SAFE BY DEFAULT: dry-run. Use --apply to write.
 *   node scripts/fixUtf8Mojibake.js
 *   node scripts/fixUtf8Mojibake.js --apply
 *   node scripts/fixUtf8Mojibake.js --apply --job=SC-SC-B-202607-012
 *
 * Options:
 *   --keep-unicode-dash   repair mojibake only; leave real "–" as-is
 */
require("dotenv").config();
const { query, updateOne, pool } = require("../utils/pg");

const APPLY = process.argv.includes("--apply");
const KEEP_UNICODE_DASH = process.argv.includes("--keep-unicode-dash");
const jobArg = process.argv.find((a) => a.startsWith("--job="));
const JOB_FILTER = jobArg ? jobArg.slice("--job=".length).trim() : null;

const cp = (...codes) => String.fromCodePoint(...codes);

/** Windows-1252 misreads of UTF-8 punctuation → correct Unicode. */
const MOJIBAKE_TO_UNICODE = [
  [cp(0xe2, 0x20ac, 0x201c), cp(0x2013)], // â€“ → –
  [cp(0xe2, 0x20ac, 0x201d), cp(0x2014)], // â€” → —
  [cp(0xe2, 0x20ac, 0x2018), cp(0x2018)], // â€˜ → ‘
  [cp(0xe2, 0x20ac, 0x2019), cp(0x2019)], // â€™ → ’
  [cp(0xe2, 0x20ac, 0x0153), cp(0x201c)], // â€œ → “
  [cp(0xe2, 0x20ac, 0x00a6), cp(0x2026)], // â€¦ → …
  [cp(0xe2, 0x20ac, 0x00a2), cp(0x2022)], // â€¢ → •
  ["Â ", " "],
];

/**
 * En-dash / figure-dash / minus (the "â€“" problem in step descriptions).
 * Do NOT convert em-dash "—" — job stages use "Service — Step" and sync code
 * depends on that character.
 */
const EN_DASH_RUN = /\s*[\u2012\u2013\u2015\u2212]\s*/g;

function repairMojibake(str) {
  let out = str;
  for (const [bad, good] of MOJIBAKE_TO_UNICODE) {
    if (out.includes(bad)) out = out.split(bad).join(good);
  }
  return out;
}

function normalizeEnDashes(str) {
  // "PRE-CLEAN" ASCII hyphen is untouched; only Unicode en-dash-like chars.
  // Do not trim / collapse unrelated whitespace (service names may use it).
  return str.replace(EN_DASH_RUN, " - ");
}

function fixText(str) {
  if (typeof str !== "string" || !str) return str;
  let out = repairMojibake(str);
  if (!KEEP_UNICODE_DASH) out = normalizeEnDashes(out);
  return out;
}

function needsFix(str) {
  return typeof str === "string" && fixText(str) !== str;
}

function fixStages(stages) {
  if (!Array.isArray(stages)) return { stages, changed: false };
  let changed = false;
  const next = stages.map((stage) => {
    if (!stage || typeof stage !== "object") return stage;
    const name = fixText(stage.name);
    if (name !== stage.name) {
      changed = true;
      return { ...stage, name };
    }
    return stage;
  });
  return { stages: next, changed };
}

function preview(before, after, max = 110) {
  const clip = (s) => (s.length > max ? `${s.slice(0, max)}…` : s);
  return `"${clip(before)}" -> "${clip(after)}"`;
}

async function fixServiceSteps() {
  console.log("\n========== SERVICE_STEPS.step_name ==========");
  const { data: rows, error } = await query(
    `SELECT id, step_name FROM service_steps`
  );
  if (error) {
    console.error("  Failed to read service_steps:", error.message);
    return { updated: 0, scanned: 0 };
  }

  let updated = 0;
  for (const row of rows || []) {
    if (!needsFix(row.step_name)) continue;
    const fixed = fixText(row.step_name);
    console.log(`  ${APPLY ? "UPDATE" : "would update"} id=${row.id}: ${preview(row.step_name, fixed)}`);
    if (APPLY) {
      const { error: updErr } = await updateOne(
        "service_steps",
        { step_name: fixed },
        "id = $1",
        [row.id]
      );
      if (updErr) {
        console.log(`    ERROR: ${updErr.message}`);
        continue;
      }
    }
    updated += 1;
  }
  console.log(`  ${APPLY ? "Updated" : "Would update"}: ${updated} / scanned ${rows?.length || 0}`);
  return { updated, scanned: rows?.length || 0 };
}

async function fixJobsStages() {
  console.log("\n========== JOBS.stages[].name ==========");
  let sql = `SELECT id, job_code, stages FROM jobs`;
  const params = [];
  if (JOB_FILTER) {
    sql += ` WHERE job_code = $1 OR id::text = $1`;
    params.push(JOB_FILTER);
  }
  const { data: rows, error } = await query(sql, params);
  if (error) {
    console.error("  Failed to read jobs:", error.message);
    return { updated: 0, scanned: 0 };
  }

  let updated = 0;
  for (const row of rows || []) {
    let stages = row.stages;
    if (typeof stages === "string") {
      try {
        stages = JSON.parse(stages);
      } catch {
        continue;
      }
    }
    const { stages: fixedStages, changed } = fixStages(stages);
    if (!changed) continue;

    const samples = [];
    for (let i = 0; i < (stages?.length || 0); i++) {
      const before = stages[i]?.name;
      const after = fixedStages[i]?.name;
      if (before !== after) samples.push(preview(String(before || ""), String(after || ""), 90));
    }
    console.log(
      `  ${APPLY ? "UPDATE" : "would update"} job ${row.job_code || row.id} (${samples.length} stage name(s))`
    );
    samples.slice(0, 3).forEach((s) => console.log(`    ${s}`));
    if (samples.length > 3) console.log(`    … +${samples.length - 3} more`);

    if (APPLY) {
      const { error: updErr } = await updateOne(
        "jobs",
        { stages: fixedStages },
        "id = $1",
        [row.id]
      );
      if (updErr) {
        console.log(`    ERROR: ${updErr.message}`);
        continue;
      }
    }
    updated += 1;
  }
  console.log(`  ${APPLY ? "Updated" : "Would update"}: ${updated} / scanned ${rows?.length || 0}`);
  return { updated, scanned: rows?.length || 0 };
}

async function fixServicesText() {
  console.log("\n========== SERVICES name / description ==========");
  const { data: rows, error } = await query(
    `SELECT id, name, description FROM services`
  );
  if (error) {
    console.error("  Failed to read services:", error.message);
    return { updated: 0, scanned: 0 };
  }

  let updated = 0;
  for (const row of rows || []) {
    const name = fixText(row.name);
    const description =
      row.description == null ? row.description : fixText(row.description);
    if (name === row.name && description === row.description) continue;
    console.log(
      `  ${APPLY ? "UPDATE" : "would update"} id=${row.id}: ${preview(String(row.name || ""), String(name || ""))}`
    );
    if (APPLY) {
      const patch = {};
      if (name !== row.name) patch.name = name;
      if (description !== row.description) patch.description = description;
      const { error: updErr } = await updateOne("services", patch, "id = $1", [row.id]);
      if (updErr) {
        console.log(`    ERROR: ${updErr.message}`);
        continue;
      }
    }
    updated += 1;
  }
  console.log(`  ${APPLY ? "Updated" : "Would update"}: ${updated} / scanned ${rows?.length || 0}`);
  return { updated, scanned: rows?.length || 0 };
}

async function main() {
  console.log(`Dash / mojibake fix (${APPLY ? "APPLY" : "DRY-RUN"})`);
  console.log(
    KEEP_UNICODE_DASH
      ? "Mode: repair mojibake only (keep Unicode dashes)"
      : 'Mode: repair mojibake + normalize en-dashes to ASCII " - " (keep "—")'
  );
  if (JOB_FILTER) console.log(`Job filter: ${JOB_FILTER}`);
  if (!APPLY) console.log("No writes. Re-run with --apply to persist.\n");

  const sample = `PRE-CLEAN ${cp(0x2013)} Glass cleaned`;
  const mojibake = `PRE-CLEAN ${cp(0xe2, 0x20ac, 0x201c)} Glass cleaned`;
  console.log(`Self-check unicode:  ${preview(sample, fixText(sample))}`);
  console.log(`Self-check mojibake: ${preview(mojibake, fixText(mojibake))}`);

  const steps = await fixServiceSteps();
  const jobs = await fixJobsStages();
  const services = await fixServicesText();

  console.log("\n========== SUMMARY ==========");
  console.log(`service_steps: ${steps.updated}`);
  console.log(`jobs:          ${jobs.updated}`);
  console.log(`services:      ${services.updated}`);
  if (!APPLY) {
    console.log("\nDry-run only. Apply with:");
    console.log("  node scripts/fixUtf8Mojibake.js --apply");
  }

  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  try {
    await pool.end();
  } catch (_) {
    /* ignore */
  }
  process.exit(1);
});
