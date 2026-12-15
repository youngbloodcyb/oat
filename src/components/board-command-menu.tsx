"use client";

import type { Icon } from "@phosphor-icons/react";
import {
  ArrowUpRightIcon,
  MagnifyingGlassIcon,
  SquaresFourIcon,
} from "@phosphor-icons/react";
import { Command as CommandPrimitive } from "cmdk";
import { Popover } from "radix-ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import { nodeIcons } from "@/components/node-icons";
import { SearchButton } from "@/components/search-button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { authClient } from "@/lib/auth-client";
import {
  type BoardSearchResults,
  recentSearchNodes,
  type SearchNode,
  searchNodes,
  searchNodesByBoard,
} from "@/services/search";

import styles from "./board-command-menu.module.css";

const NO_RESULTS: BoardSearchResults = { currentBoard: [], otherBoards: [] };

export type BoardCommandAction = {
  id: string;
  label: string;
  keywords?: string[];
  icon?: Icon;
  shortcut?: string;
  onSelect: () => void;
};

type BoardCommandMenuProps = {
  /** The board being viewed; omit to search every board equally. */
  boardId?: string;
  onSelectNode: (result: SearchNode) => void;
  actions?: BoardCommandAction[];
};

export function BoardCommandMenu({
  boardId,
  onSelectNode,
  actions = [],
}: BoardCommandMenuProps) {
  const [open, setOpen] = useState(false);
  const { data: session } = authClient.useSession();
  const historyKey = session?.user.id
    ? `oat:recent-search:${session.user.id}`
    : null;
  const [recent, setRecent] = useState<SearchNode[] | null>([]);
  useEffect(() => {
    setRecent([]);
    if (!open || !historyKey) return;
    const ids = readHistory(historyKey);
    if (!ids.length) return;
    setRecent(null);
    let cancelled = false;
    recentSearchNodes(ids)
      .then((nodes) => {
        if (!cancelled) setRecent(nodes);
      })
      .catch(() => {
        if (!cancelled) setRecent([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, historyKey]);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<BoardSearchResults>(NO_RESULTS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = useCallback(() => {
    setQuery("");
    setResults(NO_RESULTS);
    setLoading(false);
    setError(null);
    setOpen(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "k" ||
        (!event.metaKey && !event.ctrlKey)
      ) {
        return;
      }
      event.preventDefault();
      if (open) close();
      else setOpen(true);
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [close, open]);

  useEffect(() => {
    const normalizedQuery = query.trim();
    if (!open || !normalizedQuery) return;

    let cancelled = false;

    const timeout = window.setTimeout(() => {
      const request = boardId
        ? searchNodesByBoard({ query: normalizedQuery, boardId, limit: 10 })
        : searchNodes({ query: normalizedQuery, limit: 20 }).then(
            (otherBoards) => ({ currentBoard: [], otherBoards }),
          );
      request
        .then((nextResults) => {
          if (!cancelled) setResults(nextResults);
        })
        .catch(() => {
          if (!cancelled) {
            setResults(NO_RESULTS);
            setError("Node search is unavailable. Please try again.");
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [boardId, open, query]);

  const visibleActions = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return actions;
    return actions.filter((action) =>
      [action.label, ...(action.keywords ?? [])]
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [actions, query]);

  const onQueryChange = (value: string) => {
    setQuery(value);
    setResults(NO_RESULTS);
    setLoading(Boolean(value.trim()));
    setError(null);
  };

  const hasQuery = query.trim().length > 0;
  const resultCount = results.currentBoard.length + results.otherBoards.length;
  const showNodes = hasQuery && !loading && !error && resultCount > 0;

  const selectNode = (result: SearchNode) => {
    if (historyKey) {
      const ids = [
        result.nodeId,
        ...readHistory(historyKey).filter((id) => id !== result.nodeId),
      ];
      try {
        localStorage.setItem(historyKey, JSON.stringify(ids.slice(0, 6)));
      } catch {
        // Storage may be disabled or full.
      }
    }
    close();
    onSelectNode(result);
  };

  return (
    <Popover.Root
      modal
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
    >
      <Popover.Trigger asChild>
        <SearchButton />
      </Popover.Trigger>
      <Popover.Portal>
        <div>
          <div
            aria-hidden="true"
            className="fixed inset-0 z-50 bg-black/45 motion-safe:animate-in motion-safe:fade-in-0"
          />
          <Popover.Content
            align="end"
            sideOffset={-28}
            collisionPadding={6}
            aria-label={boardId ? "Board commands" : "Search boards"}
            className={`${styles.panel} z-50 w-[min(26rem,calc(100vw-1rem))] rounded-xl bg-popover shadow-xl ring-1 ring-foreground/15 outline-none`}
          >
            <Command shouldFilter={false} loop label="Search nodes">
              <div className="flex items-center gap-2 border-b px-2.5 py-2">
                <MagnifyingGlassIcon className="size-4 text-muted-foreground" />
                <CommandPrimitive.Input
                  className="min-w-0 flex-1 text-sm outline-none"
                  value={query}
                  onValueChange={onQueryChange}
                  placeholder={
                    boardId
                      ? "Search nodes or type a command..."
                      : "Search all boards..."
                  }
                />
                <Popover.Close className="rounded border px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted">
                  Esc
                </Popover.Close>
              </div>
              <CommandList
                className="h-[var(--cmdk-list-height)] max-h-[min(24rem,calc(100dvh-5rem))] motion-safe:transition-[height] motion-safe:duration-200"
                aria-busy={hasQuery ? loading : recent === null}
              >
                {!hasQuery && recent && recent.length > 0 && (
                  <CommandGroup heading="Recent">
                    {recent.map((result) => (
                      <NodeResultItem
                        key={result.nodeId}
                        result={result}
                        onSelect={selectNode}
                        inOtherBoard={result.boardId !== boardId}
                      />
                    ))}
                  </CommandGroup>
                )}
                {visibleActions.length > 0 && (
                  <CommandGroup heading="Actions">
                    {visibleActions.map((action) => {
                      const ActionIcon = action.icon;
                      return (
                        <CommandItem
                          key={action.id}
                          value={`action:${action.id}`}
                          onSelect={() => {
                            close();
                            action.onSelect();
                          }}
                        >
                          {ActionIcon && <ActionIcon />}
                          <span>{action.label}</span>
                          {action.shortcut && (
                            <CommandShortcut>{action.shortcut}</CommandShortcut>
                          )}
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                )}

                {visibleActions.length > 0 && showNodes && <CommandSeparator />}

                {!hasQuery &&
                  recent?.length === 0 &&
                  visibleActions.length === 0 && (
                    <div className="py-6 text-center text-xs text-muted-foreground">
                      Start typing to search your nodes.
                    </div>
                  )}

                {(hasQuery ? loading : recent === null) && (
                  <div className="space-y-3 px-3 py-4 motion-safe:animate-pulse">
                    <span className="sr-only">
                      {hasQuery
                        ? "Searching nodes…"
                        : "Loading recent results…"}
                    </span>
                    <div className="h-3 w-2/3 rounded bg-muted" />
                    <div className="h-3 w-1/2 rounded bg-muted" />
                  </div>
                )}

                {hasQuery && !loading && error && (
                  <div className="py-6 text-center text-xs text-destructive">
                    {error}
                  </div>
                )}

                {hasQuery && !loading && !error && resultCount === 0 && (
                  <CommandEmpty>No nodes found.</CommandEmpty>
                )}

                {showNodes && boardId && (
                  <CommandGroup heading="On this board">
                    {results.currentBoard.length === 0 ? (
                      <div className="px-2.5 py-2 text-xs text-muted-foreground">
                        No matches on this board.
                      </div>
                    ) : (
                      results.currentBoard.map((result, index) => (
                        <NodeResultItem
                          key={result.nodeId}
                          relevance={{
                            index,
                            score: result.score,
                            best: results.currentBoard[0].score,
                          }}
                          result={result}
                          onSelect={selectNode}
                        />
                      ))
                    )}
                  </CommandGroup>
                )}

                {showNodes && results.otherBoards.length > 0 && (
                  <>
                    {boardId && <CommandSeparator />}
                    <CommandGroup
                      heading={boardId ? "In other boards" : "Nodes"}
                    >
                      {results.otherBoards.map((result, index) => (
                        <NodeResultItem
                          key={result.nodeId}
                          relevance={{
                            index,
                            score: result.score,
                            best: results.otherBoards[0].score,
                          }}
                          result={result}
                          onSelect={selectNode}
                          inOtherBoard
                        />
                      ))}
                    </CommandGroup>
                  </>
                )}
              </CommandList>
            </Command>
          </Popover.Content>
        </div>
      </Popover.Portal>
    </Popover.Root>
  );
}

function NodeResultItem({
  result,
  onSelect,
  relevance,
  inOtherBoard = false,
}: {
  result: SearchNode;
  onSelect: (result: SearchNode) => void;
  relevance?: { index: number; score: number; best: number };
  inOtherBoard?: boolean;
}) {
  const NodeIcon = nodeIcons[result.type];
  return (
    <CommandItem
      value={`node:${result.nodeId}`}
      onSelect={() => onSelect(result)}
      className="items-center py-2 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:fill-mode-both motion-safe:duration-200 [&>svg:last-child]:hidden"
      style={{ animationDelay: `${Math.min(relevance?.index ?? 0, 5) * 25}ms` }}
    >
      <NodeIcon className="mt-0.5" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{result.title}</span>
        {result.excerpt && (
          <span className="block truncate text-muted-foreground">
            {result.excerpt}
          </span>
        )}
      </span>
      {relevance && (
        <span
          title={`Relevance rank ${relevance.index + 1} in this group`}
          className="h-1 w-8 shrink-0 overflow-hidden rounded-full bg-foreground/10"
        >
          <span className="sr-only">Relevance rank {relevance.index + 1}</span>
          <span
            className="block h-full rounded-full bg-foreground/65"
            style={{
              width: `${relevance.best > 0 ? (100 * relevance.score) / relevance.best : 0}%`,
            }}
          />
        </span>
      )}
      {inOtherBoard && (
        <span
          className="flex max-w-[40%] shrink-0 items-center gap-1 rounded-sm border bg-muted/50 px-1.5 py-0.5 text-[10px] text-muted-foreground"
          title={`Opens ${result.boardName}`}
        >
          <SquaresFourIcon className="size-3 shrink-0" />
          <span className="truncate">{result.boardName}</span>
          <ArrowUpRightIcon className="size-3 shrink-0" />
        </span>
      )}
    </CommandItem>
  );
}

function readHistory(key: string): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(ids)
      ? ids.filter((id) => typeof id === "string").slice(0, 6)
      : [];
  } catch {
    return [];
  }
}
