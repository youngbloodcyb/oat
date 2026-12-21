import { upload as uploadBlob } from "@vercel/blob/client";
import type { XYPosition } from "@xyflow/react";
import { useCallback, useRef } from "react";
import { toast } from "sonner";
import type { NodeData, NodeType } from "@/db/schema";
import { authClient } from "@/lib/auth-client";
import { objectKeyFor } from "@/lib/blob";
import type { NodeDraft } from "@/lib/board-utils";
import { embedNodeSize, parseEmbed } from "@/lib/embed";
import {
  copyCachedImageDimensions,
  deleteCachedImageDimensions,
  fillImageSize,
  fitImageSize,
  getCachedImageDimensions,
  measureImageSize,
  recenterPosition,
} from "@/lib/image-size";
import { extractPdfMarkdown } from "@/lib/pdf-parser";
import { getRealtimeClientId } from "@/lib/realtime-client-id";
import {
  type BoardNode,
  DEFAULT_STYLE,
  nodeSize,
  type PendingNode,
  type PendingNodePreview,
  toClientNodeData,
  useBoardStore,
} from "@/lib/store";
import { uploadSizeError } from "@/lib/upload-policy";
import {
  createNode,
  duplicateNode as duplicateNodeAction,
  patchImageNode,
  removeNode as removeNodeAction,
  updateNode,
} from "@/services/nodes";

/** Add a freshly created node to the local store so it shows immediately. */
function addNodeLocal(node: BoardNode) {
  useBoardStore.getState().upsertRemoteNode(node);
}

function pendingPreview(draft: NodeDraft): PendingNodePreview {
  switch (draft.kind) {
    case "link":
      return { kind: "link", url: draft.url };
    case "text":
      return { kind: "text", text: draft.text };
    case "image":
      return {
        kind: "image",
        src: "file" in draft ? URL.createObjectURL(draft.file) : draft.url,
        alt: draft.alt,
      };
    case "pdf":
      return "file" in draft
        ? {
            kind: "pdf",
            src: URL.createObjectURL(draft.file),
            name: draft.name,
          }
        : { kind: "pdf", src: draft.url, name: draft.name };
  }
}

/** Starting size for a draft's node: a link that plays inline fits its player. */
function draftStyle(draft: NodeDraft): { width: number; height: number } {
  const embed = draft.kind === "link" ? parseEmbed(draft.url) : null;
  return embed ? embedNodeSize(embed) : DEFAULT_STYLE[draft.kind];
}

/** A stacking order above every node on the board. */
function frontZIndex(): number {
  return (
    Math.max(0, ...useBoardStore.getState().nodes.map((n) => n.zIndex ?? 0)) + 1
  );
}

const isFileDraft = (
  draft: NodeDraft,
): draft is Extract<NodeDraft, { file: File }> => "file" in draft;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Couldn't add node";
}

/** Resolves once `src` is fetched and decoded, so swapping to it won't flash. */
async function preloadImage(src: string): Promise<void> {
  const img = new Image();
  img.src = src;
  await img.decode();
}

/**
 * Point a freshly promoted image node from its local blob URL to the stored
 * copy once that's ready, then free the blob. If the node has since moved on
 * (cropped, removed), only the blob is freed.
 */
async function handOffLocalImage(
  nodeId: string,
  localSrc: string,
  remoteSrc: string,
) {
  try {
    await preloadImage(remoteSrc);
  } catch (error) {
    // The local copy still renders fine; the stored one loads next visit.
    console.error("image preload failed", error);
    return;
  }
  const node = useBoardStore.getState().nodes.find((n) => n.id === nodeId);
  if (node?.data.kind === "image" && node.data.src === localSrc) {
    copyCachedImageDimensions(localSrc, remoteSrc);
    useBoardStore.getState().updateNodeData(nodeId, { src: remoteSrc });
  }
  deleteCachedImageDimensions(localSrc);
  URL.revokeObjectURL(localSrc);
}

