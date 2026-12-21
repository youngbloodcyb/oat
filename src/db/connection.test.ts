import { expect, it } from "vitest";
import { databaseUrl } from "./connection";

const pooled =
  "postgresql://user:p%40ss@ep-test-pooler.us.neon.tech/oat?sslmode=require&channel_binding=require";
const direct = pooled.replace("-pooler", "");

it("uses the pooled runtime URL and the direct migration URL with TLS", () => {
  const env = { DATABASE_URL: pooled, DATABASE_URL_UNPOOLED: direct };
  expect(databaseUrl(env)).toBe(
    pooled.replace("sslmode=require", "sslmode=verify-full"),
  );
  expect(databaseUrl(env, true)).toBe(
    direct.replace("sslmode=require", "sslmode=verify-full"),
  );
});

it("rejects pooled migrations without exposing credentials", () => {
  expect(() => databaseUrl({ DATABASE_URL: pooled }, true)).toThrow(
    /^Set DATABASE_URL_UNPOOLED to the direct Neon connection URL$/,
  );
});

it("supports direct URLs alone and leaves existing Aurora environments on IAM", () => {
  const local = "postgres://localhost/oat";
  expect(databaseUrl({ DATABASE_URL: local }, true)).toBe(local);
  expect(databaseUrl({})).toBeUndefined();
  expect(databaseUrl({}, true)).toBeUndefined();
});
