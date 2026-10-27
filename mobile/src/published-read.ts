/** Public data is never retained as a fresh response after focus, refresh or withdrawal. */
export function createPublishedRead<T>(load: (signal: AbortSignal) => Promise<T>) {
  let value: { data?: T; error?: unknown } = {}, revision = 0, controller: AbortController | undefined;
  const listeners = new Set<() => void>();
  const emit = (next: typeof value) => { value = next; listeners.forEach((listener) => listener()); };
  const suspend = () => { revision++; controller?.abort(); controller = undefined; emit({}); };
  return {
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    snapshot: () => value,
    suspend,
    async refresh() {
      suspend(); const current = revision; controller = new AbortController();
      try { const data = await load(controller.signal); if (revision === current) emit({ data }); }
      catch (error) { if (revision === current) emit({ error }); }
    },
  };
}
