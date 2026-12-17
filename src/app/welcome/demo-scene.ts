import { prompt, sceneAt } from "./demo-timeline";

type Context = CanvasRenderingContext2D;
const navy = "#113264";
const cream = "#fff3d7";
const coral = "#fa6543";
const sea = "#26799a";
const sky = "#aedbd9";

function circle(ctx: Context, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function poster(ctx: Context) {
  ctx.fillStyle = cream;
  ctx.fillRect(0, 0, 230, 345);
  ctx.fillStyle = navy;
  ctx.textAlign = "center";
  ctx.font = "bold 44px Georgia, serif";
  ctx.fillText("Riviera", 115, 57);
  ctx.font = "12px monospace";
  ctx.fillText("C Ô T E   D ’ A Z U R", 115, 81);
  circle(ctx, 115, 191, 82, coral);
  ctx.fillStyle = cream;
  ctx.fillRect(0, 193, 230, 152);
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.translate(0, 190 + i * 21);
    ctx.fillStyle = i % 2 ? sea : navy;
    ctx.fill(new Path2D("M0 0 Q58 23 115 0 T230 0 V15 Q173 -8 115 15 T0 15 Z"));
    ctx.restore();
  }
}

function coastline(ctx: Context) {
  const gradient = ctx.createLinearGradient(0, 0, 0, 114);
  gradient.addColorStop(0, sky);
  gradient.addColorStop(1, cream);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 310, 180);
  circle(ctx, 207, 62, 32, "#ffb258");
  ctx.fillStyle = sea;
  ctx.fillRect(0, 104, 310, 76);
  ctx.fillStyle = "#5b929e";
  ctx.fill(new Path2D("M0 45 Q50 40 95 79 T180 106 H0Z"));
  ctx.fillStyle = navy;
  ctx.fill(new Path2D("M0 65 L40 83 60 82 80 109 127 120 165 158 192 180 H0Z"));
  for (let i = 0; i < 6; i++) {
    const x = 10 + i * 13;
    const y = 54 + i * 7;
    ctx.fillStyle = i % 2 ? cream : "#ffbb89";
    ctx.fillRect(x, y, 18, 26);
    ctx.fillStyle = coral;
    ctx.fillRect(x, y, 18, 4);
    ctx.fillStyle = navy;
    ctx.fillRect(x + 5, y + 10, 4, 7);
  }
  ctx.fillStyle = cream;
  ctx.fill(
    new Path2D(
      "M241 88 V133 H216 Z M245 100 L261 133 H245Z M213 136 H264 L257 142 H220Z",
    ),
  );
  ctx.fillStyle = sky;
  for (let i = 0; i < 14; i++)
    ctx.fillRect(170 + ((i * 53) % 113), 111 + i * 5, 8 + (i % 4) * 5, 1);
}

type Frame = ReturnType<typeof sceneAt>;
const host = "type.example";
const title = "Marina Serif";

