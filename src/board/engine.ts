import type {
  BoardElement,
  Cursor,
  Point,
  Tool,
  Viewport,
} from "../../shared/schema";
import {
  allBounds,
  boundsOf,
  drawElement,
  hitTest,
  type Camera,
} from "./render";
import { uid } from "../storage";
import { PencilGuard } from "./pencil";

export interface Settings {
  tool: Tool;
  color: string;
  size: number;
  fill: boolean;
  finger: boolean;
  viewer: boolean;
  grid: boolean;
}
interface Callbacks {
  commit: (element: BoardElement | null, id: string) => void;
  preview: (element: BoardElement | null) => void;
  cursor: (x: number, y: number) => void;
  camera: (camera: Camera, viewport: Viewport) => void;
  select: (id: string | null) => void;
  text: (x: number, y: number, element?: BoardElement) => void;
  pencilMode: (active: boolean) => void;
}
type Gesture =
  | { kind: "draw"; id: number; start: Point }
  | { kind: "pan"; id: number; x: number; y: number }
  | {
      kind: "move" | "resize";
      id: number;
      start: Point;
      original: BoardElement;
    }
  | { kind: "erase"; id: number };

export class BoardEngine {
  elements: BoardElement[] = [];
  previews = new Map<string, BoardElement>();
  cursors = new Map<string, Cursor>();
  settings: Settings = {
    tool: "pen",
    color: "#202633",
    size: 3,
    fill: false,
    finger: false,
    viewer: false,
    grid: true,
  };
  camera: Camera = { x: 0, y: 0, zoom: 1 };
  selected: string | null = null;
  draft: BoardElement | null = null;
  private gesture: Gesture | null = null;
  private touches = new Map<number, { x: number; y: number }>();
  private pinch: { x: number; y: number; distance: number } | null = null;
  private frame = 0;
  private width = 0;
  private height = 0;
  private space = false;
  private lastPreview = 0;
  private lastCursor = 0;
  private activePen: number | null = null;
  private followedViewport: Viewport | null = null;
  private resizeObserver: ResizeObserver;
  private abort = new AbortController();
  private pencilGuard: PencilGuard;
  constructor(
    private canvas: HTMLCanvasElement,
    private callbacks: Callbacks,
    inputRoot: HTMLElement = canvas,
  ) {
    this.pencilGuard = new PencilGuard(
      inputRoot,
      this.cancelTouchInput,
      callbacks.pencilMode,
      (target) => target === canvas && !this.settings.viewer,
    );
    const signal = this.abort.signal;
    canvas.addEventListener("pointerdown", this.down, { signal });
    canvas.addEventListener("pointermove", this.move, { signal });
    // Release can arrive outside the canvas if capture was interrupted.
    document.addEventListener("pointerup", this.up, { signal });
    document.addEventListener("pointercancel", this.cancel, { signal });
    canvas.addEventListener("lostpointercapture", this.lostCapture, { signal });
    // Safari also sends Touch Events for Pencil. Cancelling Pointer Events or
    // touch-action alone does not stop native Scribble from claiming quick
    // tap/lift/stroke sequences. Keep drawing on the single pointer pipeline;
    // cancel only the native recognizer on this non-text canvas.
    for (const name of ["touchstart", "touchmove", "touchend"])
      canvas.addEventListener(name, this.preventNativeTouch, {
        passive: false,
        signal,
      });
    canvas.addEventListener("wheel", this.wheel, { passive: false, signal });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault(), {
      signal,
    });
    canvas.addEventListener("dblclick", this.doubleClick, { signal });
    document.addEventListener("keydown", this.keyDown, { signal });
    document.addEventListener("keyup", this.keyUp, { signal });
    window.addEventListener("blur", this.blur, { signal });
    this.resizeObserver = new ResizeObserver(() => {
      const r = canvas.getBoundingClientRect();
      this.width = r.width;
      this.height = r.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(this.width * dpr);
      canvas.height = Math.round(this.height * dpr);
      if (this.followedViewport) this.followViewport(this.followedViewport);
      else this.callbacks.camera(this.camera, this.viewport);
      this.invalidate();
    });
    this.resizeObserver.observe(canvas);
  }
  destroy() {
    this.pencilGuard.destroy();
    this.abort.abort();
    this.resizeObserver.disconnect();
    cancelAnimationFrame(this.frame);
  }
  private cancelTouchInput = () => {
    if (this.gesture && this.touches.has(this.gesture.id)) this.cancelDraft();
    this.touches.clear();
    this.pinch = null;
  };
  setPencilMode(active: boolean) {
    if (active) this.cancelTouchInput();
    this.pencilGuard.setMode(active);
  }
  world(clientX: number, clientY: number): Point {
    const r = this.canvas.getBoundingClientRect();
    return [
      (clientX - r.left - this.camera.x) / this.camera.zoom,
      (clientY - r.top - this.camera.y) / this.camera.zoom,
      0.5,
    ];
  }
  screen(x: number, y: number) {
    return {
      x: x * this.camera.zoom + this.camera.x,
      y: y * this.camera.zoom + this.camera.y,
    };
  }
  invalidate() {
    if (!this.frame) this.frame = requestAnimationFrame(this.render);
  }
  select(id: string | null) {
    this.selected = id;
    this.callbacks.select(id);
    this.invalidate();
  }
  get viewport(): Viewport {
    return {
      x: (this.width / 2 - this.camera.x) / this.camera.zoom,
      y: (this.height / 2 - this.camera.y) / this.camera.zoom,
      zoom: this.camera.zoom,
    };
  }
  followViewport(viewport: Viewport | null) {
    if (viewport && !this.followedViewport) {
      this.blur();
      this.select(null);
    }
    this.followedViewport = viewport;
    if (!viewport) return;
    this.setCamera({
      x: this.width / 2 - viewport.x * viewport.zoom,
      y: this.height / 2 - viewport.y * viewport.zoom,
      zoom: viewport.zoom,
    });
  }
  fit() {
    if (this.followedViewport) return;
    const b = allBounds(this.elements);
    if (!b) {
      this.setCamera({ x: 0, y: 0, zoom: 1 });
      return;
    }
    const padding = Math.min(this.width * 0.15, 100);
    const zoom = Math.max(
      0.1,
      Math.min(
        2,
        (this.width - padding * 2) / Math.max(b.width, 1),
        (this.height - 150) / Math.max(b.height, 1),
      ),
    );
    this.setCamera({
      x: this.width / 2 - (b.x + b.width / 2) * zoom,
      y: this.height / 2 - (b.y + b.height / 2) * zoom,
      zoom,
    });
  }
  zoom(factor: number) {
    if (this.followedViewport) return;
    this.zoomAt(factor, this.width / 2, this.height / 2);
  }
  private setCamera(camera: Camera) {
    this.camera = camera;
    this.callbacks.camera(camera, this.viewport);
    this.invalidate();
  }
  private zoomAt(factor: number, x: number, y: number) {
    const z = Math.max(0.1, Math.min(8, this.camera.zoom * factor));
    const f = z / this.camera.zoom;
    this.setCamera({
      zoom: z,
      x: x - (x - this.camera.x) * f,
      y: y - (y - this.camera.y) * f,
    });
  }
  private at(e: PointerEvent): Point {
    const p = this.world(e.clientX, e.clientY);
    p[2] = e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.5;
    return p;
  }
  private hit(p: Point) {
    return [...this.elements]
      .reverse()
      .find((el) => hitTest(el, p[0], p[1], 7 / this.camera.zoom));
  }
  private cancelDraft() {
    this.draft = null;
    this.gesture = null;
    this.callbacks.preview(null);
    this.invalidate();
  }
  private preventNativeTouch = (e: Event) => {
    if (e.cancelable) e.preventDefault();
  };
  private down = (e: PointerEvent) => {
    if (this.followedViewport) return;
    if (
      e.button !== 0 &&
      e.button !== 1 &&
      !(e.pointerType === "pen" && e.button === 5)
    )
      return;
    e.preventDefault();
    if (e.pointerType === "touch" && this.activePen !== null) return;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch (error) {
      // A stale/interrupted browser pointer must not abort the next letter.
      if (!(error instanceof DOMException) || error.name !== "NotFoundError")
        throw error;
    }
    if (e.pointerType === "touch") {
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.touches.size >= 2) {
        this.cancelDraft();
        this.pinch = this.pinchData();
        return;
      }
    }
    if (e.pointerType === "pen") {
      // The Pencil takes priority even if a palm/finger touched the screen first.
      // A fresh down is a new stroke even when Safari missed the previous up
      // and reuses the same pointerId. Never drop this contact or join letters.
      if (this.activePen !== null) this.finishGesture();
      else if (this.gesture) this.cancelDraft();
      this.activePen = e.pointerId;
      this.touches.clear();
      this.pinch = null;
    }
    if (this.gesture) return;
    const p = this.at(e);
    const s = this.settings;
    // A resting palm is often reported as an ordinary single finger. Without
    // finger drawing, only a deliberate hand tool or two-finger gesture pans.
    if (
      e.pointerType === "touch" &&
      !s.finger &&
      !s.viewer &&
      s.tool !== "hand"
    )
      return;
    this.canvas.focus({ preventScroll: true });
    if (
      s.viewer ||
      s.tool === "hand" ||
      this.space ||
      e.button === 1 ||
      (e.pointerType === "touch" && !s.finger)
    ) {
      this.gesture = {
        kind: "pan",
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
      };
      return;
    }
    if (s.tool === "eraser" || (e.pointerType === "pen" && e.button === 5)) {
      this.gesture = { kind: "erase", id: e.pointerId };
      this.erase(p);
      return;
    }
    if (s.tool === "select") {
      const selected = this.elements.find((el) => el.id === this.selected);
      if (selected && selected.type !== "text") {
        const b = boundsOf(selected);
        if (
          Math.hypot(p[0] - b.x - b.width, p[1] - b.y - b.height) <
          14 / this.camera.zoom
        ) {
          this.gesture = {
            kind: "resize",
            id: e.pointerId,
            start: p,
            original: structuredClone(selected),
          };
          return;
        }
      }
      const hit = this.hit(p);
      this.select(hit?.id || null);
      if (hit)
        this.gesture = {
          kind: "move",
          id: e.pointerId,
          start: p,
          original: structuredClone(hit),
        };
      return;
    }
    if (s.tool === "text") {
      this.callbacks.text(p[0], p[1]);
      return;
    }
    this.select(null);
    this.draft = {
      id: uid(),
      type: s.tool,
      x: p[0],
      y: p[1],
      width: 0,
      height: 0,
      color: s.color,
      size: s.size,
      fill: s.fill,
      points: s.tool === "pen" ? [[0, 0, p[2]]] : [],
      text: "",
    };
    this.gesture = { kind: "draw", id: e.pointerId, start: p };
    this.invalidate();
  };
  private pinchData() {
    const [a, b] = [...this.touches.values()];
    return a && b
      ? {
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          distance: Math.hypot(a.x - b.x, a.y - b.y),
        }
      : null;
  }
  private move = (e: PointerEvent) => {
    if (this.followedViewport) return;
    if (e.pointerType === "touch" && this.activePen !== null) return;
    if (e.pointerId === this.activePen && e.buttons === 0 && e.pressure === 0) {
      // A hover after a missed up is a boundary, never more ink.
      this.activePen = null;
      this.finishGesture();
      return;
    }
    if (this.touches.has(e.pointerId)) {
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.touches.size >= 2) {
        const next = this.pinchData();
        if (next && this.pinch) {
          const r = this.canvas.getBoundingClientRect();
          this.zoomAt(
            next.distance / Math.max(this.pinch.distance, 1),
            this.pinch.x - r.left,
            this.pinch.y - r.top,
          );
          this.setCamera({
            ...this.camera,
            x: this.camera.x + next.x - this.pinch.x,
            y: this.camera.y + next.y - this.pinch.y,
          });
        }
        this.pinch = next;
        return;
      }
      if (!this.gesture) return;
    }
    const p = this.at(e);
    if (Date.now() - this.lastCursor > 55) {
      this.callbacks.cursor(p[0], p[1]);
      this.lastCursor = Date.now();
    }
    const g = this.gesture;
    if (!g || g.id !== e.pointerId) return;
    if (g.kind === "pan") {
      this.setCamera({
        ...this.camera,
        x: this.camera.x + e.clientX - g.x,
        y: this.camera.y + e.clientY - g.y,
      });
      g.x = e.clientX;
      g.y = e.clientY;
      return;
    }
    if (g.kind === "erase") {
      this.erase(p);
      return;
    }
    if (g.kind === "move")
      this.draft = {
        ...g.original,
        x: g.original.x + p[0] - g.start[0],
        y: g.original.y + p[1] - g.start[1],
      };
    if (g.kind === "resize") {
      const original = g.original;
      const sx = Math.max(
        0.05,
        1 + (p[0] - g.start[0]) / Math.max(boundsOf(original).width, 1),
      );
      const sy = Math.max(
        0.05,
        1 + (p[1] - g.start[1]) / Math.max(boundsOf(original).height, 1),
      );
      this.draft = {
        ...original,
        width: original.width * sx,
        height: original.height * sy,
        points: original.points.map(([x, y, pressure]) => [
          x * sx,
          y * sy,
          pressure,
        ]),
      };
    }
    if (g.kind === "draw" && this.draft) {
      if (this.draft.type === "pen") {
        this.appendPenSamples(e);
      } else {
        let w = p[0] - g.start[0];
        let h = p[1] - g.start[1];
        if (e.shiftKey && !["arrow", "line"].includes(this.draft.type)) {
          const len = Math.max(Math.abs(w), Math.abs(h));
          w = Math.sign(w) * len;
          h = Math.sign(h) * len;
        }
        this.draft = { ...this.draft, width: w, height: h };
      }
    }
    this.invalidate();
    if (this.draft && Date.now() - this.lastPreview > 65) {
      this.callbacks.preview(this.draft);
      this.lastPreview = Date.now();
    }
  };
  private appendPenSamples(e: PointerEvent) {
    if (this.draft?.type !== "pen") return;
    const coalesced =
      typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
    for (const event of [...coalesced, e]) {
      const point = this.at(event);
      const last = this.draft.points.at(-1)!;
      // pointerup has zero pressure. Retain the last contact's pressure rather
      // than substituting 0.5 and swelling the end of a light pen stroke.
      if (e.type === "pointerup" && event.pressure === 0) point[2] = last[2];
      const rel: Point = [
        point[0] - this.draft.x,
        point[1] - this.draft.y,
        point[2],
      ];
      if (
        Math.hypot(rel[0] - last[0], rel[1] - last[1]) >
          0.4 / this.camera.zoom &&
        this.draft.points.length < 12000
      )
        this.draft.points.push(rel);
    }
    // New identity invalidates the cached pressure outline.
    this.draft = { ...this.draft };
  }
  private up = (e: PointerEvent) => {
    if (!this.tracks(e.pointerId)) return;
    if (e.pointerId === this.activePen) this.activePen = null;
    this.touches.delete(e.pointerId);
    if (this.pinch) {
      this.pinch = null;
      const [id, p] = [...this.touches.entries()][0] || [];
      this.gesture =
        p && (this.settings.viewer || this.settings.tool === "hand")
          ? { kind: "pan", id, x: p.x, y: p.y }
          : null;
      return;
    }
    if (this.gesture?.id !== e.pointerId) return;
    // Very fast strokes may have no pointermove at all. Their release still
    // carries ink, so sample it before committing the stroke.
    if (this.gesture.kind === "draw") this.appendPenSamples(e);
    this.finishGesture();
  };
  private finishGesture() {
    const draft = this.draft;
    this.draft = null;
    this.gesture = null;
    if (draft) {
      if (
        draft.type === "pen" ||
        Math.abs(draft.width) > 2 ||
        Math.abs(draft.height) > 2
      )
        this.callbacks.commit(draft, draft.id);
    }
    this.callbacks.preview(null);
    this.invalidate();
  }
  private tracks(id: number) {
    return (
      this.activePen === id || this.gesture?.id === id || this.touches.has(id)
    );
  }
  private cancel = (e: PointerEvent) => {
    if (!this.tracks(e.pointerId)) return;
    if (
      e.pointerId === this.activePen &&
      this.gesture?.id === e.pointerId &&
      this.draft?.type === "pen"
    ) {
      // If the browser cancels Pencil input, keep the handwriting received so
      // far rather than discarding the entire stroke.
      // Cancellation/capture-loss coordinates are not new contact samples.
      this.activePen = null;
      this.finishGesture();
      return;
    }
    this.touches.delete(e.pointerId);
    this.pinch = null;
    if (e.pointerId === this.activePen) this.activePen = null;
    if (this.gesture?.id === e.pointerId) this.cancelDraft();
  };
  private lostCapture = (e: PointerEvent) => {
    if (this.gesture?.id === e.pointerId) this.cancel(e);
  };
  private erase(p: Point) {
    const hit = this.hit(p);
    if (hit) {
      this.callbacks.commit(null, hit.id);
      this.select(null);
    }
  }
  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    if (this.followedViewport) return;
    if (e.ctrlKey || e.metaKey) {
      const r = this.canvas.getBoundingClientRect();
      this.zoomAt(
        Math.exp(-e.deltaY * 0.008),
        e.clientX - r.left,
        e.clientY - r.top,
      );
    } else
      this.setCamera({
        ...this.camera,
        x: this.camera.x - e.deltaX,
        y: this.camera.y - e.deltaY,
      });
  };
  private keyDown = (e: KeyboardEvent) => {
    if (e.code === "Space" && !isEditing(e.target)) {
      this.space = true;
      e.preventDefault();
      this.canvas.style.cursor = "grab";
    }
  };
  private keyUp = (e: KeyboardEvent) => {
    if (e.code === "Space") {
      this.space = false;
      this.canvas.style.cursor = "";
    }
  };
  private blur = () => {
    this.space = false;
    if (this.activePen !== null && this.draft?.type === "pen")
      this.finishGesture();
    this.activePen = null;
    this.touches.clear();
    this.pinch = null;
    this.canvas.style.cursor = "";
    this.cancelDraft();
  };
  private doubleClick = (e: MouseEvent) => {
    if (this.followedViewport) return;
    if (this.settings.viewer || this.settings.tool !== "select") return;
    const p = this.world(e.clientX, e.clientY);
    const hit = this.hit(p);
    if (hit?.type === "text") this.callbacks.text(hit.x, hit.y, hit);
  };
  private render = () => {
    this.frame = 0;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    const dpr = this.canvas.width / this.width || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    if (this.settings.grid) {
      const step = 24 * this.camera.zoom * (this.camera.zoom < 0.4 ? 4 : 1);
      ctx.fillStyle = "#d9dde5";
      for (let x = this.camera.x % step; x < this.width; x += step)
        for (let y = this.camera.y % step; y < this.height; y += step) {
          ctx.beginPath();
          ctx.arc(x, y, 0.8, 0, Math.PI * 2);
          ctx.fill();
        }
    }
    ctx.translate(this.camera.x, this.camera.y);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    const previewIds = new Set([...this.previews.values()].map((e) => e.id));
    for (const element of this.elements) {
      if (element.id === this.draft?.id || previewIds.has(element.id)) continue;
      const b = boundsOf(element);
      const p = this.screen(b.x, b.y);
      if (
        p.x > this.width + 100 ||
        p.y > this.height + 100 ||
        p.x + b.width * this.camera.zoom < -100 ||
        p.y + b.height * this.camera.zoom < -100
      )
        continue;
      drawElement(ctx, element);
    }
    for (const element of this.previews.values()) drawElement(ctx, element);
    if (this.draft) drawElement(ctx, this.draft);
    const selected =
      this.draft?.id === this.selected
        ? this.draft
        : this.elements.find((e) => e.id === this.selected);
    if (selected && !this.settings.viewer) {
      const b = boundsOf(selected);
      const pad = 6 / this.camera.zoom;
      ctx.strokeStyle = "#3457de";
      ctx.lineWidth = 1.4 / this.camera.zoom;
      ctx.strokeRect(
        b.x - pad,
        b.y - pad,
        b.width + pad * 2,
        b.height + pad * 2,
      );
      if (selected.type !== "text") {
        ctx.fillStyle = "#fff";
        ctx.fillRect(
          b.x + b.width - pad,
          b.y + b.height - pad,
          pad * 2,
          pad * 2,
        );
        ctx.strokeRect(
          b.x + b.width - pad,
          b.y + b.height - pad,
          pad * 2,
          pad * 2,
        );
      }
    }
    for (const cursor of this.cursors.values()) {
      ctx.save();
      ctx.translate(cursor.x, cursor.y);
      ctx.scale(1 / this.camera.zoom, 1 / this.camera.zoom);
      ctx.fillStyle = cursor.color;
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(4, 16);
      ctx.lineTo(8, 10);
      ctx.lineTo(15, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  };
}

export function isEditing(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
      target.isContentEditable)
  );
}
