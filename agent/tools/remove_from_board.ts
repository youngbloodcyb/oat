import { defineTool } from "eve/tools";
import { removeFromBoardSchema } from "@/lib/board-changes";
import { requireBoardAccess } from "@/services/board-access";
import {
  editableNodeOnBoard,
  removeFromBoard,
} from "@/services/board-item-writes";
import { requireCallerId } from "../lib/caller";

export default defineTool({
  description:
    "Delete items from the person's Oat board. The person sees an approval card listing every item and must approve before anything is deleted. Use it only when they ask you to remove something; get ids from the board tools.",
  inputSchema: removeFromBoardSchema,
  // Every call waits for the person. Requests they couldn't carry out (view
  // access, or ids that aren't on this board) are refused before any card.
  approval: async ({ session, toolInput }) => {
    const caller = session.auth.current;
    if (!caller || caller.principalType !== "user" || !toolInput?.boardId) {
      return { type: "denied", reason: "A signed-in Oat user is required." };
    }
    const { boardId, nodeIds = [] } = toolInput;
    try {
      await requireBoardAccess(boardId, caller.principalId, "edit");
    } catch {
      return { type: "denied", reason: "This person can only view the board." };
    }
    for (const nodeId of nodeIds) {
      if (!(await editableNodeOnBoard(nodeId, boardId, caller.principalId))) {
        return {
          type: "denied",
          reason: `No item with id ${nodeId} on this board. Check the ids with the board tools.`,
        };
      }
    }
    return "user-approval";
  },
  label: {
    start: ({ nodeIds }) =>
      `Deleting ${nodeIds.length} item${nodeIds.length === 1 ? "" : "s"} from the board`,
  },
  async execute({ boardId, nodeIds }, ctx) {
    return removeFromBoard(requireCallerId(ctx), boardId, nodeIds);
  },
});
