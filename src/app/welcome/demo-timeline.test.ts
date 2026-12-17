import { expect, it } from "vitest";
import {
  compactWidth,
  duration,
  prompt,
  reply,
  sceneAt,
  stillFrame,
} from "./demo-timeline";

it("uploads the image before revealing its extracted colors", () => {
  const uploading = sceneAt(1200);
  expect(uploading.upload).toBeGreaterThan(0);
  expect(uploading.upload).toBeLessThan(1);
  expect(sceneAt(1500)).toMatchObject({
    panel: "palette",
    upload: 1,
    colors: 0,
  });
  expect(sceneAt(2000)).toMatchObject({ panel: "palette", colors: 1 });
});

it("types, sends, streams a suggestion and adds it once", () => {
  expect(sceneAt(3700)).toMatchObject({
    panel: "chat",
    draft: expect.stringMatching(/^Find a vin.+$/),
    sent: false,
  });
  expect(sceneAt(4100).draft).toBe(prompt);
  expect(sceneAt(4300)).toMatchObject({
    sent: true,
    response: "",
    suggested: false,
  });
  expect(sceneAt(4800).response.length).toBeGreaterThan(0);
  expect(sceneAt(5200)).toMatchObject({
    response: reply,
    suggested: true,
    added: false,
  });
  expect(sceneAt(5650)).toMatchObject({ added: true, saving: true });
  expect(sceneAt(6100)).toMatchObject({ added: true, saving: false });
});

it.each([compactWidth, 900])(
  "tracks both drags and the chat controls at width %i",
  (width) => {
    for (const t of [200, 400, 600]) {
      const frame = sceneAt(t, width);
      expect(frame.cursorX).toBeCloseTo(frame.imageX + 100);
      expect(frame.cursorY).toBeCloseTo(frame.imageY + 70);
    }
    for (const [t, x] of [
      [4180, 263],
      [5600, 244],
      [6200, 278],
    ]) {
      const frame = sceneAt(t, width);
      expect(frame.pressed).toBe(true);
      expect(frame.cursorX).toBeCloseTo(frame.panelX + x);
    }
    const added = sceneAt(6100, width);
    expect(added.imageX + 240).toBeLessThan(added.panelX);
    expect(added.linkX + 240).toBeLessThan(added.panelX);
    for (const t of [6900, 7100, 7300]) {
      const frame = sceneAt(t, width);
      expect(frame.dragging).toBe(true);
      expect(frame.cursorX).toBeCloseTo(frame.linkX + 90);
      expect(frame.cursorY).toBeCloseTo(frame.linkY + 85);
    }
    const still = sceneAt(stillFrame, width);
    expect(still).toMatchObject({
      panel: null,
      added: true,
      saving: false,
      dragging: false,
      opacity: 1,
    });
    expect(still.linkX).toBe(still.imageX);
    expect(duration).toBe(8000);
    expect(sceneAt(duration, width)).toEqual(sceneAt(0, width));
  },
);
