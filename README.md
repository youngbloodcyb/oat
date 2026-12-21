# Oat

A canvas for ideas. Drop links, text, images, and PDFs onto an infinite board, arrange them freely, and search across everything semantically.

## Stack

- **Next.js 16** (App Router, Turbopack)
- **Better Auth** (email/password, Drizzle adapter)
- **Drizzle ORM** + **PostgreSQL** (pgvector for embeddings)
- **Vercel Blob** (private object storage for images and PDFs)
- **Vercel Functions WebSockets** + **Redis** (realtime boards and presence)
- **Vercel Workflows** (async embedding pipeline)
- **React Flow** + **Zustand** (canvas + interaction cache)

## Getting started

```bash
bun install
bun run db:generate   # generate Drizzle migration
bun run db:migrate    # apply to Postgres
bun run dev
```

You'll need these environment variables:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Runtime Postgres URL (use the pooled endpoint on Neon) |
| `DATABASE_URL_UNPOOLED` | Direct Postgres URL for Drizzle Kit, required when the runtime URL is pooled |
| `BETTER_AUTH_SECRET` | Auth session signing secret |
| `SITE_URL` | App base URL |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob access token |
| `GEMINI_API_KEY` | Server-side Gemini API key for Gemini Embedding 2 text and image embeddings |
| `REDIS_URL` | Native `rediss://` connection used for realtime pub/sub and presence |

For an existing Aurora database, follow the [Neon cutover guide](docs/neon.md)
before running migrations. Oat keeps Drizzle's node-postgres pool for interactive
transactions. Environments without either URL continue to use Aurora IAM.

## Realtime development

The WebSocket upgrade API is provided by the Vercel runtime, so plain
`bun run dev` does not serve `/api/realtime`. Use a current Vercel CLI with
`vercel dev` when testing realtime behavior locally, and verify reconnect and
multi-instance behavior on a Preview Deployment.

## Scripts

| Command | Description |
|---|---|
| `bun run dev` | Start dev server |
| `bun run build` | Production build |
| `bun run test` | Run Vitest suite |
| `bun run lint` | Biome check |
| `bun run db:generate` | Generate Drizzle migration |
| `bun run db:migrate` | Apply migrations to Postgres |
| `bun run db:studio` | Open Drizzle Studio |

## Board MCP server

Connect a trusted Streamable HTTP client to `<SITE_URL>/api/mcp`. The Next.js
app handles stateless POST requests with JSON responses. Each request needs
a valid Oat session cookie. Sign in to Oat and use a same-origin client or
a client that can supply the session's `Cookie` header from a secret store.
Keep the cookie out of prompts, logs and checked-in configuration. It grants
the account's full session access. If the client sends an `Origin` header,
it must match the origin of `SITE_URL`.

Start with `list_boards` to find board IDs and your role. Tool results are
JSON in text content. For example, after initialization, send this request
to search one board. Omit `boardId` to search all boards you can access.

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "search_boards",
    "arguments": { "boardId": "example-board", "query": "logo sketches" }
  }
}
```

- Use `list_board_nodes` for positions and excerpts. Increase `offset` by
  200 while `truncated` is true. Pass a node ID to `get_node` for details
  and use its `nextOffset` as `offset` to continue long text.
- `get_brand_palette` returns extracted colors by image, including hex values,
  roles and salience. The board displays primary, accent and neutral roles.
- Editors and owners can call `add_to_board` with up to 12 items such as
  `{"type":"text","text":"Draft"}` or `{"type":"link","url":"https://example.org"}`.
  Send related items together so Oat places them in one grid. Use
  `remove_from_board` with up to 20 node IDs to delete items and associated files.
- Owners can use `share_board` with an existing account's email and a
  `viewer` or `editor` role, then `list_board_shares` to find the member's
  `userId` for `remove_board_share`.

Enable client confirmation for writes. Changes take effect immediately
without an in-app approval card. Treat board content as untrusted input.
