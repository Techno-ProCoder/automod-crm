/**
 * Sync Inventory to Tier 6 Warehouse
 * 
 * This script fetches all SKUs belonging to a company (Tier 1 data)
 * and creates stock entries for the Tier 6 warehouse location,
 * so the warehouse owner can see and manage all company inventory.
 * 
 * Usage:
 *   node scripts/sync-inventory-to-warehouse.js
 * 
 * It uses the company_id and location_id from the environment or defaults
 * to the values found in the database for the Tier 6 user.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { query, queryOne, insertMany, pool } = require('../utils/pg');

// ─── Configuration ───────────────────────────────────────────────────
// You can override these via env vars or just let the script auto-detect
const COMPANY_ID = process.env.SYNC_COMPANY_ID || null;
const WAREHOUSE_LOCATION_ID = process.env.SYNC_WAREHOUSE_LOCATION_ID || null;
const TIER6_USER_EMAIL = process.env.SYNC_TIER6_EMAIL || null;
// ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log('═══════════════════════════════════════════════════════════');
  console.log('  Sync Company SKUs → Tier 6 Warehouse Stock');
  console.log('═══════════════════════════════════════════════════════════\n');

  let companyId = COMPANY_ID;
  let locationId = WAREHOUSE_LOCATION_ID;

  // ── Step 1: Auto-detect company and warehouse if not provided ──
  if (!companyId || !locationId) {
    console.log('[1/5] Auto-detecting Tier 6 warehouse...');

    const { data: tier6Users, error: userErr } = await query(
      `SELECT id, name, email, company_id, tier_level
       FROM users
       WHERE tier_level = $1 AND status = $2`,
      [6, 'active']
    );

    if (userErr) {
      console.error('Error fetching Tier 6 users:', userErr.message);
      process.exit(1);
    }

    if (!tier6Users || tier6Users.length === 0) {
      console.error('No active Tier 6 users found.');
      process.exit(1);
    }

    console.log(`   Found ${tier6Users.length} Tier 6 user(s):`);
    tier6Users.forEach(u => console.log(`   - ${u.name} (${u.email}) | company: ${u.company_id}`));

    let user;
    if (TIER6_USER_EMAIL) {
      user = tier6Users.find(u => u.email === TIER6_USER_EMAIL);
      if (!user) {
        console.error(`No Tier 6 user found with email: ${TIER6_USER_EMAIL}`);
        process.exit(1);
      }
    } else {
      user = tier6Users[0];
    }

    companyId = companyId || user.company_id;

    if (!locationId) {
      const { data: staffLoc, error: locErr } = await queryOne(
        `SELECT s.assigned_location_id, l.id AS location_id, l.name AS location_name, l.is_warehouse
         FROM staff s
         LEFT JOIN locations l ON l.id = s.assigned_location_id
         WHERE s.user_id = $1`,
        [user.id]
      );

      if (locErr || !staffLoc?.assigned_location_id) {
        const { data: warehouses } = await query(
          `SELECT id, name FROM locations WHERE company_id = $1 AND is_warehouse = true`,
          [companyId]
        );

        if (warehouses && warehouses.length > 0) {
          locationId = warehouses[0].id;
          console.log(`   Using warehouse: ${warehouses[0].name} (${warehouses[0].id})`);
        } else {
          console.error('No warehouse location found for this company.');
          process.exit(1);
        }
      } else {
        locationId = staffLoc.assigned_location_id;
        console.log(`   Using assigned location: ${staffLoc.location_name || locationId}`);
      }
    }
  }

  console.log(`\n   Company ID:  ${companyId}`);
  console.log(`   Location ID: ${locationId}\n`);

  console.log('[2/5] Fetching all company SKUs...');

  const { data: allSkus, error: skuErr } = await query(
    `SELECT id, code, name, category, brand, cost, consumption
     FROM skus
     WHERE company_id = $1
     ORDER BY code`,
    [companyId]
  );

  if (skuErr) {
    console.error('Error fetching SKUs:', skuErr.message);
    process.exit(1);
  }

  console.log(`   Found ${allSkus.length} SKUs in the company.\n`);

  if (allSkus.length === 0) {
    console.log('   Nothing to sync — no SKUs exist for this company.');
    process.exit(0);
  }

  const categories = {};
  allSkus.forEach(s => {
    const cat = s.category || 'uncategorized';
    categories[cat] = (categories[cat] || 0) + 1;
  });
  console.log('   SKU breakdown by category:');
  Object.entries(categories).sort((a, b) => b[1] - a[1]).forEach(([cat, count]) => {
    console.log(`     ${cat}: ${count}`);
  });
  console.log('');

  console.log('[3/5] Checking existing stock entries at warehouse...');

  const { data: existingStock, error: stockErr } = await query(
    `SELECT id, sku_id FROM stock WHERE company_id = $1 AND location_id = $2`,
    [companyId, locationId]
  );

  if (stockErr) {
    console.error('Error fetching existing stock:', stockErr.message);
    process.exit(1);
  }

  const existingSkuIds = new Set((existingStock || []).map(s => s.sku_id));
  console.log(`   Existing stock entries: ${existingSkuIds.size}`);

  const missingSkus = allSkus.filter(sku => !existingSkuIds.has(sku.id));
  console.log(`   Missing stock entries:  ${missingSkus.length}\n`);

  if (missingSkus.length === 0) {
    console.log('   ✅ All SKUs already have stock entries at this warehouse!');
    console.log('   Nothing to do.\n');
    process.exit(0);
  }

  console.log(`[4/5] Creating ${missingSkus.length} stock entries...\n`);

  const stockEntries = missingSkus.map(sku => ({
    company_id: companyId,
    location_id: locationId,
    sku_id: sku.id,
    on_hand: 0,
    reserved: 0,
    min_stock_level: 5,
    max_stock_level: 100,
    last_counted_at: new Date().toISOString()
  }));

  const BATCH_SIZE = 50;
  let inserted = 0;
  let errors = 0;

  for (let i = 0; i < stockEntries.length; i += BATCH_SIZE) {
    const batch = stockEntries.slice(i, i + BATCH_SIZE);
    const { data, error } = await insertMany('stock', batch, 'id, sku_id');

    if (error) {
      console.error(`   ❌ Batch ${Math.floor(i / BATCH_SIZE) + 1} failed:`, error.message);
      errors += batch.length;
    } else {
      inserted += (data || []).length;
      console.log(`   ✅ Batch ${Math.floor(i / BATCH_SIZE) + 1}: inserted ${(data || []).length} entries`);
    }
  }

  console.log('\n[5/5] Summary');
  console.log('───────────────────────────────────────────────────────────');
  console.log(`   Total SKUs in company:       ${allSkus.length}`);
  console.log(`   Already had stock entries:    ${existingSkuIds.size}`);
  console.log(`   Newly created stock entries:  ${inserted}`);
  if (errors > 0) console.log(`   Failed entries:              ${errors}`);
  console.log('───────────────────────────────────────────────────────────');
  console.log(`\n   ✅ Warehouse inventory sync complete!`);
  console.log(`   The Tier 6 user can now see all ${existingSkuIds.size + inserted} items in their inventory page.`);
  console.log(`   All new items have on_hand=0 — update quantities as stock arrives.\n`);
}

main()
  .catch(err => {
    console.error('Fatal error:', err);
    process.exit(1);
  })
  .finally(() => pool.end());
