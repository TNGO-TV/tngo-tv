import type { ContentParameters, IContentMetadata, IUser } from "@lumieducation/h5p-server";
import { H5pR2ContentStorage, type H5pEditingScope } from "./academy-h5p-content-storage";

import { captureVideoReferences } from "./academy-h5p-video-text";

export class H5pDraftConflictError extends Error {
  constructor() {
    super("The saved lesson changed. Refresh before saving.");
  }
}

/** Upstream writes metadata before copying attachments. Buffer its manifest
 * writes until the complete save succeeds, then compare-and-swap the R2 object.
 * Files are immutable; keep unreferenced private files until session cleanup
 * instead of deleting bytes that another concurrent save may still need.
 */
export class H5pAtomicContentStorage extends H5pR2ContentStorage {
  private pending: string | undefined;
  private finished = false;
  constructor(
    bucket: R2Bucket,
    scope: H5pEditingScope,
    private expectedEtag: string | null,
  ) {
    super(bucket, scope);
    if (
      expectedEtag !== null &&
      (typeof expectedEtag !== "string" ||
        !/^[a-f0-9]{32}(?:-[1-9][0-9]{0,5})?$/.test(expectedEtag))
    )
      throw new Error("Invalid lesson save precondition");
  }
  private restoreReferences?: (parameters: unknown) => void;
  rememberVideoText(parameters: unknown) {
    if (this.scope.mainLibrary === "H5P.InteractiveVideo")
      this.restoreReferences = captureVideoReferences(parameters);
  }
  override async addContent(
    metadata: IContentMetadata,
    parameters: ContentParameters,
    user: IUser,
    contentId = this.scope.lessonId,
  ) {
    if (this.finished) throw new Error("Lesson save already finished");
    this.restoreReferences?.(parameters);
    this.pending = this.contentBody(metadata, parameters, user, contentId);
    return contentId;
  }
  override async contentExists(contentId: string) {
    return this.pending !== undefined && contentId === this.scope.lessonId
      ? true
      : super.contentExists(contentId);
  }
  protected override async manifest(
    contentId: string,
    user?: IUser,
  ): Promise<{ metadata: IContentMetadata; parameters: ContentParameters }> {
    this.authorize(contentId, user);
    return this.pending === undefined ? super.manifest(contentId, user) : JSON.parse(this.pending);
  }
  override async deleteFile(contentId: string, filename: string, user?: IUser) {
    this.authorize(contentId, user);
    this.file(contentId, filename); // Validate; deletion is deferred to closed-session cleanup.
  }
  override async deleteContent(contentId: string, user?: IUser) {
    this.authorize(contentId, user);
    throw new Error("Lesson saves cannot delete a draft");
  }
  abort() {
    this.pending = undefined;
    this.finished = true;
  }
  async commit() {
    if (this.pending === undefined || this.finished) throw new Error("No pending lesson save");
    const saved = await this.bucket.put(this.prefix + "manifest.json", this.pending, {
      httpMetadata: { contentType: "application/json" },
      onlyIf:
        this.expectedEtag === null ? { etagDoesNotMatch: "*" } : { etagMatches: this.expectedEtag },
    });
    if (!saved) throw new H5pDraftConflictError();
    this.finished = true;
    return { etag: saved.etag, httpEtag: saved.httpEtag };
  }
}
