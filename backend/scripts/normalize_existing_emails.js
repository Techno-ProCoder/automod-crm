/**
 * One-time migration: canonicalize existing emails in `users` and `staff`
 * (strip Gmail dots / +subaddress) so they match the new normalization.
 *
 * SAFE BY DEFAULT: dry-run. Use --apply to write changes.
 *   node scripts/normalize_existing_emails.js          # dry run
 *   node scripts/normalize_existing_emails.js --apply   # apply
 *
 * Collision handling: if two rows normalize to the SAME email (genuine
 * duplicates), they are reported and SKIPPED (never silently merged), since
 * that would break login uniqueness / merge two different people.
 */
const { query, updateOne, pool } = require("../utils/pg");
const { normalizeEmail } = require("../utils/emailNormalize");

const APPLY = process.argv.includes("--apply");

async function processTable(table) {
  console.log(`\n========== ${table.toUpperCase()} ==========`);
  const { data: rows, error } = await query(`SELECT id, email FROM ${table}`);
  if (error) {
    console.error(`  Failed to read ${table}:`, error.message);
    return { updated: 0, skipped: 0 };
  }

  const currentByEmail = new Map();
  for (const r of rows) {
    const key = String(r.email || "").trim().toLowerCase();
    if (!currentByEmail.has(key)) currentByEmail.set(key, []);
    currentByEmail.get(key).push(r.id);
  }

  const plans = [];
  for (const r of rows) {
    const current = String(r.email || "").trim().toLowerCase();
    const target = normalizeEmail(r.email);
    if (target && target !== current) {
      plans.push({ id: r.id, current, target });
    }
  }

  const byTarget = new Map();
  for (const p of plans) {
    if (!byTarget.has(p.target)) byTarget.set(p.target, []);
    byTarget.get(p.target).push(p);
  }

  let updated = 0;
  let skipped = 0;
  for (const [target, group] of byTarget.entries()) {
    if (group.length > 1) {
      console.log(`  SKIP collision -> "${target}" wanted by ${group.length} rows:`,
        group.map((g) => `id=${g.id}(${g.current})`).join(", "));
      skipped += group.length;
      continue;
    }

    const plan = group[0];
    const owners = (currentByEmail.get(target) || []).filter((id) => id !== plan.id);
    if (owners.length > 0) {
      console.log(`  SKIP collision -> "${plan.current}" (id=${plan.id}) would clash with existing "${target}" (id=${owners.join(",")})`);
      skipped += 1;
      continue;
    }

    console.log(`  ${APPLY ? "UPDATE" : "would update"} id=${plan.id}: "${plan.current}" -> "${target}"`);
    if (APPLY) {
      const { error: updErr } = await updateOne(
        table,
        { email: target },
        "id = $1",
        [plan.id]
      );
      if (updErr) {
        console.log(`    ERROR: ${updErr.message}`);
        skipped += 1;
        continue;
      }
    }
    updated += 1;
  }

  console.log(`  ${table}: ${APPLY ? "updated" : "to update"}=${updated}, skipped(collisions)=${skipped}, unchanged=${rows.length - plans.length}`);
  return { updated, skipped };
}

(async () => {
  console.log(APPLY ? "*** APPLYING email normalization ***" : "*** DRY RUN (no changes) — use --apply to write ***");
  const u = await processTable("users");
  const s = await processTable("staff");
  console.log("\n========== SUMMARY ==========");
  console.log(`users: ${APPLY ? "updated" : "to update"}=${u.updated}, collisions skipped=${u.skipped}`);
  console.log(`staff: ${APPLY ? "updated" : "to update"}=${s.updated}, collisions skipped=${s.skipped}`);
  if (!APPLY) console.log("\nRe-run with --apply to perform the updates.");
  else console.log("\nDone. Any collisions above need manual review.");
  await pool.end();
  process.exit(0);
})();
