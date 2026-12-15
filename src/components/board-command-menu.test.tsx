import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  recentSearchNodes: vi.fn(),
  searchNodes: vi.fn(),
  searchNodesByBoard: vi.fn(),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { id: "test-user" } } }) },
}));

vi.mock("@/services/search", () => ({
  recentSearchNodes: mocks.recentSearchNodes,
  searchNodes: mocks.searchNodes,
  searchNodesByBoard: mocks.searchNodesByBoard,
}));

import { BoardCommandMenu } from "@/components/board-command-menu";
import type { NodeSearchResult } from "@/services/search";

const result: NodeSearchResult = {
  nodeId: "node-1",
  boardId: "board-a",
  boardName: "Product",
  type: "text",
  title: "Q4 roadmap",
  excerpt: "Launch milestones and owner notes",
  position: { x: 10, y: 20 },
  score: 0.02,
  matchedBy: { keyword: false, semantic: true },
};

const otherResult: NodeSearchResult = {
  ...result,
  nodeId: "node-2",
  boardId: "board-b",
  boardName: "Research",
  title: "Anthropic revenue",
};

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverMock {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
});

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.recentSearchNodes.mockResolvedValue([]);
  mocks.searchNodesByBoard.mockResolvedValue({
    currentBoard: [result],
    otherBoards: [],
  });
});

afterEach(cleanup);

function renderMenu(
  overrides: Partial<Parameters<typeof BoardCommandMenu>[0]> = {},
) {
  render(
    <BoardCommandMenu
      boardId="board-a"
      onSelectNode={vi.fn()}
      {...overrides}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /Search/ }));
}

function search(
  value: string,
  placeholder = "Search nodes or type a command...",
) {
  const input = screen.getByPlaceholderText(placeholder);
  fireEvent.change(input, { target: { value } });
  return input;
}

describe("BoardCommandMenu", () => {
  it("keeps semantic results visible and selects them from the keyboard", async () => {
    const onSelectNode = vi.fn();
    renderMenu({ onSelectNode });

    const input = search("strategy");

    await waitFor(() => {
      expect(mocks.searchNodesByBoard).toHaveBeenCalledWith({
        query: "strategy",
        boardId: "board-a",
        limit: 10,
      });
      expect(screen.getByText("Q4 roadmap")).toBeTruthy();
    });

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(screen.queryByRole("combobox")).toBeNull();
    expect(onSelectNode).toHaveBeenCalledWith(result);
  });

  it("lists this board's results before results from other boards, labelled with their board", async () => {
    mocks.searchNodesByBoard.mockResolvedValue({
      currentBoard: [result],
      otherBoards: [otherResult],
    });
    renderMenu();
    search("anthropic");

    await waitFor(() => screen.getByText("Anthropic revenue"));

    const headings = screen
      .getAllByText(/On this board|In other boards/)
      .map((el) => el.textContent);
    expect(headings).toEqual(["On this board", "In other boards"]);

    const current = screen.getByText("Q4 roadmap");
    const other = screen.getByText("Anthropic revenue");
    expect(
      current.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByTitle("Opens Research").textContent).toContain(
      "Research",
    );
    expect(screen.queryByTitle("Opens Product")).toBeNull();
  });

  it("says when nothing on this board matches but other boards do", async () => {
    mocks.searchNodesByBoard.mockResolvedValue({
      currentBoard: [],
      otherBoards: [otherResult],
    });
    renderMenu();
    search("anthropic");

    await waitFor(() => screen.getByText("Anthropic revenue"));
    expect(screen.getByText("No matches on this board.")).toBeTruthy();
  });

  it("searches every board when no board is given", async () => {
    mocks.searchNodes.mockResolvedValue([result, otherResult]);
    const onSelectNode = vi.fn();
    renderMenu({ boardId: undefined, onSelectNode });
    search("anthropic", "Search all boards...");

    await waitFor(() => screen.getByText("Anthropic revenue"));

    expect(mocks.searchNodes).toHaveBeenCalledWith({
      query: "anthropic",
      limit: 20,
    });
    expect(mocks.searchNodesByBoard).not.toHaveBeenCalled();
    expect(screen.queryByText("On this board")).toBeNull();
    expect(screen.queryByText("No matches on this board.")).toBeNull();
    expect(screen.getByTitle("Opens Product")).toBeTruthy();
    expect(screen.getByTitle("Opens Research")).toBeTruthy();

    fireEvent.click(screen.getByText("Anthropic revenue"));
    expect(onSelectNode).toHaveBeenCalledWith(otherResult);
  });

  it("opens from the standard command-menu shortcut", () => {
    render(<BoardCommandMenu onSelectNode={vi.fn()} />);

    fireEvent.keyDown(document, { key: "k", metaKey: true });

    expect(screen.getByRole("combobox")).toBe(document.activeElement);
  });

  it("shows selected nodes on reopen", async () => {
    renderMenu();
    search("roadmap");
    fireEvent.click(await screen.findByText("Q4 roadmap"));
    expect(localStorage.getItem("oat:recent-search:test-user")).toBe(
      '["node-1"]',
    );
    mocks.recentSearchNodes.mockResolvedValue([result]);
    fireEvent.click(screen.getByRole("button", { name: /Search/ }));
    await screen.findByText("Recent");
    expect(screen.getByText("Q4 roadmap")).toBeTruthy();
    search("new");
    expect(screen.queryByText("Recent")).toBeNull();
  });

  it("keeps results in search order without displaying relevance indicators", async () => {
    mocks.searchNodes.mockResolvedValue([
      result,
      { ...otherResult, score: 0.01 },
    ]);
    renderMenu({ boardId: undefined });
    search("plans", "Search all boards...");
    await screen.findByText("Anthropic revenue");
    const options = screen.getAllByRole("option");
    expect(options[0].textContent).toContain("Q4 roadmap");
    expect(options[1].textContent).toContain("Anthropic revenue");
    expect(screen.queryByText(/Relevance rank/)).toBeNull();
    expect(screen.queryByTitle(/Relevance rank/)).toBeNull();
  });
});
