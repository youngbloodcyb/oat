"use client";

import type { NodeProps } from "@xyflow/react";
import { useEffect, useRef, useState } from "react";
import { NodeShell } from "@/components/nodes/node-shell";
import { cacheImageDimensions, MIN_IMAGE_SIDE } from "@/lib/image-size";
import type { ImageNode as ImageNodeType } from "@/lib/store";
import { cn } from "@/lib/utils";

const isLocal = (src: string) =>
  src.startsWith("blob:") || src.startsWith("data:");

export function ImageNode({ id, data, selected }: NodeProps<ImageNodeType>) {
  // A just-pasted or cropped image renders from its local copy, so there's
  // nothing to wait on — skip the blur-in.
  const [loaded, setLoaded] = useState(() => isLocal(data.src));
  const prevSrc = useRef(data.src);

  // Re-blur whenever switching between two remote images; the node is only
  // ever client-rendered, so there's no hydration race to miss `onLoad` for —
  // it fires even for a cached image, just quickly. Swapping to a local copy
  // (e.g. optimistic crop) or from a local copy to its preloaded stored twin
  // stays sharp.
  useEffect(() => {
    const from = prevSrc.current;
    prevSrc.current = data.src;
    if (from === data.src) return;
    if (isLocal(data.src)) setLoaded(true);
    else if (!isLocal(from)) setLoaded(false);
  }, [data.src]);

  const local = isLocal(data.src);
  const sharp = loaded || local;

  return (
    <NodeShell
      id={id}
      selected={selected}
      minWidth={MIN_IMAGE_SIDE}
      minHeight={MIN_IMAGE_SIDE}
      keepAspectRatio
    >
      <div className="relative h-full w-full bg-muted">
        {/* biome-ignore lint/performance/noImgElement: blob/API-route URLs cannot use the Next image optimizer */}
        <img
          src={data.src}
          alt={data.alt ?? ""}
          decoding={local ? "sync" : undefined}
          onLoad={(e) => {
            setLoaded(true);
            const { naturalWidth, naturalHeight } = e.currentTarget;
            if (naturalWidth > 0 && naturalHeight > 0) {
              cacheImageDimensions(data.src, {
                width: naturalWidth,
                height: naturalHeight,
              });
            }
          }}
          // Tailwind's blur-* utilities compose through a CSS custom
          // property (--tw-blur) holding the whole `blur(Npx)` call, which
          // browsers don't interpolate — switching classes just snaps. Set
          // `filter` directly so its own value animates.
          style={{
            filter: sharp ? "blur(0px)" : "blur(16px)",
            transition: "filter 500ms ease-out",
          }}
          className={cn(
            "h-full w-full",
            data.fit === "contain" ? "object-contain" : "object-cover",
          )}
          draggable={false}
        />
      </div>
    </NodeShell>
  );
}
