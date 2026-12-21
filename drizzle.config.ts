import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";
import { auroraToken } from "./src/db/aurora";
import { databaseUrl } from "./src/db/connection";

// drizzle-kit doesn't load Next.js env files on its own.
config({ path: ".env.local", quiet: true });

// `generate`/`up`/`check` never connect to the DB, so skip the RDS IAM token
// (which needs live AWS credentials) when the AWS env vars aren't present.
// DB-connecting commands (migrate/push/introspect/studio) run with creds
// available and get the real connection string.
const directUrl = databaseUrl(process.env, true);
const canSign =
  !directUrl &&
  !!(
    process.env.AWS_REGION &&
    process.env.AWS_ROLE_ARN &&
    process.env.PGHOST &&
    process.env.PGUSER &&
    process.env.PGDATABASE
  );

const token = canSign ? await auroraToken() : "";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./src/db/drizzle",
  dbCredentials: {
    url:
      directUrl ??
      `postgresql://${process.env.PGUSER ?? "postgres"}:${encodeURIComponent(token)}@${process.env.PGHOST ?? "localhost"}:${process.env.PGPORT ?? 5432}/${process.env.PGDATABASE ?? "postgres"}?sslmode=${process.env.PGSSLMODE ?? "require"}`,
  },
});
