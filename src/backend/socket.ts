import { io } from "socket.io-client";
import {
  peerSchema,
  viewportMessageSchema,
  type BoardElement,
  type BoardSnapshot,
  type Cursor,
} from "../../shared/schema";
import { serverUrl } from "./config";
import {
  ConnectionError,
  type BoardConnection,
  type BoardEvents,
} from "./types";
import {
  participantName,
  saveParticipantName,
  viewportPublisher,
} from "./viewport";

export function createSocketConnection(
  code: string,
  viewer: boolean,
  events: BoardEvents,
): BoardConnection {
  const socket = io(serverUrl || undefined, {
    autoConnect: false,
    transports: ["polling", "websocket"],
    reconnectionDelayMax: 4000,
  });
  let disposed = false;
  let name = participantName(crypto.randomUUID());
  const camera = viewportPublisher(
    () => socket.id,
    (message) => {
      if (socket.connected) socket.emit("viewport", message);
    },
  );
  socket.on("connect", () => {
    void socket
      .timeout(10000)
      .emitWithAck("join", { code, viewer, name })
      .then((result: { snapshot?: BoardSnapshot; error?: string }) => {
        if (disposed) return;
        if (result.error || !result.snapshot) {
          events.error(result.error || "Não foi possível abrir este quadro.");
          return;
        }
        events.snapshot(result.snapshot);
        events.status("connected");
        camera.reply();
      })
      .catch(() => {
        if (!disposed) {
          events.status("offline");
          socket.disconnect();
          socket.connect();
        }
      });
  });
  socket.on("disconnect", () => {
    if (!disposed) events.status("offline");
  });
  socket.on("connect_error", () => events.status("offline"));
  socket.on("operation", events.operation);
  socket.on("title", events.title);
  socket.on("presence", (values: unknown[]) => {
    events.presence(
      values.flatMap((value) => {
        const parsed = peerSchema.safeParse(value);
        return parsed.success
          ? [{ ...parsed.data, self: parsed.data.id === socket.id }]
          : [];
      }),
    );
  });
  socket.on("viewport", (value: unknown) => {
    const parsed = viewportMessageSchema.safeParse(value);
    if (parsed.success) events.viewport(parsed.data);
  });
  socket.on("viewport:request", camera.reply);
  socket.on(
    "preview",
    ({ peer, element }: { peer: string; element: BoardElement }) =>
      events.preview(peer, element),
  );
  socket.on("preview:end", ({ peer }: { peer: string }) =>
    events.preview(peer, null),
  );
  socket.on("preview:clear", (peer: string) => events.preview(peer, null));
  socket.on("cursor", (cursor: Cursor) => events.cursor(cursor));
  socket.on("cursor:remove", events.leave);
  async function request(event: string, payload: unknown) {
    if (!socket.connected) throw new ConnectionError("Conexão interrompida.");
    let result: { error?: string };
    try {
      result = await socket.timeout(8000).emitWithAck(event, payload);
    } catch {
      throw new ConnectionError("Conexão interrompida.");
    }
    if (result.error) throw new Error(result.error);
  }
  return {
    connect: () => {
      if (!disposed) socket.connect();
    },
    disconnect: () => {
      camera.cancel();
      socket.disconnect();
    },
    destroy: () => {
      disposed = true;
      camera.cancel();
      socket.disconnect();
    },
    apply: (op) =>
      viewer
        ? Promise.reject(new Error("Quadro em apresentação."))
        : request("operation", op),
    rename: (title) =>
      viewer
        ? Promise.reject(new Error("Quadro em apresentação."))
        : request("rename", title),
    preview: (element) => {
      if (!viewer && socket.connected) {
        if (element) socket.volatile.emit("preview", element);
        else socket.emit("preview:cancel");
      }
    },
    cursor: (x, y) => {
      if (!viewer && socket.connected) socket.volatile.emit("cursor", { x, y });
    },
    viewport: camera.update,
    requestViewport: (peer) => {
      if (socket.connected) socket.emit("viewport:request", peer);
    },
    identify: (value) => {
      const saved = saveParticipantName(value);
      if (!saved) return;
      name = saved;
      if (socket.connected) socket.emit("identify", name);
    },
  };
}
