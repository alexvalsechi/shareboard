import express from "express";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { z } from "zod";
import {
  elementSchema,
  operationSchema,
  roomCodeSchema,
  participantNameSchema,
  viewportMessageSchema,
  type Peer,
} from "../shared/schema.js";
import { createStore } from "./store.js";

export function createApp(options: {
  database: string;
  origins: string[];
  staticDir?: string;
}) {
  const store = createStore(options.database);
  const app = express();
  app.disable("x-powered-by");
  // Set TRUST_PROXY only to the number of trusted reverse proxies in front of this service.
  if (process.env.TRUST_PROXY)
    app.set("trust proxy", Number(process.env.TRUST_PROXY));
  const allowed = (origin: string | undefined) =>
    !origin || options.origins.includes(origin);
  app.use(cors({ origin: (origin, cb) => cb(null, allowed(origin)) }));
  app.use(express.json({ limit: "16kb" }));
  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.post(
    "/api/boards",
    rateLimit({
      windowMs: 60_000,
      limit: 20,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
    (_req, res) => {
      try {
        res.status(201).json({ code: store.create() });
      } catch {
        res
          .status(503)
          .json({ error: "Não foi possível criar o quadro. Tente novamente." });
      }
    },
  );
  app.get("/api/boards/:code", (req, res) => {
    if (!roomCodeSchema.safeParse(req.params.code).success) {
      res.status(400).json({ error: "Código inválido." });
      return;
    }
    const board = store.get(req.params.code);
    if (!board) {
      res.status(404).json({
        error: "Quadro não encontrado. Confira as cinco letras do código.",
      });
      return;
    }
    res.json(board);
  });
  if (options.staticDir) app.use(express.static(options.staticDir));
  const http = createServer(app);
  const io = new Server(http, {
    cors: { origin: options.origins },
    allowRequest: (req, cb) => cb(null, allowed(req.headers.origin)),
    maxHttpBufferSize: 1024 * 1024,
  });
  const palette = ["#3457de", "#b24c89", "#218163", "#c27922"];
  const presence = (code: string) => {
    const peers: Peer[] = [
      ...(io.sockets.adapter.rooms.get(code) ?? []),
    ].flatMap((id) => {
      const s = io.sockets.sockets.get(id);
      return s
        ? [
            {
              id,
              name: s.data.name,
              color: s.data.color,
              viewer: s.data.viewer,
            },
          ]
        : [];
    });
    io.to(code).emit("presence", peers);
  };
  io.on("connection", (socket) => {
    let budget = 300;
    const timer = setInterval(() => {
      budget = 300;
    }, 1000);
    socket.onAny(() => {
      if (--budget < 0) socket.disconnect(true);
    });
    socket.on("join", (payload, ack) => {
      if (typeof ack !== "function" || socket.data.code) return;
      const parsed = z
        .object({
          code: roomCodeSchema,
          viewer: z.boolean(),
          name: participantNameSchema.optional(),
        })
        .safeParse(payload);
      if (!parsed.success) {
        ack({ error: "Código inválido." });
        return;
      }
      const snapshot = store.get(parsed.data.code);
      if (!snapshot) {
        ack({ error: "Quadro não encontrado. Confira o link." });
        return;
      }
      socket.data.code = parsed.data.code;
      socket.data.viewer = parsed.data.viewer;
      socket.data.color = palette[randomIntIndex(palette.length)];
      socket.data.name = parsed.data.name || `Pessoa ${socket.id.slice(0, 4)}`;
      void socket.join(parsed.data.code);
      ack({ snapshot });
      presence(parsed.data.code);
    });
    socket.on("operation", (payload, ack) => {
      if (typeof ack !== "function") return;
      const op = operationSchema.safeParse(payload);
      if (!socket.data.code || socket.data.viewer || !op.success) {
        ack({ error: "Alteração inválida." });
        return;
      }
      try {
        if (store.apply(socket.data.code, op.data))
          io.to(socket.data.code).emit("operation", op.data);
        io.to(socket.data.code).emit("preview:end", {
          peer: socket.id,
          id: op.data.elementId,
        });
        ack({ ok: true });
      } catch (error) {
        ack({
          error:
            error instanceof Error
              ? error.message
              : "Erro ao salvar. Tente novamente.",
        });
      }
    });
    socket.on("identify", (value) => {
      const name = participantNameSchema.safeParse(value);
      if (!socket.data.code || !name.success) return;
      socket.data.name = name.data;
      presence(socket.data.code);
    });
    socket.on("viewport", (value) => {
      const parsed = viewportMessageSchema.safeParse(value);
      if (
        !socket.data.code ||
        !parsed.success ||
        parsed.data.peer !== socket.id ||
        parsed.data.trail.at(-1) !== socket.id
      )
        return;
      socket.to(socket.data.code).emit("viewport", parsed.data);
    });
    socket.on("viewport:request", (target) => {
      if (typeof target !== "string" || !socket.data.code) return;
      const peer = io.sockets.sockets.get(target);
      if (peer && peer.data.code === socket.data.code)
        peer.emit("viewport:request");
    });
    socket.on("preview", (payload) => {
      if (!socket.data.code || socket.data.viewer) return;
      const element = elementSchema.safeParse(payload);
      if (element.success)
        socket
          .to(socket.data.code)
          .volatile.emit("preview", { peer: socket.id, element: element.data });
    });
    socket.on("preview:cancel", () => {
      if (socket.data.code)
        socket.to(socket.data.code).emit("preview:clear", socket.id);
    });
    socket.on("rename", (title, ack) => {
      if (typeof ack !== "function") return;
      const parsed = z.string().trim().min(1).max(80).safeParse(title);
      if (!socket.data.code || socket.data.viewer || !parsed.success) {
        ack({ error: "Título inválido." });
        return;
      }
      store.rename(socket.data.code, parsed.data);
      io.to(socket.data.code).emit("title", parsed.data);
      ack({ ok: true });
    });
    socket.on("cursor", (payload) => {
      if (!socket.data.code || socket.data.viewer) return;
      const parsed = z
        .object({ x: z.number().finite(), y: z.number().finite() })
        .safeParse(payload);
      if (parsed.success)
        socket.to(socket.data.code).volatile.emit("cursor", {
          ...parsed.data,
          id: socket.id,
          color: socket.data.color,
        });
    });
    socket.on("disconnect", () => {
      clearInterval(timer);
      if (socket.data.code) {
        socket.to(socket.data.code).emit("preview:clear", socket.id);
        socket.to(socket.data.code).emit("cursor:remove", socket.id);
        presence(socket.data.code);
      }
    });
  });
  return {
    app,
    http,
    io,
    store,
    close: () =>
      new Promise<void>((resolve) =>
        io.close(() => {
          store.close();
          resolve();
        }),
      ),
  };
}

function randomIntIndex(length: number) {
  return Math.floor(Math.random() * length);
}
