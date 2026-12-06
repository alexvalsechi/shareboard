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
export type BoardElement = z.infer<typeof elementSchema>;
export type Point = z.infer<typeof pointSchema>;
export type Operation = z.infer<typeof operationSchema>;
export type Tool = BoardElement["type"] | "select" | "hand" | "eraser";
export interface BoardSnapshot {
  code: string;
  title: string;
  elements: BoardElement[];
}
export interface Peer {
  id: string;
  color: string;
  viewer: boolean;
}
export interface Cursor {
  id: string;
  x: number;
  y: number;
  color: string;
}
