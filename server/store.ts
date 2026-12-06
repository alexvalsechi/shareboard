import { DatabaseSync } from "node:sqlite";
import { randomInt } from "node:crypto";
import type {
  BoardElement,
  BoardSnapshot,
  Operation,
} from "../shared/schema.js";

export function createStore(path: string) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS boards (code TEXT PRIMARY KEY, title TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS elements (board TEXT NOT NULL REFERENCES boards(code), id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(board,id));
    CREATE TABLE IF NOT EXISTS operations (board TEXT NOT NULL REFERENCES boards(code), id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY(board,id));`);
  const board = db.prepare("SELECT code,title FROM boards WHERE code=?");
  const count = db.prepare("SELECT count(*) AS n FROM elements WHERE board=?");
  const exists = db.prepare("SELECT 1 FROM operations WHERE board=? AND id=?");
  const getElement = db.prepare(
    "SELECT 1 FROM elements WHERE board=? AND id=?",
  );
  const update = db.prepare(
    "INSERT INTO elements(board,id,value) VALUES(?,?,?) ON CONFLICT(board,id) DO UPDATE SET value=excluded.value",
  );
  const remove = db.prepare("DELETE FROM elements WHERE board=? AND id=?");
  const record = db.prepare("INSERT INTO operations VALUES(?,?,?)");
  return {
    create(): string {
      for (let tries = 0; tries < 100; tries++) {
        const code = Array.from({ length: 5 }, () =>
          String.fromCharCode(97 + randomInt(26)),
        ).join("");
        const result = db
          .prepare("INSERT OR IGNORE INTO boards VALUES(?,?,?)")
          .run(code, "Quadro sem título", Date.now());
        if (result.changes) return code;
      }
      throw new Error("Não foi possível gerar um código. Tente novamente.");
    },
    get(code: string): BoardSnapshot | null {
      const row = board.get(code) as
        { code: string; title: string } | undefined;
      if (!row) return null;
      const elements = db
        .prepare("SELECT value FROM elements WHERE board=? ORDER BY rowid")
        .all(code) as { value: string }[];
      return {
        ...row,
        elements: elements.map((e) => JSON.parse(e.value) as BoardElement),
      };
    },
    rename(code: string, title: string) {
      db.prepare("UPDATE boards SET title=? WHERE code=?").run(title, code);
    },
    apply(code: string, op: Operation): boolean {
      if (exists.get(code, op.id)) return false;
      if (
        op.element &&
        !getElement.get(code, op.elementId) &&
        Number(count.get(code)?.n) >= 5000
      ) {
        throw new Error(
          "Este quadro atingiu 5.000 objetos. Crie outro quadro para continuar.",
        );
      }
      db.exec("BEGIN IMMEDIATE");
      try {
        if (op.element)
          update.run(code, op.elementId, JSON.stringify(op.element));
        else remove.run(code, op.elementId);
        record.run(code, op.id, Date.now());
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      return true;
    },
    close() {
      db.close();
    },
  };
}
