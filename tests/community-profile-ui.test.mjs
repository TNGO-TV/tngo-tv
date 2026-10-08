import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const root = new URL('../', import.meta.url);
const h = (type, props, ...children) => ({type, props: {...props, children}});
const walk = node => Array.isArray(node) ? node.flatMap(walk)
  : node && typeof node === 'object' ? [node, ...walk(node.props?.children)]
    : node == null || typeof node === 'boolean' ? [] : [node];
const textOf = tree => walk(tree).filter(node => ['string', 'number'].includes(typeof node)).join(' ');
const element = (tree, type, predicate = () => true) => walk(tree).find(node => node?.type === type && predicate(node));

async function load(path, dependencies = {}) {
  const source = await readFile(new URL(path, root), 'utf8');
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const body = file.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getFullText(file)).join('\n');
  const key = '__community_profile_' + crypto.randomUUID().replaceAll('-', '');
  globalThis[key] = dependencies;
  const code = ts.transpileModule(`const {${Object.keys(dependencies).join(',')}}=globalThis[${JSON.stringify(key)}];\n${body}`, {
    compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React, jsxFactory: 'h'},
  }).outputText;
  try { return await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64')); }
  finally { delete globalThis[key]; }
}

async function fixture() {
  const states = [], effects = [], requests = [];
  let cursor = 0, mounted = false, tree;
  const domain = await load('lib/domain/community-profile.ts');
  const component = await load('app/account/community/profile-form.tsx', {
    ...domain, h, Link: 'a', AbortController,
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value; }];
    },
    useEffect(effect) { if (!mounted) effects.push(effect); },
    fetch: (url, options) => new Promise((resolve, reject) => requests.push({url, options, resolve, reject})),
  });
  const cleanup = [];
  function render() {
    cursor = 0; tree = component.CommunityProfileForm();
    if (!mounted) { mounted = true; cleanup.push(...effects.map(effect => effect())); }
    return tree;
  }
  const flush = async () => { await new Promise(resolve => setImmediate(resolve)); return render(); };
  return {
    render, flush, requests,
    respond(index, data, status = 200) {
      requests[index].resolve({status, ok: status >= 200 && status < 300, json: async () => data});
      return flush();
    },
    reject(index, error) { requests[index].reject(error); return flush(); },
    get tree() { return tree; },
    close() { cleanup.forEach(fn => fn?.()); },
  };
}

test('an unresolved profile request exposes loading without a premature retry', async () => {
  const ui = await fixture();
  try {
    assert.match(textOf(ui.render()), /Loading your profile/);
    assert.equal(ui.tree.props['aria-busy'], true);
    assert.equal(element(ui.tree, 'button'), undefined);
    assert.equal(ui.requests[0].url, '/api/account/community-profile');
    assert.equal(ui.requests[0].options.cache, 'no-store');
  } finally { ui.close(); }
});

test('a completed response without a profile reports unavailable and retry can recover', async () => {
  const ui = await fixture();
  try {
    ui.render(); await ui.respond(0, {});
    assert.equal(ui.tree.props['aria-busy'], false);
    assert.doesNotMatch(textOf(ui.tree), /Loading your profile/);
    assert.match(textOf(ui.tree), /profile is temporarily unavailable/);
    const retry = element(ui.tree, 'button', node => textOf(node) === 'Try again');
    assert.ok(retry);
    const pending = retry.props.onClick(); ui.render();
    assert.match(textOf(ui.tree), /Loading your profile/);
    assert.equal(element(ui.tree, 'button'), undefined);
    await ui.respond(1, {profile: {displayName: '', bio: '', interests: [], version: 0}});
    await pending; ui.render();
    assert.ok(element(ui.tree, 'form'));
    assert.equal(element(ui.tree, 'input', node => node.props.id === 'community-name').props.value, '');
    assert.doesNotMatch(textOf(ui.tree), /Loading your profile|temporarily unavailable|Try again/);
  } finally { ui.close(); }
});

test('a completed request with an empty error cannot retain the loading label', async () => {
  const ui = await fixture();
  try {
    ui.render(); await ui.reject(0, new Error(''));
    assert.equal(ui.tree.props['aria-busy'], false);
    assert.match(textOf(ui.tree), /profile is temporarily unavailable/);
    assert.doesNotMatch(textOf(ui.tree), /Loading your profile/);
    assert.ok(element(ui.tree, 'button', node => textOf(node) === 'Try again'));
  } finally { ui.close(); }
});

test('ordinary server failure keeps its error message and authentication failure keeps sign-in', async () => {
  const ui = await fixture(), signedOut = await fixture();
  try {
    ui.render(); await ui.respond(0, {}, 503);
    assert.match(textOf(ui.tree), /profile is temporarily unavailable/);
    assert.doesNotMatch(textOf(ui.tree), /Loading your profile/);
    signedOut.render(); await signedOut.respond(0, {}, 401);
    assert.match(textOf(signedOut.tree), /Sign in to create or update your private profile/);
    assert.equal(element(signedOut.tree, 'a').props.href, '/sign-in?return_to=%2Faccount%2Fcommunity');
    assert.equal(element(signedOut.tree, 'button'), undefined);
    assert.doesNotMatch(textOf(signedOut.tree), /Loading your profile|temporarily unavailable/);
  } finally { ui.close(); signedOut.close(); }
});
