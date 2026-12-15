import { defineTool } from "eve/tools";
import { z } from "zod";
import { listBoardNodes } from "@/services/board-item-reads";
import { requireCallerId } from "../lib/caller";

export default defineTool({
  description:
    "List every item on an Oat board with its id, type, title, a short excerpt, and canvas position. Call this first to see what is on the board.",
  inputSchema: z.object({
    boardId: z.string().min(1).describe("The board id from the page context."),
  }),
  label: { start: () => "Reading the board" },
  async execute({ boardId }, ctx) {
    return listBoardNodes(requireCallerId(ctx), boardId);
  },
});
