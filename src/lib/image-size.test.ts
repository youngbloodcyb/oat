import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cacheImageDimensions,
  clearImageDimensionsCache,
  copyCachedImageDimensions,
  deleteCachedImageDimensions,
  fillImageSize,
  fitImageSize,
  getCachedImageDimensions,
  measureImageSize,
  recenterPosition,
} from "@/lib/image-size";

afterEach(() => {
  clearImageDimensionsCache();
  vi.unstubAllGlobals();
});

describe("fitImageSize", () => {
  it("fits landscape images within the default 240px bounding box", () => {
    expect(fitImageSize({ width: 1200, height: 800 })).toEqual({
      width: 240,
      height: 160,
    });
    expect(fitImageSize({ width: 1920, height: 1080 })).toEqual({
      width: 240,
      height: 135,
    });
  });

  it("fits portrait images within the default 240px bounding box", () => {
    expect(fitImageSize({ width: 800, height: 1200 })).toEqual({
      width: 160,
      height: 240,
    });
    expect(fitImageSize({ width: 1080, height: 1920 })).toEqual({
      width: 135,
      height: 240,
    });
  });

  it("keeps square images square", () => {
    expect(fitImageSize({ width: 512, height: 512 })).toEqual({
      width: 240,
      height: 240,
    });
  });

  it("scales up moderately wide or tall images so the short side stays at least 80px", () => {
    expect(fitImageSize({ width: 1200, height: 300 })).toEqual({
      width: 320,
      height: 80,
    });
    expect(fitImageSize({ width: 300, height: 1200 })).toEqual({
      width: 80,
      height: 320,
    });
  });

  it("caps extreme aspect ratios while respecting the current enlarged box size", () => {
    expect(fitImageSize({ width: 2000, height: 100 })).toEqual({
      width: 480,
      height: 80,
    });
    expect(fitImageSize({ width: 1200, height: 300 }, 600)).toEqual({
      width: 600,
      height: 150,
    });
  });

  it("falls back to a square when dimensions are invalid", () => {
    expect(fitImageSize({ width: 0, height: 100 })).toEqual({
      width: 240,
      height: 240,
    });
    expect(fitImageSize({ width: -10, height: 50 }, 300)).toEqual({
      width: 300,
      height: 300,
    });
  });
});

describe("fillImageSize and recenterPosition", () => {
  it("converts fitted nodes to a square using the longest side and round-trips", () => {
    const natural = { width: 800, height: 1200 };
    const startPos = { x: 140, y: 100 };
    const fitted = fitImageSize(natural);
    expect(fitted).toEqual({ width: 160, height: 240 });

    const filled = fillImageSize(fitted);
    expect(filled).toEqual({ width: 240, height: 240 });
    const filledPos = recenterPosition(startPos, fitted, filled);
    expect(filledPos).toEqual({ x: 100, y: 100 });

    const refitted = fitImageSize(
      natural,
      Math.max(filled.width, filled.height),
    );
    expect(refitted).toEqual(fitted);
    const refittedPos = recenterPosition(filledPos, filled, refitted);
    expect(refittedPos).toEqual(startPos);
  });

  it("preserves enlarged sizes across Fit <-> Fill toggles", () => {
    const natural = { width: 1200, height: 800 };
    const resized = { width: 480, height: 320 };
    const filled = fillImageSize(resized);
    expect(filled).toEqual({ width: 480, height: 480 });
    expect(fitImageSize(natural, filled.width)).toEqual(resized);
  });
});

describe("image dimension cache and measurement", () => {
  it("caches, copies, and deletes image dimensions", () => {
    cacheImageDimensions("blob:a", { width: 640, height: 480 });
    expect(getCachedImageDimensions("blob:a")).toEqual({
      width: 640,
      height: 480,
    });

    copyCachedImageDimensions("blob:a", "/api/files/node-1");
    expect(getCachedImageDimensions("/api/files/node-1")).toEqual({
      width: 640,
      height: 480,
    });

    deleteCachedImageDimensions("blob:a");
    expect(getCachedImageDimensions("blob:a")).toBeNull();
  });

  it("measures local files via createImageBitmap and closes the bitmap", async () => {
    const close = vi.fn();
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValue({ width: 1600, height: 900, close }),
    );
    const file = new File(["img"], "photo.png", { type: "image/png" });

    const dims = await measureImageSize("blob:photo", file);
    expect(dims).toEqual({ width: 1600, height: 900 });
    expect(close).toHaveBeenCalledOnce();
    expect(getCachedImageDimensions("blob:photo")).toEqual({
      width: 1600,
      height: 900,
    });
  });

  it("falls back to HTMLImageElement when createImageBitmap is unavailable or rejects", async () => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockRejectedValue(new Error("unsupported")),
    );
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 400;
        naturalHeight = 600;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );
    const file = new File(["<svg/>"], "icon.svg", { type: "image/svg+xml" });

    const dims = await measureImageSize("blob:svg", file);
    expect(dims).toEqual({ width: 400, height: 600 });
  });

  it("returns null when image loading fails", async () => {
    vi.stubGlobal(
      "Image",
      class {
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onerror?.());
        }
      },
    );

    const dims = await measureImageSize("https://example.test/broken.png");
    expect(dims).toBeNull();
  });
});
