import { AppError } from "./contracts.ts";
import { object } from "./site-data.ts";
import type { createTransport } from "./transport.ts";

/** Shared PR #31: GET/PUT /api/v1/watch/:itemId/actions. Bunker is independent of Hit/Miss. */
export type FilmActions = {
  reaction: "hit" | "miss" | null;
  bunker: boolean;
  flipped: boolean;
};
export type FilmAction = "hit" | "miss" | "bunker" | "flip";
export function parseFilmActions(value: unknown): FilmActions {
  const item = object(value);
  if (
    (item.reaction !== null &&
      item.reaction !== "hit" &&
      item.reaction !== "miss") ||
    typeof item.bunker !== "boolean" ||
    typeof item.flipped !== "boolean"
  )
    throw new AppError("INVALID_RESPONSE");
  return {
    reaction: item.reaction as FilmActions["reaction"],
    bunker: item.bunker,
    flipped: item.flipped,
  };
}
type Snapshot = { value?: FilmActions; pending: boolean; error?: unknown };
/** One request at a time; never persist tokens, optimistic actions or failed writes. */
export function createFilmActions(
  api: ReturnType<typeof createTransport>,
  id: string,
) {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw new AppError("INVALID_RESPONSE");
  const path = `/api/v1/watch/${id}/actions`;
  let controller = new AbortController(),
    revision = 0,
    active = true,
    disposed = false;
  const listeners = new Set<() => void>();
  let snapshot: Snapshot = { pending: false };
  const publish = (next: Snapshot, current: number) => {
    if (
      disposed ||
      !active ||
      current !== revision ||
      controller.signal.aborted
    )
      return;
    snapshot = next;
    listeners.forEach((listener) => listener());
  };
  const run = async (kind?: FilmAction) => {
    if (snapshot.pending || disposed || (kind && (!active || !snapshot.value)))
      return;
    if (!active) {
      active = true;
      controller = new AbortController();
      revision++;
    }
    const current = revision,
      value = snapshot.value;
    publish({ value, pending: true }, current);
    try {
      const active =
        kind === "bunker"
          ? !value!.bunker
          : kind === "flip"
            ? true
            : value?.reaction !== kind;
      const next = await api.request(path, parseFilmActions, {
        signal: controller.signal,
        ...(kind
          ? {
              method: "PUT" as const,
              body: { kind, active },
              idempotencyKey: `${id}-${kind}-${Date.now()}`,
            }
          : {}),
      });
      publish({ value: next, pending: false }, current);
    } catch (error) {
      // After an uncertain write, read again before accepting another toggle.
      publish(
        { value: kind ? undefined : value, pending: false, error },
        current,
      );
    }
  };
  const suspend = () => {
    revision++;
    active = false;
    controller.abort();
    snapshot = { pending: false };
    listeners.forEach((listener) => listener());
  };
  return {
    snapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load: () => run(),
    change: (kind: FilmAction) => run(kind),
    suspend,
    dispose: () => {
      disposed = true;
      suspend();
      listeners.clear();
    },
  };
}
