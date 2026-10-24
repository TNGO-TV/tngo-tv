import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Run the actual pages/components with deterministic hooks, HTTP and timers.
// Browser rendering, owner provider sessions and hosted acceptance are separate.
async function load(relative, dependencies) {
  const source = await readFile(new URL(`../${relative}`, import.meta.url), 'utf8');
  const file = ts.createSourceFile(relative, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = file.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getFullText(file)).join('\n');
  const key = `__odoo_navigation_${crypto.randomUUID().replaceAll('-', '')}`;
  globalThis[key] = dependencies;
  const code = ts.transpileModule(`const {${Object.keys(dependencies).join(',')}}=globalThis[${JSON.stringify(key)}];\n${body}`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React, jsxFactory: 'h', jsxFragmentFactory: 'Fragment' },
  }).outputText;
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
const textOf = tree => walk(tree).filter(value => typeof value === 'string' || typeof value === 'number').join(' ');
const elements = (tree, type) => walk(tree).filter(node => node?.type === type);
const element = (tree, type, predicate = () => true) => elements(tree, type).find(predicate);
const links = tree => elements(tree, 'a').map(node => node.props.href);
const catalogueUrl = '/api/studio/odoo-catalog';
const enquiriesUrl = '/api/studio/odoo-enquiries';

async function harness(relative, initialProps = {}, dependencies = {}) {
  const stores = new Map(), effects = [], requests = [], timers = new Map();
  let active, rendered, tree, closed = false, postUnmountUpdates = 0, timerId = 0, props = initialProps;
  const useState = initial => {
    const store = active, index = store.cursor++;
    if (!(index in store.values)) store.values[index] = typeof initial === 'function' ? initial() : initial;
    return [store.values[index], value => {
      if (closed) postUnmountUpdates++;
      store.values[index] = typeof value === 'function' ? value(store.values[index]) : value;
    }];
  };
  const useRef = value => useState(() => ({ current: value }))[0];
  const memoSlot = (factory, deps) => {
    const store = active, index = store.cursor++, previous = store.values[index];
    if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) store.values[index] = { deps, value: factory() };
    return store.values[index].value;
  };
  const useCallback = (callback, deps) => memoSlot(() => callback, deps);
  const useEffect = (effect, deps) => {
    const store = active, index = store.cursor++, previous = store.effects[index];
    if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
      effects.push(() => { previous?.cleanup?.(); store.effects[index] = { deps, cleanup: effect() }; });
    }
  };
  const component = await load(relative, {
    h, Fragment: 'fragment', useState, useRef, useMemo: memoSlot, useCallback, useEffect,
    // The operations panel has its own actual-component HTTP/lifecycle suite.
    OdooOperationsPanel: () => h('operations-panel-fixture', {}),
    useCustomerSessionEnabled: () => false,
    setTimeout(callback, delay) { const id = ++timerId; timers.set(id, { callback, delay }); return id; },
    clearTimeout: id => timers.delete(id),
    fetch: (url, options = {}) => new Promise((resolve, reject) => requests.push({ url, options, resolve, reject, answered: false })),
    ...dependencies,
  });
  const cleanup = store => store.effects.forEach(effect => effect.cleanup?.());
  function expand(node, path = 'root') {
    if (Array.isArray(node)) return node.map((child, index) => expand(child, `${path}/${index}`));
    if (!node || typeof node !== 'object') return node;
    if (typeof node.type === 'function') {
      const key = `${path}/${node.type.name}:${node.props.key ?? ''}`;
      if (!stores.has(key)) stores.set(key, { values: [], effects: [], cursor: 0 });
      rendered.add(key); active = stores.get(key); active.cursor = 0;
      return expand(node.type(node.props), key);
    }
    return { ...node, props: { ...node.props, children: expand(node.props.children, `${path}/${node.type}`) } };
  }
  function render() {
    if (closed) return tree;
    rendered = new Set(); tree = expand(h(component.default, props));
    for (const [id, store] of stores) if (!rendered.has(id)) { cleanup(store); stores.delete(id); }
    effects.splice(0).forEach(effect => effect());
    return tree;
  }
  const flush = async () => { await new Promise(resolve => setImmediate(resolve)); return render(); };
  const pending = url => {
    const request = requests.find(item => !item.answered && item.url === url);
    assert.ok(request, `Missing pending ${url}`); return request;
  };
  return {
    render, flush, requests, pending, timers,
    get tree() { return tree; }, get postUnmountUpdates() { return postUnmountUpdates; },
    setProps(value) { props = { ...props, ...value }; return render(); },
    async respond(request, data, status = 200) {
      request.answered = true; request.resolve({ status, ok: status >= 200 && status < 300, json: async () => data }); return flush();
    },
    async reject(request) { request.answered = true; request.reject(new Error('request failed')); return flush(); },
    click(label) {
      const button = element(tree, 'button', node => textOf(node).includes(label));
      assert.ok(button, `Missing ${label} button`); assert.ok(!button.props.disabled); button.props.onClick(); return render();
    },
    close() { if (!closed) { closed = true; for (const store of stores.values()) cleanup(store); stores.clear(); } },
  };
}

