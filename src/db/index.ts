import { attachDatabasePool } from "@vercel/functions";
import { defineRelations } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { auroraToken } from "./aurora";
import { databaseUrl } from "./connection";
import * as schema from "./schema";

const connectionString = databaseUrl(process.env);
const pool = connectionString
  ? new Pool({ connectionString, max: 1 })
  : new Pool({
      host: process.env.PGHOST,
      port: Number(process.env.PGPORT ?? 5432),
      database: process.env.PGDATABASE,
      user: process.env.PGUSER,
      password: auroraToken,
      ssl: { rejectUnauthorized: true },
      max: 1,
    });
attachDatabasePool(pool);

const relations = defineRelations(schema);

export const db = drizzle({ client: pool, relations });
