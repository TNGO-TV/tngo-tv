import test from 'node:test';
import assert from 'node:assert/strict';
import { invitationWebURL, parseBetaAccess } from '../src/beta.ts';
import { createTransport } from '../src/transport.ts';
const token = 'a'.repeat(43);
test('invitation links use only the fragment token and never accept roles or redirect targets', () => {
  const expected = `https://tngotv.com/beta/invite#invite=${token}`;
  assert.equal(invitationWebURL(`https://tngo.tv/beta/invite#invite=${token}`), expected);
  assert.equal(invitationWebURL(`tngo-preview://beta/invite#invite=${token}`), expected);
  for (const value of [
    `https://evil.invalid/beta/invite#invite=${token}`, `https://tngo.tv.evil.invalid/beta/invite#invite=${token}`,
    `https://tngo.tv/beta/invite?role=brand#invite=${token}`, `https://tngo.tv/beta/invite#invite=${token}&role=brand`,
    `tngo-preview://beta/invite?next=https://evil.invalid#invite=${token}`, `https://actor@tngo.tv/beta/invite#invite=${token}`,
    `https://tngo.tv/beta/invite#invite=short`, `http://tngo.tv/beta/invite#invite=${token}`,
  ]) assert.equal(invitationWebURL(value), null);
});
test('access is explicit, validated server state; missing or malformed state cannot allow browsing', () => {
  assert.deepEqual(parseBetaAccess({ gate: 'on', accepted: false, role: null, next: null }), { gate: true, accepted: false, role: null, next: null });
  assert.equal(parseBetaAccess({ gate: true, accepted: true, role: 'owner', next: '/studio' }).accepted, true);
  assert.equal(parseBetaAccess({ gate: 'off', accepted: false, role: null, next: null }).gate, false);
  for (const state of [{}, { gate: true, accepted: 'true', role: null, next: null },
    { gate: false, accepted: true, role: 'admin', next: null },
    { gate: false, accepted: true, role: 'brand', next: 'https://evil.invalid' },
  ]) assert.throws(() => parseBetaAccess(state), { code: 'INVALID_RESPONSE' });
});
test('beta access requests carry the session and cannot write to the read endpoint', async () => {
  const calls = [];
  const api = createTransport('https://tngotv.com', async () => 'local-session', async (url, options) => {
    calls.push({ url, options }); return Response.json({ gate: true, accepted: true, role: 'viewer', next: '/social/onboarding' });
  });
  assert.equal((await api.request('/api/beta/access', parseBetaAccess)).accepted, true);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer local-session');
  await assert.rejects(api.request('/api/beta/access', parseBetaAccess, { body: { role: 'brand' }, idempotencyKey: 'x' }), { code: 'FORBIDDEN' });
  assert.equal(calls.length, 1);
});

test('all server staff roles retain access and unknown role/port inputs fail closed', () => {
  for (const role of ['owner', 'platform_owner', 'staff']) {
    assert.deepEqual(parseBetaAccess({ gate: true, accepted: true, role, next: '/studio' }), { gate: true, accepted: true, role, next: '/studio' });
  }
  assert.equal(invitationWebURL(`tngo-preview://beta:444/invite#invite=${token}`), null);
  assert.equal(invitationWebURL(`https://tngo.tv:444/beta/invite#invite=${token}`), null);
});

test('production gate does not mount protected children on absent, failed or denied access', async () => {
  const { readFile } = await import('node:fs/promises');
  const { default: ts } = await import('typescript');
  const source = await readFile(new URL('../src/beta-gate.tsx', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('beta-gate.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = ast.statements.filter(n => !ts.isImportDeclaration(n)).map(n => n.getFullText(ast)).join('\n');
  let response = {};
  const deps = { React: { Fragment: 'fragment' }, h: (type, props, ...children) => ({ type, props, children }),
    View: 'View', Action: 'Action', Copy: 'Copy', Mark: 'Mark', useCallback: fn => fn,
    usePublicResource: () => ({ ...response, retry() {} }) };
  const key = crypto.randomUUID(); globalThis[key] = deps;
  const code = ts.transpileModule(`const {${Object.keys(deps).join(',')}}=globalThis[${JSON.stringify(key)}];\n${body}`, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, jsxFactory: 'h' } }).outputText;
  let BetaGate;
  try { ({ BetaGate } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)); }
  finally { delete globalThis[key]; }
  const content = { protected: true };
  const render = () => BetaGate({ api: {}, signedIn: true, signIn() {}, children: content });
  for (const state of [{}, { error: Error('unavailable') }, { data: { gate: true, accepted: false } }]) {
    response = state;
    const tree = render();
    assert.equal(tree.props.testID, 'beta-access-screen');
    assert.ok(!JSON.stringify(tree).includes('protected'));
  }
  for (const state of [{ gate: true, accepted: true }, { gate: false, accepted: false }]) {
    response = { data: state }; assert.equal(render().children[0], content);
  }
});
