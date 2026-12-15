import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/services/shares", () => ({
  addBoardShare: vi.fn(),
  removeBoardShare: vi.fn(),
  updateBoardShare: vi.fn(),
}));

import { isShareShortcut, SharingPopover } from "@/components/sharing-popover";

function renderPopover() {
  render(<SharingPopover boardId="board-a" boardName="Product" members={[]} />);
}

afterEach(cleanup);

describe("isShareShortcut", () => {
  const key = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);

  it("matches ⌥⌘S and Ctrl+Alt+S, even when Option changes the key", () => {
    expect(
      isShareShortcut(
        key({ code: "KeyS", key: "ß", metaKey: true, altKey: true }),
      ),
    ).toBe(true);
    expect(
      isShareShortcut(
        key({ code: "KeyS", key: "s", ctrlKey: true, altKey: true }),
      ),
    ).toBe(true);
  });

  it("ignores neighbouring shortcuts", () => {
    // ⌘S (save), ⌘⇧S (strikethrough / screenshots), ⌥S (typing ß), ⌥⌘K.
    expect(isShareShortcut(key({ code: "KeyS", metaKey: true }))).toBe(false);
    expect(
      isShareShortcut(
        key({ code: "KeyS", metaKey: true, altKey: true, shiftKey: true }),
      ),
    ).toBe(false);
    expect(isShareShortcut(key({ code: "KeyS", altKey: true }))).toBe(false);
    expect(
      isShareShortcut(key({ code: "KeyK", metaKey: true, altKey: true })),
    ).toBe(false);
  });
});

describe("SharingPopover", () => {
  it("toggles open with the keyboard shortcut", async () => {
    renderPopover();
    expect(screen.queryByText("Share Product")).toBeNull();

    fireEvent.keyDown(document, { code: "KeyS", metaKey: true, altKey: true });
    expect(await screen.findByText("Share Product")).toBeTruthy();

    fireEvent.keyDown(document, { code: "KeyS", metaKey: true, altKey: true });
    expect(screen.queryByText("Share Product")).toBeNull();
  });

  it("advertises the shortcut on the trigger", () => {
    renderPopover();
    const trigger = screen.getByRole("button", { name: "Share" });
    expect(trigger.getAttribute("title")).toBe("Share (⌥⌘S)");
    expect(trigger.getAttribute("aria-keyshortcuts")).toContain("Meta+Alt+S");
  });
});
