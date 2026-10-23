import { AppError } from "./contracts.ts";
import type { ErrorCode } from "./contracts.ts";
const statusCodes: Partial<Record<number, ErrorCode>> = {
  401: "AUTH_REQUIRED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  429: "RATE_LIMITED",
};
/** No production client instantiated. No cookie or device-token fallback. */
export function createTransport(
  origin: string,
  token: () => Promise<string | null>,
  send: typeof fetch = fetch,
) {
  const base = new URL(origin);
  if (
    base.protocol !== "https:" ||
    base.username ||
    base.password ||
    base.pathname !== "/" ||
    base.search ||
    base.hash
  )
    throw new Error("HTTPS origin required");
  let generation = 0;
  const active = new Set<AbortController>();
  return {
    clear() {
      generation++;
      for (const controller of active) controller.abort();
      active.clear();
    },
    async request<T>(
      path: string,
      validate: (data: unknown) => T,
      options: {
        signal?: AbortSignal;
        body?: unknown;
        idempotencyKey?: string;
        auth?: "required" | "optional";
        method?: "POST" | "PUT";
      } = {},
    ): Promise<T> {
      if (
        !allowedPath(path, options.body !== undefined, options.method ?? "POST") ||
        (options.method !== undefined && options.body === undefined) ||
        path.includes("..") ||
        path.includes("//")
      )
        throw new AppError("FORBIDDEN");
      const current = generation;
      const controller = new AbortController();
      active.add(controller);
      const abort = () => controller.abort();
      options.signal?.addEventListener("abort", abort, { once: true });
      if (options.signal?.aborted) controller.abort();
      const timer = setTimeout(abort, 15000);
      try {
        const bearer = await token();
        if (current !== generation || controller.signal.aborted)
          throw new AppError("CANCELLED");
        if (!bearer && options.auth !== "optional")
          throw new AppError("AUTH_REQUIRED");
        if (options.body !== undefined && !options.idempotencyKey)
          throw new AppError("CONFLICT");
        const response = await send(new URL(path, base), {
          method: options.body === undefined ? "GET" : options.method ?? "POST",
          credentials: "omit",
          redirect: "error",
          cache: "no-store",
          signal: controller.signal,
          headers: {
            Accept: "application/json",
            ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
            ...(options.body === undefined
              ? {}
              : {
                  "Content-Type": "application/json",
                  "Idempotency-Key": options.idempotencyKey!,
                }),
          },
          body:
            options.body === undefined
              ? undefined
              : JSON.stringify(options.body),
        });
        if (current !== generation) throw new AppError("CANCELLED");
        if (!response.ok)
          throw new AppError(statusCodes[response.status] ?? "UNAVAILABLE");
        if (!response.headers.get("content-type")?.includes("application/json"))
          throw new AppError("INVALID_RESPONSE");
        let data: unknown;
        try {
          data = await response.json();
        } catch {
          throw new AppError("INVALID_RESPONSE");
        }
        if (current !== generation || controller.signal.aborted)
          throw new AppError("CANCELLED");
        try {
          return validate(data);
        } catch {
          throw new AppError("INVALID_RESPONSE");
        }
      } catch (error) {
        if (error instanceof AppError) throw error;
        throw new AppError(
          controller.signal.aborted ? "CANCELLED" : "UNAVAILABLE",
        );
      } finally {
        clearTimeout(timer);
        active.delete(controller);
        options.signal?.removeEventListener("abort", abort);
      }
    },
  };
}

/** Exact shared website routes. Never add browser identity/origin headers to native requests. */
export function allowedPath(path: string, write = false, method = "POST") {
  if (/^\/api\/mobile\/v1\/[A-Za-z0-9/_-]+$/.test(path)) return true;
  if (/^\/api\/v1\/watch\/[A-Za-z0-9_-]{1,80}\/actions$/.test(path))
    return !write || method === "PUT";
  if (path === "/api/academy/odoo/progress") return write && method === "POST";
  if (write) return false;
  return [
    /^\/api\/v1\/channels\/founding-brands$/,
    /^\/api\/v1\/news$/,
    /^\/api\/academy\/odoo\/catalog$/,
    /^\/api\/academy\/learner\/courses\/[A-Za-z0-9_-]{1,200}(\/lessons\/[A-Za-z0-9_-]{1,200}\/playback)?$/,
  ].some((pattern) => pattern.test(path));
}
