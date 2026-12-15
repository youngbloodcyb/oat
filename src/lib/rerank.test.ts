import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rerank: vi.fn() }));

vi.mock("ai", () => ({ rerank: mocks.rerank }));

import { RERANK_MODEL, rerankDocuments } from "./rerank";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("rerankDocuments", () => {
  it("asks Cohere for the top documents and returns their indexes", async () => {
    mocks.rerank.mockResolvedValue({
      ranking: [
        { originalIndex: 2, score: 0.91, document: "c" },
        { originalIndex: 0, score: 0.4, document: "a" },
      ],
    });

    await expect(
      rerankDocuments({
        query: "roadmap",
        documents: ["a", "b", "c"],
        topN: 2,
      }),
    ).resolves.toEqual([
      { index: 2, score: 0.91 },
      { index: 0, score: 0.4 },
    ]);
    expect(mocks.rerank).toHaveBeenCalledWith(
      expect.objectContaining({
        model: RERANK_MODEL,
        query: "roadmap",
        documents: ["a", "b", "c"],
        topN: 2,
        maxRetries: 0,
      }),
    );
  });

  it("never asks for more documents than it was given", async () => {
    mocks.rerank.mockResolvedValue({ ranking: [] });

    await rerankDocuments({ query: "q", documents: ["a", "b"], topN: 20 });

    expect(mocks.rerank.mock.calls[0][0].topN).toBe(2);
  });

  it("skips the call when there is nothing to reorder", async () => {
    await expect(
      rerankDocuments({ query: "q", documents: ["only"], topN: 5 }),
    ).resolves.toBeNull();
    expect(mocks.rerank).not.toHaveBeenCalled();
  });

  it("returns null when the gateway call fails", async () => {
    mocks.rerank.mockRejectedValue(new Error("gateway down"));

    await expect(
      rerankDocuments({ query: "q", documents: ["a", "b"], topN: 2 }),
    ).resolves.toBeNull();
  });
});
