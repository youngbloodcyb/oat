import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  upload: vi.fn(),
  createNode: vi.fn(),
  updateNode: vi.fn(),
  removeNode: vi.fn(),
  patchImageNode: vi.fn(),
  extractPdfMarkdown: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@vercel/blob/client", () => ({ upload: mocks.upload }));
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () => ({ data: { user: { id: "user-a" } } }),
  },
}));
vi.mock("@/lib/blob", () => ({
  objectKeyFor: () => "user-a/board-a/upload",
}));
vi.mock("@/lib/pdf-parser", () => ({
  extractPdfMarkdown: mocks.extractPdfMarkdown,
}));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));
vi.mock("@/services/nodes", () => ({
  createNode: mocks.createNode,
  duplicateNode: vi.fn(),
  patchImageNode: mocks.patchImageNode,
  removeNode: mocks.removeNode,
  updateNode: mocks.updateNode,
}));

import { useBoardActions } from "@/hooks/use-board-actions";
import { detectFromText } from "@/lib/board-utils";
import {
  cacheImageDimensions,
  clearImageDimensionsCache,
  getCachedImageDimensions,
} from "@/lib/image-size";
import { useBoardStore } from "@/lib/store";
import { MAX_UPLOAD_SIZE_BYTES } from "@/lib/upload-policy";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.clearAllMocks();
  clearImageDimensionsCache();
  useBoardStore.setState({
    nodes: [],
    pendingNodes: [],
    nodesBoardId: "board-a",
    selectedNode: null,
    editingTextNodeId: null,
    croppingImageNodeId: null,
  });
  mocks.extractPdfMarkdown.mockResolvedValue(null);
  mocks.removeNode.mockResolvedValue(undefined);
  mocks.updateNode.mockResolvedValue(undefined);
  mocks.patchImageNode.mockResolvedValue(undefined);
});

