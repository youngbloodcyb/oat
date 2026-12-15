import { defineTool } from "eve/tools";
import { addToBoardSchema } from "@/lib/board-changes";
import { requireBoardAccess } from "@/services/board-access";
import { addToBoard } from "@/services/board-item-writes";
import { requireCallerId } from "../lib/caller";

export default defineTool({
  description:
    "Add links or text notes to the person's Oat board. The person sees an approval card listing every item and must approve before anything is added. Use it when they ask you to put something on the board.",
  inputSchema: addToBoardSchema,
  // Every call waits for the person. Callers who can only view the board are
  // turned away before they see a card they couldn't act on.
  approval: async ({ session, toolInput }) => {
    const caller = session.auth.current;
    if (!caller || caller.principalType !== "user" || !toolInput?.boardId) {
      return { type: "denied", reason: "A signed-in Oat user is required." };
    }
    try {
      await requireBoardAccess(toolInput.boardId, caller.principalId, "edit");
    } catch {
      return { type: "denied", reason: "This person can only view the board." };
    }
    return "user-approval";
  },
  label: {
    start: ({ items }) =>
      `Adding ${items.length} item${items.length === 1 ? "" : "s"} to the board`,
  },
  async execute({ boardId, items }, ctx) {
    return addToBoard(requireCallerId(ctx), boardId, items);
  },
});
