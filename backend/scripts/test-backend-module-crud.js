// Isolated integration checks for company/location, staff, service, review,
// attendance, lead and follow-up API flows.
const pool = require('../db');
const { generateToken } = require('../utils/auth');

const baseUrl = process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 5000}`;
const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 7)}`;
const tier0Email = `codex-admin-${suffix}@example.invalid`;
const tier1Email = `codex-manager-${suffix}@example.invalid`;
const tier4Email = `codex-staff-${suffix}@example.invalid`;
const createdStaffEmail = `codex-created-staff-${suffix}@example.invalid`;
let fixtureCompanyId;
let fixtureLocationId;
let tier0UserId;
let tier1UserId;
let tier4UserId;
let tier4StaffId;
let apiStaffId;
let apiStaffUserId;
let serviceId;
let customerId;
let jobId;
let reviewId;
let leadId;
let followupId;
let attendanceIds = [];
let adminCompanyId;
let adminLocationId;
let checks = 0;

function assert(ok, label, detail = '') {
  if (!ok) throw new Error(`FAIL ${label}${detail ? ` (${detail})` : ''}`);
  checks += 1;
  console.log(`PASS ${label}`);
}

async function request(route, method = 'GET', token, body) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  return { response, data };
}

async function addUser(companyId, email, tier, locationId = null) {
  const user = await pool.query(
    `INSERT INTO public.users (company_id, name, email, phone, tier_level, status, franchise_location_id)
     VALUES ($1, $2, $3, $4, $5, 'active', $6) RETURNING id`,
    [companyId, `Codex ${tier} ${suffix}`, email, `55501${String(Date.now()).slice(-5)}${tier}`, tier, locationId],
  );
  return { id: user.rows[0].id, token: generateToken(user.rows[0].id, email, tier, '30m') };
}

