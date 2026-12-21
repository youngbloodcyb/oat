# Moving Oat from Aurora to Neon

Use a planned write outage. This is a one-time logical copy of one trusted
PostgreSQL database, with no replication of later changes. Rehearse on a
synthetic Oat database first and allow time for two full row counts, the dump,
the restore and index creation.

## Prepare

- Choose an empty Neon database on a compatible PostgreSQL version at least
  as new as Aurora. Check extension compatibility, especially `vector`, and
  available storage. Leave the database untouched, including by Drizzle.
- Use a trusted host with access to both direct endpoints, Bun and PostgreSQL
  client tools (`psql`, `pg_dump`, `pg_restore`) matching the target major
  version, 17 or later for system CA trust. Reserve encrypted temporary storage
  for a full archive containing sensitive user and authentication data.
- Inject the following secrets through the operator environment. Use
  `postgresql://user:password@host:5432/database` with URL-encoded credentials
  and a simple database name. Only `sslmode` and `channel_binding` query options
  are accepted. Both connections enforce `verify-full`.
  - `AURORA_DATABASE_URL` points to the source with read access to every table
    and sequence. For IAM, encode a fresh token as the password immediately
    before execution. It must remain valid until pg_dump connects after counts.
  - `AURORA_CA_FILE` points to the trusted RDS CA bundle if the source CA is
    outside the system trust store.
  - `NEON_DATABASE_URL` points to the direct Neon endpoint with permission to
    create schemas, extensions and objects. The restore role owns the objects.
- Confirm a recoverable Aurora backup and drain all writers, including
  workflows, old deployments, realtime clients and scheduled jobs. Keep both
  databases isolated from application writes through verification.

## Copy and verify

Run `bun run db:copy-to-neon --apply`. Omitting the flag only prints usage.
The command checks the target for existing relations and the source for
`public.boards`. It dumps the schema and data, including sequences, embeddings
and Drizzle history, then restores in one transaction without dropping objects.
Roles, grants, tablespaces and replication configuration need separate review.
Blob objects and Redis stay in their existing services.

The command compares every user table's row count after commit. Equal counts
cannot detect changed values. Check representative boards, auth records,
vector search and migration history separately. If a command fails, stop
cutover. Verification can fail **after** a successful restore. Investigate
privately and retry with a fresh target. The temporary archive is removed on
normal exit or handled failure. Check for leftover `oat-transfer-*` directories
after forced termination.

## Switch and roll back

1. Recreate required grants for the runtime role. Set `DATABASE_URL_UNPOOLED`
   to the direct Neon URL for Drizzle and `DATABASE_URL` to the pooled URL for
   all application and workflow environments. Confirm both point to the same
   branch and database. Apply only pending migrations with `bun run db:migrate`
   after checking the restored history. Refresh statistics with `ANALYZE`.
2. Verify read paths before reopening writes. Until writes resume, roll back
   by restoring the previous environment and restarting every service.
   Unsetting both URLs selects the previous Aurora IAM configuration.
3. Resume writes, test sign-in, board edits and embedding workflows, and
   monitor errors and connection usage. Once Neon accepts writes, pause and
   reconcile those changes before any return to Aurora. Retain the source
   and its access configuration until the rollback window closes.
