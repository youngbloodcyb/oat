import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardPreview } from "@/components/board-preview";
import type { BoardPreviewNode } from "@/lib/board-preview";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const textNode: BoardPreviewNode = {
  id: "n1",
  x: 0,
  y: 0,
  width: 200,
  height: 100,
  data: { kind: "text", paragraphs: ["hello world"] },
};

describe("BoardPreview", () => {
  it("blur-fades the preview in when it renders", () => {
    const { container } = render(<BoardPreview nodes={[textNode]} />);
    expect(container.querySelector("svg")?.classList).toContain(
      "animate-node-enter",
    );
  });

  it("renders nothing for an empty board", () => {
    const { container } = render(<BoardPreview nodes={[]} />);
    expect(container.querySelector("svg")).toBeNull();
  });

  it("blur-fades an image in once it has loaded", () => {
    const images: { onload: (() => void) | null }[] = [];
    vi.stubGlobal(
      "Image",
      class {
        onload: (() => void) | null = null;
        src = "";
        constructor() {
          images.push(this);
        }
      },
    );
    const imageNode: BoardPreviewNode = {
      ...textNode,
      id: "n2",
      data: { kind: "image", src: "https://example.test/a.png", fit: "cover" },
    };
    const { container } = render(<BoardPreview nodes={[imageNode]} />);
    expect(container.querySelector("image")).toBeNull();

    act(() => images[0]?.onload?.());
    expect(container.querySelector("image")?.classList).toContain(
      "animate-node-enter",
    );
  });
});