describe("addDraft optimistic nodes", () => {
  it("shows text immediately and promotes it after creation", async () => {
    const creation = deferred<string>();
    mocks.createNode.mockReturnValue(creation.promise);
    const { result } = renderHook(() => useBoardActions("board-a"));

    act(() => {
      result.current.addDraft(
        { kind: "text", text: "hello" },
        { x: 12, y: 34 },
      );
    });

    const pending = useBoardStore.getState().pendingNodes[0];
    expect(pending?.data.preview).toEqual({ kind: "text", text: "hello" });
    expect(pending?.data.phase).toBe("saving");
    expect(useBoardStore.getState().nodes).toEqual([]);

    await waitFor(() => expect(mocks.createNode).toHaveBeenCalledOnce());
    act(() => creation.resolve("node-real"));

    await waitFor(() => {
      expect(useBoardStore.getState().pendingNodes).toEqual([]);
      expect(useBoardStore.getState().nodes[0]?.id).toBe("node-real");
    });
  });

  it("keeps the direct GIF source through preview and persistence", async () => {
    const url = "https://example.test/loop.GIF?v=2#original";
    mocks.createNode.mockResolvedValue("gif-node");
    const { result } = renderHook(() => useBoardActions("board-a"));
    act(() => result.current.addDraft(detectFromText(url), { x: 0, y: 0 }));

    const preview = { kind: "image", src: url, alt: "loop.GIF" };
    expect(useBoardStore.getState().pendingNodes[0]?.data.preview).toEqual(
      preview,
    );
    await waitFor(() =>
      expect(useBoardStore.getState().nodes[0]?.data).toMatchObject(preview),
    );
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.createNode).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "image",
        data: { kind: "image", url, alt: "loop.GIF", fit: "contain" },
      }),
    );
  });

  it("defaults uploaded images to fit mode sized to their natural aspect ratio", async () => {
    const close = vi.fn();
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValue({ width: 800, height: 1200, close }),
    );
    const decoded = deferred<void>();
    vi.stubGlobal(
      "Image",
      class {
        src = "";
        decode = () => decoded.promise;
      },
    );
    mocks.upload.mockResolvedValue({ pathname: "user-a/board-a/portrait.png" });
    mocks.createNode.mockResolvedValue("portrait-real");
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:portrait-preview");
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const { result } = renderHook(() => useBoardActions("board-a"));
    const file = new File(["img"], "portrait.png", { type: "image/png" });

    act(() => {
      result.current.addDraft(
        { kind: "image", file, alt: file.name },
        { x: 10, y: 20 },
      );
    });

    await waitFor(() => expect(mocks.createNode).toHaveBeenCalledOnce());
    expect(mocks.createNode).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "image",
        style: { width: 160, height: 240 },
        data: {
          kind: "image",
          objectKey: "user-a/board-a/portrait.png",
          alt: "portrait.png",
          fit: "contain",
        },
      }),
    );
    await waitFor(() => {
      expect(useBoardStore.getState().nodes[0]).toMatchObject({
        id: "portrait-real",
        style: { width: 160, height: 240 },
        data: { fit: "contain" },
      });
    });

    await act(async () => decoded.resolve());
    expect(getCachedImageDimensions("/api/files/portrait-real")).toEqual({
      width: 800,
      height: 1200,
    });
    expect(close).toHaveBeenCalledOnce();

    vi.unstubAllGlobals();
    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
  });

  it("fits a URL-backed GIF after promotion when dimensions resolve late", async () => {
    const url = "https://example.test/wide.gif";
    let triggerLoad: (() => void) | null = null;
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 480;
        naturalHeight = 270;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          triggerLoad = () => this.onload?.();
        }
      },
    );
    mocks.createNode.mockResolvedValue("gif-wide");
    const { result } = renderHook(() => useBoardActions("board-a"));

    act(() => result.current.addDraft(detectFromText(url), { x: 0, y: 0 }));

    await waitFor(() => {
      expect(useBoardStore.getState().nodes[0]?.id).toBe("gif-wide");
    });
    expect(useBoardStore.getState().nodes[0]?.style).toEqual({
      width: 240,
      height: 240,
    });

    await act(async () => {
      triggerLoad?.();
    });

    await waitFor(() => {
      expect(useBoardStore.getState().nodes[0]?.style).toEqual({
        width: 240,
        height: 135,
      });
    });
    expect(mocks.updateNode).toHaveBeenCalledWith(
      expect.objectContaining({
        nodeId: "gif-wide",
        style: { width: 240, height: 135 },
      }),
    );

    vi.unstubAllGlobals();
  });

  it("uses a blob preview and reports file upload progress", async () => {
    const upload = deferred<{ pathname: string }>();
    mocks.upload.mockReturnValue(upload.promise);
    mocks.createNode.mockResolvedValue("image-real");
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:image-preview");
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const { result } = renderHook(() => useBoardActions("board-a"));
    const file = new File(["image"], "photo.png", { type: "image/png" });

    act(() => {
      result.current.addDraft(
        { kind: "image", file, alt: file.name },
        { x: 0, y: 0 },
      );
    });

    expect(useBoardStore.getState().pendingNodes[0]).toMatchObject({
      selectable: true,
      deletable: true,
    });
    expect(useBoardStore.getState().pendingNodes[0]?.data.preview).toEqual({
      kind: "image",
      src: "blob:image-preview",
      alt: "photo.png",
    });
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledOnce());

    const options = mocks.upload.mock.calls[0]?.[2] as {
      onUploadProgress: (event: { percentage: number }) => void;
    };
    act(() => options.onUploadProgress({ percentage: 37 }));
    expect(useBoardStore.getState().pendingNodes[0]?.data.progress).toBe(37);

    const decoded = deferred<void>();
    vi.stubGlobal(
      "Image",
      class {
        src = "";
        decode = () => decoded.promise;
      },
    );

    act(() => upload.resolve({ pathname: "user-a/board-a/photo.png" }));
    await waitFor(() => {
      expect(useBoardStore.getState().nodes[0]?.id).toBe("image-real");
    });
    // The promoted node keeps the local copy until the stored one is ready.
    expect(useBoardStore.getState().nodes[0]?.data).toMatchObject({
      src: "blob:image-preview",
    });
    expect(revokeObjectURL).not.toHaveBeenCalled();

    await act(async () => decoded.resolve());
    expect(useBoardStore.getState().nodes[0]?.data).toMatchObject({
      src: "/api/files/image-real",
    });
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:image-preview");

    vi.unstubAllGlobals();
    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
  });

  it("rejects oversized files immediately without starting an upload", () => {
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:large-preview");
    const { result } = renderHook(() => useBoardActions("board-a"));
    const file = new File([], "large.png", { type: "image/png" });
    Object.defineProperty(file, "size", {
      value: MAX_UPLOAD_SIZE_BYTES + 1,
    });

    act(() => {
      result.current.addDraft(
        { kind: "image", file, alt: file.name },
        { x: 0, y: 0 },
      );
    });

    const pending = useBoardStore.getState().pendingNodes[0];
    expect(pending?.data.phase).toBe("failed");
    expect(pending?.data.error).toBe(
      "large.png is too large. The maximum upload size is 10 MB.",
    );
    expect(pending?.data.onRetry).toBeUndefined();
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.extractPdfMarkdown).not.toHaveBeenCalled();
    expect(mocks.createNode).not.toHaveBeenCalled();
    createObjectURL.mockRestore();
  });

  it("keeps failures visible and retries them in place", async () => {
    mocks.createNode.mockRejectedValueOnce(new Error("Database unavailable"));
    const { result } = renderHook(() => useBoardActions("board-a"));

    act(() => {
      result.current.addDraft(
        { kind: "link", url: "https://example.com" },
        { x: 5, y: 6 },
      );
    });

    await waitFor(() => {
      const pending = useBoardStore.getState().pendingNodes[0];
      expect(pending?.data.phase).toBe("failed");
      expect(pending?.data.error).toBe("Database unavailable");
    });

    mocks.createNode.mockResolvedValueOnce("link-real");
    act(() => {
      useBoardStore.getState().pendingNodes[0]?.data.onRetry?.();
    });

    await waitFor(() => {
      expect(useBoardStore.getState().pendingNodes).toEqual([]);
      expect(useBoardStore.getState().nodes[0]?.id).toBe("link-real");
    });
  });

  it("stores extracted markdown for an uploaded PDF", async () => {
    mocks.upload.mockResolvedValue({ pathname: "user-a/board-a/report.pdf" });
    mocks.extractPdfMarkdown.mockResolvedValue("# Quarterly report");
    mocks.createNode.mockResolvedValue("pdf-real");
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:pdf-preview");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const file = new File(["pdf"], "report.pdf", {
      type: "application/pdf",
    });
    const { result } = renderHook(() => useBoardActions("board-a"));

    act(() => {
      result.current.addDraft(
        { kind: "pdf", file, name: file.name },
        { x: 0, y: 0 },
      );
    });

    await waitFor(() => expect(mocks.createNode).toHaveBeenCalledOnce());
    expect(mocks.extractPdfMarkdown).toHaveBeenCalledWith(file);
    expect(mocks.createNode).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          kind: "pdf",
          objectKey: "user-a/board-a/report.pdf",
          name: "report.pdf",
          markdown: "# Quarterly report",
        },
      }),
    );
    expect(useBoardStore.getState().nodes[0]?.data).toEqual({
      kind: "pdf",
      src: "/api/files/pdf-real",
      name: "report.pdf",
    });
    vi.restoreAllMocks();
  });

  it("keeps an uploaded PDF when parsing fails", async () => {
    mocks.upload.mockResolvedValue({ pathname: "user-a/board-a/report.pdf" });
    mocks.extractPdfMarkdown.mockRejectedValue(new Error("Encrypted PDF"));
    mocks.createNode.mockResolvedValue("pdf-real");
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:pdf-preview");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const file = new File(["pdf"], "report.pdf", {
      type: "application/pdf",
    });
    const { result } = renderHook(() => useBoardActions("board-a"));

    act(() => {
      result.current.addDraft(
        { kind: "pdf", file, name: file.name },
        { x: 0, y: 0 },
      );
    });

    await waitFor(() => expect(mocks.createNode).toHaveBeenCalledOnce());
    expect(mocks.createNode).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          kind: "pdf",
          objectKey: "user-a/board-a/report.pdf",
          name: "report.pdf",
        },
      }),
    );
    expect(consoleError).toHaveBeenCalledWith(
      "pdf parse failed",
      expect.any(Error),
    );
    expect(mocks.toastError).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("does not parse URL-backed PDFs", async () => {
    mocks.createNode.mockResolvedValue("pdf-url");
    const { result } = renderHook(() => useBoardActions("board-a"));

    act(() => {
      result.current.addDraft(
        {
          kind: "pdf",
          url: "https://example.com/report.pdf",
          name: "report.pdf",
        },
        { x: 0, y: 0 },
      );
    });

    await waitFor(() => expect(mocks.createNode).toHaveBeenCalledOnce());
    expect(mocks.extractPdfMarkdown).not.toHaveBeenCalled();
    expect(mocks.createNode).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          kind: "pdf",
          url: "https://example.com/report.pdf",
          name: "report.pdf",
        },
      }),
    );
  });

  it("carries pending image resizes through creation and promotion", async () => {
    const upload = deferred<{ pathname: string }>();
    const creation = deferred<string>();
    const decoded = deferred<void>();
    mocks.upload.mockReturnValue(upload.promise);
    mocks.createNode.mockReturnValue(creation.promise);
    vi.stubGlobal(
      "Image",
      class {
        src = "";
        decode = () => decoded.promise;
      },
    );
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:resized-preview");
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const { result } = renderHook(() => useBoardActions("board-a"));
    const file = new File(["image"], "photo.png", { type: "image/png" });

    act(() => {
      result.current.addDraft(
        { kind: "image", file, alt: file.name },
        { x: 0, y: 0 },
      );
    });

    const pendingId = useBoardStore.getState().pendingNodes[0]?.id ?? "";
    act(() => {
      useBoardStore.getState().onNodesChange([
        {
          id: pendingId,
          type: "dimensions",
          dimensions: { width: 400, height: 300 },
          resizing: true,
          setAttributes: true,
        },
      ]);
    });

    act(() => upload.resolve({ pathname: "user-a/board-a/photo.png" }));
    await waitFor(() => expect(mocks.createNode).toHaveBeenCalledOnce());
    expect(mocks.createNode).toHaveBeenCalledWith(
      expect.objectContaining({ style: { width: 400, height: 300 } }),
    );

    // Resize again while `createNode` is in flight.
    act(() => {
      useBoardStore.getState().onNodesChange([
        {
          id: pendingId,
          type: "dimensions",
          dimensions: { width: 500, height: 375 },
          resizing: false,
          setAttributes: true,
        },
      ]);
    });

    act(() => creation.resolve("image-real"));
    await waitFor(() => {
      expect(useBoardStore.getState().nodes[0]?.id).toBe("image-real");
    });
    expect(useBoardStore.getState().nodes[0]?.style).toEqual({
      width: 500,
      height: 375,
    });
    await waitFor(() => {
      expect(mocks.updateNode).toHaveBeenCalledWith(
        expect.objectContaining({
          nodeId: "image-real",
          style: { width: 500, height: 375 },
        }),
      );
    });

    vi.unstubAllGlobals();
    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
  });

  it("skips createNode when a pending image is deleted before upload finishes", async () => {
    const upload = deferred<{ pathname: string }>();
    mocks.upload.mockReturnValue(upload.promise);
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:deleted-preview");
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const { result } = renderHook(() => useBoardActions("board-a"));
    const file = new File(["image"], "photo.png", { type: "image/png" });

    act(() => {
      result.current.addDraft(
        { kind: "image", file, alt: file.name },
        { x: 0, y: 0 },
      );
    });

    const pendingId = useBoardStore.getState().pendingNodes[0]?.id ?? "";
    act(() => useBoardStore.getState().removePendingNode(pendingId));
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:deleted-preview");

    await act(async () => {
      upload.resolve({ pathname: "user-a/board-a/photo.png" });
      await upload.promise;
    });
    expect(mocks.createNode).not.toHaveBeenCalled();
    expect(useBoardStore.getState().nodes).toEqual([]);

    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
  });

  it("removes the created node if its pending draft was deleted while saving", async () => {
    const creation = deferred<string>();
    mocks.upload.mockResolvedValue({ pathname: "user-a/board-a/photo.png" });
    mocks.createNode.mockReturnValue(creation.promise);
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:saving-deleted");
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const { result } = renderHook(() => useBoardActions("board-a"));
    const file = new File(["image"], "photo.png", { type: "image/png" });

    act(() => {
      result.current.addDraft(
        { kind: "image", file, alt: file.name },
        { x: 0, y: 0 },
      );
    });
    await waitFor(() => expect(mocks.createNode).toHaveBeenCalledOnce());

    const pendingId = useBoardStore.getState().pendingNodes[0]?.id ?? "";
    act(() => useBoardStore.getState().removePendingNode(pendingId));

    act(() => creation.resolve("image-orphan"));
    await waitFor(() => {
      expect(mocks.removeNode).toHaveBeenCalledWith(
        "image-orphan",
        expect.any(String),
      );
    });
    expect(useBoardStore.getState().nodes).toEqual([]);

    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
  });
});

