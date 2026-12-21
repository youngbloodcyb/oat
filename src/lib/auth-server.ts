import { betterAuth } from "better-auth";
import { nextCookies, toNextJsHandler } from "better-auth/next-js";
import { headers } from "next/headers";
import { cache } from "react";
import { authOptions } from "@/lib/auth-options";

export const auth = betterAuth({
  ...authOptions,
  plugins: [nextCookies()],
});

export const handler = toNextJsHandler(auth);

export type Session = Awaited<ReturnType<typeof auth.api.getSession>>;

// Parallel Server Components share one session lookup within this render only.
export const getSession = cache(async () => {
  return auth.api.getSession({ headers: await headers() });
});

export async function requireUser() {
  const session = await getSession();
  if (!session?.user) throw new Error("Unauthorized");
  return session.user;
}