function course(id, title = id) {
  return { id, title, slug: id, shortDescription: 'Native course details', description: '', outcomes: [], audience: '', prerequisites: '',
    essentials: '', recommendedTools: '', level: 'all_levels', accessModel: 'free', priceMinor: 0, currency: 'USD', status: 'draft',
    academyChannelId: 'academy', academyChannelName: 'Academy', instructorChannelId: null, role: 'owner', version: 1,
    moduleCount: 0, lessonCount: 0, readyLessonCount: 0 };
}
function session(isOwner = true, courses = [course('course-first', 'First course'), course('course-target', 'Target course')]) {
  return { actor: 'owner@example.test', isOwner, role: isOwner ? 'owner' : 'brand_editor', academyChannels: [{ id: 'academy', name: 'Academy' }],
    instructors: [], courses, modules: [], lessons: [], opportunities: [], commerce: { mode: 'test' } };
}
const studioDeps = {
  Link: props => h('a', props, props.children), plannedAcademyCourses: [], listStudioTemplates: () => [], createStudioTemplateDraft: () => null,
  CourseOdooPanel: props => h('owner-odoo-panel', props), CoursePricingPanel: props => h('pricing-panel', props),
  CourseMediaPanel: props => h('media-panel', props), CourseCoverPanel: props => h('cover-panel', props),
};
function dashboard(overrides = {}) {
  return { transferConfigured: true, freshness: 'fresh', receivedAt: '2026-10-07T12:00:00.000Z', sourceUpdatedAt: '2026-10-07T11:59:00.000Z',
    sequence: 7, sourceCourseCount: 1, mappingCount: 1, staleMappingCount: 0, restrictedMappingCount: 0, lastSync: null, mappingIssues: [],
    attachmentStoreAvailable: true, ownerAttachmentCount: 1, attachmentConflictCount: 1,
    attachmentIssues: [{ programmeId: 'course:review', odooCourseId: 42, code: 'mapping_conflict' }],
    nativeCoursesAvailable: true, nativeListLimit: 60, moduleReadiness: 'unknown',
    courses: [{ course: course('course:published', 'Published native course'), metadataStatus: 'mapped',
      odooMetadata: { title: 'Public source course', odooCourseId: 42 } }], ...overrides };
}

test('owner account and session changes discard both pending and loaded catalogue snapshots', async t => {
  for (const field of ['userId', 'sessionId']) {
    await t.test(field, async () => {
      let auth = { isLoaded: true, isSignedIn: true, userId: 'owner-a', sessionId: 'session-a' };
      const ui = await harness('app/studio/odoo/page.tsx', {}, { useCustomerSessionEnabled: () => true, useAuth: () => auth });
      try {
        ui.render(); const oldCatalogue = ui.pending(catalogueUrl), oldQueue = ui.pending(enquiriesUrl);
        auth = { ...auth, [field]: 'second' }; ui.render();
        assert.equal(oldCatalogue.options.signal.aborted, true); assert.equal(oldQueue.options.signal.aborted, true);
        const nextCatalogue = ui.requests.filter(item => item.url === catalogueUrl).at(-1);
        const nextQueue = ui.requests.filter(item => item.url === enquiriesUrl).at(-1);
        await ui.respond(oldCatalogue, dashboard()); await ui.respond(oldQueue, { pendingEligible: 999, held: 999 });
        assert.doesNotMatch(textOf(ui.tree), /Published native course|999/);
        await ui.respond(nextCatalogue, dashboard()); await ui.respond(nextQueue, { pendingEligible: 1, held: 1 });
        assert.match(textOf(ui.tree), /Published native course/);
        auth = { ...auth, [field]: 'third' }; ui.render();
        assert.doesNotMatch(textOf(ui.tree), /Published native course/);
        assert.equal(ui.requests.length, 6, 'each identity mounts a fresh catalogue and queue read');
      } finally { ui.close(); }
    });
  }
});

