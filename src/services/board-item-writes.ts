import { eq } from "drizzle-orm";
import { db } from "@/db";
import { boards, type NodeData, type NodeType, nodes } from "@/db/schema";
import {
  type BoardAddition,
  placeAdditions,
  type RemovedNode,
  textToHtml,
} from "@/lib/board-changes";
import { detectFromText } from "@/lib/board-utils";
import { embedNodeSize, parseEmbed } from "@/lib/embed";
import { nodeSearchText, nodeSearchTitle } from "@/lib/node-search";
import { DEFAULT_STYLE } from "@/lib/node-style";
import { requireBoardAccess, requireNodeAccess } from "@/services/board-access";
import { deleteNode, prepareNode } from "@/services/node-writes";

function toNode(item: BoardAddition): { type: NodeType; data: NodeData } {
  if (item.type === "text") {
    return {
      type: "text",
      data: { kind: "text", text: textToHtml(item.text) },
    };
  }
  // Same detection as pasting a URL: a link to a .pdf becomes a PDF node.
  const draft = detectFromText(item.url);
  return draft.kind === "pdf" && "url" in draft
    ? { type: "pdf", data: { kind: "pdf", url: draft.url, name: draft.name } }
    : { type: "link", data: { kind: "link", url: item.url } };
}

function sizeOf(node: { type: NodeType; data: NodeData }) {
  const embed = node.data.kind === "link" ? parseEmbed(node.data.url) : null;
  return embed ? embedNodeSize(embed) : DEFAULT_STYLE[node.type];
}

export async function addToBoard(
  userId: string,
  boardId: string,
  items: BoardAddition[],
) {
  const { board } = await requireBoardAccess(boardId, userId, "edit");
  const prepared = await db.transaction(async (tx) => {
    // Concurrent tool calls must see the previous batch before choosing a grid.
    await tx
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.id, boardId))
      .for("update");
    const existing = await tx
      .select({
        type: nodes.type,
        x: nodes.positionX,
        y: nodes.positionY,
        width: nodes.width,
        height: nodes.height,
        zIndex: nodes.zIndex,
      })
      .from(nodes)
      .where(eq(nodes.boardId, boardId));

    const planned = items.map(toNode);
    const sizes = planned.map(sizeOf);
    const positions = placeAdditions(
      existing.map((n) => ({
        x: n.x,
        y: n.y,
        width: n.width ?? DEFAULT_STYLE[n.type].width,
        height: n.height ?? DEFAULT_STYLE[n.type].height,
      })),
      sizes,
    );
    const zIndex = Math.max(0, ...existing.map((n) => n.zIndex ?? 0)) + 1;

    const batch = planned.map((node, index) =>
      prepareNode(
        {
          userId,
          boardId,
          type: node.type,
          data: node.data,
          position: positions[index],
          style: sizes[index],
          zIndex,
        },
        board.userId,
      ),
    );
    await tx.insert(nodes).values(batch.map((item) => item.row));
    return batch;
  });
  for (const item of prepared) await item.announce();
  return { added: prepared.map((item) => item.node) };
}

/** The node, if the user can edit it and it sits on this board. */
export async function editableNodeOnBoard(
  nodeId: string,
  boardId: string,
  userId: string,
) {
  try {
    const { node } = await requireNodeAccess(nodeId, userId, "edit");
    return node.boardId === boardId ? node : null;
  } catch {
    return null;
  }
}

export async function removeFromBoard(
  userId: string,
  boardId: string,
  nodeIds: string[],
) {
  await requireBoardAccess(boardId, userId, "edit");

  const removed: RemovedNode[] = [];
  // Items someone else deleted while the card waited are skipped, not errors.
  const missing: string[] = [];
  for (const nodeId of new Set(nodeIds)) {
    const node = await editableNodeOnBoard(nodeId, boardId, userId);
    if (!node) {
      missing.push(nodeId);
      continue;
    }
    await deleteNode({ userId, nodeId });
    removed.push({
      id: node.id,
      type: node.type,
      title: nodeSearchTitle(node.data, nodeSearchText(node.data)),
    });
  }
  return { removed, missing };
}
