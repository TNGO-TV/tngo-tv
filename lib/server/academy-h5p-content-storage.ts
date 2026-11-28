import { Readable } from "node:stream";
import { Buffer } from "node:buffer";
import type { Stream } from "node:stream";
import type {
  ContentParameters,
  IContentMetadata,
  IContentStorage,
  ILibraryName,
  IUser,
} from "@lumieducation/h5p-server";

export type H5pEditingScope = {
  organizationId: string;
  courseId: string;
  lessonId: string;
  revisionId: string;
  userId: string;
  mainLibrary?: string;
};
const MAX_FILE_BYTES = 16 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 2 * 1024 * 1024;

export function h5pFilePath(value: string) {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > 512 ||
    /[\\%\x00-\x1f\x7f]/.test(value) ||
    value.split("/").some((part) => !part || part === "." || part === "..")
  )
    throw new Error("Invalid lesson file path");
  return value;
}

/** Request-scoped editor storage. Callers must authorize the course before constructing it.
 * Each edit revision has its own prefix; a published revision is never edited here.
 */
export class H5pR2ContentStorage implements IContentStorage {
  readonly prefix: string;
  constructor(
    protected bucket: R2Bucket,
    protected scope: H5pEditingScope,
  ) {
    for (const key of ["organizationId", "courseId", "lessonId", "revisionId", "userId"] as const) {
      const value = scope[key];
      if (typeof value !== "string" || !/^[A-Za-z0-9:_-]{1,160}$/.test(value))
        throw new Error("Invalid lesson storage scope");
    }
    if (!/^draft_[A-Za-z0-9_-]+$/.test(scope.revisionId))
      throw new Error("Only draft lesson revisions can be edited");
    this.prefix = `academy/h5p/${scope.organizationId}/${scope.courseId}/${scope.lessonId}/${scope.revisionId}/`;
  }
  protected authorize(contentId: string, user?: IUser) {
    if (contentId !== this.scope.lessonId || user?.id !== this.scope.userId)
      throw new Error("Lesson access required");
  }
  protected file(contentId: string, filename: string) {
    if (contentId !== this.scope.lessonId) throw new Error("Lesson access required");
    return this.prefix + "files/" + h5pFilePath(filename);
  }
  protected contentBody(
    metadata: IContentMetadata,
    parameters: ContentParameters,
    user: IUser,
    contentId: string,
  ) {
    this.authorize(contentId, user);
    if (
      !["H5P.CoursePresentation", "H5P.QuestionSet", "H5P.InteractiveVideo"].includes(
        metadata.mainLibrary,
      )
    )
      throw new Error("Unsupported lesson format");
    if (this.scope.mainLibrary && metadata.mainLibrary !== this.scope.mainLibrary)
      throw new Error("Lesson format changed");
    const body = JSON.stringify({ metadata, parameters });
    if (new TextEncoder().encode(body).byteLength > MAX_MANIFEST_BYTES)
      throw new Error("Lesson content is too large");
    return body;
  }
  async addContent(
    metadata: IContentMetadata,
    parameters: ContentParameters,
    user: IUser,
    contentId = this.scope.lessonId,
  ) {
    const body = this.contentBody(metadata, parameters, user, contentId);
    await this.bucket.put(this.prefix + "manifest.json", body, {
      httpMetadata: { contentType: "application/json" },
    });
    return contentId;
  }
  async addFile(contentId: string, filename: string, stream: Stream, user?: IUser) {
    this.authorize(contentId, user);
    const key = this.file(contentId, filename);
    const chunks: Uint8Array[] = [];
    let length = 0;
    for await (const chunk of stream as Readable) {
      const bytes =
        typeof chunk === "string" ? new TextEncoder().encode(chunk) : new Uint8Array(chunk);
      length += bytes.byteLength;
      if (length > MAX_FILE_BYTES) throw new Error("Lesson file exceeds 16 MiB");
      chunks.push(bytes);
    }
    const body = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", body)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    const saved = await this.bucket.put(key, body, {
      onlyIf: { etagDoesNotMatch: "*" },
      customMetadata: { sha256: hash },
    });
    if (!saved && (await this.bucket.head(key))?.customMetadata?.sha256 !== hash)
      throw new Error("Lesson file already exists; choose a new filename");
  }
  async contentExists(contentId: string) {
    return (
      contentId === this.scope.lessonId &&
      Boolean(await this.bucket.head(this.prefix + "manifest.json"))
    );
  }
  async fileExists(contentId: string, filename: string) {
    return Boolean(await this.bucket.head(this.file(contentId, filename)));
  }
  protected async manifest(
    contentId: string,
    user?: IUser,
  ): Promise<{ metadata: IContentMetadata; parameters: ContentParameters }> {
    this.authorize(contentId, user);
    const object = await this.bucket.get(this.prefix + "manifest.json");
    if (!object || object.size > MAX_MANIFEST_BYTES) throw new Error("Lesson content unavailable");
    return object.json();
  }
  async getMetadata(contentId: string, user?: IUser) {
    return (await this.manifest(contentId, user)).metadata;
  }
  async getParameters(contentId: string, user?: IUser) {
    return (await this.manifest(contentId, user)).parameters;
  }
  async getFileStats(contentId: string, filename: string, user: IUser) {
    this.authorize(contentId, user);
    const object = await this.bucket.head(this.file(contentId, filename));
    if (!object) throw new Error("Lesson file unavailable");
    return { birthtime: object.uploaded, size: object.size };
  }
  async getFileStream(
    contentId: string,
    filename: string,
    user: IUser,
    start?: number,
    end?: number,
  ) {
    this.authorize(contentId, user);
    if (
      (start !== undefined && (!Number.isSafeInteger(start) || start < 0)) ||
      (end !== undefined && (!Number.isSafeInteger(end) || end < (start ?? 0)))
    )
      throw new Error("Invalid lesson file range");
    const range =
      start !== undefined || end !== undefined
        ? { offset: start ?? 0, ...(end === undefined ? {} : { length: end - (start ?? 0) + 1 }) }
        : undefined;
    const object = await this.bucket.get(
      this.file(contentId, filename),
      range ? { range } : undefined,
    );
    if (!object) throw new Error("Lesson file unavailable");
    return Readable.from(
      (async function* () {
        const reader = object.body.getReader();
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
  async listContent(user?: IUser) {
    this.authorize(this.scope.lessonId, user);
    return (await this.contentExists(this.scope.lessonId)) ? [this.scope.lessonId] : [];
  }
  async listFiles(contentId: string, user: IUser) {
    this.authorize(contentId, user);
    const prefix = this.prefix + "files/";
    const files: string[] = [];
    let cursor: string | undefined;
    do {
      const result = await this.bucket.list({ prefix, cursor });
      files.push(...result.objects.map((object) => object.key.slice(prefix.length)));
      if (files.length > 5000) throw new Error("Too many lesson files");
      cursor = result.truncated ? result.cursor : undefined;
    } while (cursor);
    return files.sort();
  }
  async deleteFile(contentId: string, filename: string, user?: IUser) {
    this.authorize(contentId, user);
    await this.bucket.delete(this.file(contentId, filename));
  }
  async deleteContent(contentId: string, user?: IUser) {
    this.authorize(contentId, user);
    for (const name of await this.listFiles(contentId, user!))
      await this.deleteFile(contentId, name, user);
    await this.bucket.delete(this.prefix + "manifest.json");
  }
  async getUsage(library: ILibraryName) {
    if (!(await this.contentExists(this.scope.lessonId)))
      return { asDependency: 0, asMainLibrary: 0 };
    const { metadata } = await this.manifest(this.scope.lessonId, {
      id: this.scope.userId,
      email: "",
      name: "",
      type: "local",
    });
    const matches = (item: ILibraryName) =>
      item.machineName === library.machineName &&
      item.majorVersion === library.majorVersion &&
      item.minorVersion === library.minorVersion;
    return {
      asDependency: (metadata.preloadedDependencies ?? []).some(matches) ? 1 : 0,
      asMainLibrary: metadata.mainLibrary === library.machineName ? 1 : 0,
    };
  }
}
