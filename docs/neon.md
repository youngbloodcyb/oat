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

## Set up Vercel and go live

### Rehearse on Preview

1. Create a disposable Neon database for synthetic data. Keep the production
   destination empty and separate. In the [Neon console](https://neon.com/docs/connect/connect-from-any-app),
   open **Connect**, select the branch, database and role, and copy the URL
   with **Connection pooling** enabled for the app. Disable pooling for
   the direct migration URL. Keep the TLS options.

   | Variable | Endpoint | Where to set it |
   | --- | --- | --- |
   | `DATABASE_URL` | Pooled (`-pooler` in hostname), runtime role | Vercel app and any separate workflow project |
   | `DATABASE_URL_UNPOOLED` | Direct, migration role | Trusted shell or CI job running Drizzle Kit |

2. Rehearse the copy above using a synthetic Aurora source. For a blank
   preview without a copy, initialize it with `bun run db:migrate` instead.
   In either case, explicitly set the preview `DATABASE_URL_UNPOOLED` in
   the migration shell and verify the destination before running Drizzle.
   Grant the runtime role access to the restored tables and sequences.
3. In **Vercel → Oat → Settings → [Environment Variables](https://vercel.com/docs/environment-variables/managing-environment-variables)**,
   check existing integration or branch overrides. Set `DATABASE_URL` for
   **Preview** scoped to the PR branch. Leave **Production** unchanged.
   Keep secrets server-side. The default build runs no migrations, so
   keep migration credentials and copy inputs off the app deployment.
4. Under **Deployments**, redeploy the PR preview to pick up the new value.
   Sign in with a test account, edit and reload a board, then check search
   and workflow logs. Confirm the edit reached the preview database.

### Cut over Production

1. Preserve the Aurora IAM and PG settings for rollback. Before any production
   deployment of this code, check for an existing `DATABASE_URL`, which takes
   precedence over Aurora. Freeze writes, back up and copy as described above.
   **Do not initialize the production target before the copy.**
2. After verification, set the migration shell's `DATABASE_URL_UNPOOLED` to
   the direct production Neon URL. Check restored Drizzle history, apply
   pending migrations with `bun run db:migrate`, restore runtime grants
   and run `ANALYZE` on Neon.
3. Set the matching pooled `DATABASE_URL` for **Production** in Vercel.
   Deploy the production revision containing this change with the new settings.
   Redeploy separate workers too. Existing deployments retain their old values.
   Keep old writers offline and check known boards and search before reopening.
4. Resume writes, test sign-in, board edits and embedding workflows, and
   monitor errors and connection usage. Retain Aurora until rollback expires.

### Roll back

Before writes resume, restore the previous Vercel settings (remove both
database URLs for Aurora IAM), redeploy all services and verify Aurora reads.
Once Neon accepts writes, pause and reconcile those changes before returning
to Aurora.
