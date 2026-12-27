/**
 * Ordered, versioned alert registration and cold-tap notification intent state.
 * Kept pure and independent of React Native so it can be verified directly under Node.
 */

export type PendingAlertRemoval = {
  token: string;
  version: number;
  queuedAt: number;
};

export type AlertRegistrationState = {
  schema: 2;
  intent: "on" | "off";
  token: string | null;
  version: number;
  updatedAt: number;
  pendingRemovals: PendingAlertRemoval[];
};

const MAX_REMOVAL_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_REMOVAL_QUEUE = 10;

export function parseAlertState(
  raw: string | null,
  now = Date.now(),
): AlertRegistrationState | null {
  if (!raw) return null;
  if (raw.startsWith("off:")) {
    const token = raw.slice(4);
    if (!token) return null;
    return {
      schema: 2,
      intent: "off",
      token: null,
      version: 1,
      updatedAt: now,
      pendingRemovals: [{ token, version: 1, queuedAt: now }],
    };
  }
  if (raw.startsWith("{")) {
    try {
      const parsed = JSON.parse(raw) as Partial<AlertRegistrationState>;
      if (parsed.schema === 2 && (parsed.intent === "on" || parsed.intent === "off")) {
        const version =
          typeof parsed.version === "number" &&
          Number.isSafeInteger(parsed.version) &&
          parsed.version >= 1
            ? parsed.version
            : 1;
        const pendingRemovals = Array.isArray(parsed.pendingRemovals)
          ? parsed.pendingRemovals
              .filter(
                (entry): entry is PendingAlertRemoval =>
                  Boolean(entry) &&
                  typeof entry.token === "string" &&
                  entry.token.length > 0 &&
                  typeof entry.version === "number" &&
                  Number.isSafeInteger(entry.version) &&
                  typeof entry.queuedAt === "number" &&
                  Number.isFinite(entry.queuedAt),
              )
              .slice(-MAX_REMOVAL_QUEUE)
          : [];
        return {
          schema: 2,
          intent: parsed.intent,
          token: typeof parsed.token === "string" && parsed.token ? parsed.token : null,
          version,
          updatedAt:
            typeof parsed.updatedAt === "number" && Number.isFinite(parsed.updatedAt)
              ? parsed.updatedAt
              : now,
          pendingRemovals,
        };
      }
    } catch {
      return null;
    }
  }
  // Legacy bare token format.
  return {
    schema: 2,
    intent: "on",
    token: raw,
    version: 1,
    updatedAt: now,
    pendingRemovals: [],
  };
}

export function serializeAlertState(state: AlertRegistrationState): string {
  return JSON.stringify(state);
}

export function recordAlertEnrollment(
  token: string,
  version: number,
  now = Date.now(),
  previous?: AlertRegistrationState | null,
): AlertRegistrationState {
  const pruned = previous ? pruneExpiredRemovals(previous, now).pendingRemovals : [];
  // Keep removals for older tokens/versions queued independently while removing any stale removal for this exact version.
  const pendingRemovals = pruned.filter(
    (entry) => !(entry.token === token && entry.version >= version),
  );
  return {
    schema: 2,
    intent: "on",
    token,
    version,
    updatedAt: now,
    pendingRemovals: pendingRemovals.slice(-MAX_REMOVAL_QUEUE),
  };
}

export function enqueueAlertRemoval(
  state: AlertRegistrationState,
  now = Date.now(),
): AlertRegistrationState {
  const existing = pruneExpiredRemovals(state, now).pendingRemovals;
  const nextPending = [...existing];
  if (
    state.token &&
    !nextPending.some((entry) => entry.token === state.token && entry.version === state.version)
  ) {
    nextPending.push({ token: state.token, version: state.version, queuedAt: now });
  }
  return {
    schema: 2,
    intent: "off",
    token: null,
    version: state.version + 1,
    updatedAt: now,
    pendingRemovals: nextPending.slice(-MAX_REMOVAL_QUEUE),
  };
}

export function acknowledgeAlertRemoval(
  state: AlertRegistrationState,
  token: string,
  version: number,
): AlertRegistrationState {
  // Never clear a newer active enrollment when acknowledging an older version's removal.
  return {
    ...state,
    pendingRemovals: state.pendingRemovals.filter(
      (entry) => !(entry.token === token && entry.version === version),
    ),
  };
}

export function pruneExpiredRemovals(
  state: AlertRegistrationState,
  now = Date.now(),
  maxAgeMs = MAX_REMOVAL_AGE_MS,
): AlertRegistrationState {
  return {
    ...state,
    pendingRemovals: state.pendingRemovals
      .filter((entry) => now - entry.queuedAt <= maxAgeMs)
      .slice(-MAX_REMOVAL_QUEUE),
  };
}

// ---------------------------------------------------------------------------
// 03/M08 — Module-scoped cold notification tap intent surviving PhoneApp remounts
// ---------------------------------------------------------------------------
export type PendingNotificationIntent = {
  id: string;
  route: "SocialMessages" | "SocialNotifications";
  recipientAccountId?: string | null;
  receivedAt: number;
};

const INTENT_TTL_MS = 5 * 60 * 1000;
let pendingIntent: PendingNotificationIntent | null = null;
const consumedIds = new Set<string>();

export function holdPendingAlertIntent(intent: PendingNotificationIntent): boolean {
  if (!intent.id || consumedIds.has(intent.id)) return false;
  pendingIntent = intent;
  return true;
}

export function peekPendingAlertIntent(): PendingNotificationIntent | null {
  return pendingIntent;
}

export function consumePendingAlertIntent(
  verifiedAccountId: string | null | undefined,
  now = Date.now(),
): PendingNotificationIntent | null {
  if (!pendingIntent || !verifiedAccountId) return null;
  if (now - pendingIntent.receivedAt > INTENT_TTL_MS) {
    pendingIntent = null;
    return null;
  }
  if (pendingIntent.recipientAccountId && pendingIntent.recipientAccountId !== verifiedAccountId) {
    return null;
  }
  const hit = pendingIntent;
  pendingIntent = null;
  consumedIds.add(hit.id);
  if (consumedIds.size > 100) {
    const first = consumedIds.values().next().value;
    if (first) consumedIds.delete(first);
  }
  return hit;
}

export function clearPendingAlertIntent() {
  pendingIntent = null;
  consumedIds.clear();
}
