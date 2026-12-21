import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { databaseUrl } from "../src/db/connection";

type Env = Record<string, string | undefined>;

function connection(value: string | undefined, target: boolean, ca?: string) {
  const parsed = databaseUrl({ DATABASE_URL: value }, true);
  if (!parsed) throw new Error("Set AURORA_DATABASE_URL and NEON_DATABASE_URL");
  const url = new URL(parsed);
  const database = decodeURIComponent(url.pathname.slice(1));
  if (!url.username || !url.password || !/^[\w.-]+$/.test(database)) {
    throw new Error(
      "Supply a user, password and simple database name in each URL",
    );
  }
  if (target && !url.hostname.endsWith(".neon.tech")) {
    throw new Error("Target must be a direct Neon endpoint");
  }
  for (const key of url.searchParams.keys()) {
    if (!["sslmode", "channel_binding"].includes(key)) {
      throw new Error(
        "Only sslmode and channel_binding URL options are supported",
      );
    }
  }
  // Isolate libpq from inherited PGHOSTADDR, PGSERVICE and the other endpoint's secrets.
  return {
    PATH: process.env.PATH,
    PGHOST: url.hostname,
    PGPORT: url.port || "5432",
    PGDATABASE: database,
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGSSLMODE: "verify-full",
    PGSSLROOTCERT: target ? "system" : ca || "system",
    PGCHANNELBINDING: url.searchParams.get("channel_binding") || "prefer",
    PGCONNECT_TIMEOUT: "20",
  };
}

function execute(env: Env, command: string, args: string[], input?: string) {
  const result = spawnSync(command, ["--no-password", ...args], {
    env: { NODE_ENV: process.env.NODE_ENV, ...env },
    input,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    // COPY errors can contain private row data. Report only the failed step.
    throw new Error(
      `${command} failed (${result.error?.message ?? result.status})`,
    );
  }
  return result.stdout.trim();
}

const tables = String.raw`
SELECT format('SELECT %L, count(*) FROM ONLY %I.%I', schemaname || '.' || tablename, schemaname, tablename)
FROM pg_tables
WHERE schemaname NOT IN ('pg_catalog', 'information_schema') AND schemaname !~ '^pg_'
ORDER BY schemaname COLLATE "C", tablename COLLATE "C"
\gexec
`;

export function copyToNeon(env: Env) {
  const source = connection(env.AURORA_DATABASE_URL, false, env.AURORA_CA_FILE);
  const target = connection(env.NEON_DATABASE_URL, true);
  if (source.PGHOST === target.PGHOST) throw new Error("Endpoints must differ");

  const query = (db: Env, sql: string) =>
    execute(db, "psql", ["-XAt", "-v", "ON_ERROR_STOP=1"], sql);
  if (
    query(
      target,
      `SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema' LIMIT 1;`,
    )
  ) {
    throw new Error("Use a fresh empty Neon database");
  }
  const before = query(source, tables);
  if (!/^public\.boards\|\d+$/m.test(before)) {
    throw new Error("Expected an Oat source database");
  }

  const directory = mkdtempSync(join(tmpdir(), "oat-transfer-"));
  const archive = join(directory, "oat.dump");
  try {
    execute(source, "pg_dump", [
      "--format=custom",
      "--no-publications",
      "--no-subscriptions",
      "--file",
      archive,
    ]);
    execute(target, "pg_restore", [
      "--dbname",
      target.PGDATABASE,
      "--single-transaction",
      "--exit-on-error",
      "--no-owner",
      "--no-privileges",
      "--no-tablespaces",
      archive,
    ]);
    if (query(target, tables) !== before) {
      throw new Error(
        "Restored table counts differ. Keep writes paused and do not cut over.",
      );
    }
    console.log("Restored and verified all table counts.");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
