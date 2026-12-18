import { afterEach, expect, it, vi } from "vitest";
import { createSceneRenderer } from "./demo-scene";
import { stillFrame } from "./demo-timeline";

afterEach(() => vi.unstubAllGlobals());

function renderAt(time: number, theme = "light") {
  vi.stubGlobal("Path2D", class {});
  const labels: string[] = [];
  const fills: string[] = [];
  const textColors = new Map<string, string>();
  const ctx = {
    fillStyle: "",
    save() {},
    restore() {},
    translate() {},
    scale() {},
    clearRect() {},
    fillRect() {
      fills.push(this.fillStyle);
    },
    beginPath() {},
    arc() {},
    roundRect() {},
    fill() {
      fills.push(this.fillStyle);
    },
    stroke() {},
    clip() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    fillText(text: string) {
      labels.push(text);
      textColors.set(text, this.fillStyle);
    },
    measureText: (text: string) => ({ width: text.length * 7 }),
  };
  const style = { getPropertyValue: (name: string) => theme + name };
  const drawScene = createSceneRenderer(
    ctx as unknown as CanvasRenderingContext2D,
    style as CSSStyleDeclaration,
  );
  drawScene(time, 900);
  return { labels, fills, textColors };
}

function labelsAt(time: number) {
  return renderAt(time).labels;
}

it.each(["light", "dark"])(
  "uses the %s theme for controls and preserves artwork colors",
  (theme) => {
    for (const [time, label] of [
      [500, "coastline.png"],
      [3800, "Palette"],
      [11000, "+ Add"],
      [stillFrame, "Marina Serif"],
    ] as const) {
      const { fills, textColors } = renderAt(time, theme);
      expect(fills).toContain(`${theme}--card`);
      expect(textColors.get(label)).toBe(`${theme}--card-foreground`);
      expect(textColors.get("Riviera")).toBe("#113264");
    }
    expect(renderAt(stillFrame, theme).fills).toContain(`${theme}--muted`);
    expect(renderAt(3800, theme).textColors.get("26799A")).toBe(
      `${theme}--muted-foreground`,
    );
  },
);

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
