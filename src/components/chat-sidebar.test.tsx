import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ChatSidebar, ChatSidebarTrigger } from "@/components/chat-sidebar";
import { ChatSidebarProvider } from "@/components/chat-sidebar-provider";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/components/chat/board-chat", () => ({ BoardChat: () => null }));
vi.mock("@/components/board-palette", () => ({ BoardPalette: () => null }));

afterEach(() => {
  cleanup();
  localStorage.removeItem("oat:chat-sidebar-open");
});

it("slides desktop chat and resizes the board together on each open", () => {
  const { container } = render(
    <ChatSidebarProvider>
      <ChatSidebarTrigger />
      <ChatSidebar
        boardId="board-1"
        boardName="Test board"
        chat={null}
        palettes={Promise.resolve([])}
      />
    </ChatSidebarProvider>,
  );
  const sidebar = container.querySelector('[data-slot="sidebar"]');
  const gap = container.querySelector('[data-slot="sidebar-gap"]');
  const panel = container.querySelector('[data-slot="sidebar-container"]');

  // The global transition reset overrides normal Tailwind utilities.
  expect(gap?.classList.contains("motion-safe:transition-[width]!")).toBe(true);
  expect(
    panel?.classList.contains("motion-safe:transition-[left,right,width]!"),
  ).toBe(true);
  expect(sidebar?.getAttribute("data-collapsible")).toBe("offcanvas");

  fireEvent.click(screen.getByRole("button", { name: "Chat" }));
  expect(sidebar?.getAttribute("data-collapsible")).toBe("");
  fireEvent.click(screen.getByRole("button", { name: "Close chat" }));
  expect(sidebar?.getAttribute("data-collapsible")).toBe("offcanvas");
  fireEvent.keyDown(window, { key: "b", metaKey: true });
  expect(sidebar?.getAttribute("data-collapsible")).toBe("");
  expect(container.querySelector('[data-slot="sidebar-container"]')).toBe(
    panel,
  );
});
