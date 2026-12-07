#!/usr/bin/env python3
"""Retain an encoder byte stream durably before forwarding its exact bytes.

This VPS primitive is not connected to Broadcast Studio or a live RTMPS ingress.
It never pulls a provider rendition, starts a broadcast, or claims whole-event
coverage. A trusted ingress/event controller must supply its exact context.
"""
import argparse
import datetime
import hashlib
import json
import os
import re
import sys
import stat
import select
import time
from pathlib import Path

SEGMENT_BYTES = 1024 * 1024
MAX_BYTES = 20 * 1024 * 1024 * 1024


class CaptureError(RuntimeError):
    pass


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def sha(value):
    return hashlib.sha256(value).hexdigest()


def context_checked(value):
    keys = {"organizationId", "channelId", "eventId", "eventVersion", "providerInputId", "sourceSessionId", "sourceKind", "container"}
    if not isinstance(value, dict) or set(value) != keys:
        raise CaptureError("CAPTURE_CONTEXT_INVALID")
    if (value["organizationId"] != "org_tngo" or value["channelId"] != "channel_tngo_originals"
        or value["sourceKind"] != "encoder_ingress"
        or value["container"] not in ("video/x-flv", "video/mp2t", "video/x-matroska")
        or type(value["eventVersion"]) is not int or value["eventVersion"] < 1
        or not isinstance(value["eventId"], str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{7,127}", value["eventId"])
        or not isinstance(value["sourceSessionId"], str) or not re.fullmatch(r"[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}", value["sourceSessionId"])
        or not isinstance(value["providerInputId"], str) or not re.fullmatch(r"[A-Za-z0-9]{10,80}", value["providerInputId"])):
        raise CaptureError("CAPTURE_CONTEXT_INVALID")
    return json.loads(canonical(value))


def sync_directory(path):
    descriptor = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def write_all(stream, data):
    view = memoryview(data)
    while view:
        written = stream.write(view)
        if type(written) is not int or written <= 0 or written > len(view):
            raise CaptureError("CAPTURE_SHORT_WRITE")
        view = view[written:]


def new_file(path, data):
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(descriptor, "wb") as stream:
        write_all(stream, data)
        stream.flush()
        os.fsync(stream.fileno())


def safe_directory(path):
    path = Path(path).absolute()
    for ancestor in (path, *path.parents):
        if ancestor.is_symlink():
            raise CaptureError("CAPTURE_PATH_INVALID")
    return path


def capture_stream(source, destination, context, forward=None, *, segment_bytes=SEGMENT_BYTES, max_bytes=MAX_BYTES, on_receipt=None):
    context = context_checked(context)
    if (type(segment_bytes) is not int or not 1 <= segment_bytes <= SEGMENT_BYTES
        or type(max_bytes) is not int or not 1 <= max_bytes <= MAX_BYTES):
        raise CaptureError("CAPTURE_LIMIT_INVALID")
    destination = safe_directory(destination)
    # Atomic directory creation owns the attempt. Existing attempts are never
    # overwritten or silently replayed to a downstream encoder.
    destination.mkdir(mode=0o700)
    sync_directory(destination.parent)
    (destination / "segments").mkdir(mode=0o700)
    new_file(destination / "context.json", canonical(context) + b"\n")
    sync_directory(destination)
    journal_fd = os.open(destination / "receipts.jsonl", os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    retained = forwarded = sequence = 0
    previous = "0" * 64
    receipt_index = 0
    terminal_committed = False
    with os.fdopen(journal_fd, "wb") as journal:
        def record(body):
            nonlocal previous, receipt_index, retained, forwarded, terminal_committed
            body = {**body, "previousReceiptSha256": previous}
            digest = sha(canonical(body))
            write_all(journal, canonical({**body, "receiptSha256": digest}) + b"\n")
            journal.flush()
            os.fsync(journal.fileno())
            sync_directory(destination)
            previous = digest
            receipt_index += 1
            # Bookkeeping follows durable commit, before an external receipt
            # acknowledgement which can fail or be lost after this write.
            if body["kind"] == "original_segment":
                retained += body["byteSize"]
            elif body["kind"] == "forward_acknowledged":
                forwarded = body["forwardedBytes"]
            elif body["kind"] in ("source_eof", "interrupted"):
                terminal_committed = True
            if on_receipt is not None:
                on_receipt(receipt_index, digest)

        record({"kind": "capture_started", "contextSha256": sha(canonical(context)),
                "segmentBytes": segment_bytes, "maxBytes": max_bytes, "forwardingEnabled": forward is not None,
                "startedAt": datetime.datetime.now(datetime.timezone.utc).isoformat()})
        try:
            while True:
                data = source.read(min(segment_bytes, max_bytes - retained + 1))
                if not isinstance(data, bytes):
                    raise CaptureError("CAPTURE_SOURCE_INVALID")
                if not data:
                    record({"kind": "source_eof", "retainedBytes": retained, "forwardedBytes": forwarded, "segments": sequence})
                    break
                if len(data) > segment_bytes or retained + len(data) > max_bytes:
                    raise CaptureError("CAPTURE_LIMIT_EXCEEDED")
                sequence += 1
                relative = f"segments/{sequence:08d}.bin"
                # Durable bytes and their durable ordered receipt precede every
                # downstream write. Failed persistence therefore cannot leak
                # unretained bytes to the delivery encoder.
                new_file(destination / relative, data)
                sync_directory(destination / "segments")
                record({"kind": "original_segment", "sequence": sequence, "offset": retained,
                        "byteSize": len(data), "sha256": sha(data), "file": relative})
                if forward is not None:
                    write_all(forward, data)
                    forward.flush()
                    record({"kind": "forward_acknowledged", "sequence": sequence, "forwardedBytes": forwarded + len(data)})
        except Exception:
            # A partial downstream write is ambiguous. Retain the original and
            # never automatically repeat delivery or claim an EOF.
            try:
                if terminal_committed:
                    raise CaptureError("CAPTURE_TERMINAL_ALREADY_DURABLE")
                record({"kind": "interrupted", "retainedBytes": retained, "forwardedBytes": forwarded, "segments": sequence})
            except Exception:
                pass  # Existing bytes/receipts remain for fail-closed inspection.
            raise CaptureError("CAPTURE_INTERRUPTED") from None
    return verify_capture(destination, context)


def read_regular(path, limit):
    try:
        descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(descriptor, "rb") as stream:
            if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
                raise CaptureError("CAPTURE_PATH_INVALID")
            return stream.read(limit + 1)
    except OSError:
        raise CaptureError("CAPTURE_FILE_UNAVAILABLE") from None


def verify_capture(destination, expected_context, *, allow_uncommitted_tail=False):
    expected_context = context_checked(expected_context)
    destination = safe_directory(destination)
    segments = destination / "segments"
    if not segments.is_dir() or segments.is_symlink():
        raise CaptureError("CAPTURE_PATH_INVALID")
    try:
        context_bytes = read_regular(destination / "context.json", 4096)
        if len(context_bytes) > 4096 or context_checked(json.loads(context_bytes)) != expected_context:
            raise CaptureError("CAPTURE_CONTEXT_MISMATCH")
    except (OSError, ValueError, TypeError):
        raise CaptureError("CAPTURE_CONTEXT_MISMATCH") from None
    previous = "0" * 64
    retained = forwarded = sequence = records = 0
    state = "incomplete"
    uncommitted_tail = False
    segment_limit = byte_limit = 0
    forwarding = False
    awaiting_forward = None
    files = set()
    fields = {
        "capture_started": {"kind", "contextSha256", "segmentBytes", "maxBytes", "forwardingEnabled", "startedAt"},
        "original_segment": {"kind", "sequence", "offset", "byteSize", "sha256", "file"},
        "forward_acknowledged": {"kind", "sequence", "forwardedBytes"},
        "source_eof": {"kind", "retainedBytes", "forwardedBytes", "segments"},
        "interrupted": {"kind", "retainedBytes", "forwardedBytes", "segments"},
    }
    try:
        descriptor = os.open(destination / "receipts.jsonl", os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except OSError:
        raise CaptureError("CAPTURE_FILE_UNAVAILABLE") from None
    with os.fdopen(descriptor, "rb") as journal:
        if not stat.S_ISREG(os.fstat(journal.fileno()).st_mode):
            raise CaptureError("CAPTURE_PATH_INVALID")
        while True:
            encoded = journal.readline(8193)
            if not encoded:
                break
            if len(encoded) > 8192 or state in ("source_eof", "interrupted"):
                raise CaptureError("CAPTURE_RECEIPT_INVALID")
            if not encoded.endswith(b"\n"):
                if allow_uncommitted_tail and records > 0 and not journal.read(1):
                    # Only an unfinished final line may be excluded. Every
                    # complete entry before it must still verify exactly.
                    uncommitted_tail = True
                    break
                raise CaptureError("CAPTURE_RECEIPT_INVALID")
            try:
                row = json.loads(encoded)
                if not isinstance(row, dict) or canonical(row) + b"\n" != encoded:
                    raise CaptureError("CAPTURE_RECEIPT_INVALID")
                digest = row.pop("receiptSha256")
            except (ValueError, KeyError, TypeError):
                raise CaptureError("CAPTURE_RECEIPT_INVALID") from None
            kind = row.get("kind")
            if (not isinstance(kind, str) or kind not in fields
                or set(row) != fields[kind] | {"previousReceiptSha256"}
                or row.get("previousReceiptSha256") != previous or sha(canonical(row)) != digest):
                raise CaptureError("CAPTURE_RECEIPT_INVALID")
            previous = digest
            if records == 0:
                if (kind != "capture_started" or row["contextSha256"] != sha(canonical(expected_context))
                    or type(row["segmentBytes"]) is not int or not 1 <= row["segmentBytes"] <= SEGMENT_BYTES
                    or type(row["maxBytes"]) is not int or not 1 <= row["maxBytes"] <= MAX_BYTES
                    or type(row["forwardingEnabled"]) is not bool
                    or not isinstance(row["startedAt"], str)
                    or not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?\+00:00", row["startedAt"])):
                    raise CaptureError("CAPTURE_RECEIPT_INVALID")
                segment_limit, byte_limit = row["segmentBytes"], row["maxBytes"]
                forwarding = row["forwardingEnabled"]
            elif kind == "original_segment":
                if awaiting_forward is not None:
                    raise CaptureError("CAPTURE_FORWARD_RECEIPT_INVALID")
                sequence += 1
                relative = f"segments/{sequence:08d}.bin"
                if (type(row["sequence"]) is not int or row["sequence"] != sequence
                    or type(row["offset"]) is not int or row["offset"] != retained or row["file"] != relative
                    or type(row["byteSize"]) is not int or not 1 <= row["byteSize"] <= segment_limit
                    or retained + row["byteSize"] > byte_limit):
                    raise CaptureError("CAPTURE_SEGMENT_IDENTITY_MISMATCH")
                data = read_regular(destination / relative, segment_limit)
                if len(data) != row["byteSize"] or sha(data) != row["sha256"]:
                    raise CaptureError("CAPTURE_SEGMENT_CHECKSUM_MISMATCH")
                retained += len(data)
                awaiting_forward = sequence if forwarding else None
                files.add(relative)
            elif kind == "forward_acknowledged":
                if (not forwarding or type(row["sequence"]) is not int or row["sequence"] != awaiting_forward
                    or type(row["forwardedBytes"]) is not int or row["forwardedBytes"] != retained):
                    raise CaptureError("CAPTURE_FORWARD_RECEIPT_INVALID")
                forwarded = retained
                awaiting_forward = None
            elif kind in ("source_eof", "interrupted"):
                if (type(row["retainedBytes"]) is not int or row["retainedBytes"] != retained
                    or type(row["forwardedBytes"]) is not int or row["forwardedBytes"] != forwarded
                    or type(row["segments"]) is not int
                    or (kind == "source_eof" and awaiting_forward is not None)):
                    raise CaptureError("CAPTURE_RECEIPT_INVALID")
                # A failed segment write can leave one unreceipted attempt.
                if row["segments"] not in (sequence, sequence + 1 if kind == "interrupted" else sequence):
                    raise CaptureError("CAPTURE_RECEIPT_INVALID")
                state = kind
            else:
                raise CaptureError("CAPTURE_RECEIPT_INVALID")
            records += 1
    if records == 0:
        raise CaptureError("CAPTURE_RECEIPT_INVALID")
    actual = set()
    for path in segments.iterdir():
        if path.is_symlink() or not path.is_file():
            raise CaptureError("CAPTURE_PATH_INVALID")
        actual.add(str(path.relative_to(destination)))
    orphaned = sorted(actual - files)
    return {"format": "tngo-encoder-original-capture-v1", "context": expected_context,
            "receiptHeadSha256": previous, "state": state, "retainedBytes": retained,
            "forwardAcknowledgedBytes": forwarded, "segments": sequence, "orphanedFiles": orphaned,
            "retainedBytesVerified": True, "sourceEofObserved": state == "source_eof",
            "forwardingOutcome": ("not_requested" if not forwarding else
                                  "ambiguous" if uncommitted_tail or forwarded != retained else
                                  "no_bytes" if retained == 0 else "local_sink_acknowledged"),
            "uncommittedJournalTail": uncommitted_tail,
            "verificationScope": "committed_prefix_only" if state != "source_eof" else "recorded_stream_bytes",
            "broadcastCoverage": "unverified", "providerDeliveryVerified": False,
            "secondCloudCopyVerified": False}


class LivePipeSource:
    """Bound latency for low-bitrate encoders without reading past byte limits."""
    def __init__(self, descriptor, flush_seconds=0.5):
        self.descriptor = descriptor
        self.flush_seconds = flush_seconds
        self.eof = False

    def read(self, limit):
        if self.eof:
            return b""
        data = bytearray()
        deadline = None
        while len(data) < limit:
            remaining = None if deadline is None else max(0, deadline - time.monotonic())
            if remaining == 0:
                break
            ready, _, _ = select.select([self.descriptor], [], [], remaining)
            if not ready:
                break
            chunk = os.read(self.descriptor, min(65536, limit - len(data)))
            if not chunk:
                self.eof = True
                break
            data.extend(chunk)
            if deadline is None:
                deadline = time.monotonic() + self.flush_seconds
        return bytes(data)


class SupervisedSink:
    """Private inherited pipes, not a network listener or an ingress credential."""
    def __init__(self):
        self.notifications = os.fdopen(3, "wb", buffering=0)
        self.responses = os.fdopen(4, "rb", buffering=0)
        self.sequence = 0

    def request(self, body):
        self.sequence += 1
        message = {"notification": self.sequence, **body}
        write_all(self.notifications, canonical(message) + b"\n")
        response = self.responses.readline(4097)
        if len(response) > 4096 or not response.endswith(b"\n"):
            raise CaptureError("CAPTURE_SUPERVISOR_UNAVAILABLE")
        try:
            value = json.loads(response)
        except Exception:
            raise CaptureError("CAPTURE_SUPERVISOR_INVALID") from None
        if value != {"notification": self.sequence, "accepted": True}:
            raise CaptureError("CAPTURE_SUPERVISOR_REJECTED")

    def receipt(self, index, digest):
        self.request({"phase": "receipt", "receiptIndex": index, "receiptSha256": digest})

    def write(self, data):
        # The parent reopens the exact durable segment, checks current authority,
        # and acknowledges only after the local sink write has completed.
        self.request({"phase": "forward", "byteSize": len(data), "sha256": sha(data)})
        return len(data)

    def flush(self):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("capture", "verify", "recover"))
    parser.add_argument("--directory", type=Path, required=True)
    parser.add_argument("--context", type=Path, required=True)
    parser.add_argument("--forward-stdout", action="store_true")
    parser.add_argument("--supervised", action="store_true")
    args = parser.parse_args()
    try:
        context_bytes = read_regular(args.context, 4096)
        if len(context_bytes) > 4096:
            raise CaptureError("CAPTURE_CONTEXT_INVALID")
        context = json.loads(context_bytes)
        if args.supervised and (args.action != "capture" or args.forward_stdout):
            raise CaptureError("CAPTURE_SUPERVISOR_INVALID")
        if args.action == "capture":
            supervisor = SupervisedSink() if args.supervised else None
            result = capture_stream(LivePipeSource(sys.stdin.fileno()) if supervisor else sys.stdin.buffer, args.directory, context,
                                    supervisor if supervisor else sys.stdout.buffer if args.forward_stdout else None,
                                    on_receipt=supervisor.receipt if supervisor else None)
        else:
            result = verify_capture(args.directory, context, allow_uncommitted_tail=args.action == "recover")
        print(json.dumps(result), file=sys.stderr)
    except Exception:
        print("CAPTURE_NOT_CONFIRMED", file=sys.stderr)
        raise SystemExit(1)


if __name__ == "__main__":
    main()