async function main() {
  const tier0 = await addUser(null, tier0Email, 0);
  tier0UserId = tier0.id;

  const createdCompany = await request('/api/tier0/companies', 'POST', tier0.token, {
    name: `Codex API company ${suffix}`,
    subdomain: `codex-${suffix}`,
    country_code: 'IN',
    currency: 'INR',
  });
  assert(createdCompany.response.status === 201 && createdCompany.data?.data?.id, 'POST tier 0 company');
  adminCompanyId = createdCompany.data.data.id;

  const companyRead = await request(`/api/tier0/companies/${adminCompanyId}`, 'GET', tier0.token);
  assert(companyRead.response.status === 200 && companyRead.data?.data?.id === adminCompanyId, 'GET tier 0 company');
  const companyStats = await request(`/api/tier0/companies/${adminCompanyId}/stats`, 'GET', tier0.token);
  assert(companyStats.response.status === 200, 'GET tier 0 company statistics');
  const companyUpdate = await request(`/api/tier0/companies/${adminCompanyId}`, 'PUT', tier0.token, { name: `Codex API company updated ${suffix}` });
  assert(companyUpdate.response.status === 200 && companyUpdate.data?.data?.name.includes('updated'), 'PUT tier 0 company');

  const createdLocation = await request('/api/tier0/locations', 'POST', tier0.token, {
    company_id: adminCompanyId,
    name: `Codex API location ${suffix}`,
    branch_code: `C${String(Date.now()).slice(-8)}`,
    street_address: 'Isolated API fixture', city: 'Pune', state: 'MH', zip_code: '411001',
    country: 'India', time_zone: 'Asia/Kolkata', bays_count: 1,
  });
  assert(createdLocation.response.status === 201 && createdLocation.data?.data?.id, 'POST tier 0 location');
  adminLocationId = createdLocation.data.data.id;
  const locationRead = await request(`/api/tier0/locations/${adminLocationId}`, 'GET', tier0.token);
  assert(locationRead.response.status === 200 && locationRead.data?.data?.id === adminLocationId, 'GET tier 0 location');
  const locationStats = await request(`/api/tier0/locations/${adminLocationId}/stats`, 'GET', tier0.token);
  assert(locationStats.response.status === 200, 'GET tier 0 location statistics');
  const locationUpdate = await request(`/api/tier0/locations/${adminLocationId}`, 'PUT', tier0.token, { name: `Codex API location updated ${suffix}` });
  assert(locationUpdate.response.status === 200, 'PUT tier 0 location');
  const locationDelete = await request(`/api/tier0/locations/${adminLocationId}`, 'DELETE', tier0.token);
  assert(locationDelete.response.status === 200, 'DELETE tier 0 location');
  adminLocationId = null;
  const companyDelete = await request(`/api/tier0/companies/${adminCompanyId}`, 'DELETE', tier0.token);
  assert(companyDelete.response.status === 200, 'DELETE tier 0 company');
  adminCompanyId = null;

  const company = await pool.query('INSERT INTO public.companies (name) VALUES ($1) RETURNING id', [`Codex module company ${suffix}`]);
  fixtureCompanyId = company.rows[0].id;
  const location = await pool.query(
    `INSERT INTO public.locations (company_id, name, time_zone) VALUES ($1, $2, 'Asia/Kolkata') RETURNING id`,
    [fixtureCompanyId, `Codex module location ${suffix}`],
  );
  fixtureLocationId = location.rows[0].id;
  const tier1 = await addUser(fixtureCompanyId, tier1Email, 1, fixtureLocationId);
  tier1UserId = tier1.id;
  const tier4 = await addUser(fixtureCompanyId, tier4Email, 4, fixtureLocationId);
  tier4UserId = tier4.id;

  const unauthorized = await request('/api/tier0/companies', 'GET', tier1.token);
  assert(unauthorized.response.status === 403, 'Tier 1 cannot access tier 0 company management');

  const staffCreate = await request('/api/staff', 'POST', tier1.token, {
    firstName: 'Codex', lastName: 'CreatedStaff', role: 'Technician', mobile: '5550188802',
    email: createdStaffEmail, wageType: 'Monthly', wageRate: 1000, tierLevel: 5, locationId: fixtureLocationId,
  });
  assert(staffCreate.response.status === 201 && staffCreate.data?.id, 'POST staff');
  apiStaffId = staffCreate.data.id;
  apiStaffUserId = staffCreate.data.user_id;
  const staffList = await request('/api/staff', 'GET', tier1.token);
  assert(staffList.response.status === 200 && staffList.data.some((row) => row.id === apiStaffId), 'GET staff list');
  const staffDeactivate = await request(`/api/staff/${apiStaffId}/status`, 'PATCH', tier1.token, { status: 'inactive' });
  assert(staffDeactivate.response.status === 200 && staffDeactivate.data?.staff?.status === 'inactive', 'PATCH staff status');
  const staffActivate = await request(`/api/staff/${apiStaffId}/status`, 'PATCH', tier1.token, { status: 'active' });
  assert(staffActivate.response.status === 200 && staffActivate.data?.staff?.status === 'active', 'PATCH staff status restore');
  const staffDelete = await request(`/api/staff/${apiStaffId}`, 'DELETE', tier1.token);
  assert(staffDelete.response.status === 200, 'DELETE staff');
  apiStaffId = null;

  const serviceCreate = await request('/api/tier1/services', 'POST', tier1.token, {
    name: `Codex API service ${suffix}`, description: 'Isolated integration fixture', category: 'testing',
    base_price: 25, duration_minutes: 15, steps: ['Test workflow step'],
  });
  assert(serviceCreate.response.status === 201 && serviceCreate.data?.service?.id, 'POST service with workflow step');
  serviceId = serviceCreate.data.service.id;
  const serviceList = await request('/api/tier1/services', 'GET', tier1.token);
  assert(serviceList.response.status === 200 && serviceList.data?.services?.some((row) => row.id === serviceId), 'GET services');
  const serviceUpdate = await request(`/api/tier1/services/${serviceId}`, 'PUT', tier1.token, { description: 'Updated isolated fixture' });
  assert(serviceUpdate.response.status === 200, 'PUT service');

  const customer = await pool.query(
    `INSERT INTO public.customers (company_id, location_id, name, phone) VALUES ($1, $2, $3, $4) RETURNING id`,
    [fixtureCompanyId, fixtureLocationId, `Codex Review Customer ${suffix}`, '5550188803'],
  );
  customerId = customer.rows[0].id;
  const job = await pool.query(
    `INSERT INTO public.jobs (company_id, location_id, job_code, customer_id, customer_name, vehicle, assigned_staff_ids, stages)
     VALUES ($1, $2, $3, $4, 'Codex Review Customer', 'Test Vehicle', '[]'::jsonb, '[]'::jsonb) RETURNING id`,
    [fixtureCompanyId, fixtureLocationId, `CODEX-REVIEW-${suffix}`, customerId],
  );
  jobId = job.rows[0].id;
  const review = await request('/api/operations/reviews', 'POST', tier1.token, {
    job_id: jobId, customer_id: customerId, rating: 5, feedback: 'Isolated review integration test',
    service_quality: 5, staff_behaviour: 5, value_for_money: 5,
  });
  assert(review.response.status === 201 && review.data?.review?.id, 'POST customer review');
  reviewId = review.data.review.id;

  const leadCreate = await request('/api/tier1/leads-allotted/leads', 'POST', tier1.token, {
    name: `Codex Lead ${suffix}`, mobile: '5550188804', source: 'manual', location_id: fixtureLocationId,
  });
  assert([200, 201].includes(leadCreate.response.status) && leadCreate.data?.lead?.id, 'POST sales lead');
  leadId = leadCreate.data.lead.id;
  const leadRead = await request(`/api/tier1/leads-allotted/leads/${leadId}`, 'GET', tier1.token);
  assert(leadRead.response.status === 200 && leadRead.data?.lead?.id === leadId, 'GET sales lead');
  const leadUpdate = await request(`/api/tier1/leads-allotted/leads/${leadId}`, 'PATCH', tier1.token, { notes: 'Updated isolated test note' });
  assert(leadUpdate.response.status === 200, 'PATCH sales lead');
  const dueAt = new Date(Date.now() + 3600000).toISOString();
  const followup = await request(`/api/tier1/leads-allotted/leads/${leadId}/followups`, 'POST', tier1.token, {
    due_at: dueAt, channel: 'call', message: 'Isolated follow-up integration test',
  });
  assert([200, 201].includes(followup.response.status) && followup.data?.followup?.id, 'POST lead follow-up', `${followup.response.status} ${JSON.stringify(followup.data)}`);
  followupId = followup.data.followup.id;
  const followupRead = await request(`/api/tier1/leads-allotted/leads/${leadId}/followups`, 'GET', tier1.token);
  assert(followupRead.response.status === 200, 'GET lead follow-ups');
  const followupUpdate = await request(`/api/tier1/leads-allotted/followups/${followupId}`, 'PATCH', tier1.token, { status: 'done', outcome: 'Completed by test' });
  assert(followupUpdate.response.status === 200 && followupUpdate.data?.followup?.status === 'done', 'PATCH follow-up status');

  const tier4Staff = await pool.query(
    `INSERT INTO public.staff (company_id, location_id, first_name, last_name, tier_level, role, email, user_id)
     VALUES ($1, $2, 'Codex', 'AttendanceTester', 4, 'Sales Representative', $3, $4) RETURNING id`,
    [fixtureCompanyId, fixtureLocationId, tier4Email, tier4UserId],
  );
  tier4StaffId = tier4Staff.rows[0].id;
  const ownAttendance = await request('/api/tier4/attendance/my-records', 'GET', tier4.token);
  assert(ownAttendance.response.status === 200 && ownAttendance.data?.success, 'GET tier 4 own attendance');
  const checkIn = await request('/api/tier4/attendance/check-in', 'POST', tier4.token, { local_time: '09:00 AM' });
  assert(checkIn.response.status === 200 && checkIn.data?.success, 'POST tier 4 check-in');
  const checkOut = await request('/api/tier4/attendance/check-out', 'POST', tier4.token, { rating: 5, local_time: '05:00 PM' });
  assert(checkOut.response.status === 200 && checkOut.data?.success, 'POST tier 4 check-out with rating');
  const summary = await request('/api/tier4/attendance/summary', 'GET', tier4.token);
  assert(summary.response.status === 200 && summary.data?.success, 'GET tier 4 attendance summary');
  const attendance = await pool.query('SELECT id FROM public.attendance WHERE company_id = $1 AND employee_id = $2', [fixtureCompanyId, tier4StaffId]);
  attendanceIds = attendance.rows.map((row) => row.id);

  const serviceDelete = await request(`/api/tier1/services/${serviceId}`, 'DELETE', tier1.token);
  assert(serviceDelete.response.status === 200, 'DELETE service');
  serviceId = null;

  console.log(`Backend module CRUD passed (${checks} checks).`);
}

