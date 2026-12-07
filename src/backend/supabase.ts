import { createClient, type RealtimeChannel } from "@supabase/supabase-js";
import { z } from "zod";
import {
  elementSchema,
  operationSchema,
  pointSchema,
  roomCodeSchema,
  peerSchema,
  viewportMessageSchema,
  type BoardElement,
  type Operation,
  type Peer,
} from "../../shared/schema";
import { uid } from "../storage";
import { supabaseKey, supabaseUrl } from "./config";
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

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});
const deltaSchema = z.object({
  code: roomCodeSchema,
  title: z.string().max(80),
  version: z.number().int().nonnegative(),
  full: z.boolean(),
  changes: z.array(
    z.object({
      id: z.string().uuid(),
      element: elementSchema.nullable(),
      version: z.number().int(),
      operationId: z.string().uuid(),
    }),
  ),
});
const transientSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("preview"),
    peer: z.string().uuid(),
    element: elementSchema
      .extend({ points: z.array(pointSchema).max(512) })
      .nullable(),
  }),
  z.object({
    kind: z.literal("cursor"),
    peer: z.string().uuid(),
    x: z.number().finite(),
    y: z.number().finite(),
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
  }),
  viewportMessageSchema.extend({ kind: z.literal("viewport") }),
  z.object({
    kind: z.literal("viewport-request"),
    peer: z.string().uuid(),
    target: z.string().uuid(),
  }),
]);
function rpcError(error: {
  code?: string;
  message: string;
  status?: number;
}): Error {
  if (["22023", "P0001", "P0002"].includes(error.code || ""))
    return new Error(error.message);
  return new ConnectionError(
    "Não foi possível conectar ao Supabase. Tentando novamente…",
  );
}
export async function createSupabaseBoard(): Promise<string> {
  const { data, error } = await supabase
    .rpc("shareboard_create_board", {})
    .abortSignal(AbortSignal.timeout(15000));
  if (error) throw rpcError(error);
  return roomCodeSchema.parse(data?.code);
}

