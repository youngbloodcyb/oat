// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "oat-test-"));
  // Never fall through to real PostgreSQL clients.
  for (const name of ["psql", "pg_dump", "pg_restore"]) {
    writeFileSync(
      join(dir, name),
      `#!/bin/sh
set -eu
test "$PGSSLMODE" = verify-full
test -z "\${PGHOSTADDR:-}"
test -z "\${AURORA_DATABASE_URL:-}"
test -z "\${NEON_DATABASE_URL:-}"
case "$PGHOST" in
  source.example) test "$PGPASSWORD" = "a@b" ;;
  *.neon.tech) test "$PGPASSWORD" = "target" ;;
  *) exit 1 ;;
esac
case "\${0##*/}" in
  psql)
    sql=$(/bin/cat)
    case "$sql" in
      *pg_class*) test "$PGHOST" != source.example
        if [ "$PGDATABASE" = full ]; then echo 1; fi ;;
      *pg_tables*) echo 'public.boards|3'
        if [ "$PGDATABASE" != mismatch ]; then echo 'drizzle.__drizzle_migrations|2'; fi ;;
      *) exit 1 ;;
    esac ;;
  pg_dump)
    test "$PGHOST" = source.example
    for file do :; done
    echo fixture > "$file" ;;
  pg_restore)
    test "$PGHOST" != source.example
    case "$*" in
      *--single-transaction*--no-owner*--no-privileges*) ;;
      *) exit 1 ;;
    esac
    for file do :; done
    test -s "$file"
    test "$PGDATABASE" != fail ;;
esac
`,
      { mode: 0o700 },
    );
  }
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function transfer(
  database: string,
  host = "ep-test.us.neon.tech",
  flags = ["--apply"],
) {
  const result = spawnSync("bun", ["scripts/migrate-aurora.ts", ...flags], {
    encoding: "utf8",
    env: {
      NODE_ENV: "test",
      PATH: `${dir}:${process.env.PATH}`,
      TMPDIR: dir,
      PGHOSTADDR: "ignored",
      AURORA_DATABASE_URL: "postgresql://oat:a%40b@source.example/oat",
      NEON_DATABASE_URL: `postgresql://oat:target@${host}/${database}`,
    },
  });
  expect(
    readdirSync(dir).filter((name) => name.startsWith("oat-transfer-")),
  ).toEqual([]);
  return result;
}

it("requires explicit execution", () => {
  expect(transfer("full", undefined, []).stdout).toContain("--apply");
});

it("copies through an archive with isolated credentials and verifies counts", () => {
  const result = transfer("oat");
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("verified");
});

it.each([
  ["full", undefined, "fresh empty"],
  ["mismatch", undefined, "counts differ"],
  ["fail", undefined, "pg_restore failed"],
  ["oat", "ep-test-pooler.us.neon.tech", "direct Neon"],
  ["oat", "wrong.example", "direct Neon"],
])("stops for %s on %s", (database, host, error) => {
  const result = transfer(database, host);
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain(error);
});
