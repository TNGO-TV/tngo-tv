import { pathToFileURL } from 'node:url';
import { createOdooLearningClient } from '../src/index.js';
import { createCatalogService } from './index.js';
import { createFileStore, readVpsApiKey } from './file-store.js';
import { fail, safeFailure } from './errors.js';

function parse(argv) {
  const [command = 'status', ...rest] = argv;
  const commandOptions = {
    sync: ['--storage-dir', '--max-pages'], status: ['--storage-dir'], mappings: ['--storage-dir'],
    'mapping-set': ['--storage-dir', '--programme-id', '--odoo-course-id'],
    'mapping-remove': ['--storage-dir', '--programme-id'],
  };
  if (!Object.hasOwn(commandOptions, command)) fail('INVALID_ARGUMENT');
  const values = {};
  for (let index = 0; index < rest.length; index += 2) {
    const key = rest[index], value = rest[index + 1];
    if (!commandOptions[command].includes(key) || Object.hasOwn(values, key) || typeof value !== 'string' || !value || value.startsWith('--')) fail('INVALID_ARGUMENT');
    values[key] = value;
  }
  const number = key => {
    if (values[key] === undefined) return undefined;
    if (!/^[1-9]\d*$/.test(values[key]) || !Number.isSafeInteger(Number(values[key]))) fail('INVALID_ARGUMENT');
    return Number(values[key]);
  };
  return { command, storageDirectory: values['--storage-dir'], programmeId: values['--programme-id'], odooCourseId: number('--odoo-course-id'), maxPages: number('--max-pages') };
}

/** Dependency injection is only for tests and trusted server launchers. */
export async function main(argv = process.argv.slice(2), {
  output = text => process.stdout.write(text), storeFactory = createFileStore,
  clientFactory = createOdooLearningClient, keyReader = readVpsApiKey,
} = {}) {
  let result;
  try {
    const args = parse(argv);
    const store = storeFactory(args.storageDirectory);
    let client;
    if (args.command === 'sync') {
      client = clientFactory({ origin: 'https://tngo-tv.odoo.com', companyId: 1, websiteId: 1, apiKey: await keyReader() });
    }
    const service = createCatalogService({ store, client });
    if (args.command === 'sync') result = await service.sync(args.maxPages === undefined ? {} : { maxPages: args.maxPages });
    if (args.command === 'status') result = await service.status();
    if (args.command === 'mappings') result = { ok: true, mappings: await service.getMappings() };
    if (args.command === 'mapping-set') result = await service.setMapping({ programmeId: args.programmeId, odooCourseId: args.odooCourseId });
    if (args.command === 'mapping-remove') result = await service.removeMapping({ programmeId: args.programmeId });
  } catch (error) { result = safeFailure(error); }
  output(`${JSON.stringify(result)}\n`);
  return result.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(code => { process.exitCode = code; }, () => { process.exitCode = 1; });
}
