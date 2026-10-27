import { isCourseId, isLessonPair, isResourceId } from "./academy-identifiers.ts";
import { AppError } from "./contracts.ts";
import type { ErrorCode } from "./contracts.ts";
import { publicReadPath } from "./public-content.ts";
const statusCodes: Partial<Record<number, ErrorCode>> = {
  401: "AUTH_REQUIRED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  429: "RATE_LIMITED",
};
export type LessonFile = { mime: string; bytes: Uint8Array };
const maxFileBytes = 24_000_000;
export async function readLessonFile(response: Response): Promise<LessonFile> {
  const mime = response.headers.get("content-type")?.split(";")[0].trim() ?? "";
  if (!["application/pdf", "image/png", "image/jpeg", "application/octet-stream"].includes(mime) ||
      Number(response.headers.get("content-length")) > maxFileBytes) throw new AppError("INVALID_RESPONSE");
  let bytes: Uint8Array;
  if (response.body?.getReader) {
    const reader = response.body.getReader(), chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { value, done } = await reader.read(); if (done) break;
        size += value.byteLength;
        if (size > maxFileBytes) throw new AppError("INVALID_RESPONSE");
        chunks.push(value);
      }
    } catch (error) { await reader.cancel().catch(() => {}); throw error; }
    finally { reader.releaseLock(); }
    bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  } else bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length > maxFileBytes ||
      (mime === "application/pdf" && new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") ||
      (mime === "image/png" && ![137,80,78,71,13,10,26,10].every((value, i) => bytes[i] === value)) ||
      (mime === "image/jpeg" && !(bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)))
    throw new AppError("INVALID_RESPONSE");
  return { mime, bytes };
}
export function isLessonFilePath(path: string) {
  const match = /^\/api\/academy\/odoo\/lessons\/([^/?]+)\/([^/?]+)\/file(?:\?resource=([^&#]+))?$/.exec(path);
  return !!match && isLessonPair(match[1], match[2]) && (match[3] === undefined || isResourceId(match[3]));
}
export function isPreviewFilePath(path: string) {
  const match = /^\/api\/academy\/courses\/([^/?]+)\/preview\/([^/?]+)\/file(?:\?resource=([^&#]+))?$/.exec(path);
  return !!match && isLessonPair(match[1], match[2]) && (match[3] === undefined || isResourceId(match[3]));
}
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
        response?: "file";
      } = {},
    ): Promise<T> {
      if (
        !allowedPath(path, options.body !== undefined, options.method ?? "POST") ||
        (options.method !== undefined && options.body === undefined) ||
        (options.response === "file" && ((!isLessonFilePath(path) && !isPreviewFilePath(path)) || options.body !== undefined || (options.auth === "optional" && !isPreviewFilePath(path)))) ||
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
            Accept: options.response === "file" ? "application/pdf,image/png,image/jpeg,application/octet-stream" : "application/json",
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
        if (!options.response && !response.headers.get("content-type")?.includes("application/json"))
          throw new AppError("INVALID_RESPONSE");
        let data: unknown;
        try {
          data = options.response === "file" ? await readLessonFile(response) : await response.json();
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
  const tool = /^\/api\/academy\/odoo\/lessons\/([^/]+)\/([^/]+)\/(content|notes|captions|forum)$/.exec(path);
  if (tool) return isLessonPair(tool[1], tool[2]) && (!write || (method === "POST" && ["content", "notes", "forum"].includes(tool[3])));
  if (isLessonFilePath(path)) return !write;
  if (isPreviewFilePath(path)) return !write;
  if (path === "/api/academy/learner/courses") return !write;
  const course = /^\/api\/academy\/courses\/([^/]+)$/.exec(path);
  if (course) return !write && isCourseId(course[1]);
  const preview = /^\/api\/academy\/courses\/([^/]+)\/preview\/([^/]+)(?:\/(content|view))?$/.exec(path);
  if (preview) return isLessonPair(preview[1], preview[2]) && (write ? method === "POST" && ["content", "view"].includes(preview[3]) : preview[3] !== "view");
  if (write) return false;
  if (publicReadPath(path)) return true;
  return [
    /^\/api\/v1\/channels\/founding-brands$/,
    /^\/api\/v1\/news$/,
    /^\/api\/academy\/odoo\/catalog$/,
    /^\/api\/academy\/learner\/courses\/[A-Za-z0-9_-]{1,200}(\/lessons\/[A-Za-z0-9_-]{1,200}\/playback)?$/,
  ].some((pattern) => pattern.test(path));
}
