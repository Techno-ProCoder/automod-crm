# Postgres Migration Status

**Last updated:** 2026-07-15  
**Approach:** Full rewrite to direct Postgres via `pg` Pool + `utils/pg.js` helpers (no Supabase client, no PostgREST adapter).

---

## Current architecture

```
Backend Express  →  utils/pg.js (query / queryOne / insert / updateOne / …)
                 →  db.js Pool (DATABASE_URL)
                 →  VM Postgres crm_mywork
```

## Done

- [x] `db.js` — Postgres-only (`DATABASE_URL` required)
- [x] `utils/pg.js` — shared helpers; `update`/`updateOne` auto-offset WHERE placeholders
- [x] All controllers under `controllers/` — **0** `supabase` references
- [x] Auth middleware + core utils migrated
- [x] Scripts use `utils/pg` / `db` pool
- [x] `@supabase/supabase-js` removed from `package.json`
- [x] Deleted one-shot migrate scripts + `utils/supabaseFetch.js`
- [x] Fixed broken hybrids in `tier5/jobsController.js` (`getJobSummary`, `completeJob`, SQL `$` placeholders)
- [x] Fixed same SQL placeholder bug in `tier4/jobsController.js`

## Env

```env
DATABASE_URL=postgresql://crm_user:...@HOST:5432/crm_mywork
```

- On VM: use `localhost` / `127.0.0.1`
- From Windows PC: use VM **public IP**
- `SUPABASE_*` keys are unused by the backend now (safe to remove from production `.env`)

## Smoke test checklist

| # | Flow | Status |
|---|------|--------|
| 1 | Login / JWT | ☐ |
| 2 | Jobs list + create | ☐ |
| 3 | Tier 4/5 my jobs (start/complete step) | ☐ |
| 4 | Attendance | ☐ |
| 5 | Invoices + billing | ☐ |
| 6 | Purchase orders | ☐ |
| 7 | Stock / SKUs | ☐ |
| 8 | Notifications / messages | ☐ |

## Notes / leftover naming only

These are **not** Supabase clients — only leftover parameter/export names:

- `utils/jobStageStepHelpers.js` — unused `_db` / `supabaseClient` args (ignored; uses `pg` inside)
- `utils/followupsInsert.js` — export name `supabaseFollowupsInsert` (pg underneath)
- `utils/franchiseScope.js` — `scopeQuery()` is legacy Supabase-style; SQL code uses `appendSqlLocationScope`

## Next

1. Point backend `.env` `DATABASE_URL` at VM Postgres
2. Restart backend and run smoke tests
3. Remove unused `SUPABASE_*` from `.env` after tests pass
