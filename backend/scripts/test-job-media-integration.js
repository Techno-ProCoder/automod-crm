// Isolated job-media upload, retrieval, thumbnail, ZIP download, and delete test.
const fs = require('fs');
const path = require('path');
const pool = require('../db');
const { generateToken } = require('../utils/auth');

const baseUrl = process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 5000}`;
const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
const email = `codex-media-${suffix}@example.invalid`;
const uploadsDir = path.join(__dirname, '..', 'uploads', 'jobDetails');
let companyId;
let locationId;
let userId;
let staffId;
let jobId;
let mediaId;
let jobDir;
let token;
let checks = 0;

function assert(ok, label, detail = '') {
  if (!ok) throw new Error(`FAIL ${label}${detail ? ` (${detail})` : ''}`);
  checks += 1;
  console.log(`PASS ${label}`);
}

async function request(route, options = {}) {
  return fetch(`${baseUrl}${route}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) },
  });
}

async function main() {
  const company = await pool.query('INSERT INTO public.companies (name) VALUES ($1) RETURNING id', [`Codex media test ${suffix}`]);
  companyId = company.rows[0].id;
  const location = await pool.query(
    `INSERT INTO public.locations (company_id, name, time_zone) VALUES ($1, $2, 'Asia/Kolkata') RETURNING id`,
    [companyId, `Codex media location ${suffix}`],
  );
  locationId = location.rows[0].id;
  const user = await pool.query(
    `INSERT INTO public.users (company_id, name, email, phone, tier_level, status, franchise_location_id)
     VALUES ($1, 'Codex media tester', $2, '5550188801', 1, 'active', $3) RETURNING id`,
    [companyId, email, locationId],
  );
  userId = user.rows[0].id;
  const staff = await pool.query(
    `INSERT INTO public.staff (company_id, location_id, first_name, last_name, tier_level, role, email, user_id)
     VALUES ($1, $2, 'Codex', 'MediaTester', 1, 'Admin', $3, $4) RETURNING id`,
    [companyId, locationId, email, userId],
  );
  staffId = staff.rows[0].id;
  token = generateToken(userId, email, 1, '20m');
  const job = await pool.query(
    `INSERT INTO public.jobs (company_id, location_id, job_code, customer_name, vehicle, assigned_staff_ids, stages)
     VALUES ($1, $2, $3, 'Codex Media Customer', 'Codex Test Car', $4::jsonb, '[]'::jsonb) RETURNING id`,
    [companyId, locationId, `CODEX-MEDIA-${suffix}`, JSON.stringify([staffId])],
  );
  jobId = job.rows[0].id;
  jobDir = path.join(uploadsDir, companyId, String(jobId));

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5l8AAAAASUVORK5CYII=', 'base64');
  const form = new FormData();
  form.append('step_type', 'inspection');
  form.append('description', 'Isolated route integration fixture');
  form.append('files', new Blob([png], { type: 'image/png' }), 'codex-small-sample.png');

  const upload = await request(`/api/tier1/jobs/${jobId}/media/upload`, { method: 'POST', body: form });
  const uploadData = await upload.json();
  assert(upload.status === 201 && uploadData.success && uploadData.data?.uploaded?.length === 1, 'POST job media upload');
  mediaId = uploadData.data.uploaded[0].id;

  const media = await pool.query(
    `SELECT file_path, file_size FROM public.job_media WHERE id = $1 AND job_id = $2 AND company_id = $3`,
    [mediaId, jobId, companyId],
  );
  assert(media.rowCount === 1 && fs.existsSync(media.rows[0].file_path) && fs.statSync(media.rows[0].file_path).size > 0, 'Uploaded media row and disk file exist');

  const list = await request(`/api/tier1/jobs/${jobId}/media`);
  const listData = await list.json();
  assert(list.status === 200 && listData.success && listData.data?.length === 1, 'GET job media listing');

  const download = await request(`/api/tier1/jobs/${jobId}/media/${mediaId}`);
  const downloadBytes = Buffer.from(await download.arrayBuffer());
  assert(download.status === 200 && downloadBytes.length > 0 && download.headers.get('content-type')?.startsWith('image/'), 'GET job media file download');

  const thumbnail = await request(`/api/tier1/jobs/${jobId}/media/${mediaId}?thumbnail=true`);
  const thumbnailBytes = Buffer.from(await thumbnail.arrayBuffer());
  assert(thumbnail.status === 200 && thumbnailBytes.length > 0 && thumbnail.headers.get('content-type') === 'image/jpeg', 'GET job media thumbnail');

  const zip = await request(`/api/tier1/jobs/${jobId}/media/download-zip`);
  const zipBytes = Buffer.from(await zip.arrayBuffer());
  assert(zip.status === 200 && zipBytes.length > 22 && zip.headers.get('content-type')?.includes('application/zip'), 'GET job media ZIP download');

  const removed = await request(`/api/tier1/jobs/${jobId}/media/${mediaId}`, { method: 'DELETE' });
  const removedData = await removed.json();
  assert(removed.status === 200 && removedData.success, 'DELETE job media');
  assert(!(await pool.query('SELECT 1 FROM public.job_media WHERE id = $1', [mediaId])).rowCount, 'Deleted media database row removed');

  console.log(`Job media integration passed (${checks} checks).`);
}

main()
  .catch((error) => {
    console.error(`Job media integration failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      if (jobId && companyId) await pool.query('DELETE FROM public.job_media WHERE job_id = $1 AND company_id = $2', [jobId, companyId]);
      if (jobId) await pool.query('DELETE FROM public.jobs WHERE id = $1', [jobId]);
      if (staffId) await pool.query('DELETE FROM public.staff WHERE id = $1', [staffId]);
      if (userId) await pool.query('DELETE FROM public.users WHERE id = $1', [userId]);
      if (companyId) await pool.query('DELETE FROM public.companies WHERE id = $1', [companyId]);
      const resolved = path.resolve(uploadsDir, companyId || '', String(jobId || ''));
      if (jobDir && resolved === path.resolve(jobDir) && resolved.startsWith(path.resolve(uploadsDir) + path.sep)) {
        fs.rmSync(resolved, { recursive: true, force: true });
      }
    } catch (error) {
      console.error(`Job media fixture cleanup failed: ${error.message}`);
      process.exitCode = 1;
    }
    await pool.end();
  });
