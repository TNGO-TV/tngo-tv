/** Proposed mobile/v1 DTOs, not existing server endpoints. */
export type Film = {
  id: string;
  title: string;
  description: string;
  kind: "fixture";
  captions: "en" | null;
};
export type Course = {
  id: string;
  title: string;
  lessonId: string;
  percent: number;
  completed: boolean;
};
export type Lesson = {
  id: string;
  courseId: string;
  title: string;
  body: string;
};
export type Account = { id: string; displayName: string };
export type ErrorCode =
  | "AUTH_REQUIRED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "OFFLINE"
  | "UNAVAILABLE"
  | "INVALID_RESPONSE"
  | "CANCELLED";
export class AppError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode) {
    super(code);
    this.code = code;
  }
}
export const errorMessage: Record<ErrorCode, string> = {
  AUTH_REQUIRED: "Sign in to continue.",
  FORBIDDEN: "This account does not have access.",
  NOT_FOUND: "This item is unavailable.",
  CONFLICT: "Your progress changed. Reload before saving again.",
  RATE_LIMITED: "Please wait before trying again.",
  OFFLINE: "Reconnect and try again. No changes were sent.",
  UNAVAILABLE: "The service is unavailable. Try again.",
  INVALID_RESPONSE: "The service returned an unexpected response.",
  CANCELLED: "Request cancelled.",
};
export type MobileAPI = {
  catalogue(signal?: AbortSignal): Promise<Film[]>;
  library(signal?: AbortSignal): Promise<Course[]>;
  lesson(
    courseId: string,
    lessonId: string,
    signal?: AbortSignal,
  ): Promise<Lesson>;
  progress(
    courseId: string,
    percent: number,
    signal?: AbortSignal,
  ): Promise<Course>;
};
export function parsePercent(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 100
  )
    throw new AppError("INVALID_RESPONSE");
  return value;
}
