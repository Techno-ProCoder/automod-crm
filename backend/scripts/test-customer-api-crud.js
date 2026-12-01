// Integration smoke test for customer CRUD. Creates and removes only an
// isolated test company, user, and customer in the configured local database.
const pool = require('../db');
const { hashPassword, generateToken } = require('../utils/auth');

const baseUrl = process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 5000}`;
const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
const email = `codex-crud-${suffix}@example.invalid`;
let companyId;
let userId;
let customerId;
let locationId;
let checks = 0;

async function request(route, method = 'GET', token, body) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { response, data };
}

function assert(condition, label, detail = '') {
  if (!condition) throw new Error(`FAIL ${label}${detail ? ` (${detail})` : ''}`);
  checks += 1;
  console.log(`PASS ${label}`);
}

async function main() {
  const { rows: companies } = await pool.query(
    `INSERT INTO public.companies (name) VALUES ($1) RETURNING id`,
    [`Codex CRUD test ${suffix}`],
  );
  companyId = companies[0].id;

  const { rows: locations } = await pool.query(
    `INSERT INTO public.locations (company_id, name, time_zone)
     VALUES ($1, $2, 'Asia/Kolkata') RETURNING id`,
    [companyId, `Codex test branch ${suffix}`],
  );
  locationId = locations[0].id;

  const password = await hashPassword(`CrudTest-${suffix}-Aa9!`);
  const { rows: users } = await pool.query(
    `INSERT INTO public.users (company_id, name, email, phone, tier_level, status, password)
     VALUES ($1, 'Codex CRUD Test', $2, '5550100100', 1, 'active', $3)
     RETURNING id, email, tier_level`,
    [companyId, email, password],
  );
  userId = users[0].id;
  const health = await request('/');
  assert(health.response.status === 200, 'HTTP health endpoint');

  const login = await request('/api/auth/login', 'POST', null, {
    email,
    password: `CrudTest-${suffix}-Aa9!`,
  });
  assert(login.response.status === 200 && login.data?.success, 'POST /api/auth/login');
  const token = login.data.data.tokens.accessToken;

  const profile = await request('/api/auth/profile', 'GET', token);
  assert(profile.response.status === 200 && profile.data?.data?.user?.id === userId, 'GET /api/auth/profile');

  const denied = await request('/api/tier0/system-health/status', 'GET', token);
  assert(denied.response.status === 403, 'Tier 1 is denied the Tier 0 system health route');

  const schedules = await request('/api/tier1/schedule', 'GET', token);
  assert(schedules.response.status === 200, 'GET /api/tier1/schedule');

  for (const tierLevel of [6, 7, 8]) {
    const tierEmail = `codex-tier-${tierLevel}-${suffix}@example.invalid`;
    const { rows: tierUsers } = await pool.query(
      `INSERT INTO public.users
         (company_id, name, email, phone, tier_level, status, is_franchise_staff, franchise_location_id)
       VALUES ($1, $2, $3, '5550100110', $4, 'active', false, $5)
       RETURNING id`,
      [companyId, `Codex Tier ${tierLevel}`, tierEmail, tierLevel, locationId],
    );
    const tierToken = generateToken(tierUsers[0].id, tierEmail, tierLevel, '15m');

    if (tierLevel === 6) {
      const warehouses = await request('/api/tier6/inventory/warehouses', 'GET', tierToken);
      assert(warehouses.response.status === 200, 'Tier 6 inventory warehouse listing');
      const inventory = await request(`/api/tier6/inventory?location_id=${locationId}`, 'GET', tierToken);
      assert(inventory.response.status === 200, 'Tier 6 inventory listing', `${inventory.response.status} ${JSON.stringify(inventory.data)}`);
      const pricing = await request('/api/tier6/order-priority-pricing', 'GET', tierToken);
      assert(pricing.response.status === 200, 'Tier 6 priority pricing listing');
    } else if (tierLevel === 7) {
      const jobs = await request('/api/tier7/jobs', 'GET', tierToken);
      assert(jobs.response.status === 200, 'Tier 7 read-only job board');
    } else {
      const jobs = await request('/api/tier8/jobs', 'GET', tierToken);
      assert(jobs.response.status === 200, 'Tier 8 driver job board');
    }
  }

  const created = await request('/api/customers', 'POST', token, {
    name: `API Test ${suffix}`,
    phone: '5550100101',
    email: `customer-${suffix}@example.invalid`,
    address: 'Temporary integration fixture',
  });
  assert(created.response.status === 200 && created.data?.id, 'POST /api/customers');
  customerId = created.data.id;

  const listed = await request('/api/customers', 'GET', token);
  assert(listed.response.status === 200 && listed.data.some((row) => row.id === customerId), 'GET /api/customers');

  const fetched = await request(`/api/customers/${customerId}`, 'GET', token);
  assert(fetched.response.status === 200 && fetched.data?.id === customerId, 'GET /api/customers/:id');

  const updated = await request(`/api/customers/${customerId}`, 'PUT', token, {
    name: `Updated API Test ${suffix}`,
    phone: '5550100102',
    email: `customer-${suffix}@example.invalid`,
    address: 'Updated temporary fixture',
  });
  assert(updated.response.status === 200 && updated.data?.name.startsWith('Updated API Test'), 'PUT /api/customers/:id');

  const removed = await request(`/api/customers/${customerId}`, 'DELETE', token);
  assert(removed.response.status === 200 && removed.data?.customer?.id === customerId, 'DELETE /api/customers/:id');
  customerId = null;

  const logout = await request('/api/auth/logout', 'POST', token, {});
  assert(logout.response.status === 200, 'POST /api/auth/logout');
  const revoked = await request('/api/customers', 'GET', token);
  assert(revoked.response.status === 401, 'Revoked access token is rejected');

  console.log(`Customer API CRUD passed (${checks} checks).`);
}

main()
  .catch((error) => {
    console.error(`Customer API CRUD failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      if (customerId && companyId) {
        await pool.query('DELETE FROM public.customers WHERE id = $1 AND company_id = $2', [customerId, companyId]);
      }
      if (userId) await pool.query('DELETE FROM public.users WHERE id = $1', [userId]);
      if (companyId) await pool.query('DELETE FROM public.companies WHERE id = $1', [companyId]);
    } catch (error) {
      console.error(`Test fixture cleanup failed: ${error.message}`);
      process.exitCode = 1;
    }
    await pool.end();
  });
