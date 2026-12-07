import { roomCodeSchema } from "../../shared/schema";
import { serverUrl, useSupabase } from "./config";
import type { BoardConnection, BoardEvents } from "./types";

export async function createConnection(
  code: string,
  viewer: boolean,
  events: BoardEvents,
): Promise<BoardConnection> {
  if (useSupabase)
    return (await import("./supabase")).createSupabaseConnection(
      code,
      viewer,
      events,
    );
  return (await import("./socket")).createSocketConnection(
    code,
    viewer,
    events,
  );
}
export async function createBoard(): Promise<string> {
  if (useSupabase) return (await import("./supabase")).createSupabaseBoard();
  const response = await fetch(`${serverUrl}/api/boards`, {
    method: "POST",
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 429)
    throw new Error(
      "Muitos quadros criados. Aguarde um minuto e tente novamente.",
    );
  const result = (await response.json()) as { code?: string; error?: string };
  if (!response.ok)
    throw new Error(result.error || "Não foi possível criar o quadro.");
  return roomCodeSchema.parse(result.code);
}