test('catalogue waits for complete auth and signing out clears owner data and pending requests', async () => {
  let auth = { isLoaded: false, isSignedIn: true, userId: 'owner-a', sessionId: 'session-a' };
  const ui = await harness('app/studio/odoo/page.tsx', {}, { useCustomerSessionEnabled: () => true, useAuth: () => auth });
  try {
    ui.render(); assert.equal(ui.requests.length, 0);
    auth = { ...auth, isLoaded: true, sessionId: null }; ui.render(); assert.equal(ui.requests.length, 0);
    auth = { ...auth, sessionId: 'session-a' }; ui.render();
    const pendingCatalogue = ui.pending(catalogueUrl), pendingQueue = ui.pending(enquiriesUrl);
    auth = { ...auth, isSignedIn: false, userId: null, sessionId: null }; ui.render();
    assert.equal(pendingCatalogue.options.signal.aborted, true); assert.equal(pendingQueue.options.signal.aborted, true);
    await ui.respond(pendingCatalogue, dashboard()); await ui.respond(pendingQueue, { pendingEligible: 77, held: 77 });
    assert.doesNotMatch(textOf(ui.tree), /Published native course|77/);
    assert.match(textOf(ui.tree), /Owner access is required/); assert.equal(ui.requests.length, 2);
  } finally { ui.close(); }
});

test('server page parses only safe stable course IDs while preserving independent approved template selection', async () => {
  const pageModule = await load('app/course-studio/page.tsx', { h, env: {}, CourseStudio: 'course-studio', OdooCourseStudio: 'odoo-course-studio',
    clerkConfiguration: () => ({ enabled: true, publishableKey: 'pk_test_fixture' }),
    listStudioTemplates: () => [{ id: 'approved-template' }] });
  for (const id of ['course-target', 'A1_2:3.4-5', 'a'.repeat(200)]) {
    const result = await pageModule.default({ searchParams: Promise.resolve({ course: id, template: 'approved-template' }) });
    assert.equal(result.props.initialCourseId, id); assert.equal(result.props.initialTemplateId, 'approved-template'); assert.equal(result.props.previewAvailable, true);
  }
  for (const id of [undefined, '', ['course-target'], ['one', 'two'], '/outside', '//outside.example', 'course?owner=1', 'course#other',
    ' course-target', 'course\nother', 'course%2Fother', 'a'.repeat(201)]) {
    const result = await pageModule.default({ searchParams: Promise.resolve({ course: id, template: 'not-approved' }) });
    assert.equal(result.props.initialCourseId, ''); assert.equal(result.type, 'odoo-course-studio');
  }
});

test('valid course deep link selects its authorized course and mounts the owner panel for that course only', async () => {
  const ui = await harness('app/course-studio/course-studio.tsx', { initialCourseId: 'course-target' }, studioDeps);
  try {
    ui.render(); assert.match(textOf(ui.tree), /Opening Course Studio/);
    await ui.respond(ui.pending('/api/academy-studio/session'), session());
    const panel = element(ui.tree, 'owner-odoo-panel'); assert.ok(panel);
    assert.equal(panel.props.courseId, 'course-target'); assert.equal(panel.props.ownerIdentity, 'owner@example.test');
    assert.equal(element(ui.tree, 'input', node => node.props.name === 'title' && node.props.defaultValue)?.props.defaultValue, 'Target course');
    const nav = element(ui.tree, 'button', node => node.props['aria-current'] === 'page'); assert.match(textOf(nav), /Courses/);
  } finally { ui.close(); }
});

