import { useCallback, useEffect, useRef, useState } from "react";
import {
  elementSchema,
  operationSchema,
  type BoardElement,
  type BoardSnapshot,
  type Operation,
  type Peer,
  type Viewport,
  type ViewportMessage,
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
  const [following, setFollowing] = useState<Peer | null>(null);
  const [followNotice, setFollowNotice] = useState("");
  const followingRef = useRef<Peer | null>(null);
  const selfId = useRef<string | undefined>(undefined);
  const peerIds = useRef(new Set<string>());
  const followTrail = useRef<string[]>([]);
  const viewports = useRef(new Map<string, ViewportMessage>());
  const ownViewport = useRef<Viewport | null>(null);
  const followTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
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
  const stopFollowing = useCallback(
    (notice = "") => {
      clearTimeout(followTimeout.current);
      followingRef.current = null;
      followTrail.current = [];
      setFollowing(null);
      setFollowNotice(notice);
      engine.current?.followViewport(null);
      if (engine.current) connection.current?.viewport(engine.current.viewport);
    },
    [engine],
  );
  const receiveViewport = useCallback(
    (message: ViewportMessage) => {
      if (!peerIds.current.has(message.peer)) return;
      viewports.current.set(message.peer, message);
      if (followingRef.current?.id !== message.peer) return;
      if (
        (selfId.current && message.trail.includes(selfId.current)) ||
        message.trail.length >= 16
      ) {
        stopFollowing(
          "Acompanhamento encerrado para evitar um ciclo entre participantes.",
        );
        return;
      }
      clearTimeout(followTimeout.current);
      followTrail.current = message.trail;
      engine.current?.followViewport(message.viewport);
    },
    [engine, stopFollowing],
  );
  const followPeer = (peer: Peer) => {
    if (peer.self) return;
    clearTimeout(followTimeout.current);
    setFollowNotice("");
    followingRef.current = peer;
    setFollowing(peer);
    followTrail.current = [peer.id];
    if (engine.current) engine.current.followViewport(engine.current.viewport);
    const cached = viewports.current.get(peer.id);
    if (cached) receiveViewport(cached);
    if (!followingRef.current) return;
    followTimeout.current = setTimeout(() => {
      stopFollowing(
        "Não foi possível acompanhar essa pessoa. Tente novamente.",
      );
    }, 8000);
    connection.current?.requestViewport(peer.id);
  };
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
          peerIds.current.clear();
          viewports.current.clear();
          if (followingRef.current)
            stopFollowing("Acompanhamento encerrado: conexão interrompida.");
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
        if (disposed) return;
        selfId.current = value.find((peer) => peer.self)?.id;
        peerIds.current = new Set(value.map((peer) => peer.id));
        setPeers(value);
        for (const id of viewports.current.keys())
          if (!value.some((peer) => peer.id === id))
            viewports.current.delete(id);
        if (followingRef.current) {
          const target = value.find(
            (peer) => peer.id === followingRef.current?.id,
          );
          if (!target)
            stopFollowing("A pessoa que você acompanhava saiu do quadro.");
          else {
            followingRef.current = target;
            setFollowing(target);
          }
        }
      },
      viewport(message) {
        if (!disposed) receiveViewport(message);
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
          viewports.current.delete(peer);
          if (followingRef.current?.id === peer)
            stopFollowing("A pessoa que você acompanhava saiu do quadro.");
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
        if (ownViewport.current) value.viewport(ownViewport.current);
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
      clearTimeout(followTimeout.current);
      clearInterval(retry);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
    };
  }, [
    code,
    viewer,
    cacheKey,
    queueKey,
    engine,
    flush,
    persistQueue,
    publish,
    receiveViewport,
    stopFollowing,
  ]);

  const enqueue = useCallback(
    (element: BoardElement | null, id: string) => {
      if (viewer || followingRef.current) return;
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
      if (viewer || followingRef.current) return;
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
    if (followingRef.current) return;
    const op = history.current.pop();
    if (op) {
      redoHistory.current.push(op);
      enqueue(op.before, op.id);
      updateCounts();
    }
  };
  const redo = () => {
    if (followingRef.current) return;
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
  const viewport = useCallback((value: Viewport) => {
    ownViewport.current = value;
    connection.current?.viewport(value, followTrail.current);
  }, []);
  const identify = (name: string) => connection.current?.identify(name);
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
    following,
    followNotice,
    followPeer,
    stopFollowing,
    identify,
    viewport,
    commit,
    preview,
    cursor,
    rename,
    undo,
    redo,
    historyCounts,
  };
}
