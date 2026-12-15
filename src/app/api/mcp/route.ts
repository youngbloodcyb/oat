import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { getSession } from "@/lib/auth-server";
import { createBoardServer } from "./server";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (
    origin !== null &&
    origin !== new URL(process.env.SITE_URL || request.url).origin
  ) {
    return new Response("Forbidden", { status: 403 });
  }
  const session = await getSession();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });

  // Each POST has its own transport and authenticated caller, including
  // requests from clients that previously initialized on another instance.
  const server = createBoardServer(session.user.id);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
