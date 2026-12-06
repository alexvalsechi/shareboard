import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import {
  elementSchema,
  operationSchema,
  type BoardElement,
  type BoardSnapshot,
  type Cursor,
  type Operation,
  type Peer,
} from "../shared/schema";
import { rememberBoard, serverUrl, storage, uid } from "./storage";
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
  const map = useRef(new Map<string, BoardElement>());
  const pending = useRef<Operation[]>([]);
  const history = useRef<
    { before: BoardElement | null; after: BoardElement | null; id: string }[]
  >([]);
  const redoHistory = useRef<typeof history.current>([]);
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });
  const socket = useRef<Socket | null>(null);
  const ready = useRef(false);
  const flushing = useRef(false);
  const titleRef = useRef(title);
  const publish = useCallback(() => {
    const list = [...map.current.values()];
    setElements(list);
    if (engine.current) {
      engine.current.elements = list;
      engine.current.invalidate();
    }
    storage.set(`shareboard:cache:${code}`, {
      code,
      title: titleRef.current,
      elements: list,
    });
  }, [code, engine]);
  const persistQueue = useCallback(() => {
    setPendingCount(pending.current.length);
    if (!storage.set(`shareboard:pending:${code}`, pending.current))
      setSaveError(
        "O armazenamento local está cheio. Mantenha esta aba aberta até sincronizar.",
      );
  }, [code]);
  const flush = useCallback(async () => {
    const s = socket.current;
    if (!s || !ready.current || flushing.current) return;
    flushing.current = true;
    try {
      while (pending.current.length && ready.current) {
        const op = pending.current[0];
        const result = (await s.timeout(8000).emitWithAck("operation", op)) as {
          ok?: boolean;
          error?: string;
        };
        if (result.error) {
          setSaveError(result.error);
          break;
        }
        if (pending.current[0]?.id === op.id) pending.current.shift();
        persistQueue();
        setSaveError("");
      }
    } catch {
      /* The queue is retained and retried when the connection returns. */
    } finally {
      flushing.current = false;
    }
  }, [persistQueue]);

  useEffect(() => {
    let disposed = false;
    map.current.clear();
    pending.current = [];
    history.current = [];
    redoHistory.current = [];
    const cached = storage.get<BoardSnapshot | null>(
      `shareboard:cache:${code}`,
      null,
    );
    if (cached && Array.isArray(cached.elements)) {
      for (const e of cached.elements)
        if (elementSchema.safeParse(e).success) map.current.set(e.id, e);
      setTitle(cached.title);
      titleRef.current = cached.title;
      publish();
    }
    pending.current = viewer
      ? []
      : storage
          .get<Operation[]>(`shareboard:pending:${code}`, [])
          .filter((op) => operationSchema.safeParse(op).success);
    persistQueue();
    const s = io(serverUrl || undefined, {
      autoConnect: false,
      transports: ["polling", "websocket"],
      reconnectionDelayMax: 4000,
    });
    socket.current = s;
    s.on("connect", () => {
      void s
        .timeout(10000)
        .emitWithAck("join", { code, viewer })
        .then((result: { snapshot?: BoardSnapshot; error?: string }) => {
          if (disposed) return;
          if (result.error || !result.snapshot) {
            setError(result.error || "Não foi possível abrir este quadro.");
            setStatus("error");
            return;
          }
          map.current = new Map(result.snapshot.elements.map((e) => [e.id, e]));
          for (const op of pending.current) {
            if (op.element) map.current.set(op.elementId, op.element);
            else map.current.delete(op.elementId);
          }
          titleRef.current = result.snapshot.title;
          setTitle(result.snapshot.title);
          engine.current?.previews.clear();
          engine.current?.cursors.clear();
          rememberBoard(code, result.snapshot.title);
          publish();
          setError("");
          setStatus("connected");
          ready.current = true;
          void flush();
        })
        .catch(() => {
          if (!disposed) {
            setStatus("offline");
            s.disconnect();
            s.connect();
          }
        });
    });
    s.on("disconnect", (reason) => {
      ready.current = false;
      setStatus("offline");
      setPeers([]);
      engine.current?.previews.clear();
      engine.current?.cursors.clear();
      engine.current?.invalidate();
      if (reason === "io server disconnect")
        setSaveError(
          "Muitas alterações por segundo. Recarregue a página para reconectar.",
        );
    });
    s.on("connect_error", () => {
      ready.current = false;
      setStatus("offline");
    });
    s.on("operation", (op: Operation) => {
      if (op.element) map.current.set(op.elementId, op.element);
      else map.current.delete(op.elementId);
      // Pending local edits retain their order over delayed acknowledgements.
      for (const local of pending.current)
        if (local.elementId === op.elementId) {
          if (local.element) map.current.set(local.elementId, local.element);
          else map.current.delete(local.elementId);
        }
      publish();
    });
    s.on("title", (value: string) => {
      titleRef.current = value;
      setTitle(value);
      rememberBoard(code, value);
    });
    s.on("presence", setPeers);
    s.on(
      "preview",
      ({ peer, element }: { peer: string; element: BoardElement }) => {
        engine.current?.previews.set(peer, element);
        engine.current?.invalidate();
      },
    );
    s.on("preview:end", ({ peer, id }: { peer: string; id: string }) => {
      if (engine.current?.previews.get(peer)?.id === id)
        engine.current.previews.delete(peer);
      engine.current?.invalidate();
    });
    s.on("preview:clear", (peer: string) => {
      engine.current?.previews.delete(peer);
      engine.current?.invalidate();
    });
    s.on("cursor", (cursor: Cursor) => {
      engine.current?.cursors.set(cursor.id, cursor);
      engine.current?.invalidate();
    });
    s.on("cursor:remove", (id: string) => {
      engine.current?.cursors.delete(id);
      engine.current?.invalidate();
    });
    const offline = () => {
      s.disconnect();
      ready.current = false;
      setStatus("offline");
    };
    const online = () => {
      s.connect();
    };
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    s.connect();
    const retry = setInterval(() => {
      if (ready.current && !saveError) void flush();
    }, 4000);
    return () => {
      disposed = true;
      ready.current = false;
      socket.current = null;
      s.disconnect();
      clearInterval(retry);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
    };
    // The connection lifecycle is bound to this board, rather than UI state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, viewer, engine, flush, persistQueue, publish]);

  const enqueue = useCallback(
    (element: BoardElement | null, id: string) => {
      if (viewer) return;
      const op: Operation = { id: uid(), elementId: id, element };
      if (element) map.current.set(id, element);
      else map.current.delete(id);
      pending.current.push(op);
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
        before: map.current.get(id) || null,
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
    if (!ready.current) return;
    if (element) socket.current?.volatile.emit("preview", element);
    else socket.current?.emit("preview:cancel");
  }, []);
  const cursor = useCallback((x: number, y: number) => {
    if (ready.current) socket.current?.volatile.emit("cursor", { x, y });
  }, []);
  const rename = async (value: string) => {
    if (!ready.current || !socket.current)
      throw new Error("Reconecte para alterar o nome do quadro.");
    const result = (await socket.current
      .timeout(8000)
      .emitWithAck("rename", value)) as { error?: string };
    if (result.error) throw new Error(result.error);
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
