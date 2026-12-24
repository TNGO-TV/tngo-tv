import { socialPathAllowed } from "./social-data.ts";
import { isCourseId, isLessonPair, isResourceId } from "./academy-identifiers.ts";
import { AppError } from "./contracts.ts";
import type { ErrorCode } from "./contracts.ts";
import { publicReadPath } from "./public-content.ts";
import { liveShoppingPath } from "./live-shopping.ts";
const statusCodes: Partial<Record<number, ErrorCode>> = {
  401: "AUTH_REQUIRED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  428: "CHECK_REQUIRED",
  429: "RATE_LIMITED",
};
export type LessonFile = { mime: string; bytes: Uint8Array };
const maxFileBytes = 24_000_000;
export async function readLessonFile(response: Response, image = false): Promise<LessonFile> {
  const maxBytes = image ? 12 * 1024 * 1024 : maxFileBytes;
  const mime = response.headers.get("content-type")?.split(";")[0].trim() ?? "";
  if (
    !(
      image
        ? ["image/webp", "image/png", "image/jpeg"]
        : ["application/pdf", "image/png", "image/jpeg", "application/octet-stream"]
    ).includes(mime) ||
    Number(response.headers.get("content-length")) > maxBytes
  )
    throw new AppError("INVALID_RESPONSE");
  let bytes: Uint8Array;
  if (response.body?.getReader) {
    const reader = response.body.getReader(),
      chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) throw new AppError("INVALID_RESPONSE");
        chunks.push(value);
      }
    } catch (error) {
      await reader.cancel().catch(() => {});
      throw error;
    } finally {
      reader.releaseLock();
    }
    bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } else bytes = new Uint8Array(await response.arrayBuffer());
  if (
    !bytes.length ||
    bytes.length > maxBytes ||
    (mime === "application/pdf" && new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") ||
    (mime === "image/png" &&
      ![137, 80, 78, 71, 13, 10, 26, 10].every((value, i) => bytes[i] === value)) ||
    (mime === "image/webp" &&
      (bytes.length < 20 ||
        new TextDecoder().decode(bytes.slice(0, 4)) !== "RIFF" ||
        new TextDecoder().decode(bytes.slice(8, 12)) !== "WEBP" ||
        new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true) + 8 !==
          bytes.length)) ||
    (mime === "image/jpeg" && !(bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255))
  )
    throw new AppError("INVALID_RESPONSE");
  return { mime, bytes };
}
export function isLessonFilePath(path: string) {
  const match =
    /^\/api\/academy\/learner\/courses\/([^/?]+)\/lessons\/([^/?]+)\/file(?:\?resource=([^&#]+))?$/.exec(
      path,
    );
  return (
    !!match &&
    isLessonPair(match[1], match[2]) &&
    (match[3] === undefined || isResourceId(match[3]))
  );
}
export function isPreviewFilePath(path: string) {
  const match =
    /^\/api\/academy\/courses\/([^/?]+)\/preview\/([^/?]+)\/file(?:\?resource=([^&#]+))?$/.exec(
      path,
    );
  return (
    !!match &&
    isLessonPair(match[1], match[2]) &&
    (match[3] === undefined || isResourceId(match[3]))
  );
}
/** No production client instantiated. No cookie or device-token fallback. */
export function createTransport(
  origin: string,
  token: () => Promise<string | null>,
  send: typeof fetch = fetch,
  capabilities: { accountDeletion?: boolean } = {},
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
        response?: "file" | "image";
      } = {},
    ): Promise<T> {
      if (
        (path === "/api/account/delete" &&
          (capabilities.accountDeletion !== true || options.auth !== "required")) ||
        !allowedPath(path, options.body !== undefined, options.method ?? "POST") ||
        (options.method !== undefined && options.body === undefined) ||
        (options.response === "file" &&
          ((!isLessonFilePath(path) && !isPreviewFilePath(path)) ||
            options.body !== undefined ||
            (options.auth === "optional" && !isPreviewFilePath(path)))) ||
        (options.response === "image" &&
          (!socialPathAllowed(path, false, "GET") ||
            !path.startsWith("/api/social/images/") ||
            options.body !== undefined ||
            options.auth === "optional")) ||
        (options.body instanceof FormData &&
          (path !== "/api/feedback" || options.auth === "optional")) ||
        (options.body instanceof Uint8Array &&
          (!["/api/social/images", "/api/social/stories"].includes(path) ||
            options.body.byteLength === 0 ||
            options.body.byteLength > (path === "/api/social/stories" ? 20 : 12) * 1024 * 1024 ||
            options.auth === "optional")) ||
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
      let timedOut = false;
      const timer = setTimeout(
        () => {
          timedOut = true;
          abort();
        },
        path === "/api/social/stories" && options.body instanceof Uint8Array ? 60000 : 15000,
      );
      try {
        const bearer = await token();
        if (current !== generation || controller.signal.aborted) throw new AppError("CANCELLED");
        if (!bearer && options.auth !== "optional") throw new AppError("AUTH_REQUIRED");
        if (options.body !== undefined && !options.idempotencyKey) throw new AppError("CONFLICT");
        const response = await send(new URL(path, base), {
          method: options.body === undefined ? "GET" : (options.method ?? "POST"),
          credentials: "omit",
          redirect: "error",
          cache: "no-store",
          signal: controller.signal,
          headers: {
            Accept:
              options.response === "image"
                ? "image/webp,image/png,image/jpeg"
                : options.response === "file"
                  ? "application/pdf,image/png,image/jpeg,application/octet-stream"
                  : "application/json",
            ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
            ...(options.body === undefined
              ? {}
              : {
                  ...(options.body instanceof FormData
                    ? {}
                    : {
                        "Content-Type":
                          options.body instanceof Uint8Array
                            ? path === "/api/social/stories"
                              ? new TextDecoder().decode(options.body.subarray(4, 8)) === "ftyp"
                                ? "video/mp4"
                                : "video/webm"
                              : "image/webp"
                            : "application/json",
                      }),
                  "Idempotency-Key": options.idempotencyKey!,
                }),
          },
          body:
            options.body === undefined
              ? undefined
              : options.body instanceof FormData
                ? options.body
                : options.body instanceof Uint8Array
                  ? new Uint8Array(options.body).buffer
                  : JSON.stringify(options.body),
        });
        if (current !== generation) throw new AppError("CANCELLED");
        if (!response.ok) {
          if (
            response.status === 409 &&
            /^\/api\/(?:social|v1\/live-shopping)\//.test(path) &&
            response.headers.get("content-type")?.includes("application/json")
          ) {
            const reason = await response.json().catch(() => null);
            if (reason?.error === "PROFILE_REQUIRED") throw new AppError("PROFILE_REQUIRED");
          }
          throw new AppError(statusCodes[response.status] ?? "UNAVAILABLE");
        }
        if (
          !options.response &&
          !response.headers.get("content-type")?.includes("application/json")
        )
          throw new AppError("INVALID_RESPONSE");
        let data: unknown;
        try {
          data = options.response
            ? await readLessonFile(response, options.response === "image")
            : await response.json();
        } catch {
          throw new AppError("INVALID_RESPONSE");
        }
        if (current !== generation || controller.signal.aborted) throw new AppError("CANCELLED");
        try {
          return validate(data);
        } catch {
          throw new AppError("INVALID_RESPONSE");
        }
      } catch (error) {
        // A slow connection is a failure the person can retry, not a request someone cancelled.
        if (timedOut && current === generation && !options.signal?.aborted)
          throw new AppError("UNAVAILABLE");
        if (error instanceof AppError) throw error;
        throw new AppError(controller.signal.aborted ? "CANCELLED" : "UNAVAILABLE");
      } finally {
        clearTimeout(timer);
        active.delete(controller);
        options.signal?.removeEventListener("abort", abort);
      }
    },
  };
}

/** Published titles only: one search phrase, nothing else. */
export function searchPath(path: string) {
  return /^\/api\/search\?q=(?:[A-Za-z0-9_.!~*'()-]|%[0-9A-F]{2}){1,900}$/.test(path);
}

/** Exact shared website routes. Never add browser identity/origin headers to native requests. */
export function allowedPath(path: string, write = false, method = "POST") {
  if (path === "/api/feedback") return write && method === "POST";
  if (path === "/api/account/delete") return write && method === "POST";
  if (path.startsWith("/api/social/")) return socialPathAllowed(path, write, method);
  if (path.startsWith("/api/v1/live-shopping")) return liveShoppingPath(path, write, method);
  if (/^\/api\/mobile\/v1\/[A-Za-z0-9/_-]+$/.test(path)) return true;
  if (/^\/api\/v1\/watch\/[A-Za-z0-9_-]{1,80}\/actions$/.test(path))
    return !write || method === "PUT";
  const progress = /^\/api\/academy\/learner\/courses\/([^/]+)\/progress$/.exec(path);
  if (progress) return write && method === "POST" && isCourseId(progress[1]);
  const tool =
    /^\/api\/academy\/learner\/courses\/([^/]+)\/lessons\/([^/]+)\/(content|notes|captions|forum)$/.exec(
      path,
    );
  if (tool)
    return (
      isLessonPair(tool[1], tool[2]) &&
      (!write || (method === "POST" && ["content", "notes", "forum"].includes(tool[3])))
    );
  if (isLessonFilePath(path)) return !write;
  if (isPreviewFilePath(path)) return !write;
  if (path === "/api/academy/learner/courses") return !write;
  const course = /^\/api\/academy\/courses\/([^/]+)$/.exec(path);
  if (course) return !write && isCourseId(course[1]);
  const preview = /^\/api\/academy\/courses\/([^/]+)\/preview\/([^/]+)(?:\/(content|view))?$/.exec(
    path,
  );
  if (preview)
    return (
      isLessonPair(preview[1], preview[2]) &&
      (write
        ? method === "POST" && ["content", "view"].includes(preview[3])
        : preview[3] !== "view")
    );
  if (write) return false;
  if (publicReadPath(path)) return true;
  if (searchPath(path)) return true;
  return [
    /^\/api\/v1\/channels\/founding-brands$/,
    /^\/api\/v1\/news$/,
    /^\/api\/academy\/learner\/courses\/[A-Za-z0-9_-]{1,200}(\/lessons\/[A-Za-z0-9_-]{1,200}\/playback)?$/,
  ].some((pattern) => pattern.test(path));
}
