// A web page cannot configure the iPad digitizer's native palm rejection.
// Reject concurrent touch contacts before they reach canvas gestures or controls,
// and cover the short lifts between handwriting strokes as well as contact time.
export const PENCIL_TOUCH_DELAY = 800;

export class PencilGuard {
  private pens = new Set<number>();
  private touches = new Set<number>();
  private rejected = new Set<number>();
  private ended = new Map<number, number>();
  private lastPen = -Infinity;
  private lastInput: { type: string; rejected: boolean; until: number } | null =
    null;
  private abort = new AbortController();

  constructor(
    private root: HTMLElement,
    private onPenStart: () => void,
  ) {
    const options = {
      capture: true,
      passive: false,
      signal: this.abort.signal,
    };
    for (const name of [
      "pointerdown",
      "pointermove",
      "pointerup",
      "pointercancel",
    ])
      document.addEventListener(name, this.pointer, options);
    for (const name of [
      "click",
      "auxclick",
      "contextmenu",
      "mousedown",
      "mouseup",
    ])
      document.addEventListener(name, this.activation, options);
    document.addEventListener("selectstart", this.selection, options);
    window.addEventListener("blur", this.reset, { signal: this.abort.signal });
  }
  destroy() {
    this.abort.abort();
    this.reset();
  }
  private get protecting() {
    return (
      this.pens.size > 0 ||
      performance.now() - this.lastPen < PENCIL_TOUCH_DELAY
    );
  }
  private inside(event: Event) {
    return event.target instanceof Node && this.root.contains(event.target);
  }
  private block(event: Event) {
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
  }
  private pointer = (event: Event) => {
    const e = event as PointerEvent;
    if (
      !this.inside(e) &&
      !this.touches.has(e.pointerId) &&
      !this.pens.has(e.pointerId)
    )
      return;
    const now = performance.now();
    for (const [id, until] of this.ended)
      if (until < now) this.ended.delete(id);
    const down = e.type === "pointerdown";
    const end = e.type === "pointerup" || e.type === "pointercancel";
    if (e.pointerType === "pen") {
      if (down) {
        this.pens.add(e.pointerId);
        for (const id of this.touches) this.rejected.add(id);
        this.onPenStart();
      }
      if (this.pens.has(e.pointerId) || end) this.lastPen = now;
      if (end) this.pens.delete(e.pointerId);
      if (down || end)
        this.lastInput = {
          type: "pen",
          rejected: false,
          until: now + PENCIL_TOUCH_DELAY,
        };
      return;
    }
    if (e.pointerType !== "touch") {
      if (down || end)
        this.lastInput = {
          type: e.pointerType,
          rejected: false,
          until: now + PENCIL_TOUCH_DELAY,
        };
      return;
    }
    if (down) {
      this.touches.add(e.pointerId);
      this.ended.delete(e.pointerId);
    }
    if (this.protecting) this.rejected.add(e.pointerId);
    const rejected = this.rejected.has(e.pointerId);
    if (down || end)
      this.lastInput = {
        type: "touch",
        rejected,
        until: now + PENCIL_TOUCH_DELAY,
      };
    if (end) {
      this.touches.delete(e.pointerId);
      this.rejected.delete(e.pointerId);
      if (rejected) this.ended.set(e.pointerId, now + PENCIL_TOUCH_DELAY);
    }
    if (rejected) this.block(e);
  };
  private activation = (event: Event) => {
    if (!this.inside(event)) return;
    const e = event as PointerEvent;
    // Keyboard activation and real mouse/Pencil clicks remain available.
    if (e.pointerType === "pen") return;
    if (e.pointerType === "touch") {
      if (
        this.protecting ||
        this.rejected.has(e.pointerId) ||
        (this.ended.get(e.pointerId) || 0) > performance.now()
      )
        this.block(e);
    } else if (e.detail === 0) return;
    else if (
      this.lastInput?.type === "touch" &&
      this.lastInput.rejected &&
      this.lastInput.until > performance.now()
    ) {
      // Older Safari may deliver a MouseEvent without pointerType after touch.
      this.block(e);
    }
  };
  private selection = (event: Event) => {
    if (
      this.inside(event) &&
      this.protecting &&
      (this.lastInput?.type === "touch" || this.rejected.size > 0)
    )
      this.block(event);
  };
  private reset = () => {
    this.pens.clear();
    this.touches.clear();
    this.rejected.clear();
    this.ended.clear();
    this.lastInput = null;
    this.lastPen = -Infinity;
  };
}
