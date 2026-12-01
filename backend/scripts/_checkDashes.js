require("dotenv").config();
const { query, pool } = require("../utils/pg");

(async () => {
  const steps = await query(
    `SELECT step_name FROM service_steps
     WHERE service_id = 'c7c10a43-5863-463b-9f5d-33215c585cfb'
     ORDER BY step_order LIMIT 3`
  );
  console.log("== service_steps ==");
  for (const r of steps.data || []) {
    console.log(JSON.stringify(r.step_name));
    const odd = [...r.step_name].filter((c) => c.codePointAt(0) > 127);
    console.log("  non-ascii:", odd.map((c) => "U+" + c.codePointAt(0).toString(16)).join(" ") || "(none)");
  }

  const job = await query(
    `SELECT stages FROM jobs WHERE job_code = 'SC-SC-B-202607-012'`
  );
  console.log("\n== job stages (service rows) ==");
  for (const s of job.data?.[0]?.stages || []) {
    if (!String(s.name || "").includes("Tint")) continue;
    console.log(JSON.stringify(s.name));
  }

  const remaining = await query(
    `SELECT COUNT(*)::int AS n FROM service_steps
     WHERE step_name ~ '[\u2012\u2013\u2015\u2212]'
        OR step_name LIKE '%' || CHR(226) || CHR(8364) || '%'`
  );
  console.log("\nSteps still with en-dash/mojibake:", remaining.data?.[0]?.n);

  await pool.end();
})().catch(async (e) => {
  console.error(e);
  try { await pool.end(); } catch (_) {}
  process.exit(1);
});
