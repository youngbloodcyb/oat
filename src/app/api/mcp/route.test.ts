// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  requireBoardAccess: vi.fn(),
  requireNodeAccess: vi.fn(),
  select: vi.fn(),
  transaction: vi.fn(),
  publishDurableBoardEvent: vi.fn(),
  deleteNode: vi.fn(),
  searchNodes: vi.fn(),
  listBoardPalettes: vi.fn(),
  listBoards: vi.fn(),
  listBoardShares: vi.fn(),
  addBoardShare: vi.fn(),
  removeBoardShare: vi.fn(),
}));
vi.mock("@/lib/auth-server", () => mocks);
vi.mock("@/services/board-access", () => mocks);
vi.mock("@/db", () => ({
  db: {
    select: mocks.select,
    transaction: mocks.transaction,
    delete: mocks.deleteNode,
  },
}));
vi.mock("@/lib/realtime-redis", () => mocks);
vi.mock("@workflows/embed", () => ({ workflowEmbedNode: vi.fn() }));
vi.mock("workflow/api", () => ({ start: vi.fn() }));
vi.mock("@/lib/blob", () => ({ nodeObjectKey: vi.fn() }));
vi.mock("@/services/search", () => mocks);
vi.mock("@/services/palettes", () => mocks);
vi.mock("@/services/boards", () => mocks);
vi.mock("@/services/shares", () => mocks);

function rpc(method: string, params: unknown, origin?: string) {
  return POST(
    new Request("https://oat.example/api/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(origin ? { origin } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
}

async function call(name: string, args: unknown) {
  const response = await rpc("tools/call", { name, arguments: args });
  expect(response.status).toBe(200);
  const { result } = await response.json();
  return result;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSession.mockResolvedValue({ user: { id: "caller" } });
});

it("rejects foreign origins and unsigned requests before dispatch", async () => {
  expect((await rpc("tools/list", {}, "https://foreign.example")).status).toBe(
    403,
  );
  expect(mocks.getSession).not.toHaveBeenCalled();
  mocks.getSession.mockResolvedValue(null);
  expect((await rpc("tools/list", {})).status).toBe(401);
});

it("initializes and advertises the tools and schemas on a fresh POST", async () => {
  const init = await rpc("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "fixture", version: "1" },
  });
  expect((await init.json()).result.serverInfo.name).toBe("oat");
  const { result } = await (await rpc("tools/list", {})).json();
  expect(
    result.tools.map((tool: { name: string }) => tool.name).sort(),
  ).toEqual([
    "add_to_board",
    "get_brand_palette",
    "get_node",
    "list_board_nodes",
    "list_board_shares",
    "list_boards",
    "remove_board_share",
    "remove_from_board",
    "search_boards",
    "share_board",
  ]);
  expect(result.tools).toContainEqual(
    expect.objectContaining({
      name: "add_to_board",
      inputSchema: expect.objectContaining({
        required: ["boardId", "items"],
        properties: expect.objectContaining({
          boardId: expect.objectContaining({ type: "string", minLength: 1 }),
          items: expect.objectContaining({
            type: "array",
            minItems: 1,
            maxItems: 12,
          }),
        }),
      }),
    }),
  );
});

it("returns a protocol error for unknown tools", async () => {
  const response = await rpc("tools/call", { name: "missing_tool" });
  expect(await response.json()).toMatchObject({
    id: 1,
    error: { code: -32602 },
  });
});

