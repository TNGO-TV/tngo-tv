export type ErrorCode =
  | "PROFILE_REQUIRED"
  | "AUTH_REQUIRED"
  | "FORBIDDEN"
  /** A free viewer has to pass the site's human check, which only a browser can run. */
  | "CHECK_REQUIRED"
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
  PROFILE_REQUIRED: "Create your profile.",
  FORBIDDEN: "This account does not have access.",
  CHECK_REQUIRED: "Open this on tngo.tv to watch it.",
  NOT_FOUND: "This item is unavailable.",
  CONFLICT: "Your progress changed. Reload before saving again.",
  RATE_LIMITED: "Please wait before trying again.",
  OFFLINE: "Reconnect and try again. No changes were sent.",
  UNAVAILABLE: "The service is unavailable. Try again.",
  INVALID_RESPONSE: "The service returned an unexpected response.",
  CANCELLED: "This stopped loading. Try again.",
};
