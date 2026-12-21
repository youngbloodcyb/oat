import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardNode, PendingNode } from "@/lib/store";
import { nodeSize, useBoardStore } from "@/lib/store";

const persistedNode = (id = "node-1"): BoardNode => ({
  id,
  type: "text",
  position: { x: 10, y: 20 },
  data: { kind: "text", text: "hello" },
});

const pendingNode = (
  boardId = "board-a",
  preview: PendingNode["data"]["preview"] = {
    kind: "text",
    text: "pending",
  },
): PendingNode => ({
  id: "pending:1",
  type: "pending",
  position: { x: 1, y: 2 },
  data: {
    kind: "pending",
    boardId,
    preview,
    phase: "uploading",
    progress: 0,
    onRetry: vi.fn(),
    onRemove: vi.fn(),
  },
});

beforeEach(() => {
  useBoardStore.setState({
    nodes: [],
    pendingNodes: [],
    nodesBoardId: null,
    selectedNode: null,
    editingTextNodeId: null,
    croppingImageNodeId: null,
  });
});

describe("pending board nodes", () => {
  it("survives the initial server snapshot for the same board", () => {
    const pending = pendingNode();
    useBoardStore.getState().addPendingNode(pending);

    useBoardStore.getState().setNodes("board-a", [persistedNode()]);

    expect(useBoardStore.getState().pendingNodes).toEqual([pending]);
    expect(useBoardStore.getState().nodes).toHaveLength(1);
  });

  it("tracks React Flow position changes while pending", () => {
    useBoardStore.getState().addPendingNode(pendingNode());

    useBoardStore.getState().onNodesChange([
      {
        id: "pending:1",
        type: "position",
        position: { x: 30, y: 40 },
        dragging: true,
      },
    ]);

    expect(useBoardStore.getState().pendingNodes[0]?.position).toEqual({
      x: 30,
      y: 40,
    });
  });

  it("atomically promotes a pending node and releases its blob preview", () => {
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    useBoardStore.getState().addPendingNode(
      pendingNode("board-a", {
        kind: "image",
        src: "blob:preview",
        alt: "preview",
      }),
    );

    const promoted = useBoardStore
      .getState()
      .promotePendingNode("pending:1", persistedNode("node-real"));

    expect(promoted).toBe(true);
    expect(useBoardStore.getState().pendingNodes).toEqual([]);
    expect(useBoardStore.getState().nodes.map((node) => node.id)).toEqual([
      "node-real",
    ]);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview");
    revokeObjectURL.mockRestore();
  });

  it("does not duplicate a node already present in a racing server snapshot", () => {
    useBoardStore.getState().addPendingNode(pendingNode());
    useBoardStore.getState().setNodes("board-a", [persistedNode("node-real")]);

    useBoardStore.getState().promotePendingNode("pending:1", {
      ...persistedNode("node-real"),
      position: { x: 50, y: 60 },
    });

    expect(useBoardStore.getState().nodes).toHaveLength(1);
    expect(useBoardStore.getState().nodes[0]?.position).toEqual({
      x: 50,
      y: 60,
    });
  });

  it("clears pending previews when switching boards", () => {
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    useBoardStore.setState({ nodesBoardId: "board-a" });
    useBoardStore.getState().addPendingNode(
      pendingNode("board-a", {
        kind: "pdf",
        src: "blob:pdf-preview",
        name: "notes.pdf",
      }),
    );

    useBoardStore.getState().setNodes("board-b", []);

    expect(useBoardStore.getState().pendingNodes).toEqual([]);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:pdf-preview");
    revokeObjectURL.mockRestore();
  });
});

describe("node selection", () => {
  it("selects exactly one loaded node", () => {
    useBoardStore
      .getState()
      .setNodes("board-a", [
        { ...persistedNode("node-1"), selected: true },
        persistedNode("node-2"),
      ]);
    useBoardStore.getState().addPendingNode({
      ...pendingNode(),
      selected: true,
    });

    const selected = useBoardStore.getState().selectNode("node-2");

    expect(selected).toBe(true);
    expect(
      useBoardStore
        .getState()
        .nodes.filter((node) => node.selected)
        .map((node) => node.id),
    ).toEqual(["node-2"]);
    expect(useBoardStore.getState().pendingNodes[0]?.selected).toBe(false);
    expect(useBoardStore.getState().selectedNode?.id).toBe("node-2");
  });

  it("leaves selection unchanged when the node is not loaded", () => {
    useBoardStore
      .getState()
      .setNodes("board-a", [{ ...persistedNode("node-1"), selected: true }]);

    const selected = useBoardStore.getState().selectNode("missing");

    expect(selected).toBe(false);
    expect(useBoardStore.getState().selectedNode?.id).toBe("node-1");
  });
});