test('missing or inaccessible deep-linked course never silently selects another course; explicit selection recovers', async () => {
  const ui = await harness('app/course-studio/course-studio.tsx', { initialCourseId: 'course-forbidden' }, studioDeps);
  try {
    ui.render(); await ui.respond(ui.pending('/api/academy-studio/session'), session());
    assert.match(textOf(ui.tree), /requested course is not available in this workspace/);
    assert.equal(element(ui.tree, 'owner-odoo-panel'), undefined);
    assert.equal(element(ui.tree, 'input', node => node.props.name === 'title' && node.props.defaultValue), undefined);
    ui.click('First course');
    assert.equal(element(ui.tree, 'owner-odoo-panel').props.courseId, 'course-first');
    assert.doesNotMatch(textOf(ui.tree), /requested course is not available/);
  } finally { ui.close(); }
});

test('instructor and failed-session pages cannot mount owner-only attachments', async () => {
  const ui = await harness('app/course-studio/course-studio.tsx', { initialCourseId: 'course-target' }, studioDeps);
  try {
    ui.render(); await ui.respond(ui.pending('/api/academy-studio/session'), session(false));
    assert.equal(element(ui.tree, 'owner-odoo-panel'), undefined);
    assert.equal(element(ui.tree, 'input', node => node.props.name === 'title' && node.props.defaultValue)?.props.defaultValue, 'Target course');
  } finally { ui.close(); }
  const denied = await harness('app/course-studio/course-studio.tsx', { initialCourseId: 'course-target' }, studioDeps);
  try {
    denied.render(); await denied.respond(denied.pending('/api/academy-studio/session'), { message: 'Denied' }, 403);
    assert.equal(element(denied.tree, 'owner-odoo-panel'), undefined); assert.match(textOf(denied.tree), /not available to this account/);
  } finally { denied.close(); }
});

test('catalogue provides native public and exact manage/conflict links without inventing external Odoo links', async () => {
  const ui = await harness('app/studio/odoo/page.tsx');
  try {
    ui.render(); assert.equal(ui.requests.length, 2);
    assert.ok(ui.requests.every(request => request.options.cache === 'no-store' && request.options.signal));
    await ui.respond(ui.pending(catalogueUrl), dashboard()); await ui.respond(ui.pending(enquiriesUrl), { pendingEligible: 2, held: 1 });
    assert.ok(links(ui.tree).includes('/course-studio'));
    assert.ok(links(ui.tree).includes('/course-studio?course=course%3Apublished'));
    assert.ok(links(ui.tree).includes('/course-studio?course=course%3Areview'));
    assert.ok(links(ui.tree).includes('/academy/courses/course%3Apublished'));
    assert.ok(links(ui.tree).every(href => href.startsWith('/') && !href.startsWith('//')));
    assert.match(textOf(ui.tree), /application setup has not been verified/);
    assert.match(textOf(ui.tree), /Different course mappings require reconciliation/);
    assert.equal(ui.timers.size, 0);
  } finally { ui.close(); }
});

test('dashboard preserves independent catalogue and queue errors and offers a real retry', async () => {
  const ui = await harness('app/studio/odoo/page.tsx');
  try {
    ui.render(); await ui.reject(ui.pending(catalogueUrl)); await ui.respond(ui.pending(enquiriesUrl), { pendingEligible: 3, held: 2 });
    assert.match(textOf(ui.tree), /Catalogue status could not be loaded/); assert.match(textOf(ui.tree), /Held enquiries are not confirmed delivered[\s\S]*review alone does not release a held enquiry/);
    assert.doesNotMatch(textOf(ui.tree), /Enquiry delivery status could not be loaded/);
    ui.click('Refresh status');
    assert.doesNotMatch(textOf(ui.tree), /Held enquiries are not confirmed delivered[\s\S]*review alone does not release a held enquiry/);
    await ui.respond(ui.pending(catalogueUrl), dashboard({ attachmentStoreAvailable: false, courses: [], attachmentIssues: [], attachmentConflictCount: 0 }));
    await ui.reject(ui.pending(enquiriesUrl));
    assert.match(textOf(ui.tree), /Owner attachments could not be checked/); assert.match(textOf(ui.tree), /Enquiry delivery status could not be loaded/);
    assert.doesNotMatch(textOf(ui.tree), /Catalogue status could not be loaded/);
  } finally { ui.close(); }
});

