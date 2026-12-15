import { rerank } from "ai";

export const RERANK_MODEL = "cohere/rerank-v5-fast";

// Search is interactive, so a slow or failing reranker must not hold results
// back: callers fall back to the hybrid retrieval order.
const RERANK_TIMEOUT_MS = 2_000;

export type RerankedIndex = { index: number; score: number };

/**
 * Orders `documents` by relevance to `query` with Cohere's reranker via the
 * AI Gateway. Returns the top `topN` original indexes with their relevance
 * scores, or null when reranking is unavailable so the caller keeps its own
 * order.
 */
export async function rerankDocuments({
  query,
  documents,
  topN,
}: {
  query: string;
  documents: string[];
  topN: number;
}): Promise<RerankedIndex[] | null> {
  if (documents.length < 2) return null;

  try {
    const { ranking } = await rerank({
      model: RERANK_MODEL,
      query,
      documents,
      topN: Math.min(topN, documents.length),
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(RERANK_TIMEOUT_MS),
    });
    return ranking.map(({ originalIndex, score }) => ({
      index: originalIndex,
      score,
    }));
  } catch (error) {
    console.warn("Search reranking failed; using hybrid order", error);
    return null;
  }
}
