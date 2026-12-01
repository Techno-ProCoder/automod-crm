/**
 * Immutable update: map each step of one service in job.services / services_by_category.
 * @param {object} job
 * @param {object} service - service row from job (must have id and/or name)
 * @param {(step: object) => object} mapStep
 */
export function mapStepsInJobForService(job, service, mapStep) {
  if (!job || !service || typeof mapStep !== 'function') return job;
  const sid = service.id;
  const sname = service.name;
  const match = (s) =>
    (sid != null && s?.id != null && String(s.id) === String(sid)) ||
    (sname && s?.name === sname);

  const next = { ...job };

  if (next.services_by_category && Array.isArray(next.category_order)) {
    const nc = { ...next.services_by_category };
    for (const cat of next.category_order) {
      const list = nc[cat];
      if (!Array.isArray(list)) continue;
      nc[cat] = list.map((svc) =>
        match(svc) ? { ...svc, steps: (svc.steps || []).map(mapStep) } : svc
      );
    }
    next.services_by_category = nc;
  }

  if (Array.isArray(next.services)) {
    next.services = next.services.map((svc) =>
      match(svc) ? { ...svc, steps: (svc.steps || []).map(mapStep) } : svc
    );
  }

  return next;
}
