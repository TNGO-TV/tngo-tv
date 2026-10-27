import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const settle = () => new Promise(setImmediate);
async function harness() {
  let cursor = 0;
  const values = [], effects = [], queue = [];
  const hooks = {
    useState(initial) {
      const index = cursor++;
      if (!(index in values)) values[index] = initial;
      return [values[index], next => { values[index] = typeof next === 'function' ? next(values[index]) : next; }];
    },
    useEffect(effect, deps) {
      const index = cursor++, previous = effects[index];
      if (!previous || deps.some((v, i) => v !== previous.deps[i])) {
        effects[index] = { deps, cleanup: previous?.cleanup };
        queue.push(() => { effects[index].cleanup?.(); effects[index].cleanup = effect(); });
      }
    },
  };
  const source = (await readFile(new URL('../src/screen-data.ts', import.meta.url), 'utf8')).replace(/^import .*;\n/, '');
  const key = crypto.randomUUID(); globalThis[key] = hooks;
  const js = ts.transpileModule(`const {useState,useEffect}=globalThis[${JSON.stringify(key)}];\n${source}`, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  let useResource;
  try { ({ useResource } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)); }
  finally { delete globalThis[key]; }
  return {
    render(load) { cursor = 0; return useResource(load); },
    flush() { for (const fn of queue.splice(0)) fn(); },
    dispose() { for (const item of effects) item?.cleanup?.(); },
  };
}

test('changing the resource loader hides old private data before effects run', async () => {
  const ui = await harness(), requests = [];
  const first = signal => new Promise(resolve => requests.push({ signal, resolve }));
  const second = signal => new Promise(resolve => requests.push({ signal, resolve }));
  assert.equal(ui.render(first).data, undefined); ui.flush(); await settle();
  requests[0].resolve('owned resource'); await settle();
  assert.equal(ui.render(first).data, 'owned resource');
  assert.equal(ui.render(second).data, undefined, 'stale response is hidden during the first render');
  ui.flush(); await settle(); assert.equal(requests[0].signal.aborted, true);
  ui.dispose(); assert.equal(requests[1].signal.aborted, true);
  requests[1].resolve('late response'); await settle();
  assert.equal(ui.render(second).data, undefined, 'unmounted request never commits');
});

test('retry hides the old result immediately and a synchronous loader failure is reported', async () => {
  const ui = await harness(); let attempt = 0;
  const load = () => { if (attempt++) throw Error('unavailable'); return Promise.resolve('current'); };
  ui.render(load); ui.flush(); await settle();
  const current = ui.render(load); assert.equal(current.data, 'current');
  current.retry(); assert.equal(ui.render(load).data, undefined);
  ui.flush(); await settle();
  assert.equal(ui.render(load).error.message, 'unavailable'); ui.dispose();
});
