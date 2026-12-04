type LogContext = {
  request?: Request;
  requestId?: string;
  status?: number;
  jobId?: string;
};

const errorNames = new Set([
  "Error",
  "TypeError",
  "RangeError",
  "SyntaxError",
  "ReferenceError",
  "AbortError",
  "TimeoutError",
  "NetworkError",
  "AggregateError",
]);

// Only IDs minted by the Academy, Studio upload and media processing paths may be logged.
const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const jobIdPattern = new RegExp(
  `^(?:(?:academy_upload|mux_upload|upload)_${uuid}|processing_asset_(?:${uuid}(?:_adaptive_package)?|[0-9a-f]{64}_adaptive_package))$`,
);

const maxBytes = 8192;
const encoder = new TextEncoder();

function redact(value: string, limit: number) {
  // Omit oversized inputs rather than exposing a token split at the input boundary.
  if (value.length > 65536) return "[omitted]";
  return value
    .replace(
      /\b(?:set-cookie|cookie|authorization|(?:request[ ._-]?)?body)["\x27]?\s*[:=][^\r\n]*/gi,
      "[redacted]",
    )
    .replace(/\b(?:token|password|api[_-]?key|secret)["\x27]?\s*[:=]\s*\S+/gi, "[redacted]")
    .replace(/\bbearer\s+[^\s,;]+/gi, "[redacted]")
    .replace(/\b(?:sk_|pk_|rk_|whsec_)[\w-]+/gi, "[redacted]")
    .replace(/\b[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, (part) =>
      part.startsWith("eyJ") || part.split(".").every((segment) => segment.length >= 8)
        ? "[redacted]"
        : part,
    )
    .replace(/(?<![\w.+%'-])[\w.+%'-]+(?:@|%40)(?:[\w-]+\.)+[\w-]+/gi, "[redacted]")
    .replace(/(\b\w+:\/\/)[^/\s?#]+@/g, "$1[redacted]@")
    .replace(/\?[^\s)\]}>"']*/g, "?[redacted]")
    .replace(/[A-Za-z0-9_+/=-]{24,}/g, "[redacted]")
    .replace(/\p{Cc}/gu, " ")
    .slice(0, limit)
    .toWellFormed();
}

type Failure = { type: string; message?: string; stack: string[]; cause?: Failure };

function describe(error: unknown, depth = 0): Failure {
  if (!(error instanceof Error)) {
    return {
      type: "UnknownError",
      message: typeof error === "string" ? redact(error, 480) : undefined,
      stack: [],
    };
  }
  // A JSON parser may include the input in its message and repeat it across stack lines.
  if (error instanceof SyntaxError || error.name === "SyntaxError") {
    const failure: Failure = { type: "SyntaxError", stack: [] };
    const message = error.message;
    if (message === "Invalid JSON" || message === "Invalid Stripe response JSON")
      failure.message = message;
    // The Stripe adapter supplies a sanitized message and a validated provider reference.
    const reference = error.cause;
    if (
      message === "Invalid Stripe response JSON" &&
      depth < 2 &&
      typeof reference === "string" &&
      /^req_[A-Za-z0-9]{1,64}$/.test(reference)
    )
      failure.cause = describe(reference, depth + 1);
    return failure;
  }
  const name = error.name;
  const type = errorNames.has(name) ? name : "Error";
  const stack =
    typeof error.stack === "string" && error.stack.length <= 65536
      ? error.stack
          .split("\n")
          .filter((frame) => /^\s*at\s/.test(frame))
          .slice(0, 20)
          .map((frame) => redact(frame.trim(), 512))
      : [];
  const failure: Failure = {
    type,
    message: typeof error.message === "string" ? redact(error.message, 480) : undefined,
    stack,
  };
  if (depth < 2 && error.cause !== undefined) failure.cause = describe(error.cause, depth + 1);
  return failure;
}

function write(scope: string, context: LogContext, level: "error" | "event", error?: unknown) {
  try {
    const id = context.requestId ?? context.request?.headers.get("x-request-id");
    const jobId = context.jobId;
    const failure = level === "error" ? describe(error) : undefined;
    const record = {
      level,
      scope:
        typeof scope === "string" &&
        scope.length <= 80 &&
        /^[a-z][a-z0-9]*(?:[.-][a-z][a-z0-9]*)*$/.test(scope)
          ? scope
          : "unknown",
      requestId:
        id && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : crypto.randomUUID(),
      method: context.request && redact(context.request.method, 16),
      pathname:
        context.request &&
        new URL(context.request.url).pathname
          .split("/")
          .map((segment) => redact(segment, 256))
          .join("/")
          .slice(0, 256),
      jobId: typeof jobId === "string" && jobIdPattern.test(jobId) ? jobId : undefined,
      status:
        Number.isInteger(context.status) && context.status! >= 100 && context.status! <= 599
          ? context.status
          : undefined,
      error: failure,
    };
    let line = JSON.stringify(record);
    const stacks: string[][] = [];
    for (let entry = failure; entry; entry = entry.cause) stacks.push(entry.stack);
    while (encoder.encode(line).length >= maxBytes) {
      const longest = stacks.reduce<string[] | undefined>(
        (best, stack) => (!best || stack.length > best.length ? stack : best),
        undefined,
      );
      if (!longest?.length) break;
      longest.pop();
      line = JSON.stringify(record);
    }
    if (encoder.encode(line).length >= maxBytes) return;
    if (level === "error") console.error(line);
    else console.info(line);
  } catch {
    // Logging must not interrupt the original operation, even if a getter or sink fails.
  }
}

export function logError(scope: string, error: unknown, context: LogContext = {}) {
  write(scope, context, "error", error);
}

export function logEvent(scope: string, context: LogContext = {}) {
  write(scope, context, "event");
}
