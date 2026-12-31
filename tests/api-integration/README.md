# API integration tests

These tests boot the Hono app with a real PostgreSQL database (see `setup.ts` for env defaults).

- Run: `pnpm test:integration` from the repo root (requires Postgres and `DATABASE_URL`).
- CI: `.github/workflows/ci.yml` starts Postgres and runs the same command in shards. `sharding/`
  spreads the files by size.
- Password hashing uses real bcrypt at its lowest cost (`mocks/bcryptjs.ts`).
- Files run in parallel. Each worker uses its own database, derived from `DATABASE_URL`
  (`kaneo_test` becomes `kaneo_w1_test`, `kaneo_w2_test`, …) and created on first use, so the
  database user must be a superuser.

Coverage is intentionally incremental: add new files under this directory for additional routes or behaviors, following existing helpers (`helpers/fixtures.ts`, `helpers/database.ts`, `helpers/auth.ts`).