main()
  .catch((error) => {
    console.error(`Backend module CRUD failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      if (attendanceIds.length) await pool.query('DELETE FROM public.attendance WHERE id = ANY($1::int[])', [attendanceIds]);
      if (tier4StaffId) await pool.query('DELETE FROM public.staff WHERE id = $1', [tier4StaffId]);
      if (apiStaffId) await pool.query('DELETE FROM public.staff WHERE id = $1', [apiStaffId]);
      if (serviceId) await pool.query('DELETE FROM public.services WHERE id = $1', [serviceId]);
      if (reviewId) await pool.query('DELETE FROM public.customer_reviews WHERE id = $1', [reviewId]);
      if (jobId) await pool.query('DELETE FROM public.jobs WHERE id = $1', [jobId]);
      if (customerId) await pool.query('DELETE FROM public.customers WHERE id = $1', [customerId]);
      if (leadId) await pool.query('DELETE FROM public.lead_history WHERE lead_id = $1', [leadId]);
      if (leadId) await pool.query('DELETE FROM public.leads WHERE id = $1', [leadId]);
      if (followupId) await pool.query('DELETE FROM public.followups WHERE id = $1', [followupId]);
      if (fixtureCompanyId) await pool.query('DELETE FROM public.companies WHERE id = $1', [fixtureCompanyId]);
      if (adminLocationId) await pool.query('DELETE FROM public.locations WHERE id = $1', [adminLocationId]);
      if (adminCompanyId) await pool.query('DELETE FROM public.companies WHERE id = $1', [adminCompanyId]);
      const userIds = [tier0UserId, tier1UserId, tier4UserId, apiStaffUserId].filter(Boolean);
      if (userIds.length) await pool.query('DELETE FROM public.users WHERE id = ANY($1::int[])', [userIds]);
    } catch (error) {
      console.error(`Backend module fixture cleanup failed: ${error.message}`);
      process.exitCode = 1;
    }
    await pool.end();
  });
