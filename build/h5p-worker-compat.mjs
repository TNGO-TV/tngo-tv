import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';

const virtual = 'virtual:tngo-h5p-validators';
const resolved = '\0' + virtual;
export const h5pCrc32Source = `import crc from 'buffer-crc32'; import {Buffer} from 'node:buffer';
export function crc32(input, initialState) { return crc.unsigned(Buffer.from(input), initialState ?? 0); }`;
const entry = import.meta.resolve('@lumieducation/h5p-server');
const requireH5p = createRequire(entry);
const packageRoot = dirname(requireH5p.resolve('@lumieducation/h5p-server/package.json'));

export async function compileH5pValidators() {
  const version = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8')).version;
  if (version !== '10.0.4') throw new Error('Review H5P Worker compatibility before upgrading h5p-server');
  const Ajv = requireH5p('ajv');
  const keywords = requireH5p('ajv-keywords');
  const standalone = requireH5p('ajv/dist/standalone').default;
  const validator = new Ajv({ code: { source: true, esm: true } });
  keywords(validator, 'regexp');
  for (const name of ['library-name-schema.json', 'save-metadata.json', 'h5p-schema.json', 'library-schema.json']) {
    validator.addSchema(JSON.parse(readFileSync(join(packageRoot, 'build/src/schemas', name), 'utf8')));
  }
  const code = standalone(validator, { metadata: 'save-metadata.json', h5p: 'h5p-schema.json', library: 'library-schema.json' });
  const output = await build({ stdin: { contents: code, resolveDir: dirname(requireH5p.resolve('ajv/package.json')) },
    bundle: true, platform: 'browser', format: 'esm', write: false });
  return output.outputFiles[0].text;
}

export function transformH5pWorkerSource(source, id) {
  const file = id.replaceAll('\\', '/').split('?')[0];
  if (!file.includes('/@lumieducation/h5p-server/build/src/')) return null;
  const editor = file.endsWith('/H5PEditor.js');
  const packages = file.endsWith('/PackageValidator.js');
  if (!editor && !packages) return null;
  const pattern = editor
    ? /const jsonValidator = new ajv_1.default\(\);[\s\S]*?this.contentMetadataValidator = jsonValidator.compile\(saveMetadataJsonSchema\);/
    : /const jsonValidator = new ajv_1.default\(\);[\s\S]*?this.libraryMetadataValidator = jsonValidator.compile\(librarySchema\);/;
  if (!pattern.test(source)) throw new Error(`H5P validator source changed: ${file}`);
  const replacement = editor
    ? `this.contentMetadataValidator = require('${virtual}').metadata;`
    : `this.h5pMetadataValidator = require('${virtual}').h5p; this.libraryMetadataValidator = require('${virtual}').library;`;
  return source.replace(pattern, replacement)
    .replace(/^const ajv_1 = .*;\r?\n/m, '')
    .replace(/^const ajv_keywords_1 = .*;\r?\n/m, '');
}

/** Preserve upstream schema checks, but generate their executable code at build time. */
export function h5pWorkerCompatibility() {
  let validators;
  return {
    name: 'tngo-h5p-worker-compatibility', enforce: 'pre',
    resolveId(id, importer) {
      if (id === virtual) return resolved;
      if (id === '@node-rs/crc32' && importer?.replaceAll('\\', '/').includes('/yauzl-promise/')) return '\0tngo-h5p-crc32';
      return null;
    },
    async load(id) {
      if (id === '\0tngo-h5p-crc32') return h5pCrc32Source;
      if (id !== resolved) return null;
      validators ??= compileH5pValidators();
      return validators;
    },
    transform: transformH5pWorkerSource,
  };
}