function box(
  ctx: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  outline?: string,
  r = 8,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

// Resolve Oat's CSS tokens once per theme change, outside the animation loop.
export function createSceneRenderer(ctx: Context, style: CSSStyleDeclaration) {
  const token = (name: string) => style.getPropertyValue(name).trim();
  const surface = token("--card");
  const ink = token("--card-foreground");
  const muted = token("--muted-foreground");
  const subtle = token("--muted");
  const border = token("--border");
  const primary = token("--primary");
  const onPrimary = token("--primary-foreground");
  const ring = token("--ring");

  function card(x: number, y: number, w: number, h: number, selected = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 8);
    ctx.fillStyle = surface;
    ctx.shadowColor = "#10294726";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = selected ? "#3b82f6" : border;
    ctx.lineWidth = selected ? 4 : 1;
    ctx.stroke();
    if (selected) {
      ctx.strokeStyle = "#3b82f640";
      ctx.lineWidth = 12;
      ctx.stroke();
    }
    ctx.clip();
  }

  function label(
    text: string,
    x: number,
    y: number,
    size = 15,
    color = ink,
    center = false,
  ) {
    ctx.textAlign = center ? "center" : "left";
    ctx.font = `500 ${size}px system-ui, sans-serif`;
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function globe(x: number, y: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = muted;
    ctx.lineWidth = 1.4;
    ctx.stroke(
      new Path2D(
        "M-10 0a10 10 0 1 0 20 0a10 10 0 1 0 -20 0h20M0 -10C-7 -6 -7 6 0 10C7 6 7 -6 0 -10",
      ),
    );
    ctx.restore();
  }

  function palette(frame: Frame) {
    label("Palette", 16, 27, 16);
    [poster, coastline].forEach((paint, row) => {
      const y = 62 + row * 76;
      card(16, y, 52, 52);
      if (row === 0) ctx.scale(52 / 230, 52 / 230);
      else {
        ctx.translate(-19, 0);
        ctx.scale(52 / 180, 52 / 180);
      }
      paint(ctx);
      ctx.restore();
      const colors = row === 0 ? [navy, coral, cream] : [sea, "#ffb258", sky];
      if (row === 1 && !frame.colors) {
        for (let i = 0; i < 4; i++)
          box(ctx, 85 + i * 48, y + 7, 38, 38, subtle);
        return;
      }
      ctx.save();
      if (row === 1) ctx.globalAlpha = frame.colors;
      colors.forEach((color, i) => {
        const x = 85 + 51 * i;
        box(ctx, x, y, 38, 38, color, border);
        ctx.fillStyle = muted;
        ctx.textAlign = "center";
        ctx.font = "11px monospace";
        ctx.fillText(color.slice(1).toUpperCase(), x + 19, y + 53);
      });
      box(ctx, 238, y, 38, 38, surface, border);
      label("+2", 257, y + 24, 14, muted, true);
      label("more", 257, y + 53, 11, muted, true);
      ctx.restore();
    });
  }

  function chat(frame: Frame) {
    if (!frame.sent) {
      label("Ask anything about what’s on this board.", 14, 85, 13, muted);
      const suggestions = [
        "Summarize this board",
        "What themes connect these items?",
        "What's missing from this board?",
      ];
      suggestions.forEach((text, i) => {
        const y = 104 + 42 * i;
        box(ctx, 14, y, ctx.measureText(text).width + 24, 34, surface, border);
        label(text, 26, y + 22, 13);
      });
    } else {
      box(ctx, 61, 63, 225, 38, subtle, undefined, 18);
      label(prompt, 174, 87, 15, ink, true);
      if (!frame.response) label("Thinking…", 15, 136, 14, muted);
      else {
        label(frame.response.slice(0, 25), 15, 136, 16);
        label(frame.response.slice(25), 15, 158, 16);
      }
      if (frame.suggested) {
        box(ctx, 13, 174, 274, 68, surface, border);
        box(ctx, 22, 185, 46, 46, subtle);
        globe(45, 208);
        label(title, 78, 204);
        label(host, 78, 223, 13, muted);
        if (!frame.added) box(ctx, 208, 191, 70, 34, surface, border);
        label(
          frame.added ? "✓ Added" : "+ Add",
          243,
          213,
          14,
          frame.added ? muted : ink,
          true,
        );
      }
    }
    box(
      ctx,
      12,
      338,
      276,
      100,
      surface,
      frame.draft && !frame.sent ? ring : border,
      13,
    );
    const draft = frame.sent ? "" : frame.draft;
    label(draft || "Ask about this board…", 25, 367, 16, draft ? ink : muted);
    const busy = frame.sent && !frame.suggested;
    if (!busy && !draft) ctx.globalAlpha = 0.55;
    box(ctx, 246, 395, 34, 34, busy ? subtle : primary);
    if (busy) box(ctx, 257, 406, 12, 12, ink, undefined, 2);
    else label("↑", 263, 419, 22, onPrimary, true);
  }

  function linkCard(frame: Frame) {
    card(frame.linkX, frame.linkY, 240, 184, frame.dragging);
    if (frame.saving) {
      label(host, 14, 96);
      label(`https://${host}/marina`, 14, 119, 13, muted);
      label("Saving…", 14, 164, 14);
    } else {
      ctx.fillStyle = subtle;
      ctx.fillRect(0, 0, 240, 115);
      box(ctx, 100, 12, 40, 40, surface, border);
      globe(120, 32);
      label(host, 120, 77, 15, ink, true);
      label("/marina", 120, 96, 13, muted, true);
      label(title, 14, 143, 17);
      label(host, 14, 166, 14, muted);
    }
    ctx.restore();
  }

  return function drawScene(elapsed: number, width: number) {
    const frame = sceneAt(elapsed, width);
    ctx.clearRect(0, 0, width, 450);
    ctx.save();
    ctx.globalAlpha = frame.posterOpacity;
    card(90 + frame.offset, 52, 230, 345);
    poster(ctx);
    ctx.restore();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = frame.opacity;
    card(frame.imageX, frame.imageY, 240, 139);
    ctx.save();
    ctx.scale(240 / 310, 139 / 180);
    coastline(ctx);
    ctx.restore();
    if (!frame.upload && frame.pressed) {
      box(ctx, 10, 10, 119, 30, surface);
      label("coastline.png", 20, 30, 14);
    } else if (frame.upload < 1) {
      ctx.fillStyle = surface;
      ctx.fillRect(0, 96, 240, 43);
      label(`Uploading ${Math.round(frame.upload * 100)}%`, 12, 118, 14);
      box(ctx, 12, 126, 216, 4, border);
      box(ctx, 12, 126, 216 * frame.upload, 4, primary);
    }
    ctx.restore();
    if (frame.added) linkCard(frame);

    if (frame.panel) {
      ctx.save();
      ctx.translate(frame.panelX, 0);
      ctx.fillStyle = surface;
      ctx.fillRect(0, 0, 300, 450);
      ctx.fillStyle = border;
      ctx.fillRect(0, 0, 1, 450);
      ctx.fillRect(0, 42, 300, 1);
      label("×", 278, 28, 22, ink, true);
      if (frame.panel === "palette") palette(frame);
      else chat(frame);
      ctx.restore();
    }
    ctx.translate(frame.cursorX, frame.cursorY);
    const pressed = frame.pressed || frame.dragging;
    circle(ctx, 0, 0, pressed ? 32 : 22, pressed ? "#388aff55" : "#388aff20");
    const scale = pressed ? 0.64 : 0.76;
    ctx.scale(scale, scale);
    const arrow = new Path2D("M0 0 L9 44 18 32 28 49 37 44 27 27 43 25 Z");
    ctx.shadowColor = "#0004";
    ctx.shadowBlur = 6;
    ctx.lineJoin = "round";
    ctx.lineWidth = 6;
    ctx.strokeStyle = onPrimary;
    ctx.stroke(arrow);
    ctx.fillStyle = primary;
    ctx.fill(arrow);
    ctx.restore();
  };
}
