export const compactWidth = 640;
export const duration = 8000;
export const stillFrame = 7450;
export const prompt = "Find a vintage travel font";
export const reply = "Try a bold serif for the Riviera title.";

function ease(time: number, start: number, end: number) {
  const t = Math.max(0, Math.min(1, (time - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

export function sceneAt(elapsed: number, width = 900) {
  const t = elapsed % duration;
  const panelX = width - 300;
  const open = ease(t, 1200, 1470) - ease(t, 6200, 6500);
  const offset = ((width - 600) / 2) * (1 - open);
  // On phones keep the uploaded image and new link beside the sidebar.
  const compact = width === compactWidth ? open : 0;
  const drag = ease(t, 6860, 7330);
  const linkX = offset + 180 + drag * 160 - compact * 95;
  const linkY = 133 + (drag + compact) * 78;
  const imageX =
    offset +
    340 -
    compact * 255 +
    (width - offset - 340) * (1 - ease(t, 0, 630));
  const imageY = 52 + 90 * (1 - ease(t, 0, 630));
  const panel = !open ? null : t < 2700 ? "palette" : "chat";

  // The narrow layout overlays the board. Anchor clicks to the panel edge
  // and drag gestures to their nodes so the pointer stays aligned in both.
  const stops = [
    [650, imageX + 100, imageY + 70],
    [1140, 44, 265],
    [1450, 44, 265],
    [1950, panelX + 173, 175],
    [2150, panelX + 173, 175],
    [2630, 44, 225],
    [2800, 44, 225],
    [3230, panelX + 95, 362],
    [3390, panelX + 95, 362],
    [3940, panelX + 263, 412],
    [4260, panelX + 263, 412],
    [4880, panelX + 215, 280],
    [5250, panelX + 215, 280],
    [5520, panelX + 244, 208],
    [5700, panelX + 244, 208],
    [6130, panelX + 278, 21],
    [6240, panelX + 278, 21],
    [6800, linkX + 90, linkY + 85],
    [7350, linkX + 90, linkY + 85],
    [7650, offset + 545, 358],
  ];
  let [, cursorX, cursorY] = stops[0];
  for (let i = 1; i < stops.length; i++) {
    const [end, x, y] = stops[i];
    const progress = ease(t, stops[i - 1][0], end);
    cursorX += (x - cursorX) * progress;
    cursorY += (y - cursorY) * progress;
    if (t < end) break;
  }

  return {
    offset,
    posterOpacity: 1 - compact,
    panel,
    panelX: width - 300 * open,
    imageX,
    imageY,
    upload: ease(t, 650, 1470),
    colors: ease(t, 1600, 1940),
    draft: prompt.slice(0, Math.floor(prompt.length * ease(t, 3400, 4030))),
    sent: t >= 4180,
    response: reply.slice(0, Math.floor(reply.length * ease(t, 4510, 5080))),
    suggested: t >= 5080,
    added: t >= 5600,
    saving: t >= 5600 && t < 6030,
    linkX,
    linkY,
    dragging: t >= 6800 && t < 7350,
    cursorX,
    cursorY,
    pressed:
      t < 650 ||
      [1200, 2700, 3320, 4180, 5600, 6200].some(
        (time) => Math.abs(t - time) < 85,
      ),
    opacity: 1 - ease(t, 7650, 8000),
  };
}