export function createSupabaseConnection(
  code: string,
  viewer: boolean,
  events: BoardEvents,
): BoardConnection {
  const peer = uid();
  const palette = ["#3457de", "#b24c89", "#218163", "#c27922"];
  const color =
    palette[crypto.getRandomValues(new Uint8Array(1))[0] % palette.length];
  let name = participantName(peer);
  let channel: RealtimeChannel | null = null;
  let disposed = false;
  let active = false;
  let subscribed = false;
  let lastVersion = -1;
  let requestedVersion = 0;
  let lastRead = 0;
  let reading: Promise<void> | null = null;
  let initial = true;
  let refreshRequested = false;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let lastPreview = 0;
  let lastCursor = 0;
  const camera = viewportPublisher(
    () => peer,
    (message) => send({ kind: "viewport", ...message }),
  );
  const pendingReads = new Set<AbortController>();
  async function refresh() {
    if (disposed || !active) return;
    if (reading) return reading;
    reading = (async () => {
      try {
        let passes = 0;
        do {
          refreshRequested = false;
          passes++;
          const controller = new AbortController();
          pendingReads.add(controller);
          const timeout = setTimeout(() => controller.abort(), 10000);
          let response;
          try {
            response = await supabase
              .rpc("shareboard_get_board", {
                p_code: code,
                p_since: initial ? -1 : lastVersion,
              })
              .abortSignal(controller.signal);
          } finally {
            clearTimeout(timeout);
            pendingReads.delete(controller);
          }
          if (disposed || !active) return;
          if (response.error) throw rpcError(response.error);
          const delta = deltaSchema.parse(response.data);
          if (delta.full) {
            events.snapshot({
              code: delta.code,
              title: delta.title,
              elements: delta.changes.flatMap((change) =>
                change.element ? [change.element] : [],
              ),
            });
            initial = false;
          } else {
            for (const change of delta.changes)
              events.operation({
                id: change.operationId,
                elementId: change.id,
                element: change.element,
              });
            events.title(delta.title);
          }
          lastVersion = delta.version;
          lastRead = Date.now();
          events.status("connected");
        } while (
          !disposed &&
          active &&
          passes < 2 &&
          (refreshRequested || lastVersion < requestedVersion)
        );
      } catch (error) {
        if (!disposed && active) {
          if (error instanceof ConnectionError) events.status("offline");
          else
            events.error(
              error instanceof Error
                ? error.message
                : "Não foi possível abrir este quadro.",
            );
        }
        throw error;
      } finally {
        reading = null;
        if (
          active &&
          !disposed &&
          (refreshRequested || lastVersion < requestedVersion)
        )
          scheduleRefresh();
      }
    })();
    return reading;
  }
  const refreshQuietly = () => {
    void refresh().catch(() => {});
  };
  function scheduleRefresh() {
    if (refreshTimer || disposed || !active) return;
    refreshTimer = setTimeout(
      () => {
        refreshTimer = undefined;
        refreshQuietly();
      },
      Math.max(100, 200 - (Date.now() - lastRead)),
    );
  }
  function presence() {
    if (!channel) return;
    const peers: Peer[] = [];
    for (const values of Object.values(channel.presenceState()))
      for (const value of values) {
        const parsed = peerSchema.safeParse(value);
        if (parsed.success)
          peers.push({ ...parsed.data, self: parsed.data.id === peer });
      }
    events.presence(peers);
  }
  function openChannel() {
    if (channel || disposed || !active) return;
    channel = supabase.channel(`shareboard:${code}`, {
      config: { broadcast: { self: false }, presence: { key: peer } },
    });
    channel.on("broadcast", { event: "changed" }, ({ payload }) => {
      // Public Broadcast messages are hints. Only RPC responses establish a
      // trusted version; forged future versions must never cause a read loop.
      if (
        payload &&
        Number.isSafeInteger(payload.version) &&
        payload.version > lastVersion
      ) {
        refreshRequested = true;
        scheduleRefresh();
      }
    });
    channel.on("broadcast", { event: "live" }, ({ payload }) => {
      const result = transientSchema.safeParse(payload);
      if (!result.success || result.data.peer === peer) return;
      const value = result.data;
      if (value.kind === "preview") events.preview(value.peer, value.element);
      else if (value.kind === "viewport") {
        if (value.trail.at(-1) === value.peer) events.viewport(value);
      } else if (value.kind === "viewport-request") {
        if (value.target === peer) camera.reply();
      } else
        events.cursor({
          id: value.peer,
          x: value.x,
          y: value.y,
          color: value.color,
        });
    });
    channel.on("presence", { event: "sync" }, presence);
    channel.on("presence", { event: "leave" }, ({ leftPresences }) => {
      for (const value of leftPresences)
        if (typeof value.id === "string") events.leave(value.id);
      presence();
    });
    channel.subscribe((status) => {
      if (disposed || !active) return;
      subscribed = status === "SUBSCRIBED";
      if (subscribed) {
        void channel?.track({ id: peer, name, color, viewer });
        camera.reply();
        refreshQuietly();
      } else events.presence([]);
      // HTTP polling remains available when a corporate proxy blocks WebSockets.
    });
  }
  function closeChannel() {
    subscribed = false;
    clearTimeout(refreshTimer);
    refreshTimer = undefined;
    refreshRequested = false;
    camera.cancel();
    if (channel) {
      void supabase.removeChannel(channel);
      channel = null;
    }
    for (const controller of pendingReads) controller.abort();
    pendingReads.clear();
  }
  function send(payload: z.infer<typeof transientSchema>) {
    if (active && subscribed && channel)
      void channel
        .send({ type: "broadcast", event: "live", payload })
        .catch(() => {});
  }
  return {
    connect() {
      if (disposed || active) return;
      active = true;
      initial = true;
      lastVersion = -1;
      requestedVersion = 0;
      refreshQuietly();
      openChannel();
      timer = setInterval(() => {
        if (Date.now() - lastRead >= (subscribed ? 15000 : 3000))
          refreshQuietly();
      }, 3000);
    },
    disconnect() {
      active = false;
      clearInterval(timer);
      closeChannel();
      events.status("offline");
    },
    destroy() {
      disposed = true;
      active = false;
      clearInterval(timer);
      closeChannel();
    },
    async apply(operation: Operation) {
      if (viewer) throw new Error("Quadro em apresentação.");
      if (!active) throw new ConnectionError("Conexão interrompida.");
      const op = operationSchema.parse(operation);
      const { data, error } = await supabase
        .rpc("shareboard_apply_operation", { p_code: code, p_operation: op })
        .abortSignal(AbortSignal.timeout(15000));
      if (error) throw rpcError(error);
      requestedVersion = Math.max(requestedVersion, Number(data.version));
      await refresh();
    },
    async rename(title: string) {
      if (viewer) throw new Error("Quadro em apresentação.");
      const { data, error } = await supabase
        .rpc("shareboard_rename_board", { p_code: code, p_title: title })
        .abortSignal(AbortSignal.timeout(15000));
      if (error) throw rpcError(error);
      requestedVersion = Math.max(requestedVersion, Number(data.version));
      await refresh();
    },
    preview(element: BoardElement | null) {
      if (viewer) return;
      if (element && Date.now() - lastPreview < 125) return;
      lastPreview = Date.now();
      // Previews stay small; all original pressure samples are persisted on completion.
      const preview =
        element && element.points.length > 512
          ? {
              ...element,
              points: element.points.filter(
                (_, index) =>
                  index % Math.ceil(element.points.length / 512) === 0,
              ),
            }
          : element;
      send({ kind: "preview", peer, element: preview });
    },
    cursor(x, y) {
      if (viewer) return;
      if (Date.now() - lastCursor < 250) return;
      lastCursor = Date.now();
      send({ kind: "cursor", peer, x, y, color });
    },
    viewport: camera.update,
    requestViewport(target) {
      send({ kind: "viewport-request", peer, target });
    },
    identify(value) {
      const saved = saveParticipantName(value);
      if (!saved) return;
      name = saved;
      if (subscribed) void channel?.track({ id: peer, name, color, viewer });
    },
  };
}
