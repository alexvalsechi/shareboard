import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { BoardElement, Operation } from "../shared/schema";

const db = new PGlite();
const element = (): BoardElement => ({
  id: randomUUID(),
  type: "rectangle",
  x: 10,
  y: 20,
  width: 140,
  height: 70,
  color: "#3457de",
  size: 3,
  fill: true,
  points: [],
  text: "",
});
async function rpc(name: string, args: unknown[] = []) {
  const placeholders = args.map((_, i) => `$${i + 1}`).join(",");
  const result = await db.query<{ value: any }>(
    `select public.${name}(${placeholders}) as value`,
    args,
  );
  return result.rows[0].value;
}
const create = async () =>
  (await rpc("shareboard_create_board")).code as string;
const read = (code: string, since = -1) =>
  rpc("shareboard_get_board", [code, since]);
const apply = (code: string, op: Operation) =>
  rpc("shareboard_apply_operation", [code, JSON.stringify(op)]);
beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated;
    create schema realtime;
    create table realtime.notifications(payload jsonb, event text, topic text, private boolean);
    create function realtime.send(payload jsonb, event text, topic text, private boolean) returns void language sql as
      'insert into realtime.notifications values ($1,$2,$3,$4);';`);
  const migrations = new URL("../supabase/migrations/", import.meta.url);
  for (const file of readdirSync(migrations)
    .filter((file) => file.endsWith(".sql"))
    .sort())
    await db.exec(readFileSync(new URL(file, migrations), "utf8"));
  await db.exec("set role anon");
}, 30000);
afterAll(async () => {
  await db.close();
});

describe("Supabase migration under the anonymous browser role", () => {
  it("creates five-letter public boards while direct table access stays forbidden", async () => {
    const code = await create();
    expect(code).toMatch(/^[a-z]{5}$/);
    expect(await read(code)).toMatchObject({
      code,
      title: "Quadro sem título",
      version: 0,
      changes: [],
      full: true,
    });
    await expect(db.query("select * from shareboard.boards")).rejects.toThrow(
      /permission denied/,
    );
    await expect(read("toolong")).rejects.toThrow(/Código inválido/);
    await expect(read("zzzzz")).rejects.toThrow(/Quadro não encontrado/);
  });
  it("applies an edit atomically and deduplicates a delayed retry after a newer edit", async () => {
    const code = await create();
    const e = element();
    const op = { id: randomUUID(), elementId: e.id, element: e };
    expect(await apply(code, op)).toEqual({ version: 1, duplicate: false });
    await apply(code, { ...op, id: randomUUID(), element: { ...e, x: 800 } });
    expect(await apply(code, op)).toEqual({ version: 1, duplicate: true });
    const snapshot = await read(code);
    expect(snapshot.version).toBe(2);
    expect(snapshot.changes[0].element.x).toBe(800);
  });
  it("returns incremental edits and deletion tombstones without resurrecting objects", async () => {
    const code = await create();
    const a = element();
    const b = element();
    await apply(code, { id: randomUUID(), elementId: a.id, element: a });
    await apply(code, { id: randomUUID(), elementId: b.id, element: b });
    const baseline = await read(code);
    await apply(code, { id: randomUUID(), elementId: a.id, element: null });
    const delta = await read(code, baseline.version);
    expect(delta.full).toBe(false);
    expect(delta.changes).toHaveLength(1);
    expect(delta.changes[0]).toMatchObject({ id: a.id, element: null });
    expect((await read(code)).changes.map((c: any) => c.id)).toEqual([b.id]);
    expect((await read(code, delta.version)).changes).toEqual([]);
  });
  it("validates untrusted coordinates, IDs, stroke pressure, color and text in Postgres", async () => {
    const code = await create();
    const e = element();
    for (const invalid of [
      { ...e, color: "red" },
      { ...e, size: 0 },
      { ...e, x: "bad" },
      { ...e, fill: "yes" },
      { ...e, points: [[0, 0, 2]] },
      { ...e, text: "a".repeat(2001) },
      { ...e, id: randomUUID() },
      { ...e, id: null },
      { ...e, type: null },
      { ...e, text: "😀".repeat(1001) },
    ]) {
      await expect(
        apply(code, {
          id: randomUUID(),
          elementId: e.id,
          element: invalid as BoardElement,
        }),
      ).rejects.toThrow(/inválido/);
    }
    expect((await read(code)).changes).toEqual([]);
  });
  it("keeps drawings scoped to their room code and renames without changing objects", async () => {
    const first = await create();
    const second = await create();
    const e = element();
    await apply(first, { id: randomUUID(), elementId: e.id, element: e });
    expect((await read(second)).changes).toEqual([]);
    await rpc("shareboard_rename_board", [first, "Reunião no iPad"]);
    expect(await read(first, 1)).toMatchObject({
      title: "Reunião no iPad",
      version: 2,
      changes: [],
    });
  });
  it("bounds each board and rolls back a rejected operation without consuming its ID", async () => {
    const code = await create();
    const e = element();
    const op = { id: randomUUID(), elementId: e.id, element: e };
    await db.exec("reset role");
    await db.query(
      "update shareboard.boards set element_count = 5000 where code = $1",
      [code],
    );
    await db.exec("set role anon");
    await expect(apply(code, op)).rejects.toThrow(/limite/);
    await db.exec("reset role");
    await db.query(
      "update shareboard.boards set element_count = 0 where code = $1",
      [code],
    );
    await db.exec("set role anon");
    expect(await apply(code, op)).toEqual({ version: 1, duplicate: false });
  });
  it("broadcasts small invalidations instead of whole drawing payloads", async () => {
    const code = await create();
    const e = element();
    await apply(code, { id: randomUUID(), elementId: e.id, element: e });
    await db.exec("reset role");
    const result = await db.query<{
      payload: unknown;
      event: string;
      topic: string;
      private: boolean;
    }>("select * from realtime.notifications where topic = $1", [
      `shareboard:${code}`,
    ]);
    await db.exec("set role anon");
    expect(result.rows).toEqual([
      {
        payload: { version: 1 },
        event: "changed",
        topic: `shareboard:${code}`,
        private: false,
      },
    ]);
  });
});
