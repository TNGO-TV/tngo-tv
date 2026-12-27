import { AppError } from "./contracts.ts";
import { eventId, validDate, validMonth, type CalendarEvent } from "./public-content.ts";

/** Public logistics only. Never persist arbitrary API objects, operational guides, or messages. */
export type EventPacket = Pick<CalendarEvent, "id" | "date" | "name" | "location"> & {
  savedAt: string;
};
type Cache = {
  version: 1;
  packets: Record<string, EventPacket>;
  months: Record<string, { ids: string[]; savedAt: string }>;
  saved: string[];
};
export type PacketStorage = {
  read: () => Promise<string | null>;
  write: (value: string) => Promise<void>;
  remove: () => Promise<void>;
};
const key = "tngo-public-event-logistics-v1";
const blank = (): Cache => ({ version: 1, packets: {}, months: {}, saved: [] });
const timestamp = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v) && Number.isFinite(Date.parse(v));
function packet(value: unknown): EventPacket {
  if (!value || typeof value !== "object") throw new AppError("INVALID_RESPONSE");
  const v = value as Record<string, unknown>;
  if (
    typeof v.id !== "string" ||
    !eventId.test(v.id) ||
    typeof v.date !== "string" ||
    !validDate(v.date) ||
    typeof v.name !== "string" ||
    !v.name.trim() ||
    v.name.length > 300 ||
    typeof v.location !== "string" ||
    v.location.length > 500 ||
    !timestamp(v.savedAt)
  )
    throw new AppError("INVALID_RESPONSE");
  return { id: v.id, date: v.date, name: v.name, location: v.location, savedAt: v.savedAt };
}
function decode(raw: string | null): Cache {
  if (!raw) return blank();
  if (raw.length > 1_000_000) throw new AppError("INVALID_RESPONSE");
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new AppError("INVALID_RESPONSE");
  }
  if (
    !v ||
    typeof v !== "object" ||
    v.version !== 1 ||
    !v.packets ||
    !v.months ||
    !Array.isArray(v.saved) ||
    v.saved.length > 500 ||
    Object.keys(v.packets).length > 500
  )
    throw new AppError("INVALID_RESPONSE");
  const result = blank();
  for (const [id, entry] of Object.entries(v.packets)) {
    const p = packet(entry);
    if (id !== p.id) throw new AppError("INVALID_RESPONSE");
    result.packets[id] = p;
  }
  result.saved = [
    ...new Set<string>(
      v.saved.filter((id: unknown) => typeof id === "string" && Object.hasOwn(result.packets, id)),
    ),
  ];
  for (const [month, entry] of Object.entries(v.months)) {
    const m = entry as { ids?: unknown; savedAt?: unknown };
    if (!validMonth(month) || !Array.isArray(m.ids) || !timestamp(m.savedAt))
      throw new AppError("INVALID_RESPONSE");
    result.months[month] = {
      ids: m.ids.filter(
        (id: unknown): id is string =>
          typeof id === "string" &&
          Object.hasOwn(result.packets, id) &&
          result.packets[id].date.startsWith(month),
      ),
      savedAt: m.savedAt,
    };
  }
  return result;
}
// A private app document survives process restarts. It is not an emergency information source.
const deviceStorage: PacketStorage = {
  async read() {
    if (typeof localStorage !== "undefined") return localStorage.getItem(key);
    const { File, Paths } = await import("expo-file-system");
    const file = new File(Paths.document, `${key}.json`);
    return file.exists ? file.text() : null;
  },
  async write(value) {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(key, value);
      return;
    }
    const { File, Paths } = await import("expo-file-system");
    new File(Paths.document, `${key}.json`).write(value);
  },
  async remove() {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(key);
      return;
    }
    const { File, Paths } = await import("expo-file-system");
    const file = new File(Paths.document, `${key}.json`);
    if (file.exists) file.delete();
  },
};
export function createEventPacketStore(storage: PacketStorage = deviceStorage) {
  let cache = blank(),
    loaded = false,
    revision = 0;
  let queue: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());
  const serial = <T>(action: () => Promise<T>): Promise<T> => {
    const next = queue.then(action);
    queue = next.catch(() => {});
    return next;
  };
  const load = async () => {
    if (!loaded) {
      cache = decode(await storage.read());
      loaded = true;
      emit();
    }
  };
  const commit = async (next: Cache) => {
    await storage.write(JSON.stringify(next));
    cache = next;
    emit();
  };
  // Explicit copies also work on native JS engines without structuredClone.
  const copy = (): Cache => ({
    version: 1,
    packets: { ...cache.packets },
    months: Object.fromEntries(
      Object.entries(cache.months).map(([month, value]) => [
        month,
        { ...value, ids: [...value.ids] },
      ]),
    ),
    saved: [...cache.saved],
  });
  const trim = (next: Cache) => {
    const keep = new Set(
      [
        ...next.saved,
        ...Object.values(next.packets)
          .filter((p) => !next.saved.includes(p.id))
          .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
          .map((p) => p.id),
      ].slice(0, 500),
    );
    next.packets = Object.fromEntries(Object.entries(next.packets).filter(([id]) => keep.has(id)));
    for (const m of Object.values(next.months)) m.ids = m.ids.filter((id) => keep.has(id));
  };
  return {
    revision: () => revision,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => cache,
    load: () => serial(load),
    month: (month: string) =>
      serial(async () => {
        await load();
        const m = cache.months[month];
        return m ? { events: m.ids.map((id) => cache.packets[id]), savedAt: m.savedAt } : undefined;
      }),
    get: (id: string) =>
      serial(async () => {
        await load();
        return Object.hasOwn(cache.packets, id) ? cache.packets[id] : undefined;
      }),
    put: (events: CalendarEvent[], expectedRevision: number, month?: string) =>
      serial(async () => {
        if (expectedRevision !== revision) return;
        await load();
        const savedAt = new Date().toISOString(),
          next = copy();
        const packets = events.map((event) => packet({ ...event, savedAt }));
        for (const p of packets) {
          next.packets[p.id] = p;
          // Atomically remove a rescheduled event from any previous month index.
          const currentMonth = p.date.slice(0, 7);
          for (const [monthKey, entry] of Object.entries(next.months)) {
            if (monthKey !== currentMonth && entry.ids.includes(p.id)) {
              entry.ids = entry.ids.filter((id) => id !== p.id);
            }
          }
        }
        if (month) {
          if (!validMonth(month)) throw new AppError("INVALID_RESPONSE");
          next.months[month] = {
            ids: packets.filter((p) => p.date.startsWith(month)).map((p) => p.id),
            savedAt,
          };
        }
        trim(next);
        await commit(next);
        return savedAt;
      }),
    save: (id: string, saved: boolean) =>
      serial(async () => {
        await load();
        if (!Object.hasOwn(cache.packets, id)) throw new AppError("NOT_FOUND");
        const next = copy();
        next.saved = saved
          ? [...new Set([...next.saved, id])]
          : next.saved.filter((entry) => entry !== id);
        if (next.saved.length > 500) throw new AppError("UNAVAILABLE");
        await commit(next);
      }),
    forget: (id: string) =>
      serial(async () => {
        await load();
        const next = copy();
        delete next.packets[id];
        next.saved = next.saved.filter((entry) => entry !== id);
        for (const month of Object.values(next.months))
          month.ids = month.ids.filter((entry) => entry !== id);
        await commit(next);
      }),
    /** Confirmed recovery path when persisted offline logistics JSON is damaged/corrupted. */
    recoverCorruptedCache() {
      revision++;
      return serial(async () => {
        await storage.remove();
        cache = blank();
        loaded = true;
        emit();
      });
    },
    // Invalidate pending network responses before waiting for disk operations.
    clear() {
      revision++;
      return serial(async () => {
        await storage.remove();
        cache = blank();
        loaded = true;
        emit();
      });
    },
  };
}
export const eventPacketStore = createEventPacketStore();
export const packetAsEvent = (p: EventPacket): CalendarEvent => ({
  id: p.id,
  date: p.date,
  name: p.name,
  location: p.location,
  discipline: "",
  image: null,
  link: null,
  organizer: "",
  organizerLogo: null,
  dates: "",
  level: "",
});
