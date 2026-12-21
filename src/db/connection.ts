type DatabaseEnvironment = Record<string, string | undefined>;

export function databaseUrl(env: DatabaseEnvironment, direct = false) {
  const value = (direct && env.DATABASE_URL_UNPOOLED) || env.DATABASE_URL;
  if (!value) return undefined;

  const url = URL.parse(value);
  if (
    !url ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname
  ) {
    throw new Error("Expected a PostgreSQL connection URL");
  }
  if (direct && url.hostname.split(".")[0].endsWith("-pooler")) {
    throw new Error(
      "Set DATABASE_URL_UNPOOLED to the direct Neon connection URL",
    );
  }
  if (url.hostname.endsWith(".neon.tech")) {
    url.searchParams.set("sslmode", "verify-full");
  }
  return url.toString();
}
