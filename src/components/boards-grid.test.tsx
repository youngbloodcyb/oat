import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BoardsGrid, BoardsGridSkeleton } from "./boards-grid";

vi.mock("@/services/boards", () => ({
  listBoards: async () => [
    {
      id: "board-a",
      name: "Sketches",
      createdAt: "2026-01-01",
      accessRole: "owner",
    },
  ],
  listBoardPreviews: async () => new Map(),
}));

vi.mock("@/components/board-card-menu", () => ({ BoardCardMenu: () => null }));
vi.mock("@/components/board-preview", () => ({ BoardPreview: () => null }));

afterEach(cleanup);

it("fades in only the loaded grid when motion is allowed", async () => {
  const { rerender } = render(<BoardsGridSkeleton />);
  expect(screen.getByRole("list").className).not.toContain("animate-in");

  rerender(await BoardsGrid());
  const grid = screen.getByRole("list");
  expect(grid.classList.contains("motion-safe:animate-in")).toBe(true);
  expect(grid.classList.contains("motion-safe:fade-in-0")).toBe(true);
  expect(grid.classList.contains("animate-in")).toBe(false);

  rerender(await BoardsGrid());
  expect(screen.getByRole("list")).toBe(grid);
});
