import { eq } from "drizzle-orm";
import { db } from "@/db";
import { type NodeData, nodes } from "@/db/schema";
import { nodeSearchText, nodeSearchTitle } from "@/lib/node-search";
import { requireBoardAccess, requireNodeAccess } from "@/services/board-access";

const MAX_NODES = 200;
const EXCERPT_CHARS = 200;

export async function listBoardNodes(
  userId: string,
  boardId: string,
  offset = 0,
) {
  const { board } = await requireBoardAccess(boardId, userId, "view");

  const query = db
    .select()
    .from(nodes)
    .where(eq(nodes.boardId, boardId))
    .orderBy(nodes.positionY, nodes.positionX, nodes.id)
    .limit(MAX_NODES + 1);
  const rows = await (offset ? query.offset(offset) : query);

  return {
    board: { id: board.id, name: board.name },
    truncated: rows.length > MAX_NODES,
    nodes: rows.slice(0, MAX_NODES).map((node) => {
      const text = nodeSearchText(node.data);
      return {
        id: node.id,
        type: node.type,
        title: nodeSearchTitle(node.data, text),
        excerpt: text.slice(0, EXCERPT_CHARS),
        position: { x: node.positionX, y: node.positionY },
      };
    }),
  };
}

const PAGE_CHARS = 20_000;

function nodeContent(data: NodeData) {
  switch (data.kind) {
    case "text":
      return { text: nodeSearchText(data) };
    case "link":
      return {
        url: data.url,
        title: data.og?.title,
        description: data.og?.description,
        siteName: data.og?.siteName,
        text: "",
      };
    case "image":
      return { alt: data.alt, text: "" };
    case "pdf":
      return { name: data.name, text: data.markdown ?? "" };
  }
}

export async function getNode(userId: string, nodeId: string, offset = 0) {
  const { node } = await requireNodeAccess(nodeId, userId, "view");

  const { text, ...details } = nodeContent(node.data);
  const end = offset + PAGE_CHARS;
  return {
    id: node.id,
    boardId: node.boardId,
    type: node.type,
    ...details,
    text: text.slice(offset, end),
    totalChars: text.length,
    nextOffset: end < text.length ? end : null,
  };
}
