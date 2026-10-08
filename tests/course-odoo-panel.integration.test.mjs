import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// The production TSX runs with controlled React hooks, HTTP responses and time.
// Native browser rendering and live Odoo delivery remain separate acceptance.
async function load(dependencies) {
  const source = await readFile(new URL('../app/course-studio/course-odoo-panel.tsx', import.meta.url), 'utf8');
  const file = ts.createSourceFile('course-odoo-panel.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = file.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getFullText(file)).join('\n');
  const key = `__odoo_panel_${crypto.randomUUID().replaceAll('-', '')}`;
  globalThis[key] = dependencies;
  const code = ts.transpileModule(`const {${Object.keys(dependencies).join(',')}} = globalThis[${JSON.stringify(key)}];\n${body}`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React, jsxFactory: 'h', jsxFragmentFactory: 'Fragment' } }).outputText;
  try { return await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`); }
  finally { delete globalThis[key]; }
}
const h = (type, props, ...children) => ({ type, props: { ...props, children } });
function walk(node) {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (node === null || node === undefined || typeof node === 'boolean') return [];
  if (typeof node !== 'object') return [node];
  return [node, ...walk(node.props.children)];
}
const textOf = node => walk(node).filter(value => typeof value === 'string' || typeof value === 'number').join(' ');
const element = (tree, type, predicate = () => true) => walk(tree).find(node => node?.type === type && predicate(node));
const button = (tree, text) => element(tree, 'button', node => textOf(node) === text);
const links = tree => walk(tree).filter(node => node?.type === 'a').map(node => node.props.href);
const ownerAttachment = (id = 42) => ({ odooCourseId: id, origin: 'owner', linkedSequence: 7, linkedAt: '2026-10-07T12:00:00.000Z', status: 'current' });
function record(courseId = 'course-a', overrides = {}) {
  return {
    course: { id: courseId, title: 'TNGo course', slug: courseId, status: 'draft', version: 1, studioPath: `/course-studio?course=${courseId}`, publicPath: null },
    catalog: { status: 'fresh', sequence: 7, updatedAt: '2026-10-07T11:00:00.000Z', moduleReadiness: 'unknown' },
    attachment: null,
    sourceCourses: [{ id: 42, title: 'Existing Odoo course', courseType: 'training' }, { id: 64, title: 'Another Odoo course', courseType: 'documentation' }],
    sourceCoursesTruncated: false, sourceCourseCount: 2, externalRecordPath: null,
    ...overrides,
  };
}
async function harness(initialProps = {}) {
  const stores = new Map(), pendingEffects = [], requests = [], timers = new Map();
  let active, rendered, tree, timerId = 0;
  let props = { courseId: 'course-a', ownerIdentity: 'owner-a', ...initialProps };
  const useState = initialValue => {
    const store = active, index = store.cursor++;
    if (!(index in store.slots)) store.slots[index] = typeof initialValue === 'function' ? initialValue() : initialValue;
    return [store.slots[index], value => { store.slots[index] = typeof value === 'function' ? value(store.slots[index]) : value; }];
  };
  const useRef = value => useState(() => ({ current: value }))[0];
  const useCallback = (callback, deps) => {
    const store = active, index = store.cursor++, previous = store.slots[index];
    if (!previous || deps.some((dep, i) => !Object.is(dep, previous.deps[i]))) store.slots[index] = { deps, callback };
    return store.slots[index].callback;
  };
  const useEffect = (effect, deps) => {
    const store = active, index = store.cursor++, previous = store.effects[index];
    if (!previous || deps.some((dep, i) => !Object.is(dep, previous.deps[i]))) pendingEffects.push(() => { previous?.cleanup?.(); store.effects[index] = { deps, cleanup: effect() }; });
  };
  const component = await load({
    h, Fragment: 'fragment', useState, useRef, useCallback, useEffect, URL, AbortController,
    setTimeout: callback => { const id = ++timerId; timers.set(id, callback); return id; },
    clearTimeout: id => timers.delete(id),
    fetch: (url, options) => new Promise((resolve, reject) => requests.push({ url, options, resolve, reject })),
  });
  const cleanup = store => store.effects.forEach(effect => effect.cleanup?.());
  function expand(node, path = 'root') {
    if (Array.isArray(node)) return node.map((child, index) => expand(child, `${path}/${index}`));
    if (!node || typeof node !== 'object') return node;
    if (typeof node.type === 'function') {
      const id = `${path}/${node.type.name}:${node.props.key ?? ''}`;
      if (!stores.has(id)) stores.set(id, { slots: [], effects: [], cursor: 0 });
      rendered.add(id); active = stores.get(id); active.cursor = 0;
      const output = node.type(node.props);
      return expand(output, id);
    }
    return { ...node, props: { ...node.props, children: expand(node.props.children, `${path}/${node.type}`) } };
  }
  function render() {
    rendered = new Set(); tree = expand(component.CourseOdooPanel(props));
    for (const [id, store] of stores) if (!rendered.has(id)) { cleanup(store); stores.delete(id); }
    pendingEffects.splice(0).forEach(run => run());
    return tree;
  }
  const flush = async () => { await new Promise(resolve => setImmediate(resolve)); return render(); };
  return {
    render, flush, requests,
    setProps(value) { props = { ...props, ...value }; return render(); },
    response(index, data, status = 200) { requests[index].resolve({ status, ok: status >= 200 && status < 300, json: async () => data }); return flush(); },
    fail(index) { requests[index].reject(new Error('network unavailable')); return flush(); },
    click(label) { const node = button(tree, label); assert.ok(node, `Missing button ${label}`); assert.ok(!node.props.disabled, `${label} must be enabled`); node.props.onClick(); return render(); },
    select(id) { const node = element(tree, 'select'); assert.ok(node); assert.ok(!node.props.disabled); node.props.onChange({ target: { value: String(id) } }); return render(); },
    expire() { for (const [id, callback] of [...timers]) { timers.delete(id); callback(); } return render(); },
    get tree() { return tree; },
    close() { for (const store of stores.values()) cleanup(store); stores.clear(); },
  };
}

test('loads backend-shaped records, requires stable-ID selection and only confirms a persisted owner attachment', async () => {
  const ui = await harness();
  try {
    ui.render(); assert.match(textOf(ui.tree), /Loading Odoo course records/);
    assert.equal(ui.requests[0].url, '/api/academy-studio/courses/course-a/odoo');
    assert.equal(ui.requests[0].options.cache, 'no-store');
    await ui.response(0, record());
    assert.match(textOf(ui.tree), /No Odoo course record is attached/);
    assert.equal(button(ui.tree, 'Attach selected record').props.disabled, true);
    assert.deepEqual(links(ui.tree), ['/course-studio?course=course-a']);
    ui.select(64); ui.click('Attach selected record');
    assert.equal(ui.requests[1].options.method, 'PUT');
    assert.equal(ui.requests[1].options.body, '{"odooCourseId":64,"expectedSequence":7}');
    assert.doesNotMatch(textOf(ui.tree), /Odoo course record attached\./);
    await ui.response(1, record('course-a', { attachment: ownerAttachment(64) }));
    assert.match(textOf(ui.tree), /Odoo course record attached\./);
    assert.equal(element(ui.tree, 'select'), undefined);
    assert.equal(button(ui.tree, 'Attach selected record'), undefined);
    assert.match(textOf(ui.tree), /Existing attachments cannot be replaced or removed here/);
  } finally { ui.close(); }
});

test('empty, missing, stale and unavailable states never offer attachment or invent Odoo app readiness', async () => {
  for (const status of ['missing', 'stale', 'refresh_failed', 'invalid', 'unavailable', 'fresh']) {
    const ui = await harness();
    try {
      ui.render();
      await ui.response(0, record('course-a', { catalog: { status, sequence: status === 'missing' ? null : 7, updatedAt: status === 'missing' ? null : '2026-10-07T11:00:00.000Z', moduleReadiness: 'unknown' }, sourceCourses: [], sourceCourseCount: 0 }));
      assert.equal(element(ui.tree, 'select'), undefined);
      assert.equal(button(ui.tree, 'Attach selected record'), undefined);
      assert.match(textOf(ui.tree), /Odoo app availability is not confirmed/);
      assert.match(textOf(ui.tree), status === 'fresh' ? /No eligible Odoo course records/ : /selection is unavailable/);
    } finally { ui.close(); }
  }
});

test('uncertain writes retain the exact body and freeze selection until an explicit reload', async () => {
  const ui = await harness();
  try {
    ui.render(); await ui.response(0, record()); ui.select(42); ui.click('Attach selected record');
    const exact = ui.requests[1].options.body;
    await ui.fail(1);
    assert.match(textOf(ui.tree), /attachment result is unconfirmed/);
    assert.equal(element(ui.tree, 'select').props.disabled, true);
    ui.click('Retry same attachment');
    assert.equal(ui.requests[2].options.body, exact);
    await ui.fail(2); ui.click('Reload catalogue');
    await ui.response(3, record('course-a', { catalog: { ...record().catalog, sequence: 8 } }));
    assert.equal(element(ui.tree, 'select').props.value, '');
    ui.select(64); ui.click('Attach selected record');
    assert.equal(ui.requests[4].options.body, '{"odooCourseId":64,"expectedSequence":8}');
  } finally { ui.close(); }
});

test('conflicts require catalogue reload and cannot replace an existing attachment', async () => {
  const ui = await harness();
  try {
    ui.render(); await ui.response(0, record()); ui.select(42); ui.click('Attach selected record');
    await ui.response(1, { error: 'ACADEMY_ODOO_SEQUENCE_CONFLICT', message: 'changed' }, 409);
    assert.match(textOf(ui.tree), /catalogue or course attachment changed/);
    assert.equal(button(ui.tree, 'Retry same attachment').props.disabled, true);
    ui.click('Reload catalogue');
    await ui.response(2, record('course-a', { attachment: { ...ownerAttachment(64), status: 'mapping_conflict' } }));
    assert.match(textOf(ui.tree), /owner attachment and catalogue mapping disagree/);
    assert.equal(element(ui.tree, 'select'), undefined);
    assert.equal(button(ui.tree, 'Retry same attachment'), undefined);
  } finally { ui.close(); }
});

test('rejects wrong-course DTOs, unsafe links, invalid sources and fabricated module readiness', async () => {
  const cases = [
    () => record('course-other'),
    () => ({ ...record(), course: { ...record().course, studioPath: '//outside.example' } }),
    () => ({ ...record(), course: { ...record().course, studioPath: '/course-studio?course=other' } }),
    () => ({ ...record(), course: { ...record().course, publicPath: '/academy/courses/other' } }),
    () => ({ ...record(), course: { ...record().course, publicPath: '/api/delete' } }),
    () => ({ ...record(), externalRecordPath: 'https://invented.example/odoo' }),
    () => ({ ...record(), sourceCourses: [record().sourceCourses[0], record().sourceCourses[0]] }),
    () => ({ ...record(), sourceCourses: [{ ...record().sourceCourses[0], courseType: ['training'] }] }),
    () => ({ ...record(), catalog: { ...record().catalog, moduleReadiness: 'installed' } }),
  ];
  for (const make of cases) {
    const ui = await harness();
    try {
      ui.render(); await ui.response(0, make());
      assert.match(textOf(ui.tree), /could not be loaded safely/);
      assert.equal(element(ui.tree, 'select'), undefined);
      assert.deepEqual(links(ui.tree), []);
      assert.ok(button(ui.tree, 'Retry catalogue'));
    } finally { ui.close(); }
  }
});

test('a successful HTTP response without the requested attachment never reports success', async () => {
  const ui = await harness();
  try {
    ui.render(); await ui.response(0, record()); ui.select(42); ui.click('Attach selected record');
    await ui.response(1, record('course-a', { attachment: ownerAttachment(64) }));
    assert.match(textOf(ui.tree), /result could not be confirmed/);
    assert.doesNotMatch(textOf(ui.tree), /Odoo course record attached\./);
    assert.ok(button(ui.tree, 'Retry same attachment'));
    ui.click('Retry same attachment');
    assert.equal(ui.requests[2].options.body, ui.requests[1].options.body);
    await ui.response(2, record('course-a', { attachment: ownerAttachment(42) }));
    assert.match(textOf(ui.tree), /Odoo course record attached\./);
  } finally { ui.close(); }
});

test('changing course or owner aborts requests and rejects late reads and late writes', async () => {
  const ui = await harness();
  try {
    ui.render(); ui.setProps({ courseId: 'course-b' });
    assert.equal(ui.requests[0].options.signal.aborted, true);
    await ui.response(0, record());
    assert.match(textOf(ui.tree), /Loading Odoo course records/);
    await ui.response(1, record('course-b')); ui.select(42); ui.click('Attach selected record');
    ui.setProps({ ownerIdentity: 'owner-b' });
    assert.equal(ui.requests[2].options.signal.aborted, true);
    await ui.response(2, record('course-b', { attachment: ownerAttachment() }));
    assert.doesNotMatch(textOf(ui.tree), /Odoo course record attached\./);
    await ui.response(3, record('course-b'));
    assert.match(textOf(ui.tree), /No Odoo course record is attached/);
    assert.equal(element(ui.tree, 'select').props.value, '');
  } finally { ui.close(); }
});

test('timeouts and cancellation release controls while keeping uncertain attachment retries identical', async () => {
  const ui = await harness();
  try {
    ui.render(); ui.expire();
    assert.equal(ui.requests[0].options.signal.aborted, true);
    assert.match(textOf(ui.tree), /catalogue request timed out/);
    ui.click('Retry catalogue'); await ui.response(1, record());
    ui.select(42); ui.click('Attach selected record'); ui.click('Cancel request');
    assert.equal(ui.requests[2].options.signal.aborted, true);
    assert.match(textOf(ui.tree), /attachment result is unconfirmed/);
    ui.click('Retry same attachment');
    assert.equal(ui.requests[3].options.body, ui.requests[2].options.body);
    await ui.response(2, record('course-a', { attachment: ownerAttachment() }));
    assert.doesNotMatch(textOf(ui.tree), /Odoo course record attached\./);
    ui.expire(); assert.match(textOf(ui.tree), /attachment request timed out/);
    ui.click('Retry same attachment'); await ui.response(4, record('course-a', { attachment: ownerAttachment() }));
    assert.match(textOf(ui.tree), /Odoo course record attached\./);
  } finally { ui.close(); }
});

test('an existing catalogue association can be explicitly adopted without replacing its source ID', async () => {
  const ui = await harness();
  try {
    ui.render();
    await ui.response(0, record('course-a', { attachment: { odooCourseId: 99, origin: 'catalog', linkedSequence: null, linkedAt: null, status: 'current' }, sourceCoursesTruncated: true, sourceCourseCount: 150 }));
    assert.equal(element(ui.tree, 'select'), undefined);
    assert.match(textOf(ui.tree), /Linked in the Odoo catalogue/);
    assert.match(textOf(ui.tree), /Showing\s+2\s+of\s+150\s+eligible records/);
    ui.click('Confirm catalogue attachment');
    assert.equal(ui.requests[1].options.body, '{"odooCourseId":99,"expectedSequence":7}');
    await ui.response(1, record('course-a', { attachment: ownerAttachment(99) }));
    assert.match(textOf(ui.tree), /Attached by an owner/);
  } finally { ui.close(); }
});

test('restricted or missing attached records stay visible as issues without selection or mutation controls', async () => {
  for (const status of ['restricted', 'source_missing', 'catalog_unavailable', 'mapping_conflict']) {
    const ui = await harness();
    try {
      ui.render(); await ui.response(0, record('course-a', { attachment: { ...ownerAttachment(), status } }));
      assert.equal(element(ui.tree, 'select'), undefined);
      assert.equal(button(ui.tree, 'Attach selected record'), undefined);
      assert.equal(button(ui.tree, 'Confirm catalogue attachment'), undefined);
      assert.match(textOf(ui.tree), /Odoo course # 42/);
    } finally { ui.close(); }
  }
});

test('owner access failures withhold record data and invalid owner props make no request', async () => {
  const ui = await harness();
  try {
    ui.render(); await ui.response(0, { error: 'ACADEMY_OWNER_REQUIRED' }, 403);
    assert.match(textOf(ui.tree), /authorized owner account is required/);
    assert.deepEqual(links(ui.tree), []);
    ui.click('Retry catalogue'); await ui.response(1, record()); ui.select(42); ui.click('Attach selected record');
    await ui.response(2, { error: 'ACADEMY_OWNER_REQUIRED' }, 403);
    assert.match(textOf(ui.tree), /Owner access could not be confirmed/);
    assert.equal(element(ui.tree, 'select'), undefined);
    assert.deepEqual(links(ui.tree), []);
    assert.equal(button(ui.tree, 'Retry same attachment').props.disabled, true);
  } finally { ui.close(); }
  const absent = await harness({ ownerIdentity: '' });
  try { absent.render(); assert.equal(absent.requests.length, 0); } finally { absent.close(); }
});
