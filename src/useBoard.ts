import { useCallback, useEffect, useRef, useState } from "react";
import {
  elementSchema,
  operationSchema,
  type BoardElement,
  type BoardSnapshot,
  type Operation,
  type Peer,
} from "../shared/schema";
import { rememberBoard, storage, uid } from "./storage";
import { createConnection } from "./backend";
import { storagePrefix } from "./backend/config";
import { ConnectionError, type BoardConnection } from "./backend/types";
import type { BoardEngine } from "./board/engine";

export function useBoard(
  code: string,
  viewer: boolean,
  engine: React.RefObject<BoardEngine | null>,
) {
  const [elements, setElements] = useState<BoardElement[]>([]);
  const [title, setTitle] = useState("Quadro sem título");
  const [status, setStatus] = useState<
    "loading" | "connected" | "offline" | "error"
  >("loading");
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [pendingCount, setPendingCount] = useState(0);
  const [peers, setPeers] = useState<Peer[]>([]);
  const authoritative = useRef(new Map<string, BoardElement>());
  const visible = useRef(new Map<string, BoardElement>());
  const pending = useRef<Operation[]>([]);
  const history = useRef<
    { before: BoardElement | null; after: BoardElement | null; id: string }[]
  >([]);
  const redoHistory = useRef<typeof history.current>([]);
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });
  const connection = useRef<BoardConnection | null>(null);
  const ready = useRef(false);
  const flushing = useRef(false);
  const titleRef = useRef(title);
  const previewSeen = useRef(new Map<string, number>());
  const cacheKey = `${storagePrefix}:cache:${code}`;
  const queueKey = `${storagePrefix}:pending:${code}`;
  const publish = useCallback(() => {
    // Keep server state separate from queued edits so a delayed acknowledgement
    // cannot hide a newer concurrent edit after the local queue drains.
    const map = new Map(authoritative.current);
    for (const op of pending.current) {
      if (op.element) map.set(op.elementId, op.element);
      else map.delete(op.elementId);
    }
    visible.current = map;
    const list = [...map.values()];
    setElements(list);
    if (engine.current) {
      engine.current.elements = list;
      engine.current.invalidate();
    }
    storage.set(cacheKey, { code, title: titleRef.current, elements: list });
  }, [code, cacheKey, engine]);
  const persistQueue = useCallback(() => {
    setPendingCount(pending.current.length);
    // Presentation tabs never overwrite the editing tab's saved offline queue.
    if (!viewer && !storage.set(queueKey, pending.current))
      setSaveError(
        "O armazenamento local está cheio. Mantenha esta aba aberta até sincronizar.",
      );
  }, [queueKey, viewer]);
  const flush = useCallback(async () => {
    const transport = connection.current;
    if (!transport || !ready.current || flushing.current) return;
    flushing.current = true;
    try {
      while (
        pending.current.length &&
        ready.current &&
        transport === connection.current
      ) {
        const op = pending.current[0];
        await transport.apply(op);
        if (transport !== connection.current) return;
        if (pending.current[0]?.id === op.id) pending.current.shift();
        persistQueue();
        publish();
        setSaveError("");
      }
    } catch (error) {
      if (transport === connection.current) {
        if (error instanceof ConnectionError) {
          ready.current = false;
          setStatus("offline");
        } else
          setSaveError(
            error instanceof Error
              ? error.message
              : "Não foi possível salvar. Tentaremos novamente.",
          );
      }
    } finally {
      flushing.current = false;
    }
  }, [persistQueue, publish]);

  useEffect(() => {
    let disposed = false;
    let transport: BoardConnection | null = null;
    authoritative.current.clear();
    visible.current.clear();
    history.current = [];
    redoHistory.current = [];
    const cached = storage.get<BoardSnapshot | null>(cacheKey, null);
    if (cached && Array.isArray(cached.elements)) {
      for (const element of cached.elements)
        if (elementSchema.safeParse(element).success)
          authoritative.current.set(element.id, element);
      setTitle(cached.title);
      titleRef.current = cached.title;
    }
    const storedQueue = storage.get<unknown>(queueKey, []);
    pending.current =
      !viewer && Array.isArray(storedQueue)
        ? storedQueue.filter((op) => operationSchema.safeParse(op).success)
        : [];
    persistQueue();
    publish();
    void createConnection(code, viewer, {
      snapshot(snapshot) {
        if (disposed) return;
        authoritative.current = new Map(
          snapshot.elements.map((e) => [e.id, e]),
        );
        titleRef.current = snapshot.title;
        setTitle(snapshot.title);
        rememberBoard(code, snapshot.title);
        engine.current?.previews.clear();
        engine.current?.cursors.clear();
        publish();
      },
      status(value) {
        if (disposed) return;
        ready.current = value === "connected";
        setStatus(value);
        if (value === "connected") {
          setError("");
          void flush();
        } else {
          setPeers([]);
          engine.current?.previews.clear();
          engine.current?.cursors.clear();
          engine.current?.invalidate();
        }
      },
      error(message) {
        if (!disposed) {
          ready.current = false;
          setError(message);
          setStatus("error");
        }
      },
      operation(op) {
        if (disposed || !operationSchema.safeParse(op).success) return;
        if (op.element) authoritative.current.set(op.elementId, op.element);
        else authoritative.current.delete(op.elementId);
        publish();
      },
      title(value) {
        if (!disposed) {
          titleRef.current = value;
          setTitle(value);
          rememberBoard(code, value);
        }
      },
      presence(value) {
        if (!disposed) setPeers(value);
      },
      preview(peer, element) {
        if (disposed) return;
        if (element) {
          engine.current?.previews.set(peer, element);
          previewSeen.current.set(peer, Date.now());
        } else {
          engine.current?.previews.delete(peer);
          previewSeen.current.delete(peer);
        }
        engine.current?.invalidate();
      },
      cursor(cursor) {
        if (!disposed) {
          engine.current?.cursors.set(cursor.id, cursor);
          engine.current?.invalidate();
        }
      },
      leave(peer) {
        if (!disposed) {
          engine.current?.previews.delete(peer);
          engine.current?.cursors.delete(peer);
          previewSeen.current.delete(peer);
          engine.current?.invalidate();
        }
      },
    })
      .then((value) => {
        if (disposed) {
          value.destroy();
          return;
        }
        transport = value;
        connection.current = value;
        value.connect();
      })
      .catch(() => {
        if (!disposed) {
          setError(
            "Não foi possível carregar a conexão do quadro. Recarregue a página.",
          );
          setStatus("error");
        }
      });
    const offline = () => {
      ready.current = false;
      transport?.disconnect();
      setStatus("offline");
    };
    const online = () => transport?.connect();
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    const retry = setInterval(() => {
      if (ready.current) void flush();
      for (const [peer, time] of previewSeen.current)
        if (Date.now() - time > 5000) {
          engine.current?.previews.delete(peer);
          previewSeen.current.delete(peer);
          engine.current?.invalidate();
        }
    }, 4000);
    return () => {
      disposed = true;
      ready.current = false;
      connection.current = null;
      transport?.destroy();
      clearInterval(retry);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
    };
  }, [code, viewer, cacheKey, queueKey, engine, flush, persistQueue, publish]);

  const enqueue = useCallback(
    (element: BoardElement | null, id: string) => {
      if (viewer) return;
      pending.current.push({ id: uid(), elementId: id, element });
      persistQueue();
      publish();
      void flush();
    },
    [viewer, persistQueue, publish, flush],
  );
  const updateCounts = () =>
    setHistoryCounts({
      undo: history.current.length,
      redo: redoHistory.current.length,
    });
  const commit = useCallback(
    (element: BoardElement | null, id: string) => {
      if (viewer) return;
      history.current.push({
        before: visible.current.get(id) || null,
        after: element ? structuredClone(element) : null,
        id,
      });
      if (history.current.length > 100) history.current.shift();
      redoHistory.current = [];
      updateCounts();
      enqueue(element, id);
    },
    [viewer, enqueue],
  );
  const undo = () => {
    const op = history.current.pop();
    if (op) {
      redoHistory.current.push(op);
      enqueue(op.before, op.id);
      updateCounts();
    }
  };
  const redo = () => {
    const op = redoHistory.current.pop();
    if (op) {
      history.current.push(op);
      enqueue(op.after, op.id);
      updateCounts();
    }
  };
  const preview = useCallback((element: BoardElement | null) => {
    if (ready.current) connection.current?.preview(element);
  }, []);
  const cursor = useCallback((x: number, y: number) => {
    if (ready.current) connection.current?.cursor(x, y);
  }, []);
  const rename = async (value: string) => {
    if (!ready.current || !connection.current)
      throw new Error("Reconecte para alterar o nome do quadro.");
    await connection.current.rename(value);
  };
  return {
    elements,
    title,
    status,
    error,
    saveError,
    pendingCount,
    peers,
    commit,
    preview,
    cursor,
    rename,
    undo,
    redo,
    historyCounts,
  };
}
