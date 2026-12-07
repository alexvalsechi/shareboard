import {
  participantNameSchema,
  viewportSchema,
  type Viewport,
  type ViewportMessage,
} from "../../shared/schema";
import { storage } from "../storage";

const nameKey = "shareboard:participant-name";
export function participantName(id: string) {
  const saved = participantNameSchema.safeParse(storage.get(nameKey, ""));
  return saved.success ? saved.data : `Pessoa ${id.slice(0, 4)}`;
}
export function saveParticipantName(name: string) {
  const result = participantNameSchema.safeParse(name);
  if (!result.success) return null;
  storage.set(nameKey, result.data);
  return result.data;
}

// Coalesce camera changes and always send the last position after a gesture.
// Presence is only updated for identity, never for animation frames.
export function viewportPublisher(
  id: () => string | undefined,
  send: (message: ViewportMessage) => void,
) {
  let latest: { viewport: Viewport; trail: string[] } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastSent = 0;
  function schedule() {
    if (timer || !latest) return;
    timer = setTimeout(
      () => {
        timer = undefined;
        const peer = id();
        if (
          !peer ||
          !latest ||
          latest.trail.includes(peer) ||
          latest.trail.length >= 16
        )
          return;
        lastSent = Date.now();
        send({
          peer,
          viewport: latest.viewport,
          trail: [...latest.trail, peer],
        });
      },
      Math.max(0, 100 - (Date.now() - lastSent)),
    );
  }
  return {
    update(viewport: Viewport, trail: string[] = []) {
      const result = viewportSchema.safeParse(viewport);
      if (!result.success) return;
      latest = { viewport: result.data, trail };
      schedule();
    },
    reply: schedule,
    cancel() {
      clearTimeout(timer);
      timer = undefined;
    },
  };
}
