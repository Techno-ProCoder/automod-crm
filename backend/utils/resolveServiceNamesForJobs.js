const { query } = require("./pg");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function collectServiceIds(jobs) {
  const ids = new Set();
  for (const job of jobs || []) {
    const svc = job?.services;
    if (!Array.isArray(svc)) continue;
    for (const entry of svc) {
      if (typeof entry === "string" && UUID_RE.test(entry)) {
        ids.add(entry);
      } else if (entry && typeof entry === "object") {
        const id = entry.id || entry.service_id;
        if (id && UUID_RE.test(String(id)) && !entry.name && !entry.service_name) {
          ids.add(String(id));
        }
      }
    }
  }
  return [...ids];
}

function serviceNamesFromStages(stages) {
  if (!Array.isArray(stages)) return [];
  const names = [];
  const seen = new Set();
  for (const stage of stages) {
    const raw = stage?.service_name || stage?.serviceName;
    if (!raw) continue;
    const name = String(raw).trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    names.push(name);
  }
  return names;
}

async function resolveServiceNamesForJobs(jobs, companyId) {
  if (!jobs?.length) return jobs;

  const serviceIds = collectServiceIds(jobs);
  const serviceMap = {};

  if (serviceIds.length > 0) {
    const { data: services, error } = await query(
      `SELECT id, name FROM services WHERE company_id = $1 AND id = ANY($2)`,
      [companyId, serviceIds]
    );

    if (error) {
      console.error("resolveServiceNamesForJobs:", error);
    } else {
      for (const svc of services || []) {
        if (svc?.id && svc?.name) serviceMap[svc.id] = svc.name;
      }
    }
  }

  return jobs.map((job) => {
    const resolvedNames = [];
    const seen = new Set();

    const pushName = (name) => {
      const trimmed = String(name || "").trim();
      if (!trimmed || seen.has(trimmed.toLowerCase())) return;
      seen.add(trimmed.toLowerCase());
      resolvedNames.push(trimmed);
    };

    if (Array.isArray(job.services)) {
      for (const entry of job.services) {
        if (entry && typeof entry === "object") {
          pushName(entry.name || entry.service_name);
          const id = entry.id || entry.service_id;
          if (id && serviceMap[id]) pushName(serviceMap[id]);
        } else if (typeof entry === "string") {
          if (serviceMap[entry]) {
            pushName(serviceMap[entry]);
          } else if (!UUID_RE.test(entry)) {
            pushName(entry);
          }
        }
      }
    }

    if (resolvedNames.length === 0) {
      for (const name of serviceNamesFromStages(job.stages)) pushName(name);
    }

    return {
      ...job,
      service_names: resolvedNames,
    };
  });
}

module.exports = { resolveServiceNamesForJobs };
