import {
  expect,
  type Browser,
  type Page,
  type TestInfo,
} from "@playwright/test";

// Read the rendered shape, rather than a copy of application camera state.
async function shapeOnScreen(page: Page) {
  return page.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas;
    const pixels = canvas
      .getContext("2d")!
      .getImageData(0, 0, width, height).data;
    let left = width,
      top = height,
      right = -1,
      bottom = -1;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (
          pixels[i] === 32 &&
          pixels[i + 1] === 38 &&
          pixels[i + 2] === 51 &&
          pixels[i + 3] === 255
        ) {
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
      }
    const scale = width / canvas.getBoundingClientRect().width;
    return {
      x: ((left + right) / 2 - width / 2) / scale,
      y: ((top + bottom) / 2 - height / 2) / scale,
      width: (right - left) / scale,
      height: (bottom - top) / scale,
    };
  });
}
async function sameView(source: Page, follower: Page) {
  await expect
    .poll(async () => {
      const a = await shapeOnScreen(source),
        b = await shapeOnScreen(follower);
      return Math.max(
        ...(["x", "y", "width", "height"] as const).map((key) =>
          Math.abs(a[key] - b[key]),
        ),
      );
    })
    .toBeLessThanOrEqual(2);
  await expect(follower.locator(".zoom-value")).toHaveText(
    await source.locator(".zoom-value").innerText(),
  );
}
async function identify(page: Page, name: string) {
  await page.locator(".presence").click();
  const input = page.getByRole("textbox", { name: "Seu nome neste quadro" });
  await input.fill(name);
  await input.press("Escape");
  await expect(page.locator(".people-panel")).toHaveCount(0);
  await page.locator(".presence").click();
  await expect(page.locator(".person-self")).toContainText(name);
  await page.keyboard.press("Escape");
}
async function follow(page: Page, name: string) {
  await page.locator(".presence").click();
  await page
    .getByRole("button", { name: `Acompanhar ${name}`, exact: true })
    .click();
  await expect(page.locator(".follow-person")).toContainText(name);
}
export async function exerciseFollowing(
  page: Page,
  browser: Browser,
  code: string,
  info: TestInfo,
) {
  await expect(page.locator(".presence")).toHaveText("1", { timeout: 15000 });
  await identify(page, "Ana");
  await page
    .getByRole("button", { name: "Retângulo (R)", exact: true })
    .click();
  await page.mouse.move(440, 290);
  await page.mouse.down();
  await page.mouse.move(560, 380, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByText("Sincronizado", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Aumentar zoom", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Aumentar zoom", exact: true })
    .click();
  await page.mouse.move(800, 400);
  await page.mouse.wheel(75, 35);

  const context = await browser.newContext({
    viewport: { width: 1000, height: 700 },
  });
  try {
    const viewer = await context.newPage();
    await viewer.goto(`${page.url().split("#")[0]}#${code}?view`);
    await expect(viewer.locator(".presence")).toHaveText("2", {
      timeout: 15000,
    });
    await identify(viewer, "Bruno");
    // The target is stationary and changed its camera before this client joined.
    await follow(viewer, "Ana");
    await sameView(page, viewer);
    await expect(viewer.locator("canvas")).toHaveAccessibleName(
      /Posição e zoom travados/,
    );
    await expect(viewer.locator(".canvas-hint")).toHaveCount(0);
    await page.mouse.wheel(-40, -20);
    await page
      .getByRole("button", { name: "Aumentar zoom", exact: true })
      .click();
    await sameView(page, viewer);
    // Committing another shape must not replace the selected person's camera with auto-fit.
    await page.mouse.move(650, 350);
    await page.mouse.down();
    await page.mouse.move(700, 400, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByText("Sincronizado", { exact: true })).toBeVisible();
    await sameView(page, viewer);
    await expect(
      viewer.getByRole("button", { name: "Aumentar zoom", exact: true }),
    ).toBeDisabled();
    await viewer.mouse.move(500, 400);
    await viewer.mouse.wheel(200, 100);
    await sameView(page, viewer);
    await viewer.setViewportSize({ width: 850, height: 900 });
    await sameView(page, viewer);
    await viewer.screenshot({
      path: `artifacts/${info.project.name}-${info.config.configFile?.includes("supabase") ? "supabase" : "node"}-following.png`,
    });
    await viewer.setViewportSize({ width: 390, height: 844 });
    await expect(viewer.locator(".canvas-hint")).toHaveCount(0);
    await viewer.locator(".presence").click();
    await expect(
      viewer.getByRole("region", { name: "Pessoas online" }),
    ).toBeInViewport();
    await viewer.screenshot({
      path: `artifacts/${info.project.name}-${info.config.configFile?.includes("supabase") ? "supabase" : "node"}-people-mobile.png`,
    });
    await viewer.keyboard.press("Escape");
    await viewer
      .getByRole("button", { name: "Parar de acompanhar", exact: true })
      .click();
    const oldZoom = await viewer.locator(".zoom-value").innerText();
    await page
      .getByRole("button", { name: "Aumentar zoom", exact: true })
      .click();
    await expect(viewer.locator(".zoom-value")).toHaveText(oldZoom);
    // Editors can follow presentation clients too. Leaving unlocks local input.
    await follow(page, "Bruno");
    await expect(
      page.getByRole("toolbar", { name: "Ferramentas de desenho" }),
    ).toHaveCount(0);
    await viewer
      .getByRole("button", { name: "Aumentar zoom", exact: true })
      .click();
    await expect(page.locator(".zoom-value")).toHaveText(
      await viewer.locator(".zoom-value").innerText(),
    );
    await context.close();
    await expect(page.locator(".follow-person")).toHaveCount(0, {
      timeout: 15000,
    });
    await expect(page.locator(".presence")).toHaveText("1", { timeout: 15000 });
    await expect(
      page.getByRole("toolbar", { name: "Ferramentas de desenho" }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
}

export async function exerciseFollowCycle(
  page: Page,
  browser: Browser,
  code: string,
) {
  await expect(page.locator(".presence")).toHaveText("1", { timeout: 15000 });
  await identify(page, "Ana");
  const context = await browser.newContext();
  try {
    const peer = await context.newPage();
    await peer.goto(`${page.url().split("#")[0]}#${code}`);
    await expect(peer.locator(".presence")).toHaveText("2", { timeout: 15000 });
    await identify(peer, "Bruno");
    await follow(peer, "Ana");
    await page.locator(".presence").click();
    await page
      .getByRole("button", { name: "Acompanhar Bruno", exact: true })
      .click();
    await expect
      .poll(
        async () =>
          (await page.locator(".follow-person").count()) +
          (await peer.locator(".follow-person").count()),
      )
      .toBeLessThanOrEqual(1);
    // The link stays connected; no camera echo storm or forced page reload.
    await expect(page.locator(".presence")).toHaveText("2");
    await expect(peer.locator(".presence")).toHaveText("2");
  } finally {
    await context.close();
  }
}
