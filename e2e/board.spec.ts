import { test, expect, type Page } from "@playwright/test";
import { exerciseFollowing, exerciseFollowCycle } from "./follow";

test("locks to a named participant's rendered pan and zoom, resizes, stops and unlocks on leave", async ({
  page,
  browser,
}, info) => {
  await exerciseFollowing(page, browser, await create(page), info);
});
test("following cycles end safely without disconnecting the board", async ({
  page,
  browser,
}) => {
  await exerciseFollowCycle(page, browser, await create(page));
});

async function create(page: Page) {
  const r = await page.request.post("/api/boards");
  expect(r.status()).toBe(201);
  const { code } = await r.json();
  await page.goto(`/#${code}`);
  await expect(page.getByText("Sincronizado", { exact: true })).toBeVisible();
  return code as string;
}
async function draw(
  page: Page,
  tool: string,
  from = [260, 240],
  to = [490, 390],
) {
  await page.getByRole("button", { name: tool, exact: true }).click();
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move(to[0], to[1], { steps: 12 });
  await page.mouse.up();
  await expect(page.getByText("Sincronizado", { exact: true })).toBeVisible();
}
async function count(page: Page, code: string) {
  return (await (await page.request.get(`/api/boards/${code}`)).json()).elements
    .length as number;
}