describe("replaceImage", () => {
  it("shows the cropped blob immediately and hands off once preloaded", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1234);
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      blob: async () => new Blob(["cropped"], { type: "image/png" }),
    } as Response);
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:cropped-preview");
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const upload = deferred<{ pathname: string }>();
    const decoded = deferred<void>();
    mocks.upload.mockReturnValue(upload.promise);
    mocks.patchImageNode.mockResolvedValue(undefined);
    vi.stubGlobal(
      "Image",
      class {
        src = "";
        decode = () => decoded.promise;
      },
    );
    useBoardStore.setState({
      nodes: [
        {
          id: "image-1",
          type: "image",
          position: { x: 0, y: 0 },
          data: {
            kind: "image",
            src: "/api/files/image-1",
            alt: "Photo",
          },
        },
      ],
    });
    const { result } = renderHook(() => useBoardActions("board-a"));

    let pendingReplace!: Promise<void>;
    act(() => {
      pendingReplace = result.current.replaceImage(
        "image-1",
        "data:image/png;base64,crop",
      );
    });

    await waitFor(() => {
      expect(useBoardStore.getState().nodes[0]?.data).toEqual({
        kind: "image",
        src: "blob:cropped-preview",
        alt: "Photo",
      });
    });

    await act(async () => {
      upload.resolve({ pathname: "user-a/board-a/crop.png" });
      await pendingReplace;
    });

    expect(mocks.patchImageNode).toHaveBeenCalledWith(
      expect.objectContaining({
        nodeId: "image-1",
        objectKey: "user-a/board-a/crop.png",
        realtimeSourceId: expect.any(String),
      }),
    );
    // Stays on the local blob until the stored image finishes decoding.
    expect(useBoardStore.getState().nodes[0]?.data).toEqual({
      kind: "image",
      src: "blob:cropped-preview",
      alt: "Photo",
    });
    expect(revokeObjectURL).not.toHaveBeenCalled();

    await act(async () => decoded.resolve());
    expect(useBoardStore.getState().nodes[0]?.data).toEqual({
      kind: "image",
      src: "/api/files/image-1?v=1234",
      alt: "Photo",
    });
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:cropped-preview");

    vi.unstubAllGlobals();
    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
  });

  it("reverts to the previous image and revokes the blob when upload fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      blob: async () => new Blob(["cropped"], { type: "image/png" }),
    } as Response);
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:failed-crop");
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    mocks.upload.mockRejectedValueOnce(new Error("Upload failed"));
    useBoardStore.setState({
      nodes: [
        {
          id: "image-1",
          type: "image",
          position: { x: 0, y: 0 },
          data: {
            kind: "image",
            src: "/api/files/image-1",
            alt: "Photo",
          },
        },
      ],
    });
    const { result } = renderHook(() => useBoardActions("board-a"));

    await expect(
      act(() =>
        result.current.replaceImage("image-1", "data:image/png;base64,crop"),
      ),
    ).rejects.toThrow("Upload failed");

    expect(useBoardStore.getState().nodes[0]?.data).toEqual({
      kind: "image",
      src: "/api/files/image-1",
      alt: "Photo",
    });
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:failed-crop");

    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
  });

  it("resizes a Fit-mode node to match the cropped image aspect ratio", async () => {
    vi.spyOn(Date, "now").mockReturnValue(5678);
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      blob: async () => new Blob(["cropped"], { type: "image/png" }),
    } as Response);
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:wide-crop");
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const close = vi.fn();
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValue({ width: 600, height: 300, close }),
    );
    const decoded = deferred<void>();
    vi.stubGlobal(
      "Image",
      class {
        src = "";
        decode = () => decoded.promise;
      },
    );
    mocks.upload.mockResolvedValue({
      pathname: "user-a/board-a/wide-crop.png",
    });
    useBoardStore.setState({
      nodes: [
        {
          id: "image-1",
          type: "image",
          position: { x: 140, y: 100 },
          style: { width: 160, height: 240 },
          data: {
            kind: "image",
            src: "/api/files/image-1",
            alt: "Photo",
            fit: "contain",
          },
        },
      ],
    });
    const { result } = renderHook(() => useBoardActions("board-a"));

    await act(async () => {
      await result.current.replaceImage(
        "image-1",
        "data:image/png;base64,wide-crop",
      );
    });

    // Portrait 160x240 centered at (220, 220) cropped to 2:1 -> 240x120 at (100, 160).
    expect(useBoardStore.getState().nodes[0]).toMatchObject({
      position: { x: 100, y: 160 },
      style: { width: 240, height: 120 },
    });
    expect(mocks.patchImageNode).toHaveBeenCalledWith(
      expect.objectContaining({
        nodeId: "image-1",
        objectKey: "user-a/board-a/wide-crop.png",
        style: { width: 240, height: 120 },
        position: { x: 100, y: 160 },
      }),
    );

    vi.unstubAllGlobals();
    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
  });

  it("keeps a Fill-mode node square when cropped", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      blob: async () => new Blob(["cropped"], { type: "image/png" }),
    } as Response);
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:fill-crop");
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValue({ width: 600, height: 300, close: vi.fn() }),
    );
    const decoded = deferred<void>();
    vi.stubGlobal(
      "Image",
      class {
        src = "";
        decode = () => decoded.promise;
      },
    );
    mocks.upload.mockResolvedValue({
      pathname: "user-a/board-a/fill-crop.png",
    });
    useBoardStore.setState({
      nodes: [
        {
          id: "image-1",
          type: "image",
          position: { x: 100, y: 100 },
          style: { width: 240, height: 240 },
          data: {
            kind: "image",
            src: "/api/files/image-1",
            alt: "Photo",
            fit: "cover",
          },
        },
      ],
    });
    const { result } = renderHook(() => useBoardActions("board-a"));

    await act(async () => {
      await result.current.replaceImage(
        "image-1",
        "data:image/png;base64,fill-crop",
      );
    });

    expect(useBoardStore.getState().nodes[0]).toMatchObject({
      position: { x: 100, y: 100 },
      style: { width: 240, height: 240 },
    });
    expect(mocks.patchImageNode).toHaveBeenCalledWith(
      expect.not.objectContaining({ style: expect.anything() }),
    );

    vi.unstubAllGlobals();
    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
  });
});