type NodeDimensions = { width: number; height: number };

function positionsMatch(a: XYPosition, b: XYPosition): boolean {
  return a.x === b.x && a.y === b.y;
}

function sizesMatch(a: NodeDimensions, b: NodeDimensions): boolean {
  return a.width === b.width && a.height === b.height;
}

function pendingSize(
  node: PendingNode,
  fallback: NodeDimensions,
): NodeDimensions {
  const style = node.style as { width?: unknown; height?: unknown } | undefined;
  const styleWidth = typeof style?.width === "number" ? style.width : undefined;
  const styleHeight =
    typeof style?.height === "number" ? style.height : undefined;
  return {
    width: node.width ?? styleWidth ?? fallback.width,
    height: node.height ?? styleHeight ?? fallback.height,
  };
}

/**
 * Standalone data-only update, for nodes that edit their own payload (e.g. a
 * link node backfilling OG metadata) and don't have a board id in scope.
 */
export function useUpdateNodeData() {
  return useCallback((nodeId: string, data: NodeData) => {
    updateNode({
      nodeId,
      data,
      realtimeSourceId: getRealtimeClientId(),
    }).catch((e) => console.error("node update failed", e));
  }, []);
}

/**
 * Write actions for a board. All node mutations funnel through here so the
 * upload-then-create flow and optimistic cache updates live in one place.
 */
