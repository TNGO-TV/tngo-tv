#!/usr/bin/env python3
"""Offline byte-spool acceptance. No RTMP listener or provider is contacted."""
import hashlib
from concurrent.futures import ThreadPoolExecutor
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts/capture-broadcast-original.py"
spec = importlib.util.spec_from_file_location("capture_broadcast_original", SCRIPT)
capture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(capture)

CONTEXT = {
    "organizationId": "org_tngo", "channelId": "channel_tngo_originals",
    "eventId": "broadcast_fixture_001", "eventVersion": 3,
    "providerInputId": "a" * 32,
    "sourceSessionId": "efb02dd5-982f-4fc6-bbe6-b524a7056c69",
    "sourceKind": "encoder_ingress", "container": "video/x-flv",
}
DATA = bytes(range(256)) * 7 + b"inert-encoder-byte-fixture"

class Base(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="tngo-broadcast-original-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.destination = self.root / "capture"
        self.context = dict(CONTEXT)

    def run_capture(self, data=DATA, **options):
        return capture.capture_stream(io.BytesIO(data), self.destination, self.context, segment_bytes=128, **options)

    def rows(self):
        return [json.loads(row) for row in (self.destination / "receipts.jsonl").read_text().splitlines()]

    def rewrite(self, rows):
        previous = "0" * 64
        encoded = []
        for row in rows:
            row = {k: v for k, v in row.items() if k != "receiptSha256"}
            row["previousReceiptSha256"] = previous
            previous = capture.sha(capture.canonical(row))
            encoded.append(capture.canonical({**row, "receiptSha256": previous}) + b"\n")
        (self.destination / "receipts.jsonl").write_bytes(b"".join(encoded))

    def verify(self):
        return capture.verify_capture(self.destination, self.context)

class DurabilityTests(Base):
    def test_supervisor_lost_ack_keeps_durable_segment_and_footer_counters(self):
        for fail_index in (2, 3, 4):
            with self.subTest(receipt=fail_index):
                self.destination = self.root / ("lost-ack-" + str(fail_index))
                def failed(index, digest):
                    if index == fail_index:
                        raise OSError("PRIVATE_CONTROL_FAILURE")
                with self.assertRaisesRegex(capture.CaptureError, "CAPTURE_INTERRUPTED"):
                    self.run_capture(data=b"x" * 31, forward=io.BytesIO(), on_receipt=failed)
                result = self.verify()
                self.assertEqual(result["retainedBytes"], 31)
                self.assertEqual(result["forwardAcknowledgedBytes"], 0 if fail_index == 2 else 31)
                self.assertEqual(result["state"], "source_eof" if fail_index == 4 else "interrupted")
                self.assertFalse(result["providerDeliveryVerified"])

    def test_every_sink_write_follows_synced_bytes_directory_and_receipt(self):
        events, received = [], bytearray()
        real_fsync = os.fsync
        def synced(fd):
            name = os.readlink(f"/proc/self/fd/{fd}")
            result = real_fsync(fd)
            events.append(name)
            return result
        case = self
        class Sink:
            def write(self, data):
                receipt = case.verify()
                case.assertGreaterEqual(receipt["retainedBytes"], len(received) + len(data))
                case.assertEqual(receipt["state"], "incomplete")
                rows = case.rows()
                latest = rows[-1]
                case.assertEqual(latest["kind"], "original_segment")
                segment = str(case.destination / latest["file"])
                case.assertIn(segment, events)
                case.assertIn(str(case.destination / "segments"), events)
                case.assertIn(str(case.destination / "receipts.jsonl"), events)
                case.assertLess(events.index(segment), len(events) - 1)
                case.assertEqual(Path(segment).read_bytes(), bytes(data))
                received.extend(data)
                events.clear()
                return len(data)
            def flush(self):
                pass
        with mock.patch.object(capture.os, "fsync", synced):
            result = self.run_capture(forward=Sink())
        self.assertEqual(bytes(received), DATA)
        self.assertEqual(result["retainedBytes"], len(DATA))
        self.assertEqual(result["forwardAcknowledgedBytes"], len(DATA))
        self.assertEqual(result["forwardingOutcome"], "local_sink_acknowledged")
        self.assertEqual(b"".join(p.read_bytes() for p in sorted((self.destination / "segments").iterdir())), DATA)
        self.assertEqual(self.destination.stat().st_mode & 0o777, 0o700)
        for path in self.destination.rglob("*"):
            self.assertEqual(path.stat().st_mode & 0o777, 0o700 if path.is_dir() else 0o600)

    def test_segment_fsync_failure_forwards_nothing_and_keeps_orphan_visible(self):
        original, forwarded = os.fsync, io.BytesIO()
        def fail_segment(fd):
            if os.readlink(f"/proc/self/fd/{fd}").endswith(".bin"):
                raise OSError("PRIVATE_PROVIDER_TOKEN_MUST_NOT_ESCAPE")
            return original(fd)
        with mock.patch.object(capture.os, "fsync", fail_segment):
            with self.assertRaisesRegex(capture.CaptureError, "^CAPTURE_INTERRUPTED$"):
                self.run_capture(forward=forwarded)
        self.assertEqual(forwarded.getvalue(), b"")
        result = self.verify()
        self.assertEqual(result["state"], "interrupted")
        self.assertEqual(result["retainedBytes"], 0)
        self.assertEqual(result["orphanedFiles"], ["segments/00000001.bin"])

    def test_receipt_fsync_failure_never_forwards_unconfirmed_bytes(self):
        original, forwarded, count = os.fsync, io.BytesIO(), 0
        def fail_receipt(fd):
            nonlocal count
            if os.readlink(f"/proc/self/fd/{fd}").endswith("receipts.jsonl"):
                count += 1
                if count == 2:
                    raise OSError("synthetic storage failure")
            return original(fd)
        with mock.patch.object(capture.os, "fsync", fail_receipt):
            with self.assertRaisesRegex(capture.CaptureError, "^CAPTURE_INTERRUPTED$"):
                self.run_capture(forward=forwarded)
        self.assertEqual(forwarded.getvalue(), b"")
        with self.assertRaises(capture.CaptureError):
            self.verify()

    def test_partial_writes_are_completed_without_changing_bytes(self):
        output = bytearray()
        class Sink:
            def write(self, data):
                piece = bytes(data[:7])
                output.extend(piece)
                return len(piece)
            def flush(self):
                pass
        result = self.run_capture(forward=Sink())
        self.assertEqual(bytes(output), DATA)
        self.assertEqual(result["forwardAcknowledgedBytes"], len(DATA))

    def test_capture_only_and_eof_do_not_claim_provider_or_whole_broadcast(self):
        result = self.run_capture()
        self.assertEqual(result["forwardingOutcome"], "not_requested")
        self.assertEqual(result["forwardAcknowledgedBytes"], 0)
        self.assertTrue(result["sourceEofObserved"])
        self.assertEqual(result["broadcastCoverage"], "unverified")
        self.assertFalse(result["providerDeliveryVerified"])
        self.assertFalse(result["secondCloudCopyVerified"])

class FailureTests(Base):
    def test_partial_forward_failure_retains_original_and_never_auto_replays(self):
        received = bytearray()
        class Sink:
            def write(self, data):
                if received:
                    raise OSError("PRIVATE_DOWNSTREAM_ERROR")
                received.extend(bytes(data[:5]))
                return 5
            def flush(self):
                pass
        with self.assertRaisesRegex(capture.CaptureError, "^CAPTURE_INTERRUPTED$"):
            self.run_capture(forward=Sink())
        result = self.verify()
        self.assertEqual(result["state"], "interrupted")
        self.assertEqual(result["retainedBytes"], 128)
        self.assertEqual(result["forwardAcknowledgedBytes"], 0)
        self.assertEqual(result["forwardingOutcome"], "ambiguous")
        before = (self.destination / "receipts.jsonl").read_bytes()
        with self.assertRaises(FileExistsError):
            self.run_capture(forward=Sink())
        self.assertEqual((self.destination / "receipts.jsonl").read_bytes(), before)
        self.assertEqual(bytes(received), DATA[:5])

    def test_failed_sink_flush_is_ambiguous_even_if_all_segment_bytes_were_written(self):
        output = io.BytesIO()
        class Sink:
            def write(self, data):
                return output.write(data)
            def flush(self):
                raise OSError("synthetic flush failure")
        with self.assertRaises(capture.CaptureError):
            self.run_capture(forward=Sink())
        self.assertEqual(output.getvalue(), DATA[:128])
        self.assertEqual(self.verify()["forwardingOutcome"], "ambiguous")

    def test_source_disconnect_keeps_verified_prefix_without_eof(self):
        calls, sink = 0, io.BytesIO()
        class Source:
            def read(self, size):
                nonlocal calls
                calls += 1
                if calls == 1:
                    return DATA[:size]
                raise OSError("source disconnected")
        with self.assertRaises(capture.CaptureError):
            capture.capture_stream(Source(), self.destination, self.context, sink, segment_bytes=128)
        result = self.verify()
        self.assertEqual(result["retainedBytes"], 128)
        self.assertEqual(sink.getvalue(), DATA[:128])
        self.assertFalse(result["sourceEofObserved"])
        self.assertEqual(result["state"], "interrupted")

    def test_quota_does_not_forward_overflow_and_preserves_exact_prefix(self):
        sink = io.BytesIO()
        with self.assertRaises(capture.CaptureError):
            self.run_capture(forward=sink, max_bytes=256)
        result = self.verify()
        self.assertEqual(result["retainedBytes"], 256)
        self.assertEqual(sink.getvalue(), DATA[:256])
        self.assertFalse(result["sourceEofObserved"])

    def test_invalid_input_and_limits_fail_without_destination_or_provider_write(self):
        for changes in ({"eventVersion":True},{"sourceSessionId":"-"*36},{"sourceKind":"provider_export"},
                        {"organizationId":"foreign"},{"channelId":"foreign"},{"container":"application/json"}):
            with self.subTest(changes=changes):
                with self.assertRaises(capture.CaptureError):
                    capture.capture_stream(io.BytesIO(DATA), self.destination, {**self.context, **changes})
                self.assertFalse(self.destination.exists())
        for limits in ({"segment_bytes":0},{"segment_bytes":True},{"max_bytes":0},{"max_bytes":capture.MAX_BYTES+1}):
            with self.subTest(limits=limits):
                with self.assertRaises(capture.CaptureError):
                    capture.capture_stream(io.BytesIO(DATA), self.destination, self.context, **limits)
                self.assertFalse(self.destination.exists())

class IntegrityTests(Base):
    def test_missing_substituted_appended_or_renamed_original_is_rejected(self):
        self.run_capture()
        path = self.destination / "segments/00000001.bin"
        original = path.read_bytes()
        for replacement in (b"x"*len(original), original+b"x", b""):
            with self.subTest(replacementSize=len(replacement)):
                path.write_bytes(replacement)
                with self.assertRaises(capture.CaptureError):
                    self.verify()
        path.write_bytes(original)
        path.rename(path.with_suffix(".renamed"))
        with self.assertRaises(capture.CaptureError):
            self.verify()

    def test_cross_event_version_session_provider_and_tenant_context_reject(self):
        self.run_capture()
        for changed in ({"eventId":"broadcast_other_002"},{"eventVersion":4},{"providerInputId":"b"*32},
                        {"sourceSessionId":"ffb02dd5-982f-4fc6-bbe6-b524a7056c69"},{"organizationId":"org_other"},
                        {"channelId":"other_channel"}):
            with self.subTest(changed=changed):
                with self.assertRaises(capture.CaptureError):
                    capture.verify_capture(self.destination, {**self.context, **changed})

    def test_symlink_original_context_receipt_segments_and_root_rejected(self):
        self.run_capture()
        for relative in ("segments/00000001.bin", "context.json", "receipts.jsonl", "segments"):
            with self.subTest(path=relative):
                path = self.destination / relative
                hold = path.with_name(path.name+".held")
                path.rename(hold)
                path.symlink_to(hold, target_is_directory=hold.is_dir())
                with self.assertRaises(capture.CaptureError):
                    self.verify()
                path.unlink()
                hold.rename(path)
        link = self.root / "linked"
        link.symlink_to(self.destination, target_is_directory=True)
        with self.assertRaises(capture.CaptureError):
            capture.verify_capture(link, self.context)

    def test_receipt_truncation_tamper_malformed_and_after_footer_rejected(self):
        self.run_capture()
        path = self.destination / "receipts.jsonl"
        original = path.read_bytes()
        for raw in (original[:-1], original.replace(b"original_segment",b"invalid__segment",1),
                    b"[]\n", b"null\n", original+b"{}\n", b"x"*8193+b"\n"):
            with self.subTest(length=len(raw)):
                path.write_bytes(raw)
                with self.assertRaises(capture.CaptureError):
                    self.verify()
        path.write_bytes(original)

    def test_rehashed_identity_and_forward_state_substitutions_still_rejected(self):
        self.run_capture(forward=io.BytesIO())
        original = self.rows()
        variants = []
        for key,value in (("sequence",True),("offset",True),("file","../context.json"),("byteSize",0),("extra","private")):
            rows=json.loads(json.dumps(original))
            rows[1][key]=value
            variants.append(rows)
        variants.append([r for r in original if not (r["kind"]=="forward_acknowledged" and r["sequence"]==1)])
        rows=json.loads(json.dumps(original))
        rows[0]["forwardingEnabled"]=False
        variants.append(rows)
        rows=json.loads(json.dumps(original))
        rows[-1]["retainedBytes"]=True
        variants.append(rows)
        for rows in variants:
            with self.subTest(rows=rows[:2]):
                self.rewrite(rows)
                with self.assertRaises(capture.CaptureError):
                    self.verify()

    def test_unfinished_prefix_and_unreceipted_file_are_visible_not_complete(self):
        self.run_capture(forward=io.BytesIO())
        rows=self.rows()
        self.rewrite(rows[:-1])
        result=self.verify()
        self.assertEqual(result["state"],"incomplete")
        self.assertFalse(result["sourceEofObserved"])
        (self.destination/"segments/unreceipted.bin").write_bytes(b"not forwarded")
        self.assertEqual(self.verify()["orphanedFiles"],["segments/unreceipted.bin"])
        # A crash after durable bytes, before sink acknowledgement, is ambiguous.
        self.rewrite(rows[:2])
        result=self.verify()
        self.assertEqual(result["forwardingOutcome"],"ambiguous")
        self.assertEqual(result["retainedBytes"],128)

    def test_partial_final_journal_write_requires_explicit_prefix_recovery(self):
        self.run_capture(forward=io.BytesIO())
        journal=self.destination/"receipts.jsonl"
        lines=journal.read_bytes().splitlines(keepends=True)
        journal.write_bytes(b"".join(lines[:2])+lines[2][:53])
        with self.assertRaises(capture.CaptureError):
            self.verify()
        recovered=capture.verify_capture(self.destination,self.context,allow_uncommitted_tail=True)
        self.assertEqual(recovered["retainedBytes"],128)
        self.assertEqual(recovered["forwardAcknowledgedBytes"],0)
        self.assertTrue(recovered["uncommittedJournalTail"])
        self.assertEqual(recovered["verificationScope"],"committed_prefix_only")
        self.assertEqual(recovered["forwardingOutcome"],"ambiguous")
        self.assertFalse(recovered["sourceEofObserved"])
        self.assertEqual(recovered["broadcastCoverage"],"unverified")
        self.assertTrue(recovered["orphanedFiles"])

    def test_recovery_never_ignores_complete_corruption_or_tail_after_footer(self):
        self.run_capture(forward=io.BytesIO())
        journal=self.destination/"receipts.jsonl"
        original=journal.read_bytes()
        lines=original.splitlines(keepends=True)
        for malformed in (b"".join(lines[:2])+b"{}\n",original+b"tail",lines[0][:23],
                          b"".join(lines[:2])+lines[2].replace(b"forward_acknowledged",b"forward_fabricated")):
            journal.write_bytes(malformed)
            with self.assertRaises(capture.CaptureError):
                capture.verify_capture(self.destination,self.context,allow_uncommitted_tail=True)

class PipeTests(Base):
    def test_real_subprocess_stdin_stdout_spool_roundtrip(self):
        data=bytes(range(256))*(3*4096)+b"inert-tail"
        context=self.root/"context-input.json"
        context.write_text(json.dumps(self.context))
        args=[sys.executable,str(SCRIPT),"capture","--directory",str(self.destination),"--context",str(context),"--forward-stdout"]
        run=subprocess.run(args,input=data,capture_output=True,timeout=30,check=True)
        self.assertEqual(run.stdout,data)
        report=json.loads(run.stderr)
        self.assertEqual(report["retainedBytes"],len(data))
        self.assertEqual(report["segments"],4)
        self.assertEqual(report["forwardAcknowledgedBytes"],len(data))
        self.assertFalse(report["providerDeliveryVerified"])
        verify=subprocess.run([sys.executable,str(SCRIPT),"verify","--directory",str(self.destination),"--context",str(context)],
                              capture_output=True,timeout=30,check=True)
        self.assertEqual(verify.stdout,b"")
        self.assertEqual(json.loads(verify.stderr),report)
        self.assertEqual(hashlib.sha256(b"".join(p.read_bytes() for p in sorted((self.destination/"segments").iterdir()))).hexdigest(),
                         hashlib.sha256(data).hexdigest())
        repeat=subprocess.run(args,input=data,capture_output=True,timeout=30)
        self.assertEqual(repeat.returncode,1)
        self.assertEqual(repeat.stdout,b"")
        self.assertEqual(repeat.stderr,b"CAPTURE_NOT_CONFIRMED\n")
        if os.environ.get("TNGO_CAPTURE_EVIDENCE"):
            evidence=Path(os.environ["TNGO_CAPTURE_EVIDENCE"])
            evidence.mkdir(parents=True,exist_ok=True)
            (evidence/"pipe-roundtrip.json").write_text(json.dumps({
                "syntheticFixture":True,"inputBytes":len(data),"inputSha256":hashlib.sha256(data).hexdigest(),
                "stdoutSha256":hashlib.sha256(run.stdout).hexdigest(),"verifyMatchesCapture":True,
                "retryExitCode":repeat.returncode,"retryForwardedBytes":len(repeat.stdout),
                "receipt":report},indent=2)+"\n")


    def test_abrupt_process_death_retains_every_exposed_byte_without_eof(self):
        context=self.root/"context-input.json"
        context.write_text(json.dumps(self.context))
        data=DATA*1800
        source=self.root/"inert-input.bin"
        source.write_bytes(data)
        with source.open("rb") as input_stream:
            process=subprocess.Popen([sys.executable,str(SCRIPT),"capture","--directory",str(self.destination),
                                      "--context",str(context),"--forward-stdout"],
                                     stdin=input_stream,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
            try:
                exposed=process.stdout.read(8192)
                self.assertEqual(len(exposed),8192)
                process.kill()
                process.wait(timeout=10)
                remaining=process.stdout.read()
                errors=process.stderr.read()
            finally:
                if process.poll() is None:
                    process.kill()
                    process.wait(timeout=10)
                process.stdout.close()
                process.stderr.close()
        self.assertNotEqual(process.returncode,0)
        result=self.verify()
        actual=exposed+remaining
        self.assertEqual(data[:len(actual)],actual)
        self.assertGreaterEqual(result["retainedBytes"],len(actual))
        self.assertEqual(result["forwardingOutcome"],"ambiguous")
        self.assertEqual(result["state"],"incomplete")
        self.assertFalse(result["sourceEofObserved"])
        self.assertEqual(errors,b"")

    def test_concurrent_same_attempt_has_one_writer_and_loser_forwards_nothing(self):
        context=self.root/"context-input.json"
        context.write_text(json.dumps(self.context))
        command=[sys.executable,str(SCRIPT),"capture","--directory",str(self.destination),
                 "--context",str(context),"--forward-stdout"]
        with ThreadPoolExecutor(max_workers=2) as executor:
            pending=[executor.submit(subprocess.run,command,input=DATA,capture_output=True,timeout=10) for _ in range(2)]
            runs=[future.result() for future in pending]
        self.assertEqual(sorted(run.returncode for run in runs),[0,1])
        winner=next(run for run in runs if run.returncode==0)
        loser=next(run for run in runs if run.returncode==1)
        self.assertEqual(winner.stdout,DATA)
        self.assertEqual(loser.stdout,b"")
        self.assertEqual(loser.stderr,b"CAPTURE_NOT_CONFIRMED\n")
        self.assertEqual(self.verify()["retainedBytes"],len(DATA))

    def test_cli_context_bounds_and_redacted_failure(self):
        context=self.root/"context-input.json"
        context.write_text("PRIVATE_SECRET"+("x"*5000))
        run=subprocess.run([sys.executable,str(SCRIPT),"capture","--directory",str(self.destination),"--context",str(context)],
                           input=b"inert",capture_output=True,timeout=30)
        self.assertEqual(run.returncode,1)
        self.assertEqual(run.stdout,b"")
        self.assertEqual(run.stderr,b"CAPTURE_NOT_CONFIRMED\n")
        self.assertFalse(self.destination.exists())

if __name__ == "__main__":
    unittest.main(verbosity=2)
