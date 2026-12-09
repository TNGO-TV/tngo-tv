/** A lesson editor's save and upload state, reported by the slide, quiz and video builders. */
export type EditorSession = {
  state: "idle" | "saved" | "submitted" | "conflict" | "revoked" | "closed" | "error";
  upload: "none" | "started" | "done" | "failed";
  message: string;
};
export type StudioStudent = {
  id: string;
  name: string | null;
  completion: number;
  lessonsComplete: number;
  lessonsTotal: number;
};
