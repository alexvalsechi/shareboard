import { afterEach, describe, expect, it } from "vitest";
import { io, type Socket } from "socket.io-client";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/app";
import { createStore } from "../server/store";
import type { BoardElement, Operation } from "../shared/schema";

const shape = (): BoardElement => ({
  id: randomUUID(),
  type: "rectangle",
  x: 10,
  y: 20,
  width: 120,
  height: 80,
  size: 3,
  color: "#3457de",
  points: [],
  text: "",
  fill: false,
});
const servers: ReturnType<typeof createApp>[] = [];
const clients: Socket[] = [];
afterEach(async () => {
  clients.splice(0).forEach((c) => c.disconnect());
  await Promise.all(servers.splice(0).map((s) => s.close()));
});
async function setup() {
  const server = createApp({
    database: ":memory:",
    origins: ["http://localhost:5173"],
  });
  servers.push(server);
  await new Promise<void>((resolve) =>
    server.http.listen(0, "127.0.0.1", resolve),
  );
  const address = server.http.address();
  if (!address || typeof address === "string")
    throw new Error("Missing address");
  const url = `http://127.0.0.1:${address.port}`;
  const response = await fetch(`${url}/api/boards`, { method: "POST" });
  const { code } = (await response.json()) as { code: string };
  async function connect(viewer = false) {
    const s = io(url, { forceNew: true, transports: ["polling", "websocket"] });
    clients.push(s);
    await new Promise<void>((resolve) => s.once("connect", resolve));
    const result = await s.timeout(3000).emitWithAck("join", { code, viewer });
    expect(result.snapshot.code).toBe(code);
    return s;
  }
  return { server, url, code, connect };
}

describe("public collaboration", () => {
  it("creates unique five-letter codes and returns missing/invalid rooms", async () => {
    const { server, url, code } = await setup();
    expect(code).toMatch(/^[a-z]{5}$/);
    const codes = new Set(
      Array.from({ length: 100 }, () => server.store.create()),
    );
    expect(codes.size).toBe(100);
    expect((await fetch(`${url}/api/boards/toolong`)).status).toBe(400);
    expect((await fetch(`${url}/api/boards/zzzzz`)).status).toBe(404);
  });
  it("sends committed objects to two clients and persists a join snapshot", async () => {
    const { connect, server, code } = await setup();
    const a = await connect();
    const b = await connect();
    const element = shape();
    const op: Operation = { id: randomUUID(), elementId: element.id, element };
    const broadcast = new Promise<Operation>((resolve) =>
      b.once("operation", resolve),
    );
    expect(await a.timeout(3000).emitWithAck("operation", op)).toEqual({
      ok: true,
    });
    expect((await broadcast).element).toEqual(element);
    expect(server.store.get(code)?.elements).toEqual([element]);
    const c = await connect();
    expect(c.connected).toBe(true);
  });
  it("deduplicates retries so a delayed old edit never replaces a newer edit", async () => {
    const { connect, server, code } = await setup();
    const a = await connect();
    const element = shape();
    const op: Operation = { id: randomUUID(), elementId: element.id, element };
    await a.timeout(3000).emitWithAck("operation", op);
    await a
      .timeout(3000)
      .emitWithAck("operation", {
        ...op,
        id: randomUUID(),
        element: { ...element, x: 900 },
      });
    await a.timeout(3000).emitWithAck("operation", op);
    expect(server.store.get(code)?.elements[0].x).toBe(900);
  });
  it("rejects edits, previews and renames from presentation connections", async () => {
    const { connect, server, code } = await setup();
    const viewer = await connect(true);
    const element = shape();
    expect(
      await viewer
        .timeout(3000)
        .emitWithAck("operation", {
          id: randomUUID(),
          elementId: element.id,
          element,
        }),
    ).toHaveProperty("error");
    expect(
      await viewer.timeout(3000).emitWithAck("rename", "Forbidden"),
    ).toHaveProperty("error");
    expect(server.store.get(code)?.elements).toEqual([]);
  });
  it("rejects oversized strokes, invalid colors and mismatched element IDs", async () => {
    const { connect, server, code } = await setup();
    const a = await connect();
    const element = shape();
    for (const invalid of [
      { ...element, color: "url(javascript:bad)" },
      { ...element, points: Array(12001).fill([0, 0, 0.5]) },
      { ...element, width: Infinity },
    ]) {
      expect(
        await a
          .timeout(3000)
          .emitWithAck("operation", {
            id: randomUUID(),
            elementId: element.id,
            element: invalid,
          }),
      ).toHaveProperty("error");
    }
    expect(
      await a
        .timeout(3000)
        .emitWithAck("operation", {
          id: randomUUID(),
          elementId: randomUUID(),
          element,
        }),
    ).toHaveProperty("error");
    expect(server.store.get(code)?.elements).toHaveLength(0);
  });
  it("syncs rename/delete and accepts long-polling without WebSockets", async () => {
    const { url, code, server } = await setup();
    const a = io(url, { transports: ["polling"], forceNew: true });
    clients.push(a);
    await new Promise<void>((resolve) => a.once("connect", resolve));
    await a.timeout(3000).emitWithAck("join", { code, viewer: false });
    const element = shape();
    await a
      .timeout(3000)
      .emitWithAck("operation", {
        id: randomUUID(),
        elementId: element.id,
        element,
      });
    await a.timeout(3000).emitWithAck("rename", "Reunião da equipe");
    await a
      .timeout(3000)
      .emitWithAck("operation", {
        id: randomUUID(),
        elementId: element.id,
        element: null,
      });
    expect(server.store.get(code)).toEqual({
      code,
      title: "Reunião da equipe",
      elements: [],
    });
  });
  it("reopens persisted SQLite data after restarting the store", () => {
    const dir = mkdtempSync(join(tmpdir(), "shareboard-"));
    const path = join(dir, "test.sqlite");
    try {
      const store = createStore(path);
      const code = store.create();
      const element = shape();
      store.apply(code, { id: randomUUID(), elementId: element.id, element });
      store.rename(code, "Persistido");
      store.close();
      const reopened = createStore(path);
      expect(reopened.get(code)).toEqual({
        code,
        title: "Persistido",
        elements: [element],
      });
      reopened.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
