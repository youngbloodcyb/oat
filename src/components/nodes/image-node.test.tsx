import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { NodeProps } from "@xyflow/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@xyflow/react", () => ({
  NodeResizeControl: ({ children }: { children?: ReactNode }) => (
    <div data-testid="resize-control">{children}</div>
  ),
}));

vi.mock("@/components/board-permissions", () => ({
  useBoardPermissions: () => ({ canEdit: true }),
}));

import { ImageNode } from "@/components/nodes/image-node";
import { PendingNode } from "@/components/nodes/pending-node";
import {
  clearImageDimensionsCache,
  getCachedImageDimensions,
} from "@/lib/image-size";
import type {
  ImageNode as ImageNodeType,
  PendingNode as PendingNodeType,
} from "@/lib/store";

afterEach(() => {
  cleanup();
  clearImageDimensionsCache();
});

function imageProps(
  src: string,
  alt = "Photo",
  fit?: "cover" | "contain",
): NodeProps<ImageNodeType> {
  return {
    id: "img-1",
    type: "image",
    data: { kind: "image", src, alt, fit },
    selected: false,
    dragging: false,
    zIndex: 1,
    isConnectable: true,
    positionAbsoluteX: 0,
    positionAbsoluteY: 0,
    selectable: true,
    deletable: true,
    draggable: true,
  };
}

function pendingProps(
  overrides: Partial<PendingNodeType["data"]> = {},
): NodeProps<PendingNodeType> {
  return {
    id: "pending:1",
    type: "pending",
    data: {
      kind: "pending",
      boardId: "board-a",
      preview: { kind: "image", src: "blob:preview", alt: "photo.png" },
      phase: "uploading",
      progress: 42,
      onRetry: vi.fn(),
      onRemove: vi.fn(),
      ...overrides,
    },
    selected: false,
    dragging: false,
    zIndex: 1,
    isConnectable: false,
    positionAbsoluteX: 0,
    positionAbsoluteY: 0,
    selectable: true,
    deletable: true,
    draggable: true,
  };
}

describe("PendingNode image rendering", () => {
  it("renders uploading and saving images in NodeShell with no loading chrome", () => {
    const { rerender } = render(<PendingNode {...pendingProps()} />);

    const img = screen.getByAltText("photo.png") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe("blob:preview");
    expect(img.getAttribute("decoding")).toBe("sync");
    expect(img.className).toContain("object-contain");
    expect(screen.getByTestId("resize-control")).toBeTruthy();
    expect(screen.queryByText(/Uploading/)).toBeNull();
    expect(screen.queryByText(/Saving/)).toBeNull();

    rerender(
      <PendingNode {...pendingProps({ phase: "saving", progress: 100 })} />,
    );
    expect(screen.queryByText(/Saving/)).toBeNull();
    expect(screen.getByAltText("photo.png").getAttribute("src")).toBe(
      "blob:preview",
    );
  });

  it("shows the error overlay when an image upload fails", () => {
    render(
      <PendingNode
        {...pendingProps({ phase: "failed", error: "Upload failed" })}
      />,
    );

    expect(screen.getByText("Upload failed")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove" })).toBeTruthy();
  });

  it("keeps loading chrome for non-image pending nodes", () => {
    render(
      <PendingNode
        {...pendingProps({
          preview: { kind: "text", text: "Hello" },
          phase: "saving",
          progress: undefined,
        })}
      />,
    );

    expect(screen.getByText("Saving…")).toBeTruthy();
  });
});

describe("ImageNode blur and decoding", () => {
  it("keeps local blobs sharp on mount and when swapping to a preloaded remote URL", () => {
    const { rerender } = render(<ImageNode {...imageProps("blob:local")} />);

    const img = screen.getByAltText("Photo") as HTMLImageElement;
    expect(img.style.filter).toBe("blur(0px)");
    expect(img.getAttribute("decoding")).toBe("sync");

    rerender(<ImageNode {...imageProps("/api/files/img-1")} />);
    expect(img.style.filter).toBe("blur(0px)");
    expect(img.getAttribute("decoding")).toBeNull();
  });

  it("stays sharp when replacing a remote image with a local blob or data URL", () => {
    const { rerender } = render(
      <ImageNode {...imageProps("/api/files/img-1")} />,
    );

    const img = screen.getByAltText("Photo") as HTMLImageElement;
    expect(img.style.filter).toBe("blur(16px)");

    fireEvent.load(img);
    expect(img.style.filter).toBe("blur(0px)");

    rerender(<ImageNode {...imageProps("blob:cropped")} />);
    expect(img.style.filter).toBe("blur(0px)");

    rerender(<ImageNode {...imageProps("data:image/png;base64,abc")} />);
    expect(img.style.filter).toBe("blur(0px)");
  });

  it("re-blurs when switching from one remote image to another", () => {
    const { rerender } = render(
      <ImageNode {...imageProps("/api/files/img-1")} />,
    );
    const img = screen.getByAltText("Photo") as HTMLImageElement;
    fireEvent.load(img);
    expect(img.style.filter).toBe("blur(0px)");

    rerender(<ImageNode {...imageProps("/api/files/img-2")} />);
    expect(img.style.filter).toBe("blur(16px)");
  });

  it("caches natural dimensions on load and applies the configured fit class", () => {
    const { rerender } = render(
      <ImageNode
        {...imageProps("/api/files/img-fit", "Portrait", "contain")}
      />,
    );
    const img = screen.getByAltText("Portrait") as HTMLImageElement;
    expect(img.className).toContain("object-contain");

    Object.defineProperty(img, "naturalWidth", {
      value: 800,
      configurable: true,
    });
    Object.defineProperty(img, "naturalHeight", {
      value: 1200,
      configurable: true,
    });
    fireEvent.load(img);
    expect(getCachedImageDimensions("/api/files/img-fit")).toEqual({
      width: 800,
      height: 1200,
    });

    rerender(
      <ImageNode {...imageProps("/api/files/img-fit", "Portrait", "cover")} />,
    );
    expect(img.className).toContain("object-cover");
  });
});