describe("remote node events", () => {
  it("upserts without duplicating and preserves local selection", () => {
    useBoardStore
      .getState()
      .setNodes("board-a", [{ ...persistedNode(), selected: true }]);

    useBoardStore.getState().upsertRemoteNode({
      id: "node-1",
      type: "text",
      position: { x: 80, y: 90 },
      data: { kind: "text", text: "remote" },
    });

    expect(useBoardStore.getState().nodes).toHaveLength(1);
    expect(useBoardStore.getState().nodes[0]).toMatchObject({
      selected: true,
      position: { x: 80, y: 90 },
      data: { kind: "text", text: "remote" },
    });
  });

  it("does not move a node while this client is dragging it", () => {
    useBoardStore
      .getState()
      .setNodes("board-a", [{ ...persistedNode(), dragging: true }]);

    useBoardStore
      .getState()
      .previewRemoteNodePositions([
        { id: "node-1", position: { x: 500, y: 600 } },
      ]);

    expect(useBoardStore.getState().nodes[0]?.position).toEqual({
      x: 10,
      y: 20,
    });
  });

  it("removes remote nodes and closes node-specific UI", () => {
    useBoardStore.getState().setNodes("board-a", [persistedNode()]);
    useBoardStore.setState({
      editingTextNodeId: "node-1",
      croppingImageNodeId: "node-1",
    });

    useBoardStore.getState().removeRemoteNode("node-1");

    expect(useBoardStore.getState()).toMatchObject({
      nodes: [],
      editingTextNodeId: null,
      croppingImageNodeId: null,
    });
  });

  it("preserves local image blob URLs across same-board snapshots and remote updates", () => {
    const localImage: BoardNode = {
      id: "img-1",
      type: "image",
      position: { x: 0, y: 0 },
      data: { kind: "image", src: "blob:local-img", alt: "Photo" },
    };
    useBoardStore.getState().setNodes("board-a", [localImage]);

    useBoardStore.getState().setNodes("board-a", [
      {
        ...localImage,
        data: {
          kind: "image",
          src: "/api/files/img-1",
          alt: "Photo",
          fit: "contain",
        },
      },
    ]);
    expect(useBoardStore.getState().nodes[0]?.data).toEqual({
      kind: "image",
      src: "blob:local-img",
      alt: "Photo",
      fit: "contain",
    });

    useBoardStore.getState().upsertRemoteNode({
      ...localImage,
      position: { x: 25, y: 35 },
      data: {
        kind: "image",
        src: "/api/files/img-1",
        alt: "Photo",
        fit: "cover",
      },
    });
    expect(useBoardStore.getState().nodes[0]).toMatchObject({
      position: { x: 25, y: 35 },
      data: {
        kind: "image",
        src: "blob:local-img",
        alt: "Photo",
        fit: "cover",
      },
    });
  });

  it("revokes local node blob URLs when switching boards or removing a node", () => {
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    useBoardStore.getState().setNodes("board-a", [
      {
        id: "img-1",
        type: "image",
        position: { x: 0, y: 0 },
        data: { kind: "image", src: "blob:img-1", alt: "One" },
      },
      {
        id: "img-2",
        type: "image",
        position: { x: 10, y: 10 },
        data: { kind: "image", src: "blob:img-2", alt: "Two" },
      },
    ]);

    useBoardStore.getState().removeRemoteNode("img-1");
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:img-1");

    useBoardStore.getState().setNodes("board-b", []);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:img-2");
    revokeObjectURL.mockRestore();
  });

  it("preserves pending selection, dragging, and measured state on promotion", () => {
    useBoardStore.getState().addPendingNode({
      ...pendingNode(),
      selected: true,
      dragging: true,
      measured: { width: 320, height: 200 },
    });

    useBoardStore
      .getState()
      .promotePendingNode("pending:1", persistedNode("node-real"));

    expect(useBoardStore.getState().nodes[0]).toMatchObject({
      id: "node-real",
      selected: true,
      dragging: true,
      measured: { width: 320, height: 200 },
    });
    expect(useBoardStore.getState().selectedNode?.id).toBe("node-real");
  });

  it("updates pending node dimensions via resizePendingNode", () => {
    useBoardStore.getState().addPendingNode({
      ...pendingNode(),
      style: { width: 240, height: 240 },
    });

    useBoardStore
      .getState()
      .resizePendingNode("pending:1", { width: 160, height: 240 });

    expect(useBoardStore.getState().pendingNodes[0]).toMatchObject({
      width: 160,
      height: 240,
      style: { width: 160, height: 240 },
    });
  });

  it("updates node layout, data, and selectedNode together via updateNodeLayout", () => {
    const img: BoardNode = {
      id: "img-1",
      type: "image",
      position: { x: 100, y: 100 },
      style: { width: 240, height: 240 },
      selected: true,
      data: { kind: "image", src: "/api/files/img-1", fit: "cover" },
    };
    useBoardStore.getState().setNodes("board-a", [img]);

    useBoardStore.getState().updateNodeLayout("img-1", {
      position: { x: 140, y: 100 },
      style: { width: 160, height: 240 },
      data: { fit: "contain" },
    });

    const updated = useBoardStore.getState().nodes[0];
    expect(updated).toMatchObject({
      position: { x: 140, y: 100 },
      width: 160,
      height: 240,
      style: { width: 160, height: 240 },
      data: { kind: "image", src: "/api/files/img-1", fit: "contain" },
    });
    expect(updated && nodeSize(updated)).toEqual({ width: 160, height: 240 });
    expect(useBoardStore.getState().selectedNode).toEqual(updated);
  });

  it("clears stale local width/height overrides when a remote style update arrives", () => {
    const img: BoardNode = {
      id: "img-1",
      type: "image",
      position: { x: 100, y: 100 },
      width: 300,
      height: 300,
      style: { width: 240, height: 240 },
      measured: { width: 300, height: 300 },
      data: { kind: "image", src: "/api/files/img-1", fit: "cover" },
    };
    useBoardStore.getState().setNodes("board-a", [img]);

    useBoardStore.getState().upsertRemoteNode({
      id: "img-1",
      type: "image",
      position: { x: 150, y: 100 },
      style: { width: 200, height: 300 },
      data: { kind: "image", src: "/api/files/img-1", fit: "contain" },
    });

    const updated = useBoardStore.getState().nodes[0];
    expect(updated?.width).toBeUndefined();
    expect(updated?.height).toBeUndefined();
    expect(updated?.style).toEqual({ width: 200, height: 300 });
    expect(updated && nodeSize(updated)).toEqual({ width: 200, height: 300 });
  });
});
