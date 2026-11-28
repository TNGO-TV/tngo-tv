import type { H5PEditor, IUser } from "@lumieducation/h5p-server";
import { h5pFilePath } from "./academy-h5p-content-storage";

export class H5pDraftAttachmentError extends Error {
  constructor() {
    super("Lesson attachments are unavailable. Upload the images again.");
  }
}

/** Drafts accept only retained local file references. Native signed-Mux
 * references need their own D1-validated resolver; arbitrary media URLs and
 * external-provider widgets must never become an alternate delivery path.
 */
export function h5pReferences(parameters: unknown, nativePaths = new Set<string>()) {
  const paths = new Map<string, string>(),
    seen = new Set<object>();
  let nodes = 0;
  function visit(value: unknown, location: string, depth: number) {
    if (!value || typeof value !== "object") return;
    if (++nodes > 20000 || depth > 64 || seen.has(value)) throw new H5pDraftAttachmentError();
    seen.add(value);
    for (const [key, entry] of Object.entries(value)) {
      if (["__proto__", "prototype", "constructor"].includes(key))
        throw new H5pDraftAttachmentError();
      if (key === "mime" && typeof entry === "string" && /youtube|vimeo/i.test(entry))
        throw new H5pDraftAttachmentError();
      if (
        key === "library" &&
        typeof entry === "string" &&
        /^H5P\.(?:TwitterUserFeed|IFrameEmbed|YouTube|Vimeo) /.test(entry)
      )
        throw new H5pDraftAttachmentError();
      const next = location + "/" + key.replaceAll("~", "~0").replaceAll("/", "~1");
      if (key === "path" && entry !== "") {
        if (typeof entry !== "string") throw new H5pDraftAttachmentError();
        if (nativePaths.has(entry)) continue;
        const path = entry.endsWith("#tmp") ? entry.slice(0, -4) : entry;
        if (path.includes("#")) throw new H5pDraftAttachmentError();
        try {
          h5pFilePath(path);
        } catch {
          throw new H5pDraftAttachmentError();
        }
        paths.set(next, path);
      }
      visit(entry, next, depth + 1);
    }
  }
  visit(parameters, "", 0);
  return paths;
}

export async function inspectH5pSaveAttachments(
  editor: H5PEditor,
  lessonId: string,
  parameters: unknown,
  user: IUser,
  nativePaths = new Set<string>(),
) {
  const expected = h5pReferences(parameters, nativePaths);
  for (const path of new Set(expected.values())) {
    // Prefer retained content, then a still-valid upload from this actor/draft.
    try {
      if (await editor.contentStorage.fileExists(lessonId, path))
        await editor.contentStorage.getFileStats(lessonId, path, user);
      else await editor.temporaryStorage.getFileStats(path, user);
    } catch {
      throw new H5pDraftAttachmentError();
    }
  }
  return async () => {
    const actual = h5pReferences(parameters, nativePaths);
    for (const [location, path] of expected) {
      if (actual.get(location) !== path) throw new H5pDraftAttachmentError();
    }
    for (const path of new Set(actual.values())) {
      if (!(await editor.contentStorage.fileExists(lessonId, path)))
        throw new H5pDraftAttachmentError();
      await editor.contentStorage.getFileStats(lessonId, path, user);
    }
  };
}