test("create a board without login and copy a five-letter sharing link", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Criar um quadro", exact: true })
    .click();
  await expect(page).toHaveURL(/#[a-z]{5}$/);
  await expect(page.getByText("Sincronizado", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Compartilhar", exact: true }).click();
  const link = page.getByRole("textbox", {
    name: "Link para abrir e editar em qualquer dispositivo",
  });
  await expect(link).toHaveValue(/#[a-z]{5}$/);
  await page.getByRole("button", { name: "Apresentar", exact: true }).click();
  await expect(page.locator("#share-link")).toHaveValue(/#[a-z]{5}\?view$/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
});

test("two independent devices synchronize drawing, text, undo, redo and reload", async ({
  page,
  browser,
}) => {
  const code = await create(page);
  const second = await browser.newContext();
  const peer = await second.newPage();
  await peer.goto(`http://127.0.0.1:5173/#${code}`);
  await expect(peer.getByText("Sincronizado", { exact: true })).toBeVisible();
  await expect(page.locator(".presence")).toHaveText("2");
  await draw(page, "Retângulo (R)");
  await expect.poll(() => count(peer, code)).toBe(1);
  await expect(peer.locator(".canvas-empty")).toHaveCount(0);
  await draw(peer, "Caneta (P)", [540, 300], [620, 450]);
  await expect.poll(() => count(page, code)).toBe(2);
  await page
    .getByRole("button", { name: "Desfazer (⌘/Ctrl Z)", exact: true })
    .click();
  await expect.poll(() => count(page, code)).toBe(1);
  const data = await (await page.request.get(`/api/boards/${code}`)).json();
  expect(data.elements[0].type).toBe("pen");
  await page
    .getByRole("button", { name: "Refazer (⌘/Ctrl Shift Z)", exact: true })
    .click();
  await expect.poll(() => count(page, code)).toBe(2);
  await page.getByRole("button", { name: "Texto (T)", exact: true }).click();
  await page.locator("canvas").click({ position: { x: 300, y: 420 } });
  await page
    .getByRole("textbox", { name: "Texto no quadro" })
    .fill("Ideias em tempo real");
  await page
    .getByRole("textbox", { name: "Texto no quadro" })
    .press("Control+Enter");
  await expect.poll(() => count(peer, code)).toBe(3);
  await peer.reload();
  await expect(peer.getByText("Sincronizado", { exact: true })).toBeVisible();
  await expect(peer.locator(".canvas-empty")).toHaveCount(0);
  await second.close();
});

test("offline edits survive reload and are sent on reconnection", async ({
  page,
  context,
}) => {
  const code = await create(page);
  await draw(page, "Retângulo (R)");
  await context.setOffline(true);
  await expect(page.getByText("Reconectando…", { exact: true })).toBeVisible();
  await drawOffline();
  await expect
    .poll(() =>
      page.evaluate(
        (c) =>
          JSON.parse(localStorage.getItem(`shareboard:pending:${c}`) || "[]")
            .length,
        code,
      ),
    )
    .toBe(1);
  // Close while disconnected: the old socket cannot flush anything in memory.
  await page.close();
  await context.setOffline(false);
  const reopened = await context.newPage();
  await reopened.goto(`/#${code}`);
  await expect(reopened.getByText("Sincronizado", { exact: true })).toBeVisible(
    { timeout: 15000 },
  );
  await expect.poll(() => count(reopened, code)).toBe(2);
  await reopened.reload();
  await expect(
    reopened.getByText("Sincronizado", { exact: true }),
  ).toBeVisible();
  expect(await count(reopened, code)).toBe(2);
  async function drawOffline() {
    await page.getByRole("button", { name: "Elipse (O)", exact: true }).click();
    await page.mouse.move(550, 240);
    await page.mouse.down();
    await page.mouse.move(690, 380, { steps: 10 });
    await page.mouse.up();
  }
});

test("presentation follows drawing and does not expose editing tools", async ({
  page,
  browser,
}) => {
  const code = await create(page);
  const viewer = await browser.newPage();
  await viewer.goto(`http://127.0.0.1:5173/#${code}?view`);
  await expect(viewer.getByText("Sincronizado", { exact: true })).toBeVisible();
  await expect(
    viewer.getByRole("toolbar", { name: "Ferramentas de desenho" }),
  ).toHaveCount(0);
  await expect(
    viewer.getByRole("button", { name: "Acompanhando o quadro" }),
  ).toBeVisible();
  await draw(page, "Losango (D)");
  await expect(viewer.locator(".canvas-empty")).toHaveCount(0);
  await viewer.mouse.move(400, 250);
  await viewer.mouse.down();
  await viewer.mouse.move(550, 350);
  await viewer.mouse.up();
  expect(await count(page, code)).toBe(1);
  await viewer.close();
});

test("selection moves and deletes objects, text can be edited, PNG export works", async ({
  page,
}) => {
  const code = await create(page);
  await draw(page, "Retângulo (R)");
  await page
    .getByRole("button", { name: "Selecionar (V)", exact: true })
    .click();
  await page.mouse.move(300, 300);
  await page.mouse.down();
  await page.mouse.move(400, 350, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(
      async () =>
        (await (await page.request.get(`/api/boards/${code}`)).json())
          .elements[0].x,
    )
    .toBe(360);
  await page.getByRole("button", { name: "Opções do quadro" }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar PNG" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.png$/);
  await page.keyboard.press("Delete");
  await expect.poll(() => count(page, code)).toBe(0);
});

test("desktop and small-screen visual checks", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/");
  await page.screenshot({
    path: `artifacts/${info.project.name}-home-desktop.png`,
  });
  const code = await create(page);
  await draw(page, "Retângulo (R)", [380, 280], [600, 420]);
  await draw(page, "Seta (A)", [620, 350], [780, 350]);
  await draw(page, "Elipse (O)", [800, 280], [1000, 420]);
  await page.getByRole("button", { name: "Texto (T)", exact: true }).click();
  await page.locator("canvas").click({ position: { x: 385, y: 180 } });
  await page
    .getByRole("textbox", { name: "Texto no quadro" })
    .fill("Uma ideia. Todas as telas.");
  await page
    .getByRole("textbox", { name: "Texto no quadro" })
    .press("Control+Enter");
  await expect(page.getByText("Sincronizado", { exact: true })).toBeVisible();
  await page.screenshot({
    path: `artifacts/${info.project.name}-board-desktop.png`,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Enquadrar todo o desenho (0)" })
    .click();
  await page.screenshot({
    path: `artifacts/${info.project.name}-board-mobile.png`,
  });
  await expect(
    page.getByRole("button", { name: "Compartilhar" }),
  ).toBeInViewport();
  await page.getByRole("button", { name: "Compartilhar" }).click();
  await expect(
    page.getByRole("dialog", { name: "Uma ideia fica melhor compartilhada." }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  const finger = page.getByRole("checkbox", {
    name: "Desenhar com o dedo",
    exact: true,
  });
  await expect(finger).toHaveCount(1);
  const fingerTarget = await finger.locator("..").boundingBox();
  expect(fingerTarget!.width).toBeGreaterThanOrEqual(44);
  expect(fingerTarget!.height).toBeGreaterThanOrEqual(44);
  await page.getByTitle("Preencher formas", { exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: "Preencher formas" }),
  ).toBeChecked();
  await expect(
    page.getByRole("button", { name: "Texto (T)", exact: true }),
  ).toBeInViewport();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.goto("/");
  await page.screenshot({
    path: `artifacts/${info.project.name}-home-mobile.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(code).toMatch(/^[a-z]{5}$/);
});

test("Pencil pointer pressure is preserved and two-finger pinch changes zoom", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "CDP provides pen and multi-touch input in Chromium; physical Apple Pencil needs device verification.",
  );
  const code = await create(page);
  const cdp = await context.newCDPSession(page);
  // A finger/palm already on the canvas must not block the Pencil stroke.
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 200, y: 500, id: 7 }],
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
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: 430,
    y: 350,
    button: "left",
    buttons: 1,
    pointerType: "pen",
    force: 0.8,
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: 480,
    y: 360,
    button: "left",
    buttons: 0,
    pointerType: "pen",
    force: 0,
  });
  await expect.poll(() => count(page, code)).toBe(1);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  const board = await (await page.request.get(`/api/boards/${code}`)).json();
  expect(board.elements[0].points.some((p: number[]) => p[2] > 0.7)).toBe(true);
  // Touch navigation requires explicitly leaving the persistent Pencil mode.
  await page.getByRole("button", { name: "Modo Pencil", exact: true }).click();
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { x: 400, y: 400, id: 1 },
      { x: 500, y: 400, id: 2 },
    ],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [
      { x: 350, y: 400, id: 1 },
      { x: 550, y: 400, id: 2 },
    ],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(page.locator(".zoom-value")).not.toHaveText("100%");
  expect(await count(page, code)).toBe(1);
});
