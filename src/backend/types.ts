import type {
  BoardElement,
  BoardSnapshot,
  Cursor,
  Operation,
  Peer,
  Viewport,
  ViewportMessage,
} from "../../shared/schema";

export interface BoardEvents {
  snapshot: (board: BoardSnapshot) => void;
  status: (status: "connected" | "offline") => void;
  error: (message: string) => void;
  operation: (operation: Operation) => void;
  title: (title: string) => void;
  presence: (peers: Peer[]) => void;
  preview: (peer: string, element: BoardElement | null) => void;
  cursor: (cursor: Cursor) => void;
  leave: (peer: string) => void;
  viewport: (message: ViewportMessage) => void;
}

export interface BoardConnection {
  connect(): void;
  disconnect(): void;
  destroy(): void;
  apply(operation: Operation): Promise<void>;
  rename(title: string): Promise<void>;
  preview(element: BoardElement | null): void;
  cursor(x: number, y: number): void;
  viewport(viewport: Viewport, trail?: string[]): void;
  requestViewport(peer: string): void;
  identify(name: string): void;
}

export class ConnectionError extends Error {}