it("uses the session identity and places new items beyond existing nodes", async () => {
  mocks.requireBoardAccess.mockResolvedValue({ board: { userId: "owner" } });
  const existing = [{ type: "image", x: 40, y: 10, width: 500, height: 400 }];
  type Row = {
    type: string;
    positionX: number;
    positionY: number;
    width: number;
    height: number;
    userId: string;
  };
  const inserted: Row[] = [];
  // Model a board row lock held until transaction completion.
  let available = Promise.resolve();
  mocks.transaction.mockImplementation(async (run) => {
    let release = () => {};
    const lock = async (mode: string) => {
      expect(mode).toBe("update");
      const prior = available;
      available = new Promise<void>((resolve) => {
        release = resolve;
      });
      await prior;
    };
    try {
      return await run({
        select: (fields: Record<string, unknown>) => ({
          from: () => ({
            where: () => ("id" in fields ? { for: lock } : [...existing]),
          }),
        }),
        insert: () => ({
          values: (rows: Row[]) => {
            inserted.push(...rows);
            for (const row of rows)
              existing.push({ ...row, x: row.positionX, y: row.positionY });
          },
        }),
      });
    } finally {
      release();
    }
  });
  const [result, concurrent] = await Promise.all([
    call("add_to_board", {
      boardId: "b",
      userId: "other",
      items: [
        { type: "text", text: "one" },
        { type: "link", url: "https://example.org" },
      ],
    }),
    call("add_to_board", {
      boardId: "b",
      items: [{ type: "text", text: "parallel" }],
    }),
  ]);
  expect(result.isError).toBeFalsy();
  expect(concurrent.isError).toBeFalsy();
  expect(mocks.requireBoardAccess).toHaveBeenCalledWith("b", "caller", "edit");
  expect(inserted).toHaveLength(3);
  expect(mocks.publishDurableBoardEvent).toHaveBeenCalledWith(
    expect.objectContaining({ actorUserId: "caller" }),
  );
  let right = 540;
  for (const row of inserted) {
    expect(row.userId).toBe("owner");
    expect(row.positionX).toBeGreaterThan(right);
    right = row.positionX + row.width;
  }
});

it("rejects invalid additions and unauthorized edits", async () => {
  expect(
    (
      await call("add_to_board", {
        boardId: "b",
        items: [{ type: "link", url: "file:///test" }],
      })
    ).isError,
  ).toBe(true);
  mocks.requireBoardAccess.mockRejectedValue(new Error("Forbidden"));
  expect(
    (await call("remove_from_board", { boardId: "b", nodeIds: ["n"] })).isError,
  ).toBe(true);
  expect(mocks.deleteNode).not.toHaveBeenCalled();
  expect(mocks.transaction).not.toHaveBeenCalled();
});

it("dispatches scoped and unscoped searches and checks access before scoped search", async () => {
  mocks.searchNodes.mockResolvedValue([]);
  await call("search_boards", { query: "type" });
  expect(mocks.searchNodes).toHaveBeenCalledWith({ query: "type" });
  await call("search_boards", { query: "type", boardId: "b" });
  expect(mocks.requireBoardAccess).toHaveBeenCalledWith("b", "caller", "view");
  expect(mocks.searchNodes).toHaveBeenCalledWith({
    query: "type",
    boardId: "b",
  });
  mocks.requireBoardAccess.mockRejectedValue(
    new Error("private database details"),
  );
  const failure = await call("search_boards", {
    query: "type",
    boardId: "private",
  });
  expect(failure.isError).toBe(true);
  expect(JSON.stringify(failure)).not.toContain("private database details");
  expect(mocks.searchNodes).toHaveBeenCalledTimes(2);
});

it("preserves brand roles and image IDs", async () => {
  const palettes = [
    { nodeId: "image", colors: [{ hex: "#abcdef", role: "accent" }] },
  ];
  mocks.listBoardPalettes.mockResolvedValue(palettes);
  const result = await call("get_brand_palette", { boardId: "b" });
  expect(JSON.parse(result.content[0].text)).toEqual(palettes);
});

it("routes grants and revocation through owner-only share actions", async () => {
  const grant = { boardId: "b", email: "member@example.org", role: "viewer" };
  await call("share_board", grant);
  expect(mocks.addBoardShare).toHaveBeenCalledWith(grant);
  expect((await call("share_board", { ...grant, role: "owner" })).isError).toBe(
    true,
  );
  expect(mocks.addBoardShare).toHaveBeenCalledTimes(1);
  const target = { boardId: "b", userId: "member" };
  await call("remove_board_share", target);
  expect(mocks.removeBoardShare).toHaveBeenCalledWith(target);
});
