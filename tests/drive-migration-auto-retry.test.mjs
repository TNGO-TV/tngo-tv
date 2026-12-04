import assert from "node:assert/strict";
import test from "node:test";
import {
  automaticDriveMigrationRetryDelay,
  driveMigrationAutoRetryCandidate,
} from "../lib/domain/drive-migration-auto-retry.ts";

const interruption = {
  id: "drive_item_archon",
  status: "failed",
  retryable: true,
  errorCode: "DRIVE_TRANSFER_INTERRUPTED",
  attempts: 2,
  transferredBytes: 25_165_824,
};

const snapshot = (overrides = {}) => ({
  runStatus: "paused",
  retryActionAllowed: true,
  connectionStatus: "connected",
  needsConnection: false,
  items: [interruption],
  ...overrides,
});

test("only one isolated generic transfer interruption is eligible for automatic retry", () => {
  assert.deepEqual(driveMigrationAutoRetryCandidate(snapshot()), {
    itemId: "drive_item_archon",
    checkpointKey: "drive_item_archon:2:25165824",
  });
  assert.equal(driveMigrationAutoRetryCandidate(snapshot({ runStatus: "running" })), null);
  assert.equal(driveMigrationAutoRetryCandidate(snapshot({ retryActionAllowed: false })), null);
  assert.equal(
    driveMigrationAutoRetryCandidate(snapshot({ connectionStatus: "reauthorization_required" })),
    null,
  );
  assert.equal(driveMigrationAutoRetryCandidate(snapshot({ needsConnection: true })), null);
  assert.equal(
    driveMigrationAutoRetryCandidate(snapshot({ items: [{ ...interruption, retryable: false }] })),
    null,
  );
  assert.equal(
    driveMigrationAutoRetryCandidate(
      snapshot({ items: [{ ...interruption, errorCode: "DRIVE_RATE_LIMITED" }] }),
    ),
    null,
  );
  assert.equal(
    driveMigrationAutoRetryCandidate(
      snapshot({ items: [{ ...interruption }, { ...interruption, id: "another" }] }),
    ),
    null,
  );
});

test("automatic retry backoff is bounded to two attempts at one checkpoint", () => {
  assert.equal(automaticDriveMigrationRetryDelay(0), 5_000);
  assert.equal(automaticDriveMigrationRetryDelay(1), 15_000);
  assert.equal(automaticDriveMigrationRetryDelay(2), null);
  assert.equal(automaticDriveMigrationRetryDelay(-1), null);
  assert.equal(automaticDriveMigrationRetryDelay(0.5), null);
});
