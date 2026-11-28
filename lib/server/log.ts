type LogContext = {
  request?: Request;
  requestId?: string;
  status?: number;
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

function describe(error: unknown, depth = 0): Record<string, unknown> {
  if (!(error instanceof Error)) return { type: "UnknownError" };
  const type = errorNames.has(error.name) ? error.name : "Error";
  return depth < 2 && error.cause !== undefined
    ? { type, cause: describe(error.cause, depth + 1) }
    : { type };
}

function write(scope: string, context: LogContext, level: "error" | "event", error?: unknown) {
  try {
    // Match request.ts without importing its Worker-only database binding.
    const id = context.requestId ?? context.request?.headers.get("x-request-id");
    const record = {
      level,
      scope:
        /^[a-z][a-z0-9]*(?:[.-][a-z][a-z0-9]*)*$/.test(scope) && scope.length <= 80
          ? scope
          : "unknown",
      requestId:
        id && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : crypto.randomUUID(),
      status:
        Number.isInteger(context.status) && context.status! >= 100 && context.status! <= 599
          ? context.status
          : undefined,
      error: level === "error" ? describe(error) : undefined,
    };
    const line = JSON.stringify(record);
    if (level === "error") console.error(line);
    else console.info(line);
  } catch {
    // Hostile inputs and console failures must not break the request.
  }
}

export function logError(scope: string, error: unknown, context: LogContext = {}) {
  write(scope, context, "error", error);
}

export function logEvent(scope: string, context: LogContext = {}) {
  write(scope, context, "event");
}