test('dashboard times out stalled requests, enables retry and ignores responses from the timed-out attempt', async () => {
  const ui = await harness('app/studio/odoo/page.tsx');
  try {
    ui.render(); const oldCatalogue = ui.pending(catalogueUrl), oldQueue = ui.pending(enquiriesUrl);
    for (const request of [oldCatalogue, oldQueue]) request.options.signal.addEventListener('abort', () => {
      request.answered = true; request.reject(new DOMException('Aborted', 'AbortError'));
    }, { once: true });
    const timeout = [...ui.timers.values()].find(timer => timer.delay === 15000); assert.ok(timeout);
    timeout.callback(); await ui.flush();
    assert.equal(oldCatalogue.options.signal.aborted, true); assert.match(textOf(ui.tree), /Catalogue status could not be loaded/);
    const retry = element(ui.tree, 'button', node => textOf(node) === 'Refresh status'); assert.equal(retry.props.disabled, false);
    ui.click('Refresh status');
    await ui.respond(ui.pending(catalogueUrl), dashboard({ courses: [], attachmentIssues: [], attachmentConflictCount: 0 }));
    await ui.respond(ui.pending(enquiriesUrl), { pendingEligible: 0, held: 0 });
    await ui.respond(oldCatalogue, dashboard());
    assert.doesNotMatch(textOf(ui.tree), /Published native course/); assert.equal(ui.timers.size, 0);
  } finally { ui.close(); }
});

test('overlapping refreshes cannot let a slower old response replace the latest catalogue', async () => {
  const ui = await harness('app/studio/odoo/page.tsx');
  try {
    ui.render(); const oldCatalogue = ui.pending(catalogueUrl), oldQueue = ui.pending(enquiriesUrl);
    // Exercise a second request before the old promise settles. The production
    // button is disabled while loading; this also checks cleanup/rapid events.
    element(ui.tree, 'button').props.onClick(); ui.render();
    assert.equal(oldCatalogue.options.signal.aborted, true);
    const currentCatalogue = ui.requests.filter(request => request.url === catalogueUrl).at(-1);
    const currentQueue = ui.requests.filter(request => request.url === enquiriesUrl).at(-1);
    await ui.respond(currentCatalogue, dashboard({ courses: [], attachmentIssues: [], attachmentConflictCount: 0 }));
    await ui.respond(currentQueue, { pendingEligible: 0, held: 0 });
    await ui.respond(oldCatalogue, dashboard()); await ui.respond(oldQueue, { pendingEligible: 100, held: 100 });
    assert.doesNotMatch(textOf(ui.tree), /Published native course|Held enquiries need review/);
    assert.match(textOf(ui.tree), /No published TNGo courses/);
    assert.equal(ui.timers.size, 0);
  } finally { ui.close(); }
});

test('dashboard cleanup aborts requests and prevents unmounted updates from late responses', async () => {
  const ui = await harness('app/studio/odoo/page.tsx');
  ui.render(); const catalogue = ui.pending(catalogueUrl), queue = ui.pending(enquiriesUrl);
  ui.close(); assert.equal(catalogue.options.signal.aborted, true); assert.equal(queue.options.signal.aborted, true);
  await ui.respond(catalogue, dashboard()); await ui.respond(queue, { pendingEligible: 5, held: 2 });
  assert.equal(ui.postUnmountUpdates, 0); assert.equal(ui.timers.size, 0);
});

test('malformed success payloads show retry states instead of crashing or claiming configured readiness', async () => {
  for (const invalid of [null, {}, dashboard({ attachmentIssues: null }), dashboard({ sourceCourseCount: -1 }),
    dashboard({ moduleReadiness: 'installed' }), dashboard({ courses: [{ course: null }] }), dashboard({ freshness: 'invented' })]) {
    const ui = await harness('app/studio/odoo/page.tsx');
    try {
      ui.render(); await ui.respond(ui.pending(catalogueUrl), invalid); await ui.respond(ui.pending(enquiriesUrl), { pendingEligible: '5', held: 0 });
      assert.match(textOf(ui.tree), /Catalogue status could not be loaded/);
      assert.match(textOf(ui.tree), /Enquiry delivery status could not be loaded/);
      assert.doesNotMatch(textOf(ui.tree), /Published native course|Up to date/);
      assert.equal(element(ui.tree, 'button', node => textOf(node) === 'Refresh status').props.disabled, false);
    } finally { ui.close(); }
  }
});
