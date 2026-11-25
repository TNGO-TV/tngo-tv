import { useEffect, useState } from "react";
export function useResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ source: typeof load; attempt: number; data?: T; error?: unknown }>();
  // A different loader/retry hides old data immediately, before effects run.
  const current = result?.source === load && result.attempt === attempt ? result : undefined;
  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => load(controller.signal))
      .then((data) => {
        if (!controller.signal.aborted) setResult({ source: load, attempt, data });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ source: load, attempt, error });
      });
    return () => controller.abort();
  }, [load, attempt]);
  return { data: current?.data, error: current?.error, retry: () => setAttempt((value) => value + 1) };
}
