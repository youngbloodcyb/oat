import { defineTool } from "eve/tools";
import { z } from "zod";
import { getNode } from "@/services/board-item-reads";
import { requireCallerId } from "../lib/caller";

export default defineTool({
  description:
    "Read one item on an Oat board in full: a text note's contents, a link's URL and preview, an image's alt text, or a PDF's extracted text. Long text is paged; pass `offset` to continue.",
  inputSchema: z.object({
    nodeId: z.string().min(1),
    offset: z.number().int().min(0).optional(),
  }),
  label: { start: () => "Reading an item" },
  async execute({ nodeId, offset = 0 }, ctx) {
    return getNode(requireCallerId(ctx), nodeId, offset);
  },
});
