export const duration = 12000;

function ease(time: number, start: number, end: number) {
  const t = Math.max(0, Math.min(1, (time - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

// Travel back through the same gestures so the loop never jumps.
export function sceneAt(elapsed: number) {
  const phase = elapsed % duration;
  const time = Math.min(phase, duration - phase);
  const approach = ease(time, 200, 1050);
  const drag = ease(time, 1250, 2450);
  const reach = ease(time, 2700, 3650);
  const resize = ease(time, 3850, 4750);
  const release = ease(time, 5000, 5700);
  const posterX = 260 - 95 * drag;
  const posterY = 85 - 35 * drag;
  const width = 217 + 93 * resize;
  const height = width * (18 / 31);
  return {
    posterX,
    posterY,
    width,
    height,
    cursorX:
      posterX +
      110 +
      185 * (1 - approach) +
      362 * reach +
      93 * resize +
      65 * release,
    cursorY:
      posterY +
      165 +
      95 * (1 - approach) -
      39 * reach +
      54 * resize +
      35 * release,
    dragging: time >= 1150 && time < 2600,
    resizing: time >= 3750 && time < 4900,
  };
}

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

function card(
  ctx: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  selected = false,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 8);
  ctx.fillStyle = "#fff";
  ctx.shadowColor = "#10294726";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = selected ? "#3b82f6" : "#0002";
  ctx.lineWidth = selected ? 4 : 1;
  ctx.stroke();
  if (selected) {
    ctx.strokeStyle = "#3b82f640";
    ctx.lineWidth = 12;
    ctx.stroke();
  }
  ctx.clip();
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

export function drawScene(ctx: Context, elapsed: number) {
  const scene = sceneAt(elapsed);
  ctx.clearRect(0, 0, 900, 450);
  card(ctx, 420, 246, 310, 42);
  [navy, sea, sky, cream, coral].forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.fillRect(i * 62, 0, 62, 42);
  });
  ctx.restore();
  card(ctx, 420, 304, 310, 91);
  ctx.fillStyle = "#222";
  ctx.font = "bold 19px sans-serif";
  ctx.fillText("Summer campaign", 18, 35);
  ctx.font = "16px sans-serif";
  ctx.fillText("Warm light, deep blues, bold type.", 18, 62);
  ctx.restore();

  card(ctx, 420, 50, scene.width, scene.height, scene.resizing);
  ctx.scale(scene.width / 310, scene.height / 180);
  coastline(ctx);
  ctx.restore();
  circle(ctx, 420 + scene.width, 50 + scene.height, 5, "#fff");
  circle(ctx, 420 + scene.width, 50 + scene.height, 3, navy);
  card(ctx, scene.posterX, scene.posterY, 230, 345, scene.dragging);
  poster(ctx);
  ctx.restore();

  ctx.save();
  ctx.translate(scene.cursorX, scene.cursorY);
  const pressed = scene.dragging || scene.resizing;
  circle(ctx, 0, 0, pressed ? 34 : 24, pressed ? "#388aff55" : "#388aff20");
  if (pressed) ctx.scale(0.85, 0.85);
  const arrow = new Path2D("M0 0 L9 44 18 32 28 49 37 44 27 27 43 25 Z");
  ctx.shadowColor = "#0004";
  ctx.shadowBlur = 6;
  ctx.lineJoin = "round";
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#fff";
  ctx.stroke(arrow);
  ctx.fillStyle = navy;
  ctx.fill(arrow);
  ctx.restore();
}
