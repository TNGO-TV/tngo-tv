import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { rename } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { dispatchNextBroadcastCapture } from "../scripts/lib/broadcast-capture-dispatcher.mjs";
import { captureBridgeFixture } from "./support/broadcast-capture-bridge-fixture.mjs";
import {
  capturedBroadcastBackup,
  broadcastBackupPython,
  verifyCapturedBroadcastBackup,
} from "./support/broadcast-backup-fixture.mjs";
async function captured(t, { lost = false } = {}) {
  const f = await captureBridgeFixture(t, { control: true });
  const run = dispatchNextBroadcastCapture({
    token: f.env.TNGO_BROADCAST_CAPTURE_TOKEN,
    spoolRoot: f.directory,
    fetcher: async (url, init) => {
      const response = await f.route.POST(new Request(url, init));
      if (lost && JSON.parse(init.body).action === "ready") throw Error("lost response");
      return response;
    },
    openIngress: async () => ({
      source: Readable.from([Buffer.alloc(1048576 + 37, 59)]),
      close: async () => {},
    }),
    createSinkFactory: () => async () => ({
      write: async () => {},
      close: async () => {},
      abort: async () => {},
    }),
  });
  if (lost) await assert.rejects(run);
  else await run;
  const backup = await capturedBroadcastBackup(f);
  await rename(
    path.join(f.directory, f.claim.sessionId),
    path.join(f.directory, "preserved-source-spool"),
  );
  return { f, ...backup };
}
test("offline backup restores exact retained objects without source spool or provider copies", async (t) => {
  const f = await captured(t),
    report = verifyCapturedBroadcastBackup(f.directory);
  assert.equal(report.broadcast_verified_sessions, 1);
  assert.equal(report.broadcast_verified_bytes, 1048613);
  assert.equal(report.broadcast_receipts[0].source_eof_observed, true);
  assert.equal(report.broadcast_receipts[0].verification_scope, "recorded_stream_bytes");
  assert.equal(report.live_capture_gaps[0].reason, "whole_event_capture_coverage_unverified");
  assert.equal(report.full_original_coverage, false);
  assert.equal(report.second_cloud_replication_verified, false);
});
test("lost-ready capture restores only committed remote prefix and keeps interruption visible", async (t) => {
  const f = await captured(t, { lost: true }),
    report = verifyCapturedBroadcastBackup(f.directory);
  assert.equal(report.broadcast_verified_sessions, 1);
  assert.equal(report.broadcast_verified_bytes, 1048576);
  assert.equal(report.broadcast_receipts[0].source_eof_observed, false);
  assert.equal(report.broadcast_receipts[0].verification_scope, "committed_prefix_only");
});
test("backup custody rejects corrupt, missing, cross-session and contradictory evidence", async (t) => {
  const f = await captured(t);
  const result = spawnSync(
    "python3",
    [
      "-B",
      "-c",
      broadcastBackupPython +
        `
def cell(s,table,column,value):
 t=next(t for t in s['tables'] if t['name']==table);names=[c['name'] for c in t['columns']]
 t['rows'][0][names.index(column)]=['integer',str(value)] if type(value) is int else ['text',value]
def rejects(s=None,o=None):
 try:m.verify_original_custody(snapshot if s is None else s,manifest if o is None else o,source)
 except m.OriginalCustodyError as e:assert e.code.startswith('BROADCAST_') or e.code=='ORIGINAL_CAPTURE_OBJECT_DUPLICATE',e.code
 else:raise AssertionError('corrupt broadcast evidence accepted')
cases=0
for table,column,value in [('broadcast_capture_sessions','organization_id','org_other'),('broadcast_capture_sessions','initiated_by','foreign@test'),('broadcast_capture_sessions','retained_bytes',1),('broadcast_capture_sessions','receipt_head_sha256','f'*64),('broadcast_capture_sessions','status','interrupted'),('broadcast_capture_sessions','last_receipt_index',1),('broadcast_capture_receipts','body_json','{}'),('broadcast_capture_receipts','retained_bytes',1),('broadcast_operation_claims','request_sha256','f'*64)]:
 bad=copy.deepcopy(snapshot);cell(bad,table,column,value);rejects(s=bad);cases+=1
rejects(o=manifest[1:]);cases+=1
rejects(o=manifest+[manifest[0]]);cases+=1
for field,value in [('sessionId','foreign'),('contextSha256','f'*64),('sha256','f'*64)]:
 bad=copy.deepcopy(manifest);bad[0]['metadata']['customMetadata'][field]=value;rejects(o=bad);cases+=1
for field,value in [('version',''),('etag',''),('size',99999999)]:
 bad=copy.deepcopy(manifest);bad[0]['metadata'][field]=value;rejects(o=bad);cases+=1
for field,value in [('file','../outside'),('file','/etc/passwd'),('sha256','f'*64)]:
 bad=copy.deepcopy(manifest);bad[0][field]=value;rejects(o=bad);cases+=1
file=source/manifest[0]['file'];original=file.read_bytes();file.write_bytes(b'corrupt');rejects();file.write_bytes(original);cases+=1
print(json.dumps({'adversarialCases':cases}))
`,
      f.directory,
    ],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).adversarialCases, 21);
});
