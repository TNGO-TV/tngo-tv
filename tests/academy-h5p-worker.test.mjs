import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { builtinModules } from 'node:module';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { compileH5pValidators, transformH5pWorkerSource, h5pCrc32Source } from '../build/h5p-worker-compat.mjs';

test('actual H5P editor constructs and validates metadata in workerd with runtime code generation forbidden', { timeout: 120000 }, async () => {
  const builtin = new Set(builtinModules.map(name => name.replace(/^node:/, '')));
  const result = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import H5PEditor from '@lumieducation/h5p-server/build/src/H5PEditor.js';
    import H5PConfig from '@lumieducation/h5p-server/build/src/implementation/H5PConfig.js';
    import {crc32} from 'virtual:tngo-h5p-crc-test';
    export default {async fetch() {
      const config = new H5PConfig(); config.contentHubEnabled = false;
      const deny = async () => false;
      const editor = new H5PEditor({}, config, {}, {}, {}, undefined, undefined, {permissionSystem: {
        checkForContent: deny, checkForGeneralAction: deny, checkForTemporaryFile: deny, checkForUserData: deny
      }});
      let runtimeCompilationBlocked = false;
      try { new Function('return 1')(); } catch { runtimeCompilationBlocked = true; }
      return Response.json({constructed: Boolean(editor.contentManager), runtimeCompilationBlocked,
        valid: editor.contentMetadataValidator({title: 'Title'}), invalid: editor.contentMetadataValidator({}),
        crc: crc32('123456789'), incrementalCrc: crc32('56789', crc32('1234'))});
    }};` }, bundle: true, platform: 'node', format: 'esm', write: false,
    banner: { js: 'import {createRequire} from "node:module"; const require=createRequire("file:///h5p.js");' },
    plugins: [{ name: 'actual-h5p-worker-test', setup(bundle) {
      bundle.onResolve({ filter: /^@node-rs\/crc32$|^virtual:tngo-h5p-crc-test$/ }, () => ({ path: 'crc', namespace: 'h5p-crc' }));
      bundle.onLoad({ filter: /.*/, namespace: 'h5p-crc' }, () => ({ contents: h5pCrc32Source, resolveDir: process.cwd(), loader: 'js' }));
      bundle.onResolve({ filter: /.*/ }, args => builtin.has(args.path.replace(/^node:/, '')) ? { path: 'node:' + args.path.replace(/^node:/, ''), external: true } : null);
      bundle.onResolve({ filter: /^virtual:tngo-h5p-validators$/ }, () => ({ path: 'validators', namespace: 'h5p' }));
      bundle.onLoad({ filter: /.*/, namespace: 'h5p' }, async () => ({ contents: await compileH5pValidators(), loader: 'js' }));
      bundle.onLoad({ filter: /h5p-server\/build\/src\/(H5PEditor|PackageValidator)\.js$/ }, async args => ({ contents: transformH5pWorkerSource(await readFile(args.path, 'utf8'), args.path), loader: 'js' }));
    } }],
  });
  // This is the newest date supported by the installed local runtime, not a
  // change to the application's production compatibility settings.
  const runtime = new Miniflare({ modules: true, script: result.outputFiles[0].text, compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'] });
  try {
    const response = await runtime.dispatchFetch('http://localhost/');
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { constructed: true, runtimeCompilationBlocked: true, valid: true, invalid: false, crc: 0xcbf43926, incrementalCrc: 0xcbf43926 });
  } finally { await runtime.dispose(); }
});

test('H5P compatibility transform fails closed when the upstream validator layout changes', () => {
  assert.throws(() => transformH5pWorkerSource('changed upstream constructor', '/node_modules/@lumieducation/h5p-server/build/src/H5PEditor.js'), /source changed/);
  assert.equal(transformH5pWorkerSource('untouched', '/app/page.tsx'), null);
});
