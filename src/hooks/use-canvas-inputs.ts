import { useReactFlow, type XYPosition } from "@xyflow/react";
import { useCallback, useEffect } from "react";
import { useBoardActions } from "@/hooks/use-board-actions";
import {
  detectFromFile,
  detectFromText,
  detectGifSource,
  isEditableTarget,
} from "@/lib/board-utils";

export function useCanvasInputs(boardId: string, enabled = true) {
  const { addDraft } = useBoardActions(boardId);
  const { screenToFlowPosition } = useReactFlow();

  const viewportCenter = useCallback(
    (): XYPosition =>
      screenToFlowPosition({
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      }),
    [screenToFlowPosition],
  );

  useEffect(() => {
    if (!enabled) return;
    const handler = (e: ClipboardEvent) => {
      if (isEditableTarget(e.target)) return;
      const data = e.clipboardData;
      if (!data) return;

      const files = Array.from(data.files);
      const media =
        detectGifSource(data, files) ?? files.map(detectFromFile).find(Boolean);
      if (media) {
        e.preventDefault();
        addDraft(media, viewportCenter());
        return;
      }

      const text = data.getData("text/plain");
      if (!text) return;
      const draft = detectFromText(text);
      if (draft) {
        e.preventDefault();
        addDraft(draft, viewportCenter());
      }
    };
    window.addEventListener("paste", handler);
    return () => window.removeEventListener("paste", handler);
  }, [addDraft, enabled, viewportCenter]);

  const onDragOver = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (!enabled) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    },
    [enabled],
  );

  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (!enabled) return;
      e.preventDefault();
      const position = screenToFlowPosition({ x: e.clientX, y: e.clientY });

      const files = Array.from(e.dataTransfer.files);
      const uris = e.dataTransfer
        .getData("text/uri-list")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("#"));
      // A single web image can arrive as both a file and a URI.
      if (files.length <= 1 && uris.length <= 1) {
        const gif = detectGifSource(e.dataTransfer, files);
        if (gif) {
          addDraft(gif, position);
          return;
        }
      }
      for (const file of files) {
        const draft = detectFromFile(file);
        if (draft) addDraft(draft, position);
      }

      for (const uri of uris) {
        addDraft(detectFromText(uri), position);
      }
    },
    [addDraft, enabled, screenToFlowPosition],
  );

  return { onDragOver, onDrop, viewportCenter };
}
