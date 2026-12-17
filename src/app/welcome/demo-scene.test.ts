import { afterEach, expect, it, vi } from "vitest";
import { drawScene } from "./demo-scene";
import { stillFrame } from "./demo-timeline";

afterEach(() => vi.unstubAllGlobals());

function labelsAt(time: number) {
  vi.stubGlobal("Path2D", class {});
  const labels: string[] = [];
  const ctx = {
    save() {},
    restore() {},
    translate() {},
    scale() {},
    clearRect() {},
    fillRect() {},
    beginPath() {},
    arc() {},
    roundRect() {},
    fill() {},
    stroke() {},
    clip() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    fillText(text: string) {
      labels.push(text);
    },
    measureText: (text: string) => ({ width: text.length * 7 }),
  };
  drawScene(ctx as unknown as CanvasRenderingContext2D, time, 900);
  return labels;
}

it("reveals the coastal image colors after upload", () => {
  expect(labelsAt(1500)).toContainEqual(expect.stringMatching(/^Uploading/));
  expect(labelsAt(2200)).not.toContain("26799A");
  expect(labelsAt(3800)).toEqual(
    expect.arrayContaining(["Palette", "26799A", "FFB258"]),
  );
});

it("turns the chat suggestion into a fallback card with a domain and path", () => {
  expect(labelsAt(11000)).toContain("+ Add");
  expect(labelsAt(12000)).toEqual(
    expect.arrayContaining(["✓ Added", "Saving…"]),
  );
  expect(labelsAt(stillFrame)).toEqual([
    "Riviera",
    "C Ô T E   D ’ A Z U R",
    "type.example",
    "/marina",
    "Marina Serif",
    "type.example",
  ]);
});
