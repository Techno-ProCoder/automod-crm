// Probe discovered GET routes with isolated tier users. This is a read-only
// route smoke pass; write endpoints are inventoried but exercised by focused
// integration tests because generic writes could trigger business side effects.
const fs = require('fs');
const path = require('path');
const pool = require('../db');
const { generateToken } = require('../utils/auth');

const root = path.join(__dirname, '..');
const baseUrl = process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 5000}`;
const suffix = `codex-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
const companyName = `Codex route probe ${suffix}`;
const users = new Map();
const userIds = [];
let companyId;
let locationId;

function sourceFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(full) : (entry.name.endsWith('.js') ? [full] : []);
  });
}

function routeDefinitions(file, source) {
  const result = [];
  const re = /\brouter\.(get|post|put|patch|delete|all|route)\s*\(\s*(['"`])([^'"`]+)\2/g;
  for (const match of source.matchAll(re)) {
    if (match[1] !== 'route') result.push({ method: match[1].toUpperCase(), route: match[3], file });
    else {
      const tail = source.slice(match.index + match[0].length, source.indexOf(');', match.index));
      for (const verb of tail.matchAll(/\.(get|post|put|patch|delete)\s*\(/g)) {
        result.push({ method: verb[1].toUpperCase(), route: match[3], file });
      }
    }
  }
  // Shared message handlers are registered through a helper function.
  if (/registerSharedMessageRoutes\(router/.test(source)) {
    const helper = fs.readFileSync(path.join(root, 'routes/shared/messageRoutes.js'), 'utf8');
    const shared = [...helper.matchAll(/router\.(get|post|put|patch|delete)\s*\(\s*(['"`])([^'"`]+)\2/g)];
    for (const match of shared) result.push({ method: match[1].toUpperCase(), route: match[3], file, shared: true });
  }
  return result;
}

function discoverRoutes() {
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  const moduleVars = new Map();
  for (const match of server.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*require\(["']\.\/(routes\/[^"']+)["']\)/g)) {
    moduleVars.set(match[1], path.join(root, `${match[2]}.js`));
  }
  const mounts = [];
  for (const match of server.matchAll(/app\.use\(\s*(["'`])([^"'`]+)\1\s*,\s*(\w+)\s*\)/g)) {
    if (moduleVars.has(match[3])) mounts.push({ prefix: match[2], file: moduleVars.get(match[3]) });
  }
  const routes = [];
  for (const mount of mounts) {
    if (!fs.existsSync(mount.file)) continue;
    const source = fs.readFileSync(mount.file, 'utf8');
    for (const definition of routeDefinitions(mount.file, source)) {
      const full = `${mount.prefix.replace(/\/$/, '')}/${definition.route.replace(/^\//, '')}`.replace(/\/+$/, '') || '/';
      routes.push({ ...definition, path: full });
    }
  }
  routes.push({ method: 'GET', route: '/', path: '/', file: path.join(root, 'server.js') });
  // Feedback is mounted at /api and declares its own /feedback paths; covered
  // by the regular mount logic. The inline webhook redirects are not controllers.
  return routes;
}

function normalizePath(route) {
  const routeText = `${route.path} ${route.file}`.toLowerCase();
  const uuidResource = /companies|locations|services|expertise|skus|staff-groups|vendors|vendorinvoices|purchase-orders|stock-transfers|internal-orders|goods-receipts|offers|tax-rates|feedback|refunds|manuals|integration-settings|company-expenses|job_media|mediaid|bays|leads|warehouse-bills/.test(routeText);
  return route.path
    .replace(/\/\?/g, '')
    .replace(/:([A-Za-z0-9_]+)\([^)]*\)/g, ':$1')
    .replace(/:([A-Za-z0-9_]+)\?/g, ':$1')
    .replace(/:([A-Za-z0-9_]+)/g, (_all, name) => {
      if (/date/i.test(name)) return '2026-11-29';
      if (/token|code|slug|type|format|filename/i.test(name)) return 'codex-no-such-value';
      if (/^(company|location|service|expertise|sku|vendor|group|transfer|offer|integration|tax|expense|refund|subscription|approval|receipt|warehouse|manual|feedback|notification|message|media)/i.test(name)) return '00000000-0000-0000-0000-000000000001';
      if (/^(staff|memberstaff|customer|vehicle|job|invoice|user|member|attendance|contact|delay|latecheckin|payment|booking)/i.test(name)) return '2147483000';
      if (name.toLowerCase() === 'id' && uuidResource) return '00000000-0000-0000-0000-000000000001';
      return '2147483000';
    })
    .replace(/\*/g, 'codex-no-such-value');
}

function tierForPath(urlPath) {
  const match = urlPath.match(/^\/api\/tier(1a|[0-8])(?:\/|$)/i);
  if (!match) return 1;
  return match[1].toLowerCase() === '1a' ? 11 : Number(match[1]);
}

async function seed() {
  const company = await pool.query('INSERT INTO public.companies (name) VALUES ($1) RETURNING id', [companyName]);
  companyId = company.rows[0].id;
  const location = await pool.query(
    `INSERT INTO public.locations (company_id, name, time_zone) VALUES ($1, $2, 'Asia/Kolkata') RETURNING id`,
    [companyId, `Codex route location ${suffix}`],
  );
  locationId = location.rows[0].id;
  const tiers = [0, 1, 2, 3, 4, 5, 6, 7, 8, 11];
  for (const tier of tiers) {
    const email = `${suffix}-tier${tier}@example.invalid`;
    const userCompanyId = tier === 0 ? null : companyId;
    const inserted = await pool.query(
      `INSERT INTO public.users (company_id, name, email, phone, tier_level, status, franchise_location_id)
       VALUES ($1, $2, $3, $4, $5, 'active', $6) RETURNING id`,
      [userCompanyId, `Codex route tier ${tier}`, email, `555019${String(tier).padStart(4, '0')}`, tier, tier ? locationId : null],
    );
    users.set(tier, generateToken(inserted.rows[0].id, email, tier, '30m'));
    userIds.push(inserted.rows[0].id);
  }
}

async function main() {
  const routes = discoverRoutes();
  await seed();
  const tested = [];
  const failed = [];
  const seen = new Set();
  const getRoutes = routes.filter((route) => route.method === 'GET');
  for (const route of getRoutes) {
    const urlPath = normalizePath(route);
    const tier = tierForPath(urlPath);
    const key = `${urlPath}|${tier}`;
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const response = await fetch(new URL(urlPath, baseUrl), {
        headers: users.has(tier) ? { Authorization: `Bearer ${users.get(tier)}` } : {},
        signal: AbortSignal.timeout(12000),
      });
      const body = (await response.text()).slice(0, 500);
      const record = { method: 'GET', path: route.path, probe: urlPath, tier, status: response.status };
      tested.push(record);
      if (response.status >= 500) failed.push({ ...record, body });
    } catch (error) {
      const record = { method: 'GET', path: route.path, probe: urlPath, tier, error: error.message };
      tested.push(record);
      failed.push(record);
    }
    if (tested.length % 25 === 0) console.log(`Probed ${tested.length}/${seen.size} unique GET routes; ${failed.length} server errors so far.`);
  }

  const summary = {
    discoveredMountedOperations: routes.length,
    discoveredGetOperations: routes.filter((route) => route.method === 'GET').length,
    uniqueGetProbes: tested.length,
    getProbeFailures: failed.length,
    tested,
    failed,
    inventoriedNonGetOperations: routes.filter((route) => route.method !== 'GET'),
  };
  const outputPath = path.join(root, 'route-coverage-results.json');
  fs.writeFileSync(outputPath, `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify({
    discoveredMountedOperations: summary.discoveredMountedOperations,
    discoveredGetOperations: summary.discoveredGetOperations,
    uniqueGetProbes: summary.uniqueGetProbes,
    getProbeFailures: summary.getProbeFailures,
    failures: failed,
    resultsFile: outputPath,
  }, null, 2));
  if (failed.length) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(`Route coverage failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      if (userIds.length) await pool.query('DELETE FROM public.users WHERE id = ANY($1::int[])', [userIds]);
      const company = await pool.query('SELECT id FROM public.companies WHERE name = $1', [companyName]);
      if (company.rows[0]) await pool.query('DELETE FROM public.companies WHERE id = $1', [company.rows[0].id]);
    } catch (error) {
      console.error(`Route probe fixture cleanup failed: ${error.message}`);
      process.exitCode = 1;
    }
    await pool.end();
  });
