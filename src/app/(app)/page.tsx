import { Suspense } from "react";
import { AppTopbar } from "@/components/app-topbar";
import { BoardsGrid, BoardsGridSkeleton } from "@/components/boards-grid";
import { HomeSearch } from "@/components/home-search";
import { NewBoardButton } from "@/components/new-board-button";
import { UserMenu } from "@/components/user-menu";

// Reuse the signed-in grid on ordinary links back from a board. Keep this
// local to the index so detail navigations still check access on the server.
// Next disallows combining this option with the instant validation export.
export const unstable_dynamicStaleTime = 60;

export default function BoardsPage() {
  return (
    <div className="relative min-h-svh w-full">
      <AppTopbar
        left={
          <h1 className="font-mono text-sm font-medium uppercase">oat.club</h1>
        }
        right={
          <>
            <HomeSearch />
            <NewBoardButton />
            <UserMenu />
          </>
        }
      />
      <main className="mx-auto w-full max-w-5xl p-6 pt-14">
        <Suspense fallback={<BoardsGridSkeleton />}>
          <BoardsGrid />
        </Suspense>
      </main>
    </div>
  );
}
