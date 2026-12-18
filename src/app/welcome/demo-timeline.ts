export const compactWidth = 640;
export const duration = 16000;
export const stillFrame = 14500;
export const prompt = "Find a vintage travel font";
export const reply = "Try a bold serif for the Riviera title.";

function ease(time: number, start: number, end: number) {
  const t = Math.max(0, Math.min(1, (time - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

export function sceneAt(elapsed: number, width = 900) {
  const t = elapsed % duration;
  const panelX = width - 300;
  const open = ease(t, 1750, 2100) - ease(t, 12700, 13100);
  const offset = ((width - 600) / 2) * (1 - open);
  // On phones keep the uploaded image and new link beside the sidebar.
  const compact = width === compactWidth ? open : 0;
  const drag = ease(t, 13600, 14300);
  const linkX = offset + 180 + drag * 160 - compact * 95;
  const linkY = 133 + (drag + compact) * 78;
  const imageX =
    offset +
    340 -
    compact * 255 +
    (width - offset - 340) * (1 - ease(t, 0, 900));
  const imageY = 52 + 90 * (1 - ease(t, 0, 900));
  const panel = !open ? null : t < 4900 ? "palette" : "chat";

  // The narrow layout overlays the board. Anchor clicks to the panel edge
  // and drag gestures to their nodes so the pointer stays aligned in both.
  const stops = [
    [950, imageX + 100, imageY + 70],
    [1650, 44, 265],
    [2080, 44, 265],
    [2950, panelX + 173, 175],
    [4100, panelX + 173, 175],
    [4800, 44, 225],
    [5050, 44, 225],
    [5700, panelX + 95, 362],
    [5900, panelX + 95, 362],
    [7300, panelX + 263, 412],
    [8050, panelX + 263, 412],
    [9400, panelX + 215, 280],
    [10900, panelX + 215, 280],
    [11400, panelX + 244, 208],
    [11700, panelX + 244, 208],
    [12600, panelX + 278, 21],
    [12800, panelX + 278, 21],
    [13500, linkX + 90, linkY + 85],
    [14350, linkX + 90, linkY + 85],
    [15500, offset + 545, 358],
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
    upload: ease(t, 950, 2100),
    colors: ease(t, 2350, 2900),
    draft: prompt.slice(0, Math.floor(prompt.length * ease(t, 6000, 7500))),
    sent: t >= 7900,
    response: reply.slice(0, Math.floor(reply.length * ease(t, 8500, 9950))),
    suggested: t >= 9950,
    added: t >= 11500,
    saving: t >= 11500 && t < 12200,
    linkX,
    linkY,
    dragging: t >= 13500 && t < 14350,
    cursorX,
    cursorY,
    pressed:
      t < 950 ||
      [1750, 4900, 5800, 7900, 11500, 12700].some(
        (time) => Math.abs(t - time) < 85,
      ),
    opacity: 1 - ease(t, 15500, 16000),
  };
}
