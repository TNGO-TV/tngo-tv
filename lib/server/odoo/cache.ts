import { getAcademyOdooConfig } from "./config";

type Entry<T> = { value: T; expiresAt: number };

const store = new Map<string, Entry<unknown>>();

export function cacheGet<T>(key: string): T | undefined {
  const hit = store.get(key);
  if (!hit) return undefined;
  if (Date.now() > hit.expiresAt) {
    store.delete(key);
    return undefined;
  }
  return hit.value as T;
}

export function cacheSet<T>(key: string, value: T, ttlMs?: number): void {
  const ttl = ttlMs ?? getAcademyOdooConfig().cacheTtlMs;
  store.set(key, { value, expiresAt: Date.now() + ttl });
}

export function cacheInvalidate(prefix?: string): number {
  if (!prefix) {
    const n = store.size;
    store.clear();
    return n;
  }
  let n = 0;
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
      n += 1;
    }
  }
  return n;
}

export async function cacheRemember<T>(key: string, loader: () => Promise<T>, ttlMs?: number): Promise<T> {
  const hit = cacheGet<T>(key);
  if (hit !== undefined) return hit;
  const value = await loader();
  cacheSet(key, value, ttlMs);
  return value;
}
