import { getStroke } from "perfect-freehand";
import type { BoardElement } from "../../shared/schema";

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}
export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
const paths = new WeakMap<BoardElement, Path2D>();

export function boundsOf(e: BoardElement): Bounds {
  if (e.type === "pen" && e.points.length) {
    const xs = e.points.map((p) => p[0]);
    const ys = e.points.map((p) => p[1]);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    return {
      x: e.x + minX - e.size,
      y: e.y + minY - e.size,
      width: Math.max(...xs) - minX + e.size * 2,
      height: Math.max(...ys) - minY + e.size * 2,
    };
  }
  return {
    x: e.x + Math.min(0, e.width),
    y: e.y + Math.min(0, e.height),
    width: Math.abs(e.width),
    height: Math.abs(e.height),
  };
}

export function allBounds(elements: BoardElement[]): Bounds | null {
  if (!elements.length) return null;
  const bs = elements.map(boundsOf);
  const x = Math.min(...bs.map((b) => b.x));
  const y = Math.min(...bs.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...bs.map((b) => b.x + b.width)) - x,
    height: Math.max(...bs.map((b) => b.y + b.height)) - y,
  };
}

function strokePath(e: BoardElement) {
  const cached = paths.get(e);
  if (cached) return cached;
  const outline = getStroke(e.points, {
    size: e.size * 2.2,
    thinning: 0.55,
    smoothing: 0.55,
    streamline: 0.45,
    simulatePressure: false,
    last: true,
  });
  const path = new Path2D();
  if (outline.length) {
    path.moveTo(outline[0][0], outline[0][1]);
    for (let i = 0; i < outline.length; i++) {
      const p = outline[i];
      const next = outline[(i + 1) % outline.length];
      path.quadraticCurveTo(
        p[0],
        p[1],
        (p[0] + next[0]) / 2,
        (p[1] + next[1]) / 2,
      );
    }
    path.closePath();
  }
  paths.set(e, path);
  return path;
}

export function drawElement(ctx: CanvasRenderingContext2D, e: BoardElement) {
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.strokeStyle = e.color;
  ctx.fillStyle = e.color;
  ctx.lineWidth = e.size;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (e.type === "pen") ctx.fill(strokePath(e));
  else if (e.type === "text") {
    ctx.font = `500 ${e.size * 5 + 16}px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;
    ctx.textBaseline = "top";
    e.text
      .split("\n")
      .forEach((line, i) =>
        ctx.fillText(line, 0, i * (e.size * 5 + 16) * 1.35),
      );
  } else {
    ctx.beginPath();
    const x = Math.min(0, e.width);
    const y = Math.min(0, e.height);
    const w = Math.abs(e.width);
    const h = Math.abs(e.height);
    if (e.type === "rectangle")
      ctx.roundRect(x, y, w, h, Math.min(6, w / 4, h / 4));
    if (e.type === "ellipse")
      ctx.ellipse(
        x + w / 2,
        y + h / 2,
        Math.max(w / 2, 0.01),
        Math.max(h / 2, 0.01),
        0,
        0,
        Math.PI * 2,
      );
    if (e.type === "diamond") {
      ctx.moveTo(x + w / 2, y);
      ctx.lineTo(x + w, y + h / 2);
      ctx.lineTo(x + w / 2, y + h);
      ctx.lineTo(x, y + h / 2);
      ctx.closePath();
    }
    if (e.type === "line" || e.type === "arrow") {
      ctx.moveTo(0, 0);
      ctx.lineTo(e.width, e.height);
    }
    if (e.fill && !["line", "arrow"].includes(e.type)) {
      ctx.globalAlpha = 0.12;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.stroke();
    if (e.type === "arrow") {
      const a = Math.atan2(e.height, e.width);
      const len = Math.max(12, e.size * 5);
      ctx.beginPath();
      ctx.moveTo(
        e.width - len * Math.cos(a - 0.45),
        e.height - len * Math.sin(a - 0.45),
      );
      ctx.lineTo(e.width, e.height);
      ctx.lineTo(
        e.width - len * Math.cos(a + 0.45),
        e.height - len * Math.sin(a + 0.45),
      );
      ctx.stroke();
    }
  }
  ctx.restore();
}

function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(
    0,
    Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)),
  );
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

export function hitTest(
  e: BoardElement,
  x: number,
  y: number,
  tolerance: number,
) {
  const b = boundsOf(e);
  const pad = tolerance + e.size;
  if (
    x < b.x - pad ||
    x > b.x + b.width + pad ||
    y < b.y - pad ||
    y > b.y + b.height + pad
  )
    return false;
  if (e.type === "pen") {
    if (e.points.length === 1)
      return (
        Math.hypot(x - e.x - e.points[0][0], y - e.y - e.points[0][1]) < pad
      );
    return e.points.some(
      (p, i) =>
        i > 0 &&
        distanceToSegment(
          x - e.x,
          y - e.y,
          e.points[i - 1][0],
          e.points[i - 1][1],
          p[0],
          p[1],
        ) < pad,
    );
  }
  if (e.type === "arrow" || e.type === "line")
    return (
      distanceToSegment(x, y, e.x, e.y, e.x + e.width, e.y + e.height) < pad
    );
  return true;
}

export function exportPng(elements: BoardElement[], title: string) {
  const b = allBounds(elements);
  if (!b) return;
  const scale = Math.min(2, 6000 / Math.max(b.width + 80, b.height + 80));
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((b.width + 80) * scale);
  canvas.height = Math.ceil((b.height + 80) * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.translate(40 - b.x, 40 - b.y);
  elements.forEach((e) => drawElement(ctx, e));
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 80) || "shareboard"}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}
