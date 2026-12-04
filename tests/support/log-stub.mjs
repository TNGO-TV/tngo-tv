export const calls = [];

export function logError(scope, error, context) {
  calls.push({ method: "logError", scope, error, context });
}

export function logEvent(scope, context) {
  calls.push({ method: "logEvent", scope, context });
}
