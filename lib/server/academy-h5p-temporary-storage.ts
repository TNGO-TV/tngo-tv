import { Readable } from "node:stream";
import { Buffer } from "node:buffer";
import type { ITemporaryFileStorage, IUser } from "@lumieducation/h5p-server";
import {
  H5pR2ContentStorage,
  h5pFilePath,
  type H5pEditingScope,
} from "./academy-h5p-content-storage";

const MAX_BYTES = 16 * 1024 * 1024;
const MAX_LIFETIME_MS = 120 * 60 * 1000;

/** Request-scoped private uploads for one authorized editing revision.
 * Cleanup without a user remains limited to this actor's draft prefix.
 */
export class H5pR2TemporaryStorage implements ITemporaryFileStorage {
  readonly prefix: string;
  private readonly userId: string;
  constructor(
    private bucket: R2Bucket,
    scope: H5pEditingScope,
    private now: () => number = Date.now,
    private retainUntilExpiry = false,
  ) {
    this.prefix = new H5pR2ContentStorage(bucket, scope).prefix + `temporary/${scope.userId}/`;
    this.userId = scope.userId;
  }
  private authorize(userId: string | undefined) {
    if (userId !== this.userId) throw new Error("Temporary lesson file access required");
  }
  sanitizeFilename(filename: string) {
    return h5pFilePath(filename);
  }
  private key(filename: string) {
    return this.prefix + h5pFilePath(filename);
  }
  private expiration(object: R2Object) {
    const time = Number(object.customMetadata?.expiresAt);
    if (!Number.isSafeInteger(time) || time <= 0)
      throw new Error("Temporary lesson file metadata unavailable");
    return time;
  }
  private available(object: R2Object | null) {
    if (!object || this.expiration(object) <= this.now())
      throw new Error("Temporary lesson file unavailable");
  }
  async saveFile(filename: string, stream: Readable, user: IUser, expirationTime: Date) {
    this.authorize(user?.id);
    const key = this.key(filename),
      expiresAt = expirationTime.getTime(),
      remaining = expiresAt - this.now();
    if (!Number.isSafeInteger(expiresAt) || remaining <= 0 || remaining > MAX_LIFETIME_MS)
      throw new Error("Invalid temporary lesson file expiry");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of stream) {
      const bytes =
        typeof chunk === "string" ? new TextEncoder().encode(chunk) : new Uint8Array(chunk);
      size += bytes.byteLength;
      if (size > MAX_BYTES) throw new Error("Temporary lesson file exceeds 16 MiB");
      chunks.push(bytes);
    }
    if (expiresAt <= this.now()) throw new Error("Temporary lesson file expired during upload");
    const body = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const saved = await this.bucket.put(key, body, {
      onlyIf: { etagDoesNotMatch: "*" },
      customMetadata: { expiresAt: String(expiresAt) },
    });
    if (!saved) throw new Error("Temporary lesson file already exists");
    return { expiresAt: new Date(expiresAt), filename, ownedByUserId: this.userId };
  }
  async deleteFile(filename: string, ownerId: string) {
    this.authorize(ownerId);
    const key = this.key(filename);
    if (this.retainUntilExpiry) {
      const object = await this.bucket.head(key);
      if (object && this.expiration(object) > this.now()) return;
    }
    await this.bucket.delete(key);
  }
  async fileExists(filename: string, user: IUser) {
    this.authorize(user?.id);
    // Expired names remain reserved until cleanup; never overwrite an object.
    return Boolean(await this.bucket.head(this.key(filename)));
  }
  async getFileStats(filename: string, user: IUser) {
    this.authorize(user?.id);
    const object = await this.bucket.head(this.key(filename));
    this.available(object);
    return { birthtime: object!.uploaded, size: object!.size };
  }
  async getFileStream(filename: string, user: IUser, start?: number, end?: number) {
    this.authorize(user?.id);
    if (
      (start !== undefined && (!Number.isSafeInteger(start) || start < 0)) ||
      (end !== undefined && (!Number.isSafeInteger(end) || end < (start ?? 0)))
    )
      throw new Error("Invalid temporary lesson file range");
    const range =
      start !== undefined || end !== undefined
        ? { offset: start ?? 0, ...(end === undefined ? {} : { length: end - (start ?? 0) + 1 }) }
        : undefined;
    const object = await this.bucket.get(this.key(filename), range ? { range } : undefined);
    this.available(object);
    return Readable.from(
      (async function* () {
        const reader = object!.body.getReader();
        try {
          while (true) {
            const next = await reader.read();
            if (next.done) return;
            yield Buffer.from(next.value);
          }
        } finally {
          await reader.cancel();
          reader.releaseLock();
        }
      })(),
    );
  }
  async listFiles(user?: IUser) {
    if (user) this.authorize(user.id);
    const files: { filename: string; ownedByUserId: string; expiresAt: Date }[] = [];
    let cursor: string | undefined;
    do {
      // Documented R2 include option is absent from this repository's older
      // ambient types: developers.cloudflare.com/r2/api/workers/workers-api-reference/#r2listoptions
      const options: R2ListOptions & { include: "customMetadata"[] } = {
        prefix: this.prefix,
        cursor,
        include: ["customMetadata"],
      };
      const page = await this.bucket.list(options);
      for (const object of page.objects)
        files.push({
          filename: h5pFilePath(object.key.slice(this.prefix.length)),
          ownedByUserId: this.userId,
          expiresAt: new Date(this.expiration(object)),
        });
      if (files.length > 5000) throw new Error("Too many temporary lesson files");
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return files.sort((a, b) => a.filename.localeCompare(b.filename));
  }
}
