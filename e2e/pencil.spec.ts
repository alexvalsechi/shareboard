import { test, expect, type Page } from "@playwright/test";

test.use({ hasTouch: true });

async function create(page: Page) {
  const response = await page.request.post("/api/boards");
  const { code } = await response.json();
  await page.goto(`/#${code}`);
  await expect(page.getByText("Sincronizado", { exact: true })).toBeVisible();
  return code as string;
}
async function penOnControls(page: Page, type: string) {
  // Synthetic Pencil events also let the guard checks run in WebKit.
  await page.locator(".workspace").dispatchEvent(type, {
    pointerId: 90,
    pointerType: "pen",
    buttons: type === "pointerup" ? 0 : 1,
  });
}
async function tap(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  await page.touchscreen.tap(box!.x + box!.width / 2, box!.y + box!.height / 2);
}

test("Pencil mode survives lifts, long pauses and reload, with explicit touch recovery", async ({
  page,
}, info) => {
  const code = await create(page);
  await page.getByRole("button", { name: "Modo Pencil", exact: true }).click();
  await penOnControls(page, "pointerdown");
  await tap(page, '.tool-rail button[aria-label="Retângulo (R)"]');
  await tap(page, ".share-button");
  await expect(
    page.getByRole("button", { name: "Caneta (P)", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("checkbox", { name: "Desenhar com o dedo" }),
  ).toHaveCount(0);
  await penOnControls(page, "pointerup");
  // Lifting the tip never ends the handwriting session, even after 800 ms.
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.waitForTimeout(1200);
  await tap(page, ".share-button");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const rectangle = page.getByRole("button", {
    name: "Retângulo (R)",
    exact: true,
  });
  await rectangle.evaluate((button) =>
    button.dispatchEvent(
      new PointerEvent("click", {
        bubbles: true,
        cancelable: true,
        pointerType: "pen",
        pointerId: 90,
        detail: 1,
      }),
    ),
  );
  await expect(rectangle).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Caneta (P)", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Caneta (P)", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Elipse (O)", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Elipse (O)", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: "Modo Pencil", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByText("Sincronizado", { exact: true })).toBeVisible();
  const mode = page.getByRole("button", { name: "Modo Pencil", exact: true });
  await expect(mode).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".workspace")).toHaveCSS("touch-action", "none");
  await page.screenshot({
    path: `artifacts/${info.project.name}-pencil-persistent-desktop.png`,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(mode).toBeInViewport();
  await page.screenshot({
    path: `artifacts/${info.project.name}-pencil-persistent-mobile.png`,
  });
  // A single accidental tap or a resting palm cannot unlock Pencil mode.
  await mode.dispatchEvent("pointerdown", {
    pointerType: "touch",
    pointerId: 99,
    isPrimary: true,
    buttons: 1,
  });
  await page.waitForTimeout(400);
  await mode.dispatchEvent("pointerup", {
    pointerType: "touch",
    pointerId: 99,
    isPrimary: true,
    buttons: 0,
  });
  await expect(mode).toHaveAttribute("aria-pressed", "true");
  await tap(page, ".pencil-toggle");
  await expect(mode).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(500);
  await tap(page, ".pencil-toggle");
  await page.waitForTimeout(80);
  await tap(page, ".pencil-toggle");
  await expect(mode).toHaveAttribute("aria-pressed", "false");
  await tap(page, '.tool-rail button[aria-label="Retângulo (R)"]');
  await expect(rectangle).toHaveAttribute("aria-pressed", "true");
  await tap(page, '.tool-rail button[aria-label="Caneta (P)"]');
  await tap(page, ".finger-toggle");
  await expect(
    page.getByRole("checkbox", { name: "Desenhar com o dedo" }),
  ).toBeChecked();
  await page.touchscreen.tap(200, 300);
  await expect
    .poll(
      async () =>
        (await (await page.request.get(`/api/boards/${code}`)).json()).elements
          .length,
    )
    .toBe(1);
});

test("a palm placed before Pencil stays rejected until lift, including legacy clicks", async ({
  page,
}) => {
  await create(page);
  const rectangle = page.getByRole("button", {
    name: "Retângulo (R)",
    exact: true,
  });
  await rectangle.dispatchEvent("pointerdown", {
    pointerType: "touch",
    pointerId: 42,
    buttons: 1,
  });
  await page.getByRole("button", { name: "Modo Pencil", exact: true }).click();
  await penOnControls(page, "pointerdown");
  await penOnControls(page, "pointerup");
  await page.waitForTimeout(850);
  await rectangle.dispatchEvent("pointerup", {
    pointerType: "touch",
    pointerId: 42,
    buttons: 0,
  });
  await rectangle.evaluate((button) =>
    button.dispatchEvent(
      new PointerEvent("click", {
        bubbles: true,
        cancelable: true,
        pointerType: "touch",
        pointerId: 42,
        detail: 1,
      }),
    ),
  );
  // Older Safari may report touch activation as an ordinary MouseEvent.
  await rectangle.evaluate((button) =>
    button.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }),
    ),
  );
  await rectangle.evaluate((button) =>
    button.dispatchEvent(
      new PointerEvent("click", {
        bubbles: true,
        cancelable: true,
        pointerType: "mouse",
        detail: 1,
      }),
    ),
  );
  await expect(rectangle).toHaveAttribute("aria-pressed", "false");
  await expect(
    page.getByRole("button", { name: "Caneta (P)", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await penOnControls(page, "pointerdown");
  await penOnControls(page, "pointercancel");
  await expect(
    page.getByRole("button", { name: "Modo Pencil", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Modo Pencil", exact: true }).click();
  await tap(page, '.tool-rail button[aria-label="Retângulo (R)"]');
  await expect(rectangle).toHaveAttribute("aria-pressed", "true");
});

test("mixed pen and palm input preserves handwriting, pressure and camera", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Native simultaneous pen/touch injection requires CDP; physical iPad remains a device check.",
  );
  const code = await create(page);
  const cdp = await context.newCDPSession(page);
  const canvas = page.locator("canvas");
  await canvas.evaluate(
    (c) =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            c.addEventListener("pointerdown", (e) => {
              if (e.pointerType === "pen")
                c.dataset.testPenId = String(e.pointerId);
            });
            resolve();
          }),
        ),
      ),
  );
  const before = await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  // A single contact must not pan while finger drawing is disabled.
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 600, y: 500, id: 1 }],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: 700, y: 540, id: 1 }],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  expect(await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL())).toBe(
    before,
  );
  const tool = await page
    .getByRole("button", { name: "Retângulo (R)", exact: true })
    .boundingBox();
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: tool!.x + 15, y: tool!.y + 15, id: 2 }],
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: 350,
    y: 300,
    button: "left",
    buttons: 1,
    pointerType: "pen",
    force: 0.2,
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  const share = await page.locator(".share-button").boundingBox();
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: share!.x + 15, y: share!.y + 15, id: 3 }],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: 430,
    y: 340,
    buttons: 1,
    button: "left",
    pointerType: "pen",
    force: 0.8,
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: 480,
    y: 360,
    buttons: 0,
    button: "left",
    pointerType: "pen",
    force: 0,
  });
  const count = async () =>
    (await (await page.request.get(`/api/boards/${code}`)).json()).elements
      .length;
  await expect.poll(count).toBe(1);
  const data = await (await page.request.get(`/api/boards/${code}`)).json();
  expect(data.elements[0].type).toBe("pen");
  expect(
    data.elements[0].points.some((point: number[]) => point[2] >= 0.8),
  ).toBe(true);
  expect(data.elements[0].x).toBeCloseTo(350);
  await expect(page.locator(".zoom-value")).toHaveText("100%");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Caneta (P)", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  // A canceled pen stream retains the partial stroke, without double commit.
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: 520,
    y: 300,
    button: "left",
    buttons: 1,
    pointerType: "pen",
    force: 0.4,
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: 580,
    y: 350,
    button: "left",
    buttons: 1,
    pointerType: "pen",
    force: 0.7,
  });
  await canvas.evaluate((c) =>
    c.dispatchEvent(
      new PointerEvent("pointercancel", {
        bubbles: true,
        pointerType: "pen",
        pointerId: Number(c.dataset.testPenId),
      }),
    ),
  );
  await expect.poll(count).toBe(2);
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: 580,
    y: 350,
    button: "left",
    buttons: 0,
    pointerType: "pen",
    force: 0,
  });
  expect(await count()).toBe(2);
  // Reproduce handwriting: separate letters, long lifts and fresh palm contacts.
  for (let letter = 0; letter < 3; letter++) {
    await page.waitForTimeout(1100);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [
        { x: 600, y: 450, id: 10 },
        { x: 650, y: 450, id: 11 },
      ],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        { x: 550, y: 500, id: 10 },
        { x: 700, y: 500, id: 11 },
      ],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    const x = 350 + letter * 80;
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x,
      y: 430,
      button: "left",
      buttons: 1,
      pointerType: "pen",
      force: 0.4,
    });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: x + 30,
      y: 460,
      button: "left",
      buttons: 1,
      pointerType: "pen",
      force: 0.7,
    });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: x + 30,
      y: 460,
      button: "left",
      buttons: 0,
      pointerType: "pen",
      force: 0,
    });
    await expect.poll(count).toBe(letter + 3);
    const saved = await (await page.request.get(`/api/boards/${code}`)).json();
    expect(saved.elements.at(-1).x).toBeCloseTo(x);
    expect(saved.elements.at(-1).points[0].slice(0, 2)).toEqual([0, 0]);
    await expect(page.locator(".zoom-value")).toHaveText("100%");
  }
  await expect(
    page.getByRole("button", { name: "Modo Pencil", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("rapid Pencil lifts save every short stroke and survive reload", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Pen injection requires CDP.");
  const code = await create(page);
  const cdp = await context.newCDPSession(page);
  // No move and no pause between contacts: dots/crossbars must not be reduced
  // to a start point or swallowed while the previous stroke is being saved.
  for (let stroke = 0; stroke < 20; stroke++) {
    const x = 250 + stroke * 12;
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x,
      y: 300,
      button: "left",
      buttons: 1,
      pointerType: "pen",
      force: 0.6,
    });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: x + 6,
      y: 320,
      button: "left",
      buttons: 0,
      pointerType: "pen",
      force: 0,
    });
  }
  await expect
    .poll(
      async () =>
        (await (await page.request.get(`/api/boards/${code}`)).json()).elements
          .length,
    )
    .toBe(20);
  await expect(page.locator(".zoom-value")).toHaveText("100%");
  await page.reload();
  await expect(page.getByText("Sincronizado", { exact: true })).toBeVisible();
  const data = await (await page.request.get(`/api/boards/${code}`)).json();
  const strokes = data.elements.sort(
    (a: { x: number }, b: { x: number }) => a.x - b.x,
  );
  for (let index = 0; index < strokes.length; index++) {
    expect(strokes[index].x).toBeCloseTo(250 + index * 12);
    expect(strokes[index].points.map((p: number[]) => p.slice(0, 2))).toEqual([
      [0, 0],
      [6, 20],
    ]);
  }
});
