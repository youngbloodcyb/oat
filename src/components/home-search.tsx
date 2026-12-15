"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { BoardCommandMenu } from "@/components/board-command-menu";
import type { SearchNode } from "@/services/search";

/** Topbar search for the boards page: finds nodes across every board. */
export function HomeSearch() {
  const router = useRouter();

  const onSelectNode = useCallback(
    (result: SearchNode) => {
      router.push(
        `/${encodeURIComponent(result.boardId)}?node=${encodeURIComponent(result.nodeId)}`,
      );
    },
    [router],
  );

  return <BoardCommandMenu onSelectNode={onSelectNode} />;
}
