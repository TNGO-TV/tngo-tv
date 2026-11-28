export const DRIVE_MIGRATION_AUTOMATIC_RETRY_DELAYS_MS = [5_000, 15_000] as const;

type RetryItem = {
  id: string;
  status: string;
  retryable: boolean;
  errorCode: string | null;
  attempts: number;
  transferredBytes: number;
};

type RetrySnapshot = {
  runStatus: string;
  retryActionAllowed: boolean;
  connectionStatus: string;
  needsConnection: boolean;
  items: RetryItem[];
};

export function automaticDriveMigrationRetryDelay(attemptIndex: number) {
  if (!Number.isInteger(attemptIndex) || attemptIndex < 0) return null;
  return DRIVE_MIGRATION_AUTOMATIC_RETRY_DELAYS_MS[attemptIndex] ?? null;
}

export function driveMigrationAutoRetryCandidate(snapshot: RetrySnapshot) {
  if (
    snapshot.runStatus !== "paused" ||
    !snapshot.retryActionAllowed ||
    snapshot.connectionStatus !== "connected" ||
    snapshot.needsConnection
  )
    return null;

  const failedItems = snapshot.items.filter((item) => item.status === "failed");
  if (failedItems.length !== 1) return null;
  const item = failedItems[0];
  if (!item.retryable || item.errorCode !== "DRIVE_TRANSFER_INTERRUPTED") return null;

  return {
    itemId: item.id,
    checkpointKey: `${item.id}:${item.attempts}:${item.transferredBytes}`,
  };
}
