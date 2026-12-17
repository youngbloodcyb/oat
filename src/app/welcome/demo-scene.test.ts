import { expect, it } from "vitest";
import { duration, sceneAt } from "./demo-scene";

it("keeps the cursor on the poster throughout both drags", () => {
  for (const time of [800, 1200, 1700, duration - 1200]) {
    const frame = sceneAt(time);
    expect(frame.dragging).toBe(true);
    expect(frame.cursorX - frame.posterX).toBeCloseTo(110);
    expect(frame.cursorY - frame.posterY).toBeCloseTo(165);
  }
});

it("tracks the bottom-right handle and preserves the illustration ratio", () => {
  for (const time of [2550, 2900, 3200, duration - 2900]) {
    const frame = sceneAt(time);
    expect(frame.resizing).toBe(true);
    expect(frame.cursorX).toBeCloseTo(420 + frame.width);
    expect(frame.cursorY).toBeCloseTo(50 + frame.height);
    expect(frame.width / frame.height).toBeCloseTo(31 / 18);
  }
});

it("rests on the arranged board and loops without a jump", () => {
  expect(duration).toBe(8000);
  expect(sceneAt(duration / 2)).toMatchObject({
    posterX: 165,
    width: 310,
    dragging: false,
    resizing: false,
  });
  expect(sceneAt(duration - 1)).toEqual(sceneAt(0));
  expect(sceneAt(duration + 1)).toEqual(sceneAt(0));
});