describe("setImageFit", () => {
  it("switches a fitted image to a square on Fill and back to its aspect ratio on Fit", () => {
    cacheImageDimensions("/api/files/image-1", { width: 800, height: 1200 });
    useBoardStore.setState({
      nodes: [
        {
          id: "image-1",
          type: "image",
          position: { x: 140, y: 100 },
          style: { width: 160, height: 240 },
          selected: true,
          data: {
            kind: "image",
            src: "/api/files/image-1",
            alt: "Portrait",
            fit: "contain",
          },
        },
      ],
    });
    const { result } = renderHook(() => useBoardActions("board-a"));

    act(() => result.current.setImageFit("image-1", "cover"));

    expect(useBoardStore.getState().nodes[0]).toMatchObject({
      position: { x: 100, y: 100 },
      width: 240,
      height: 240,
      style: { width: 240, height: 240 },
      data: { fit: "cover" },
    });
    expect(mocks.patchImageNode).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodeId: "image-1",
        fit: "cover",
        style: { width: 240, height: 240 },
        position: { x: 100, y: 100 },
      }),
    );

    act(() => result.current.setImageFit("image-1", "contain"));

    expect(useBoardStore.getState().nodes[0]).toMatchObject({
      position: { x: 140, y: 100 },
      width: 160,
      height: 240,
      style: { width: 160, height: 240 },
      data: { fit: "contain" },
    });
    expect(mocks.patchImageNode).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodeId: "image-1",
        fit: "contain",
        style: { width: 160, height: 240 },
        position: { x: 140, y: 100 },
      }),
    );
  });

  it("measures natural dimensions on cache miss and ignores stale async results", async () => {
    let triggerLoad: (() => void) | null = null;
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 1200;
        naturalHeight = 800;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          triggerLoad = () => this.onload?.();
        }
      },
    );
    useBoardStore.setState({
      nodes: [
        {
          id: "image-1",
          type: "image",
          position: { x: 100, y: 100 },
          style: { width: 240, height: 240 },
          data: {
            kind: "image",
            src: "/api/files/image-1",
            alt: "Landscape",
            fit: "cover",
          },
        },
      ],
    });
    const { result } = renderHook(() => useBoardActions("board-a"));

    act(() => result.current.setImageFit("image-1", "contain"));
    expect(useBoardStore.getState().nodes[0]?.data).toMatchObject({
      fit: "contain",
    });

    // User switches back to Fill before the image measurement finishes.
    act(() => result.current.setImageFit("image-1", "cover"));
    await act(async () => {
      triggerLoad?.();
    });

    expect(useBoardStore.getState().nodes[0]).toMatchObject({
      position: { x: 100, y: 100 },
      style: { width: 240, height: 240 },
      data: { fit: "cover" },
    });

    // Switching to Fit now uses the cached measurement immediately.
    act(() => result.current.setImageFit("image-1", "contain"));
    expect(useBoardStore.getState().nodes[0]).toMatchObject({
      position: { x: 100, y: 140 },
      style: { width: 240, height: 160 },
      data: { fit: "contain" },
    });

    vi.unstubAllGlobals();
  });
});
