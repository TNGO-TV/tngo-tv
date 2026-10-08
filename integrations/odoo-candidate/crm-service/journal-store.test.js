import assert from 'node:assert/strict';
import test from 'node:test';
import { journalTransaction } from './journal-store.js';
import { CrmExportError } from './errors.js';

const key = 'a'.repeat(64), originalFingerprint = 'b'.repeat(64), currentFingerprint = 'c'.repeat(64);
const transition = outcome => ({ requestId: 'reconcile_tngo_enquiry_journal', previousEventId: 'outbox_tngo_enquiry_before', eventId: 'outbox_tngo_enquiry_after',
  outcome, leadId: outcome === 'existing_lead' ? 701 : null, previousFingerprint: originalFingerprint, currentFingerprint,
  previousSourceSha256: 'd'.repeat(64), sourceSha256: 'e'.repeat(64) });

function fixture(initial = null) {
  const control = { state: structuredClone(initial), failBefore: false, failAfter: false, writes: 0 };
  const storage = { async transaction(operation) { return operation({
    read: async () => structuredClone(control.state),
    write: async state => {
      control.writes++;
      if (control.failBefore) throw Error('synthetic precommit storage failure');
      control.state = structuredClone(state);
      if (control.failAfter) throw Error('synthetic uncertain storage response');
    },
  }); } };
  const run = async operation => {
    const result = await journalTransaction(storage, operation);
    if (Object.hasOwn(result, 'error')) throw result.error;
    return result.value;
  };
  return { control, storage, run };
}

test('injected atomic storage preserves legacy entries while recording v2 prepared and reconciliation state', async () => {
  const legacy = { fingerprint: originalFingerprint, status: 'creating' };
  const f = fixture({ schemaVersion: 1, entries: { [key]: legacy } });
  await f.run(async tx => assert.deepEqual(await tx.read(key), legacy));
  assert.equal(f.control.writes, 0);
  const recovered = { ...legacy, status: 'complete', leadId: 701, transitions: [transition('existing_lead')] };
  await f.run(tx => tx.write(key, recovered));
  assert.equal(f.control.state.schemaVersion, 2); assert.deepEqual(f.control.state.entries[key], recovered);
  const reopened = fixture(f.control.state);
  await reopened.run(async tx => assert.deepEqual(await tx.read(key), recovered));
  const secondKey = 'f'.repeat(64);
  await reopened.run(tx => tx.write(secondKey, { fingerprint: currentFingerprint, status: 'prepared' }));
  assert.deepEqual(reopened.control.state.entries[key], recovered);
});

test('no-create history can advance a prepared fingerprint and remains through a later creation', async () => {
  const f = fixture();
  await f.run(tx => tx.write(key, { fingerprint: originalFingerprint, status: 'prepared' }));
  const prepared = { fingerprint: currentFingerprint, status: 'prepared', transitions: [transition('not_created')] };
  await f.run(tx => tx.write(key, prepared));
  await f.run(tx => tx.write(key, { ...prepared, status: 'creating' }));
  await f.run(tx => tx.write(key, { ...prepared, status: 'complete', leadId: 701 }));
  assert.deepEqual(f.control.state.entries[key].transitions, prepared.transitions);
});

test('journal wrapper refuses lost history, downgraded attempts and fabricated no-create evidence', async () => {
  for (const status of ['creating', 'complete']) {
    const entry = { fingerprint: originalFingerprint, status, ...(status === 'complete' ? { leadId: 701 } : {}) };
    const f = fixture({ schemaVersion: 1, entries: { [key]: entry } });
    await assert.rejects(f.run(tx => tx.write(key, { fingerprint: currentFingerprint, status: 'prepared', transitions: [transition('not_created')] })), { code: 'INVALID_STORED_STATE' });
    assert.deepEqual(f.control.state.entries[key], entry); assert.equal(f.control.writes, 0);
  }
  const f = fixture();
  await assert.rejects(f.run(tx => tx.write(key, { fingerprint: currentFingerprint, status: 'prepared', transitions: [transition('not_created')] })), { code: 'INVALID_STORED_STATE' });
  const complete = { fingerprint: originalFingerprint, status: 'complete', leadId: 701, transitions: [transition('existing_lead')] };
  await f.run(tx => tx.write(key, complete));
  for (const next of [{ fingerprint: originalFingerprint, status: 'complete', leadId: 701 },
    { ...complete, transitions: [{ ...complete.transitions[0], requestId: 'reconcile_tngo_enquiry_changed' }] },
    { ...complete, status: 'creating', leadId: undefined }]) {
    await assert.rejects(f.run(tx => tx.write(key, next)), { code: 'INVALID_STORED_STATE' });
  }
  assert.deepEqual(f.control.state.entries[key], complete);
});

test('failed and uncertain writes are resolved by the next storage read, without changing local state early', async () => {
  for (const setting of ['failBefore', 'failAfter']) {
    const original = { fingerprint: originalFingerprint, status: 'prepared' };
    const f = fixture({ schemaVersion: 2, entries: { [key]: original } });
    const next = { ...original, status: 'creating' }; f.control[setting] = true;
    await f.run(async tx => {
      await assert.rejects(tx.write(key, next));
      assert.deepEqual(await tx.read(key), original, 'unconfirmed write must not change the transaction-local view');
    });
    f.control[setting] = false;
    await f.run(async tx => assert.deepEqual(await tx.read(key), setting === 'failAfter' ? next : original));
  }
});

test('invalid private state and raw identity keys are rejected without writes; service errors survive wrapper', async () => {
  for (const state of [{ schemaVersion: 3, entries: {} }, { schemaVersion: 2, entries: { rawEnquiryId: { fingerprint: originalFingerprint, status: 'prepared' } } },
    { schemaVersion: 2, entries: { [key]: { fingerprint: originalFingerprint, status: 'creating', email: 'private@example.invalid' } } }]) {
    const f = fixture(state); await assert.rejects(f.run(async () => {}), { code: 'INVALID_STORED_STATE' }); assert.equal(f.control.writes, 0);
  }
  const f = fixture();
  await assert.rejects(f.run(tx => tx.read('raw-enquiry-id')), { code: 'INVALID_STORED_STATE' });
  await assert.rejects(f.run(() => { throw new CrmExportError('RECONCILIATION_REQUIRED'); }), { code: 'RECONCILIATION_REQUIRED' });
});
