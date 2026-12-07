import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { loadEnv } from "vite";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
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

const env = loadEnv("development", process.cwd(), "VITE_");
const client = createClient(
  env.VITE_SUPABASE_URL,
  env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const prefix = `shareboard:${new URL(env.VITE_SUPABASE_URL).hostname}`;
const boardsFile = "artifacts/supabase-test-boards.json";
function record(code: string) {
  mkdirSync("artifacts", { recursive: true });
  const previous = existsSync(boardsFile)
    ? JSON.parse(readFileSync(boardsFile, "utf8"))
    : [];
  writeFileSync(
    boardsFile,
    JSON.stringify([...new Set([...previous, code])], null, 2),
  );
}
async function create(page: Page) {
  const { data, error } = await client.rpc("shareboard_create_board");
  expect(error).toBeNull();
  const code = data.code as string;
  record(code);
  await page.goto(`/#${code}`);
  await expect(page.getByText("Sincronizado", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  return code;
}
async function count(code: string) {
  const { data, error } = await client.rpc("shareboard_get_board", {
    p_code: code,
  });
  expect(error).toBeNull();
  return data.changes.length as number;
}
async function visibleCount(page: Page, code: string) {
  return page.evaluate(
    (key) =>
      JSON.parse(localStorage.getItem(key) || '{"elements":[]}').elements
        .length,
    `${prefix}:cache:${code}`,
  ) as Promise<number>;
}
async function draw(
  page: Page,
  tool = "Retângulo (R)",
  from = [250, 240],
  to = [450, 370],
  wait = true,
) {
  await page.getByRole("button", { name: tool, exact: true }).click();
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move(to[0], to[1], { steps: 12 });
  await page.mouse.up();
  if (wait)
    await expect(page.getByText("Sincronizado", { exact: true })).toBeVisible({
      timeout: 15000,
    });
}

test("creates a board through the public API with no authentication and shares its code", async ({
  page,
}) => {
  const authRequests: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/auth/v1/")) authRequests.push(req.url());
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Criar um quadro", exact: true })
    .click();
  await expect(page).toHaveURL(/#[a-z]{5}$/, { timeout: 15000 });
  const code = page.url().split("#")[1];
  record(code);
  await expect(page.getByText("Sincronizado", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Compartilhar", exact: true }).click();
  await expect(page.locator("#share-link")).toHaveValue(
    new RegExp(`#${code}$`),
  );
  expect(authRequests).toEqual([]);
});

test("independent browsers synchronize persisted edits, presence, undo and presentation", async ({
  page,
  browser,
}) => {
  const code = await create(page);
  const context = await browser.newContext();
  const peer = await context.newPage();
  await peer.goto(`http://127.0.0.1:5174/#${code}`);
  await expect(peer.getByText("Sincronizado", { exact: true })).toBeVisible();
  await expect(page.locator(".presence")).toHaveText("2", { timeout: 15000 });
  await draw(page);
  await expect.poll(() => visibleCount(peer, code), { timeout: 15000 }).toBe(1);
  await draw(peer, "Caneta (P)", [550, 250], [650, 400]);
  await expect.poll(() => visibleCount(page, code), { timeout: 15000 }).toBe(2);
  await page
    .getByRole("button", { name: "Desfazer (⌘/Ctrl Z)", exact: true })
    .click();
  await expect.poll(() => visibleCount(peer, code), { timeout: 15000 }).toBe(1);
  expect(await count(code)).toBe(1);
  await peer.goto(`http://127.0.0.1:5174/#${code}?view`);
  await expect(peer.getByText("Sincronizado", { exact: true })).toBeVisible();
  await expect(
    peer.getByRole("toolbar", { name: "Ferramentas de desenho" }),
  ).toHaveCount(0);
  await draw(page, "Losango (D)", [750, 300], [850, 400]);
  await expect.poll(() => visibleCount(peer, code), { timeout: 15000 }).toBe(2);
  await peer.reload();
  await expect(peer.getByText("Sincronizado", { exact: true })).toBeVisible();
  expect(await visibleCount(peer, code)).toBe(2);
  await context.close();
});

test("offline queue survives closing the editor and a presentation tab never clears it", async ({
  page,
  context,
}) => {
  const code = await create(page);
  const other = await context.newPage();
  await other.goto(`/#${code}`);
  await expect(other.getByText("Sincronizado", { exact: true })).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText("Reconectando…", { exact: true })).toBeVisible();
  await draw(page, "Elipse (O)", [250, 240], [400, 390], false);
  const queueKey = `${prefix}:pending:${code}`;
  await expect
    .poll(() =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key) || "[]").length,
        queueKey,
      ),
    )
    .toBe(1);
  await other.evaluate((c) => {
    location.hash = `${c}?view`;
  }, code);
  await expect(
    other.getByRole("toolbar", { name: "Ferramentas de desenho" }),
  ).toHaveCount(0);
  expect(
    await other.evaluate(
      (key) => JSON.parse(localStorage.getItem(key) || "[]").length,
      queueKey,
    ),
  ).toBe(1);
  await page.close();
  await context.setOffline(false);
  const reopened = await context.newPage();
  await reopened.goto(`/#${code}`);
  await expect(reopened.getByText("Sincronizado", { exact: true })).toBeVisible(
    { timeout: 20000 },
  );
  await expect.poll(() => count(code), { timeout: 15000 }).toBe(1);
  await expect
    .poll(() => visibleCount(other, code), { timeout: 15000 })
    .toBe(1);
});

test("HTTP polling synchronizes when corporate proxies block WebSockets", async ({
  page,
  context,
}) => {
  await context.routeWebSocket("**/realtime/v1/websocket**", (socket) =>
    socket.close(),
  );
  const code = await create(page);
  const peer = await context.newPage();
  await peer.goto(`/#${code}?view`);
  await expect(peer.getByText("Sincronizado", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  await draw(page);
  await expect.poll(() => visibleCount(peer, code), { timeout: 15000 }).toBe(1);
  expect(await count(code)).toBe(1);
});

test("rejects an unknown board and preserves the mobile drawing workspace", async ({
  page,
}, info) => {
  await page.goto("/#zzzzz");
  await expect(
    page.getByRole("heading", { name: "Não encontramos esse quadro." }),
  ).toBeVisible({ timeout: 15000 });
  const code = await create(page);
  await draw(page);
  await expect.poll(() => count(code)).toBe(1);
  await page.screenshot({
    path: `artifacts/${info.project.name}-supabase-desktop.png`,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Enquadrar todo o desenho (0)" })
    .click();
  await expect(
    page.getByRole("button", { name: "Compartilhar" }),
  ).toBeInViewport();
  await page.screenshot({
    path: `artifacts/${info.project.name}-supabase-mobile.png`,
  });
});

test("an untrusted future-version Broadcast cannot trigger an endless API loop", async ({
  page,
}) => {
  const code = await create(page);
  await expect(page.locator(".presence")).toHaveText("1", { timeout: 15000 });
  const channel = client.channel(`shareboard:${code}`);
  await new Promise<void>((resolve, reject) =>
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") resolve();
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT")
        reject(new Error(status));
    }),
  );
  let reads = 0;
  page.on("request", (request) => {
    if (request.url().includes("/rpc/shareboard_get_board")) reads++;
  });
  await channel.send({
    type: "broadcast",
    event: "changed",
    payload: { version: Number.MAX_SAFE_INTEGER },
  });
  await page.waitForTimeout(1200);
  expect(reads).toBeLessThanOrEqual(3);
  await client.removeChannel(channel);
  await draw(page);
  await expect.poll(() => count(code)).toBe(1);
});
