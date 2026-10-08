import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Execute the actual component with controlled hooks/HTTP/time. This is not a
// rendered browser or native Odoo acceptance test.
const h = (type, props, ...children) => ({ type, props: { ...props, children } });
function walk(value) {
  if (Array.isArray(value)) return value.flatMap(walk);
  if (value === null || value === undefined || typeof value === 'boolean') return [];
  return typeof value === 'object' ? [value, ...walk(value.props.children)] : [value];
}
const textOf = tree => walk(tree).filter(value => typeof value === 'string' || typeof value === 'number').join(' ');
const button = (tree, label) => walk(tree).find(node => node?.type === 'button' && textOf(node) === label);
const scope = 'a'.repeat(64), sha = 'b'.repeat(64);
const source = (extra = {}) => ({ kind: 'partner_message', id: 'draft_1', version: 2, sha256: sha, label: 'Existing sponsorship draft', workflowIds: ['brand-sponsorship'], target: 'marketing.campaign', accountReadiness: 'needs_configuration', ...extra });
const status = (extra = {}) => ({
  organizationId: 'org_tngo', companyId: 1, siteId: 1, preparationScope: scope,
  workflows: [{ id: 'brand-sponsorship', label: 'Sponsorship brief', summary: 'Prepare an existing sponsorship draft.', audience: 'brand', target: 'operations-brief', version: 1, preparationSupported: true, href: null }, { id: 'academy-programme', label: 'Learning programme', summary: 'Continue in Course Studio.', audience: 'academy', target: 'academy-course', version: 1, preparationSupported: false, href: '/course-studio' }],
  sources: [source()], receipts: [], readiness: { bridge: 'needs_configuration', capabilities: { state: 'unknown', observedAt: null, modules: [] }, remoteConfirmation: 'not_requested' }, ...extra,
});
const receipt = (extra = {}) => ({ id: 'inactive_1', workflowId: 'brand-sponsorship', workflowVersion: 1, sourceKind: 'partner_message', sourceId: 'draft_1', sourceVersion: 2, sourceSha256: sha, target: 'marketing.campaign', state: 'inactive', preparedAt: '2026-10-07T12:00:00.000Z', remoteConfirmation: 'not_requested', ...extra });
async function harness({ clerkEnabled = false, auth = { isLoaded: true, isSignedIn: true, userId: 'owner_A', sessionId: 'session_A' } } = {}) {
  const instances = new Map(), pendingEffects = [], requests = [], timers = new Map();
  let activeInstance, tree, nextTimer = 0, updates = 0, authCalls = 0, closed = false;
  const useState = initial => {
    const instance = activeInstance, { slots } = instance, index = instance.cursor++;
    if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
    return [slots[index], value => { updates++; slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
  };
  const useRef = initial => useState(() => ({ current: initial }))[0];
  const useCallback = (fn, deps) => {
    const { slots } = activeInstance, index = activeInstance.cursor++, previous = slots[index];
    if (!previous || deps.some((dep, i) => !Object.is(dep, previous.deps[i]))) slots[index] = { fn, deps };
    return slots[index].fn;
  };
  const useEffect = (fn, deps) => {
    const instance = activeInstance, index = instance.cursor++, previous = instance.effects[index];
    if (!previous || deps.some((dep, i) => !Object.is(dep, previous.deps[i]))) pendingEffects.push(() => {
      if (!instance.mounted) return;
      previous?.cleanup?.(); instance.effects[index] = { deps, cleanup: fn() };
    });
  };
  const file = 'app/studio/odoo/operations-panel.tsx';
  const input = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
  const ast = ts.createSourceFile(file, input, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = ast.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getFullText(ast)).join('\n');
  const deps = { h, Fragment: 'fragment', useState, useRef, useCallback, useEffect, AbortController,
    useCustomerSessionEnabled: () => clerkEnabled,
    useAuth: () => { authCalls++; assert.equal(clerkEnabled, true, 'legacy mode must never call the Clerk hook'); return auth; },
    setTimeout: callback => { const timer = ++nextTimer; timers.set(timer, callback); return timer; }, clearTimeout: id => timers.delete(id),
    fetch: (url, options) => new Promise((resolve, reject) => requests.push({ url, options, resolve, reject })),
  };
  const key = `__operations_ui_${crypto.randomUUID().replaceAll('-', '')}`;
  globalThis[key] = deps;
  const js = ts.transpileModule(`const {${Object.keys(deps).join(',')}}=globalThis[${JSON.stringify(key)}];\n${body}`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React, jsxFactory: 'h', jsxFragmentFactory: 'Fragment' } }).outputText;
  let component;
  try { component = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`); } finally { delete globalThis[key]; }
  const unmount = path => {
    for (const [key, instance] of [...instances]) if (key === path || key.startsWith(`${path}.`)) {
      instance.mounted = false;
      instance.effects.forEach(effect => effect.cleanup?.());
      instances.delete(key);
    }
  };
  const render = () => {
    if (closed) return tree;
    const visited = new Set();
    const resolve = (value, path) => {
      if (Array.isArray(value)) return value.map((child, index) => resolve(child, `${path}.${index}`));
      if (!value || typeof value !== 'object') return value;
      if (typeof value.type === 'function') {
        let instance = instances.get(path);
        if (instance && (instance.type !== value.type || instance.key !== value.props.key)) { unmount(path); instance = undefined; }
        if (!instance) {
          instance = { type: value.type, key: value.props.key, slots: [], effects: [], cursor: 0, mounted: true };
          instances.set(path, instance);
        }
        visited.add(path); instance.cursor = 0;
        const parent = activeInstance; activeInstance = instance;
        let result;
        try { result = value.type(value.props); } finally { activeInstance = parent; }
        return resolve(result, `${path}.output`);
      }
      return { ...value, props: { ...value.props, children: resolve(value.props.children, `${path}.children`) } };
    };
    tree = resolve(h(component.OdooOperationsPanel, {}), 'root');
    for (const path of [...instances.keys()]) if (!visited.has(path)) unmount(path);
    pendingEffects.splice(0).forEach(run => run());
    return tree;
  };
  const flush = async () => { await new Promise(resolve => setImmediate(resolve)); return render(); };
  return {
    requests, render, flush, get tree() { return tree; }, get updates() { return updates; }, get timers() { return timers.size; }, get authCalls() { return authCalls; },
    setAuth(value) { auth = { ...auth, ...value }; return render(); },
    async response(index, value, code = 200) { requests[index].resolve({ status: code, ok: code >= 200 && code < 300, json: async () => value }); return flush(); },
    async fail(index) { requests[index].reject(new Error('Fixture connection failure')); return flush(); },
    click(label) { const item = button(tree, label); assert.ok(item, label); assert.ok(!item.props.disabled, `${label} enabled`); item.props.onClick(); return render(); },
    expire() { for (const [id, callback] of [...timers]) { timers.delete(id); callback(); } return render(); },
    close() { unmount('root'); pendingEffects.splice(0); closed = true; },
  };
}

test('unknown connections permit only explicit inactive preparation and refresh current status after receipt', async t => {
  const ui = await harness(); t.after(ui.close); ui.render();
  assert.equal(ui.requests.length, 1); assert.equal(ui.requests[0].url, '/api/studio/odoo-operations');
  assert.equal(ui.requests[0].options.cache, 'no-store'); await ui.response(0, status());
  assert.match(textOf(ui.tree), /Module status is not verified/); assert.match(textOf(ui.tree), /Destination setup needs attention/);
  assert.equal(walk(ui.tree).find(item => item?.type === 'a').props.href, '/course-studio');
  const click = button(ui.tree, 'Prepare inactive draft').props.onClick; click(); click(); ui.render();
  assert.equal(ui.requests.length, 2, 'rapid double-click starts one request');
  assert.deepEqual(JSON.parse(ui.requests[1].options.body), { action: 'prepare', preparationScope: scope, workflowId: 'brand-sponsorship', workflowVersion: 1, sourceKind: 'partner_message', sourceId: 'draft_1', sourceVersion: 2, sourceSha256: sha, target: 'marketing.campaign' });
  await ui.response(1, { receipt: receipt(), replayed: false }, 201);
  assert.equal(ui.requests.length, 3); assert.equal(ui.requests[2].options.method, undefined);
  await ui.response(2, status({ receipts: [receipt()] }));
  assert.match(textOf(ui.tree), /inactive draft was recorded here/); assert.match(textOf(ui.tree), /Remote campaign Not requested/);
  assert.doesNotMatch(textOf(ui.tree), /campaign created|campaign running|connected successfully/i);
});

test('failed or malformed status requires retry and cannot expose injected navigation or ready states', async t => {
  for (const value of [status({ companyId: 2 }), status({ readiness: { ...status().readiness, capabilities: { state: 'connected', modules: [], observedAt: null } } }), status({ workflows: [{ ...status().workflows[0], href: 'https://outside.test' }] })]) {
    const ui = await harness(); t.after(ui.close); ui.render(); await ui.response(0, value);
    assert.match(textOf(ui.tree), /could not be loaded safely/); assert.equal(button(ui.tree, 'Prepare inactive draft'), undefined);
    assert.equal(walk(ui.tree).some(node => node?.type === 'a'), false);
    ui.click('Refresh workflows'); await ui.response(1, status({ sources: [] }));
    assert.match(textOf(ui.tree), /No eligible existing source/); assert.equal(ui.requests.length, 2);
  }
});

test('ambiguous preparation retains exact identity across refresh and never shows an old receipt as current readiness', async t => {
  const ui = await harness(); t.after(ui.close); ui.render(); await ui.response(0, status()); ui.click('Prepare inactive draft');
  const body = ui.requests[1].options.body; await ui.fail(1);
  ui.click('Refresh workflows'); await ui.response(2, status({ preparationScope: 'c'.repeat(64), sources: [source({ version: 3, sha256: 'd'.repeat(64) })] }));
  assert.equal(button(ui.tree, 'Prepare inactive draft'), undefined); ui.click('Retry same preparation');
  assert.equal(ui.requests[3].options.body, body);
  await ui.response(3, { receipt: receipt(), replayed: true });
  await ui.response(4, status({ sources: [source({ version: 3, sha256: 'd'.repeat(64) })], receipts: [receipt()] }));
  assert.match(textOf(ui.tree), /Existing sponsorship draft\s+· version\s+3/); assert.equal(button(ui.tree, 'Retry same preparation'), undefined);
});

test('stale source or switched owner conflicts require reload and a new explicit preparation', async t => {
  const ui = await harness(); t.after(ui.close); ui.render(); await ui.response(0, status()); ui.click('Prepare inactive draft');
  await ui.response(1, {}, 409); assert.match(textOf(ui.tree), /source or account changed/);
  assert.equal(button(ui.tree, 'Retry same preparation'), undefined);
  ui.click('Refresh workflows'); await ui.response(2, status({ preparationScope: 'c'.repeat(64), sources: [source({ version: 3, sha256: 'd'.repeat(64) })] }));
  assert.equal(ui.requests.length, 3, 'reload must not automatically prepare'); ui.click('Prepare inactive draft');
  const next = JSON.parse(ui.requests[3].options.body); assert.equal(next.preparationScope, 'c'.repeat(64)); assert.equal(next.sourceVersion, 3); assert.equal(next.sourceSha256, 'd'.repeat(64));
});

test('a timed-out status request cannot replace a later response', async t => {
  const ui = await harness(); t.after(ui.close); ui.render(); ui.expire();
  assert.equal(ui.requests[0].options.signal.aborted, true); ui.click('Refresh workflows');
  await ui.response(1, status({ sources: [] })); await ui.response(0, status());
  assert.match(textOf(ui.tree), /No eligible existing source/); assert.equal(button(ui.tree, 'Prepare inactive draft'), undefined);
});

test('prepare timeout retries the exact request; accepted preparation with failed refresh only retries GET', async t => {
  const ui = await harness(); t.after(ui.close); ui.render(); await ui.response(0, status()); ui.click('Prepare inactive draft');
  ui.expire(); assert.equal(ui.requests[1].options.signal.aborted, true); ui.click('Retry same preparation');
  assert.equal(ui.requests[2].options.body, ui.requests[1].options.body);
  await ui.response(1, { receipt: receipt(), replayed: false }); assert.equal(ui.requests.length, 3, 'late original response is ignored');
  await ui.response(2, { receipt: receipt(), replayed: true }); await ui.fail(3);
  assert.equal(button(ui.tree, 'Retry same preparation'), undefined); ui.click('Refresh workflows');
  assert.equal(ui.requests[4].options.method, undefined); await ui.response(4, status({ receipts: [receipt()] }));
  assert.ok(button(ui.tree, 'Prepare inactive draft'));
});

test('mismatched successful receipts stay unconfirmed and never trigger current-status success', async t => {
  const ui = await harness(); t.after(ui.close); ui.render(); await ui.response(0, status()); ui.click('Prepare inactive draft');
  await ui.response(1, { receipt: receipt({ sourceSha256: 'e'.repeat(64) }), replayed: true });
  assert.equal(ui.requests.length, 2); assert.match(textOf(ui.tree), /result is unconfirmed/); assert.ok(button(ui.tree, 'Retry same preparation'));
});

test('unmount aborts loading and ignores late completion without state updates', async () => {
  const ui = await harness(); ui.render(); ui.close(); const updates = ui.updates;
  assert.equal(ui.requests[0].options.signal.aborted, true); assert.equal(ui.timers, 0);
  ui.requests[0].resolve({ status: 200, ok: true, json: async () => status() }); await new Promise(resolve => setImmediate(resolve));
  assert.equal(ui.updates, updates);
});

test('legacy customer sessions render working workflows without invoking any Clerk hook', async t => {
  const ui = await harness({ clerkEnabled: false }); t.after(ui.close); ui.render();
  assert.equal(ui.authCalls, 0); assert.equal(ui.requests.length, 1);
  await ui.response(0, status());
  assert.ok(button(ui.tree, 'Prepare inactive draft'));
  ui.click('Prepare inactive draft');
  assert.equal(ui.requests[1].options.method, 'POST');
  assert.equal(ui.authCalls, 0);
});

test('Clerk loading, signed-out and incomplete identity states issue no workflow request', async t => {
  const ui = await harness({ clerkEnabled: true, auth: { isLoaded: false, isSignedIn: true, userId: 'owner_A', sessionId: 'session_A' } });
  t.after(ui.close); ui.render();
  assert.match(textOf(ui.tree), /Checking your account…/); assert.equal(ui.requests.length, 0);
  for (const auth of [
    { isLoaded: true, isSignedIn: false },
    { isSignedIn: true, userId: null },
    { userId: 'owner_A', sessionId: null },
  ]) {
    ui.setAuth(auth);
    assert.match(textOf(ui.tree), /Owner access is required to prepare workflows\./);
    assert.equal(ui.requests.length, 0); assert.equal(button(ui.tree, 'Prepare inactive draft'), undefined);
  }
  ui.setAuth({ userId: 'owner_A', sessionId: 'session_A' });
  assert.equal(ui.requests.length, 1); assert.match(textOf(ui.tree), /Loading workflow status…/);
});

test('switching identity aborts a pending GET and ignores its response while the new owner loads', async t => {
  const ui = await harness({ clerkEnabled: true }); t.after(ui.close); ui.render();
  ui.setAuth({ userId: 'owner_B', sessionId: 'session_B' });
  assert.equal(ui.requests[0].options.signal.aborted, true);
  assert.equal(ui.requests.length, 2); assert.equal(ui.requests[1].options.method, undefined);
  const updates = ui.updates;
  await ui.response(0, status({ sources: [source({ label: 'Owner A private source' })] }));
  assert.equal(ui.updates, updates); assert.doesNotMatch(textOf(ui.tree), /Owner A private source/);
  assert.match(textOf(ui.tree), /Loading workflow status…/);
  await ui.response(1, status({ sources: [source({ label: 'Owner B private source' })] }));
  assert.match(textOf(ui.tree), /Owner B private source/); assert.doesNotMatch(textOf(ui.tree), /Owner A private source/);
  ui.render(); assert.equal(ui.requests.length, 2, 'a stable account key must preserve its mounted workspace');
});

test('changing only the session clears loaded private sources and receipts before the next GET resolves', async t => {
  const ui = await harness({ clerkEnabled: true }); t.after(ui.close); ui.render();
  await ui.response(0, status({ workflows: [{ ...status().workflows[0], label: 'Private workflow from session A' }],
    sources: [source({ label: 'Private source from session A' })], receipts: [receipt()] }));
  assert.match(textOf(ui.tree), /Private source from session A/);
  assert.match(textOf(ui.tree), /Private workflow from session A/);
  ui.setAuth({ sessionId: 'session_B' });
  assert.doesNotMatch(textOf(ui.tree), /Private source from session A|Private workflow from session A|source version/);
  assert.equal(button(ui.tree, 'Prepare inactive draft'), undefined);
  assert.equal(ui.requests.length, 2); assert.match(textOf(ui.tree), /Loading workflow status…/);
  await ui.response(1, status({ sources: [], receipts: [] }));
  assert.match(textOf(ui.tree), /No local preparation receipts/);
  assert.doesNotMatch(textOf(ui.tree), /Private source from session A|Private workflow from session A/);
});

test('account or session changes abort pending preparation without a late success or retry leaking into the new workspace', async t => {
  for (const [name, auth] of [
    ['account', { userId: 'owner_B' }], ['session', { sessionId: 'session_B' }],
  ]) await t.test(name, async subtest => {
    const ui = await harness({ clerkEnabled: true }); subtest.after(ui.close); ui.render();
    await ui.response(0, status()); ui.click('Prepare inactive draft');
    const originalBody = ui.requests[1].options.body;
    ui.setAuth(auth);
    assert.equal(ui.requests[1].options.signal.aborted, true);
    assert.equal(ui.requests.length, 3); assert.equal(ui.requests[2].options.method, undefined);
    assert.equal(button(ui.tree, 'Retry same preparation'), undefined);
    const updates = ui.updates;
    await ui.response(1, { receipt: receipt(), replayed: false }, 201);
    assert.equal(ui.updates, updates); assert.equal(ui.requests.length, 3, 'an old POST response cannot initiate a verification GET');
    assert.doesNotMatch(textOf(ui.tree), /inactive draft was recorded here/);
    const next = source({ id: 'draft_B', version: 3, sha256: 'c'.repeat(64), label: 'Current account source' });
    await ui.response(2, status({ preparationScope: 'd'.repeat(64), sources: [next] }));
    assert.equal(button(ui.tree, 'Retry same preparation'), undefined);
    assert.equal(ui.requests.filter(item => item.options.method === 'POST').length, 1, 'changing identity never automatically resubmits a preparation');
    ui.click('Prepare inactive draft');
    assert.notEqual(ui.requests[3].options.body, originalBody);
    const command = JSON.parse(ui.requests[3].options.body);
    assert.equal(command.preparationScope, 'd'.repeat(64)); assert.equal(command.sourceId, 'draft_B');
    assert.equal(command.sourceVersion, 3); assert.equal(command.sourceSha256, 'c'.repeat(64));
  });
});

test('changing accounts clears an uncertain preparation so the previous command cannot be retried', async t => {
  const ui = await harness({ clerkEnabled: true }); t.after(ui.close); ui.render();
  await ui.response(0, status()); ui.click('Prepare inactive draft'); await ui.fail(1);
  assert.ok(button(ui.tree, 'Retry same preparation'));
  ui.setAuth({ userId: 'owner_B', sessionId: 'session_B' });
  assert.equal(button(ui.tree, 'Retry same preparation'), undefined);
  assert.doesNotMatch(textOf(ui.tree), /unconfirmed|Retry the same request/);
  await ui.response(2, status({ sources: [] }));
  assert.equal(button(ui.tree, 'Retry same preparation'), undefined);
  assert.equal(ui.requests.filter(item => item.options.method === 'POST').length, 1);
});

test('sign-out aborts preparation, clears private state and prevents GET until a complete signed-in identity returns', async t => {
  const ui = await harness({ clerkEnabled: true }); t.after(ui.close); ui.render();
  await ui.response(0, status({ sources: [source({ label: 'Signed-in private source' })], receipts: [receipt()] }));
  ui.click('Prepare inactive draft'); ui.setAuth({ isSignedIn: false, userId: null, sessionId: null });
  assert.equal(ui.requests[1].options.signal.aborted, true); assert.equal(ui.timers, 0);
  assert.match(textOf(ui.tree), /Owner access is required/);
  assert.doesNotMatch(textOf(ui.tree), /Signed-in private source|Saved inactive drafts/);
  assert.equal(button(ui.tree, 'Retry same preparation'), undefined);
  const updates = ui.updates;
  await ui.response(1, { receipt: receipt(), replayed: false }, 201);
  assert.equal(ui.updates, updates); assert.equal(ui.requests.length, 2);
  ui.render(); ui.setAuth({ isLoaded: false });
  assert.match(textOf(ui.tree), /Checking your account…/); assert.equal(ui.requests.length, 2);
  ui.setAuth({ isLoaded: true, isSignedIn: true, userId: 'owner_A', sessionId: null });
  assert.equal(ui.requests.length, 2);
  ui.setAuth({ sessionId: 'new_session_A' });
  assert.equal(ui.requests.length, 3); assert.equal(ui.requests[2].options.method, undefined);
  await ui.response(2, status({ sources: [], receipts: [] }));
  assert.equal(button(ui.tree, 'Retry same preparation'), undefined);
  assert.doesNotMatch(textOf(ui.tree), /Signed-in private source|inactive draft was recorded here/);
});