export function useBoardActions(boardId: string) {
  const { data: session } = authClient.useSession();
  const userId = session?.user?.id;
  const processingPendingIds = useRef(new Set<string>());
  const fitRequestVersions = useRef(new Map<string, number>());

  const uploadFile = useCallback(
    async (
      file: File,
      onProgress?: (percentage: number) => void,
    ): Promise<string> => {
      if (!userId) throw new Error("Not signed in");
      const sizeError = uploadSizeError(file);
      if (sizeError) throw new Error(sizeError);
      const pathname = objectKeyFor(userId, boardId);
      const { pathname: stored } = await uploadBlob(pathname, file, {
        access: "private",
        handleUploadUrl: "/api/blob/upload",
        clientPayload: boardId,
        contentType: file.type,
        onUploadProgress: ({ percentage }) => onProgress?.(percentage),
      });
      return stored;
    },
    [userId, boardId],
  );

  // Turn a detected draft into the stored node data, uploading files first.
  const draftToData = useCallback(
    async (
      draft: NodeDraft,
      onProgress?: (percentage: number) => void,
    ): Promise<NodeData> => {
      switch (draft.kind) {
        case "link":
          return { kind: "link", url: draft.url };
        case "text":
          return { kind: "text", text: draft.text };
        case "image":
          if ("url" in draft) return { ...draft, fit: "contain" };
          return {
            kind: "image",
            objectKey: await uploadFile(draft.file, onProgress),
            alt: draft.alt,
            fit: "contain",
          };
        case "pdf": {
          if (!("file" in draft)) {
            return { kind: "pdf", url: draft.url, name: draft.name };
          }
          const [objectKey, markdown] = await Promise.all([
            uploadFile(draft.file, onProgress),
            extractPdfMarkdown(draft.file).catch((error) => {
              console.error("pdf parse failed", error);
              return null;
            }),
          ]);
          return {
            kind: "pdf",
            objectKey,
            name: draft.name,
            ...(markdown ? { markdown } : {}),
          };
        }
      }
    },
    [uploadFile],
  );

  const processPendingDraft = useCallback(
    async (pendingId: string, draft: NodeDraft) => {
      if (processingPendingIds.current.has(pendingId)) return;
      const initialPending = useBoardStore
        .getState()
        .pendingNodes.find((node) => node.id === pendingId);
      if (!initialPending) return;

      processingPendingIds.current.add(pendingId);
      const fileBacked = isFileDraft(draft);
      const initialStyle = draftStyle(draft);
      let promotedNodeId: string | null = null;
      useBoardStore.getState().updatePendingNode(pendingId, {
        phase: fileBacked ? "uploading" : "saving",
        progress: fileBacked ? 0 : undefined,
        error: undefined,
      });

      // Fit newly dropped/pasted images to their natural aspect ratio instead
      // of leaving them inside a square frame. Local raster files resolve via
      // createImageBitmap in a few milliseconds; remote URLs (e.g. GIFs) fit
      // as soon as they finish loading, even if the node was already promoted.
      const fitMeasurement =
        draft.kind === "image" && initialPending.data.preview.kind === "image"
          ? measureImageSize(
              initialPending.data.preview.src,
              "file" in draft ? draft.file : undefined,
            ).then((natural) => {
              if (!natural) return;
              const fitted = fitImageSize(natural, initialStyle.width);
              const state = useBoardStore.getState();
              if (promotedNodeId === null) {
                const pending = state.pendingNodes.find(
                  (node) => node.id === pendingId,
                );
                if (!pending) return;
                if (
                  !sizesMatch(pendingSize(pending, initialStyle), initialStyle)
                ) {
                  return;
                }
                state.resizePendingNode(pendingId, fitted);
                return;
              }
              const promotedNode = state.nodes.find(
                (node) => node.id === promotedNodeId,
              );
              if (
                !promotedNode ||
                promotedNode.data.kind !== "image" ||
                promotedNode.data.fit !== "contain"
              ) {
                return;
              }
              if (!sizesMatch(nodeSize(promotedNode), initialStyle)) return;
              if (sizesMatch(fitted, initialStyle)) return;
              state.updateNodeLayout(promotedNodeId, { style: fitted });
              updateNode({
                nodeId: promotedNodeId,
                style: fitted,
                realtimeSourceId: getRealtimeClientId(),
              }).catch((error) => console.error("node resize failed", error));
            })
          : null;

      const waitForFastFit =
        fitMeasurement !== null &&
        fileBacked &&
        draft.kind === "image" &&
        typeof createImageBitmap === "function" &&
        draft.file.type !== "image/svg+xml";

      try {
        const [data] = await Promise.all([
          draftToData(draft, (percentage) => {
            useBoardStore.getState().updatePendingNode(pendingId, {
              progress: percentage,
            });
          }),
          waitForFastFit ? fitMeasurement : null,
        ]);
        const stateBeforeCreate = useBoardStore.getState();
        const currentBeforeCreate = stateBeforeCreate.pendingNodes.find(
          (node) => node.id === pendingId,
        );
        // Skip persisting if the user deleted the pending node on this board
        // before the upload finished.
        if (
          !currentBeforeCreate &&
          stateBeforeCreate.nodesBoardId === boardId
        ) {
          return;
        }
        stateBeforeCreate.updatePendingNode(pendingId, {
          phase: "saving",
          progress: fileBacked ? 100 : undefined,
        });

        const beforeCreate = currentBeforeCreate ?? initialPending;
        const beforeCreateStyle = pendingSize(beforeCreate, initialStyle);
        // New nodes go on top of everything already on the board.
        const zIndex = frontZIndex();
        const nodeId = await createNode({
          boardId,
          type: draft.kind as NodeType,
          position: beforeCreate.position,
          data,
          style: beforeCreateStyle,
          zIndex,
          realtimeSourceId: getRealtimeClientId(),
        });

        const latest = useBoardStore
          .getState()
          .pendingNodes.find((node) => node.id === pendingId);
        const finalPosition = latest?.position ?? beforeCreate.position;
        const finalStyle = latest
          ? pendingSize(latest, beforeCreateStyle)
          : beforeCreateStyle;
        const clientData = toClientNodeData(data, nodeId);
        // Keep showing the pasted image's local copy so the node doesn't
        // re-download what the browser already has; swap once it's cached.
        const localSrc =
          fileBacked &&
          clientData.kind === "image" &&
          latest?.data.preview.kind === "image"
            ? latest.data.preview.src
            : null;
        const promoted = useBoardStore
          .getState()
          .promotePendingNode(pendingId, {
            id: nodeId,
            type: draft.kind as NodeType,
            position: finalPosition,
            data:
              localSrc && clientData.kind === "image"
                ? { ...clientData, src: localSrc }
                : clientData,
            style: finalStyle,
            zIndex,
          } as BoardNode);
        if (!promoted) {
          // Removed while `createNode` was in flight on this board — remove the
          // server row so the deleted image doesn't reappear on reload.
          if (useBoardStore.getState().nodesBoardId === boardId) {
            removeNodeAction(nodeId, getRealtimeClientId()).catch((error) =>
              console.error("node remove failed", error),
            );
          }
          return;
        }
        promotedNodeId = nodeId;
        if (localSrc && clientData.kind === "image") {
          void handOffLocalImage(nodeId, localSrc, clientData.src);
        }

        const moved = !positionsMatch(finalPosition, beforeCreate.position);
        const resized = !sizesMatch(finalStyle, beforeCreateStyle);
        if (moved || resized) {
          updateNode({
            nodeId,
            ...(moved ? { position: finalPosition } : {}),
            ...(resized ? { style: finalStyle } : {}),
            realtimeSourceId: getRealtimeClientId(),
          }).catch((error) => console.error("node update failed", error));
        }
      } catch (error) {
        const pendingStillVisible = useBoardStore
          .getState()
          .pendingNodes.some((node) => node.id === pendingId);
        if (pendingStillVisible) {
          const message = errorMessage(error);
          useBoardStore.getState().updatePendingNode(pendingId, {
            phase: "failed",
            error: message,
          });
          toast.error(message);
        }
      } finally {
        processingPendingIds.current.delete(pendingId);
      }
    },
    [boardId, draftToData],
  );

  const addDraft = useCallback(
    (draft: NodeDraft, position: XYPosition) => {
      const pendingId = `pending:${crypto.randomUUID()}`;
      const validationError = isFileDraft(draft)
        ? uploadSizeError(draft.file)
        : null;
      const isImage = draft.kind === "image";
      const node: PendingNode = {
        id: pendingId,
        type: "pending",
        position,
        data: {
          kind: "pending",
          boardId,
          preview: pendingPreview(draft),
          phase: validationError
            ? "failed"
            : isFileDraft(draft)
              ? "uploading"
              : "saving",
          progress: isFileDraft(draft) ? 0 : undefined,
          error: validationError ?? undefined,
          onRetry: validationError
            ? undefined
            : () => {
                void processPendingDraft(pendingId, draft);
              },
          onRemove: () => {
            useBoardStore.getState().removePendingNode(pendingId);
          },
        },
        style: draftStyle(draft),
        zIndex: frontZIndex(),
        selectable: isImage,
        deletable: isImage,
      };
      useBoardStore.getState().addPendingNode(node);
      if (!validationError) void processPendingDraft(pendingId, draft);
    },
    [boardId, processPendingDraft],
  );

  const moveNode = useCallback((nodeId: string, position: XYPosition) => {
    updateNode({
      nodeId,
      position,
      realtimeSourceId: getRealtimeClientId(),
    }).catch((e) => console.error("node move failed", e));
  }, []);

  const removeNode = useCallback((nodeId: string) => {
    useBoardStore.getState().removeRemoteNode(nodeId);
    removeNodeAction(nodeId, getRealtimeClientId()).catch((e) =>
      console.error("node remove failed", e),
    );
  }, []);

  const setNodeData = useCallback((nodeId: string, data: NodeData) => {
    updateNode({
      nodeId,
      data,
      realtimeSourceId: getRealtimeClientId(),
    }).catch((e) => console.error("node update failed", e));
  }, []);

  const resizeNode = useCallback(
    (
      nodeId: string,
      style: { width: number; height: number },
      position?: XYPosition,
    ) => {
      updateNode({
        nodeId,
        style,
        position,
        realtimeSourceId: getRealtimeClientId(),
      }).catch((e) => console.error("node resize failed", e));
    },
    [],
  );

  const duplicateNode = useCallback(
    async (node: BoardNode) => {
      try {
        const nodeId = await duplicateNodeAction({
          nodeId: node.id,
          boardId,
          position: { x: node.position.x + 24, y: node.position.y + 24 },
          style: nodeSize(node),
          realtimeSourceId: getRealtimeClientId(),
        });
        addNodeLocal({
          ...node,
          id: nodeId,
          position: { x: node.position.x + 24, y: node.position.y + 24 },
          selected: false,
        });
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Couldn't duplicate node",
        );
      }
    },
    [boardId],
  );

  const bringToFront = useCallback((node: BoardNode) => {
    const nextZ = frontZIndex();
    useBoardStore.setState((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === node.id ? { ...n, zIndex: nextZ } : n,
      ),
    }));
    updateNode({
      nodeId: node.id,
      zIndex: nextZ,
      realtimeSourceId: getRealtimeClientId(),
    }).catch((e) => console.error("node reorder failed", e));
  }, []);

  const setImageFit = useCallback(
    (nodeId: string, fit: "cover" | "contain") => {
      const node = useBoardStore.getState().nodes.find((n) => n.id === nodeId);
      if (!node || node.data.kind !== "image") return;

      const version = (fitRequestVersions.current.get(nodeId) ?? 0) + 1;
      fitRequestVersions.current.set(nodeId, version);

      const applyFit = (nextStyle?: NodeDimensions) => {
        const current = useBoardStore
          .getState()
          .nodes.find((n) => n.id === nodeId);
        if (!current || current.data.kind !== "image") return;
        if (fitRequestVersions.current.get(nodeId) !== version) return;

        const currentSize = nodeSize(current);
        const sizeChanged =
          nextStyle !== undefined && !sizesMatch(currentSize, nextStyle);
        if (current.data.fit === fit && !sizeChanged) return;

        const style = sizeChanged ? nextStyle : undefined;
        const position = style
          ? recenterPosition(current.position, currentSize, style)
          : undefined;

        useBoardStore.getState().updateNodeLayout(nodeId, {
          ...(style ? { style } : {}),
          ...(position ? { position } : {}),
          data: { fit },
        });
        patchImageNode({
          nodeId,
          fit,
          ...(style ? { style } : {}),
          ...(position ? { position } : {}),
          realtimeSourceId: getRealtimeClientId(),
        }).catch((e) => console.error("image fit failed", e));
      };

      if (fit === "cover") {
        applyFit(fillImageSize(nodeSize(node)));
        return;
      }

      const cached = getCachedImageDimensions(node.data.src);
      if (cached) {
        const currentSize = nodeSize(node);
        applyFit(
          fitImageSize(cached, Math.max(currentSize.width, currentSize.height)),
        );
        return;
      }

      // Rare cache miss: switch fit optimistically, then resize and persist
      // once the image's natural dimensions resolve.
      const previousFit = node.data.fit;
      useBoardStore.getState().updateNodeLayout(nodeId, { data: { fit } });
      void measureImageSize(node.data.src).then((natural) => {
        if (fitRequestVersions.current.get(nodeId) !== version) return;
        const current = useBoardStore
          .getState()
          .nodes.find((n) => n.id === nodeId);
        if (!current || current.data.kind !== "image") return;
        if (!natural) {
          if (previousFit !== fit) {
            patchImageNode({
              nodeId,
              fit,
              realtimeSourceId: getRealtimeClientId(),
            }).catch((e) => console.error("image fit failed", e));
          }
          return;
        }
        const currentSize = nodeSize(current);
        const fitted = fitImageSize(
          natural,
          Math.max(currentSize.width, currentSize.height),
        );
        const sizeChanged = !sizesMatch(currentSize, fitted);
        if (previousFit === fit && !sizeChanged) return;
        const position = sizeChanged
          ? recenterPosition(current.position, currentSize, fitted)
          : undefined;
        useBoardStore.getState().updateNodeLayout(nodeId, {
          ...(sizeChanged ? { style: fitted } : {}),
          ...(position ? { position } : {}),
          data: { fit },
        });
        patchImageNode({
          nodeId,
          fit,
          ...(sizeChanged ? { style: fitted } : {}),
          ...(position ? { position } : {}),
          realtimeSourceId: getRealtimeClientId(),
        }).catch((e) => console.error("image fit failed", e));
      });
    },
    [],
  );

  // Upload a cropped data URL as a new file and point the node at it.
  // Swaps to a local blob immediately so the crop renders right away, then
  // hands off to the stored copy once preloaded; reverts on failure.
  const replaceImage = useCallback(
    async (nodeId: string, croppedDataUrl: string) => {
      const blob = await (await fetch(croppedDataUrl)).blob();
      const file = new File([blob], "crop.png", {
        type: blob.type || "image/png",
      });
      const previous = useBoardStore
        .getState()
        .nodes.find((node) => node.id === nodeId);
      const previousSrc =
        previous?.data.kind === "image" ? previous.data.src : null;
      const previousSize = previous ? nodeSize(previous) : null;
      const previousPosition = previous ? previous.position : null;
      const isFitMode =
        previous?.data.kind === "image" && previous.data.fit === "contain";
      const localSrc = URL.createObjectURL(blob);

      const croppedDims =
        typeof createImageBitmap === "function"
          ? await measureImageSize(localSrc, file)
          : null;
      const nextStyle =
        isFitMode && croppedDims && previousSize
          ? fitImageSize(
              croppedDims,
              Math.max(previousSize.width, previousSize.height),
            )
          : undefined;
      const sizeChanged =
        nextStyle !== undefined &&
        previousSize !== null &&
        !sizesMatch(previousSize, nextStyle);
      const styleUpdate = sizeChanged ? nextStyle : undefined;
      const positionUpdate =
        styleUpdate && previousSize && previousPosition
          ? recenterPosition(previousPosition, previousSize, styleUpdate)
          : undefined;

      useBoardStore.getState().updateNodeLayout(nodeId, {
        ...(styleUpdate ? { style: styleUpdate } : {}),
        ...(positionUpdate ? { position: positionUpdate } : {}),
        data: { src: localSrc },
      });
      try {
        const objectKey = await uploadFile(file);
        await patchImageNode({
          nodeId,
          objectKey,
          ...(styleUpdate ? { style: styleUpdate } : {}),
          ...(positionUpdate ? { position: positionUpdate } : {}),
          realtimeSourceId: getRealtimeClientId(),
        });
        if (previousSrc?.startsWith("blob:") && previousSrc !== localSrc) {
          deleteCachedImageDimensions(previousSrc);
          URL.revokeObjectURL(previousSrc);
        }
        void handOffLocalImage(
          nodeId,
          localSrc,
          `/api/files/${nodeId}?v=${Date.now()}`,
        );
      } catch (error) {
        const current = useBoardStore
          .getState()
          .nodes.find((node) => node.id === nodeId);
        if (
          previousSrc !== null &&
          current?.data.kind === "image" &&
          current.data.src === localSrc
        ) {
          useBoardStore.getState().updateNodeLayout(nodeId, {
            ...(styleUpdate && previousSize ? { style: previousSize } : {}),
            ...(positionUpdate && previousPosition
              ? { position: previousPosition }
              : {}),
            data: { src: previousSrc },
          });
        }
        deleteCachedImageDimensions(localSrc);
        URL.revokeObjectURL(localSrc);
        throw error;
      }
    },
    [uploadFile],
  );

  return {
    addDraft,
    moveNode,
    removeNode,
    setNodeData,
    resizeNode,
    duplicateNode,
    bringToFront,
    setImageFit,
    replaceImage,
  };
}
