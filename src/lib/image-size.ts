import { DEFAULT_STYLE } from "@/lib/node-style";

export type ImageDimensions = { width: number; height: number };

// Matches NodeShell's resize floor for image nodes so auto-fitted frames never
// start smaller than the user is allowed to resize them.
export const MIN_IMAGE_SIDE = 80;

// Upper bound when scaling up very wide or tall images to keep their short side
// legible without letting extreme aspect ratios (e.g. 20:1) take over a board.
const MAX_AUTO_FIT_SIDE = 480;

const MAX_CACHE_ENTRIES = 500;
const dimensionsCache = new Map<string, ImageDimensions>();

function validDimensions(
  width: number,
  height: number,
): ImageDimensions | null {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  return { width, height };
}

export function cacheImageDimensions(
  src: string,
  dims: ImageDimensions,
): void {
  const valid = validDimensions(dims.width, dims.height);
  if (!src || !valid) return;
  if (dimensionsCache.has(src)) dimensionsCache.delete(src);
  dimensionsCache.set(src, valid);
  if (dimensionsCache.size > MAX_CACHE_ENTRIES) {
    const oldest = dimensionsCache.keys().next().value;
    if (oldest !== undefined) dimensionsCache.delete(oldest);
  }
}

export function getCachedImageDimensions(src: string): ImageDimensions | null {
  if (!src) return null;
  return dimensionsCache.get(src) ?? null;
}

export function copyCachedImageDimensions(
  fromSrc: string,
  toSrc: string,
): void {
  const dims = getCachedImageDimensions(fromSrc);
  if (dims) cacheImageDimensions(toSrc, dims);
}

export function deleteCachedImageDimensions(src: string): void {
  if (src) dimensionsCache.delete(src);
}

export function clearImageDimensionsCache(): void {
  dimensionsCache.clear();
}

/**
 * Fits a node frame around an image's natural aspect ratio inside a square box
 * of `boxSize` (defaulting to the standard image node size). The short side is
 * kept at or above `MIN_IMAGE_SIDE` so thin banners stay grabbable.
 */
export function fitImageSize(
  natural: ImageDimensions,
  boxSize = DEFAULT_STYLE.image.width,
): ImageDimensions {
  const target = Math.max(MIN_IMAGE_SIDE, Math.round(boxSize));
  const valid = validDimensions(natural.width, natural.height);
  if (!valid) return { width: target, height: target };

  const ratio = valid.width / valid.height;
  let width = ratio >= 1 ? target : target * ratio;
  let height = ratio >= 1 ? target / ratio : target;

  const minDim = Math.min(width, height);
  if (minDim < MIN_IMAGE_SIDE) {
    const scale = MIN_IMAGE_SIDE / minDim;
    const maxSide = Math.max(target, MAX_AUTO_FIT_SIDE);
    width = Math.min(maxSide, width * scale);
    height = Math.min(maxSide, height * scale);
  }

  return {
    width: Math.max(MIN_IMAGE_SIDE, Math.round(width)),
    height: Math.max(MIN_IMAGE_SIDE, Math.round(height)),
  };
}

/**
 * Square footprint for Fill ("cover") mode, preserving the node's longest side
 * so toggling Fit <-> Fill round-trips cleanly.
 */
export function fillImageSize(current: ImageDimensions): ImageDimensions {
  const side = Math.max(
    MIN_IMAGE_SIDE,
    Math.round(Math.max(current.width, current.height)),
  );
  return { width: side, height: side };
}

/** Keeps the node's visual center fixed when resizing between Fit and Fill. */
export function recenterPosition(
  position: { x: number; y: number },
  from: ImageDimensions,
  to: ImageDimensions,
): { x: number; y: number } {
  return {
    x: position.x + (from.width - to.width) / 2,
    y: position.y + (from.height - to.height) / 2,
  };
}

function loadImageElementDimensions(
  src: string,
): Promise<ImageDimensions | null> {
  if (typeof Image === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve(validDimensions(img.naturalWidth, img.naturalHeight));
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Resolves an image's natural pixel dimensions, preferring `createImageBitmap`
 * for local raster files (fast, respects EXIF orientation) and falling back to
 * an `Image` element for SVGs and remote URLs. Never rejects.
 */
export async function measureImageSize(
  src: string,
  file?: File,
): Promise<ImageDimensions | null> {
  const cached = getCachedImageDimensions(src);
  if (cached) return cached;

  if (
    file &&
    typeof createImageBitmap === "function" &&
    file.type !== "image/svg+xml"
  ) {
    try {
      const bitmap = await createImageBitmap(file);
      const dims = validDimensions(bitmap.width, bitmap.height);
      bitmap.close();
      if (dims) {
        cacheImageDimensions(src, dims);
        return dims;
      }
    } catch {
      // Fall through to HTMLImageElement for formats createImageBitmap rejects.
    }
  }

  const dims = await loadImageElementDimensions(src);
  if (dims) cacheImageDimensions(src, dims);
  return dims;
}
