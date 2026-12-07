import { z } from "zod";

const coordinate = z.number().finite().min(-1e7).max(1e7);
export const pointSchema = z.tuple([
  coordinate,
  coordinate,
  z.number().min(0).max(1),
]);
export const elementSchema = z.object({
  id: z.string().uuid(),
  type: z.enum([
    "pen",
    "rectangle",
    "ellipse",
    "diamond",
    "arrow",
    "line",
    "text",
  ]),
  x: coordinate,
  y: coordinate,
  width: coordinate,
  height: coordinate,
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  size: z.number().min(1).max(48),
  fill: z.boolean(),
  points: z.array(pointSchema).max(12000),
  text: z.string().max(2000),
});
export const operationSchema = z
  .object({
    id: z.string().uuid(),
    elementId: z.string().uuid(),
    element: elementSchema.nullable(),
  })
  .refine((op) => !op.element || op.element.id === op.elementId);
export const roomCodeSchema = z.string().regex(/^[a-z]{5}$/);
export const participantNameSchema = z.string().trim().min(1).max(40);
export const peerSchema = z.object({
  id: z.string().min(1).max(80),
  name: participantNameSchema,
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  viewer: z.boolean(),
});
// World coordinates of the viewport center, independent of screen dimensions.
export const viewportSchema = z.object({
  x: z.number().finite().min(-1e9).max(1e9),
  y: z.number().finite().min(-1e9).max(1e9),
  zoom: z.number().min(0.1).max(8),
});
export const viewportMessageSchema = z.object({
  peer: z.string().min(1).max(80),
  viewport: viewportSchema,
  // A bounded path prevents loops when participants follow each other.
  trail: z.array(z.string().min(1).max(80)).min(1).max(16),
});
export type Viewport = z.infer<typeof viewportSchema>;
export type ViewportMessage = z.infer<typeof viewportMessageSchema>;
export type BoardElement = z.infer<typeof elementSchema>;
export type Point = z.infer<typeof pointSchema>;
export type Operation = z.infer<typeof operationSchema>;
export type Tool = BoardElement["type"] | "select" | "hand" | "eraser";
export interface BoardSnapshot {
  code: string;
  title: string;
  elements: BoardElement[];
}
export type Peer = z.infer<typeof peerSchema> & { self?: boolean };
export interface Cursor {
  id: string;
  x: number;
  y: number;
  color: string;
}
