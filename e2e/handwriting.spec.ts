import { expect, test } from "@playwright/test";
import type { BoardEngine } from "../src/board/engine";
import type { BoardElement } from "../shared/schema";

declare global {
  interface Window {
    handwriting: {
      canvas: HTMLCanvasElement;
      engine: BoardEngine;
      strokes: BoardElement[];
    };
  }
}

test.use({ hasTouch: true });

// Exercise the actual input engine in both browsers, without depending on CDP
// or the browser's timing for generated pointermove events.
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const modulePath = "/src/board/engine.ts";
    const { BoardEngine } = await import(modulePath);
    document.body.replaceChildren();
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%";
    canvas.tabIndex = 0;
    document.body.append(canvas);
    const strokes: BoardElement[] = [];
    const engine = new BoardEngine(canvas, {
      commit: (element: BoardElement | null) => {
        if (element) strokes.push(structuredClone(element));
      },
      preview() {},
      cursor() {},
      camera() {},
      select() {},
      text() {},
      pencilMode() {},
    });
    // Synthetic pointers are not active in the OS. The tests supply capture
    // separately so sampling/lifecycle regressions also run under WebKit.
    canvas.setPointerCapture = () => {};
    Object.assign(window, { handwriting: { canvas, engine, strokes } });
  });
});

test("rapid down/up strokes retain their endpoints, including coalesced samples", async ({
  page,
}) => {
  const result = await page.evaluate(() => {
    const { canvas, strokes } = window.handwriting;
    for (let letter = 0; letter < 30; letter++) {
      const x = 150 + letter * 10;
      canvas.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          pointerType: "pen",
          pointerId: 7,
          button: 0,
          buttons: 1,
          clientX: x,
          clientY: 200,
          pressure: 0.7,
        }),
      );
      const up = new PointerEvent("pointerup", {
        bubbles: true,
        pointerType: "pen",
        pointerId: 7,
        button: 0,
        buttons: 0,
        clientX: x + 6,
        clientY: 220,
        pressure: 0,
      });
      if (letter % 2 === 0)
        Object.defineProperty(up, "getCoalescedEvents", {
          value: () => [
            new PointerEvent("pointermove", {
              pointerType: "pen",
              clientX: x + 3,
              clientY: 210,
              pressure: 0.8,
            }),
          ],
        });
      canvas.dispatchEvent(up);
    }
    return strokes;
  });
  expect(result).toHaveLength(30);
  for (const [index, stroke] of result.entries()) {
    expect(stroke.points.map((p) => p.slice(0, 2))).toEqual(
      index % 2 === 0
        ? [
            [0, 0],
            [3, 10],
            [6, 20],
          ]
        : [
            [0, 0],
            [6, 20],
          ],
    );
    // A zero-pressure lift must not create an artificial thick endpoint.
    expect(stroke.points.at(-1)![2]).toBeCloseTo(index % 2 === 0 ? 0.8 : 0.7);
  }
});

test("a missed release never swallows the next contact or joins separate letters", async ({
  page,
}) => {
  const result = await page.evaluate(() => {
    const { canvas, strokes } = window.handwriting;
    function pen(type: string, x: number, y: number, id = 7) {
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerType: "pen",
          pointerId: id,
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          clientX: x,
          clientY: y,
          pressure: type === "pointerup" ? 0 : 0.6,
        }),
      );
    }
    pen("pointerdown", 100, 100);
    pen("pointermove", 110, 120);
    // Missing pointerup, followed by a new down with the same reused pen ID.
    pen("pointerdown", 200, 100);
    pen("pointerup", 210, 120);
    pen("pointerdown", 300, 100, 8);
    pen("pointermove", 310, 120, 8);
    // A release delivered to the document still finishes the canvas stroke.
    document.dispatchEvent(
      new PointerEvent("pointerup", {
        pointerType: "pen",
        pointerId: 8,
        clientX: 320,
        clientY: 130,
      }),
    );
    // Duplicate termination must not commit again.
    pen("pointerup", 320, 130, 8);
    pen("pointerdown", 400, 100);
    pen("pointermove", 410, 120);
    // No up, only hover: do not draw the pen's movement above the glass.
    canvas.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerType: "pen",
        pointerId: 7,
        buttons: 0,
        pressure: 0,
        clientX: 700,
        clientY: 400,
      }),
    );
    pen("pointerdown", 500, 100);
    pen("pointerup", 510, 120);
    return strokes;
  });
  expect(result.map((s) => [s.x, s.points.at(-1)!.slice(0, 2)])).toEqual([
    [100, [10, 20]],
    [200, [10, 20]],
    [300, [20, 30]],
    [400, [10, 20]],
    [500, [10, 20]],
  ]);
});

test("capture failure, cancellation and blur preserve received pen ink", async ({
  page,
}) => {
  const result = await page.evaluate(() => {
    const { canvas, strokes } = window.handwriting;
    canvas.setPointerCapture = () => {
      throw new DOMException("Pointer inactive", "NotFoundError");
    };
    function pen(type: string, x: number, y: number) {
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerType: "pen",
          pointerId: 7,
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          clientX: x,
          clientY: y,
          pressure: 0.6,
        }),
      );
    }
    pen("pointerdown", 100, 100);
    pen("pointermove", 110, 120);
    // Cancellation coordinates are often zero: never append them as ink.
    pen("pointercancel", 0, 0);
    pen("pointerdown", 200, 100);
    pen("pointermove", 210, 120);
    window.dispatchEvent(new Event("blur"));
    pen("pointerdown", 300, 100);
    pen("pointerup", 310, 120);
    return strokes;
  });
  expect(result.map((s) => [s.x, s.points.at(-1)!.slice(0, 2)])).toEqual([
    [100, [10, 20]],
    [200, [10, 20]],
    [300, [10, 20]],
  ]);
});

test("canvas cancels native touch recognition without stopping pointer drawing", async ({
  page,
}) => {
  const canceled = await page.evaluate(() => {
    const { canvas } = window.handwriting;
    return ["touchstart", "touchmove", "touchend"].map((type) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      canvas.dispatchEvent(event);
      return event.defaultPrevented;
    });
  });
  expect(canceled).toEqual([true, true, true]);
});
