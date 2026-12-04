import { getD1 } from "../../db";
import {
  createBroadcastCaptureCoordinator,
  decodeBroadcastCaptureReceipt,
  type CaptureSession,
} from "./broadcast-original-capture";
import { sha256Hex } from "./crypto";
import { createBroadcastCaptureStorage } from "./broadcast-capture-storage";

type Dependencies = {
  db: ReturnType<typeof getD1>;
  bucket: R2Bucket;
  actor: string;
  now?: () => Date;
};
/** Trusted machine actor is server configuration, never a request field. Every
 * operation still requires current membership and the original claim binding. */
export function createBroadcastCaptureBridge({ db, bucket, actor, now }: Dependencies) {
  const storage = createBroadcastCaptureStorage(bucket);
  const coordinator = createBroadcastCaptureCoordinator({
    db,
    ...storage,
    now,
    authorize: async () => ({ actor, organizationId: "org_tngo" }),
  });
  async function session(id: string, recovery: boolean) {
    await coordinator.inspect(id);
    const row = await db
      .prepare(
        "SELECT * FROM broadcast_capture_sessions WHERE id=? AND organization_id='org_tngo' AND channel_id='channel_tngo_originals'",
      )
      .bind(id)
      .first<CaptureSession>();
    if (!row || (!recovery && row.initiated_by !== actor)) throw Error("CAPTURE_OWNER_REQUIRED");
    return row;
  }
  async function receipt(
    input: {
      sessionId: string;
      version: number;
      eventVersion: number;
      receiptIndex: number;
      receipt: Uint8Array;
      segment?: Uint8Array;
    },
    recovery = false,
  ) {
    const row = await session(input.sessionId, recovery);
    if (!recovery)
      await coordinator.validateCurrent({ sessionId: row.id, eventVersion: input.eventVersion });
    else if (input.eventVersion !== row.bound_event_version) throw Error("CAPTURE_EVENT_STALE");
    if (
      input.version !== row.version ||
      input.receiptIndex < 1 ||
      input.receiptIndex > row.last_receipt_index + 1
    )
      throw Error("CAPTURE_SESSION_STALE");
    if (!(input.receipt instanceof Uint8Array) || input.receipt.length > 8192)
      throw Error("CAPTURE_RECEIPT_INVALID");
    const body = await decodeBroadcastCaptureReceipt(input.receipt);
    if (body.kind === "original_segment") {
      if (
        !input.segment ||
        input.segment.length !== body.byteSize ||
        (await sha256Hex(Uint8Array.from(input.segment).buffer)) !== body.sha256 ||
        body.sequence !==
          (input.receiptIndex <= row.last_receipt_index ? body.sequence : row.next_segment) ||
        body.file !== `segments/${String(body.sequence).padStart(8, "0")}.bin` ||
        !Number.isSafeInteger(body.sequence) ||
        Number(body.sequence) < 1
      )
        throw Error("CAPTURE_SEGMENT_INVALID");
      await storage.retainSegment(row, body.file as string, input.segment);
    } else if (input.segment !== undefined) throw Error("CAPTURE_SEGMENT_INVALID");
    await storage.retainReceipt(row, input.receiptIndex, input.receipt);
    // Coordinator rereads actual bucket bytes and verifies canonical chained
    // receipts, segment integrity and current authority after awaited storage.
    const prior =
      recovery && input.receiptIndex <= row.last_receipt_index
        ? await db
            .prepare(
              "SELECT event_version FROM broadcast_capture_receipts WHERE session_id=? AND receipt_index=?",
            )
            .bind(row.id, input.receiptIndex)
            .first<{ event_version: number }>()
        : null;
    const mutation = {
      sessionId: row.id,
      version: input.version,
      eventVersion: prior?.event_version ?? input.eventVersion,
      receiptIndex: input.receiptIndex,
    };
    return recovery ? coordinator.recoverReceipt(mutation) : coordinator.acceptReceipt(mutation);
  }
  return {
    ...coordinator,
    receipt,
    recoverStoredReceipt: (input: Parameters<typeof receipt>[0]) => receipt(input, true),
  };
}
