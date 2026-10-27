import assert from 'node:assert/strict';
import test from 'node:test';
import { sendEmailCode, verifyEmailCode } from '../src/email-code.ts';

function client({ status = 'complete', verifyError, finalizeError, sendError } = {}) {
  const calls = [];
  return {
    calls, status,
    emailCode: {
      async sendCode(input) { calls.push(['send', input]); return { error: sendError }; },
      async verifyCode(input) { calls.push(['verify', input]); return { error: verifyError }; },
    },
    async finalize() { calls.push(['finalize']); return { error: finalizeError }; },
  };
}

test('blank email and code never call Clerk', async () => {
  const c = client();
  assert.ok(await sendEmailCode(c, '  '));
  assert.ok(await verifyEmailCode(c, '  '));
  assert.deepEqual(c.calls, []);
});

test('rejected code or additional factor cannot finalize a session', async () => {
  for (const c of [client({ verifyError: { code: 'rejected' } }), client({ status: 'needs_second_factor' })]) {
    assert.ok(await verifyEmailCode(c, '123456'));
    assert.deepEqual(c.calls.map(([name]) => name), ['verify']);
  }
});

test('successful code still requires successful session finalization', async () => {
  const rejected = client({ finalizeError: { message: 'provider detail must not reach UI' } });
  const message = await verifyEmailCode(rejected, '123456');
  assert.ok(message);
  assert.doesNotMatch(message, /provider detail/);
  const accepted = client();
  assert.equal(await verifyEmailCode(accepted, ' 123456 '), null);
  assert.deepEqual(accepted.calls, [['verify', { code: '123456' }], ['finalize']]);
});

test('send and resend report provider failure without leaking provider data', async () => {
  const c = client({ sendError: { message: 'private provider detail' } });
  const result = await sendEmailCode(c, 'learner@invalid.test');
  assert.ok(result);
  assert.doesNotMatch(result, /private provider detail/);
  c.emailCode.sendCode = async () => ({});
  assert.equal(await sendEmailCode(c, 'learner@invalid.test'), null);
});
