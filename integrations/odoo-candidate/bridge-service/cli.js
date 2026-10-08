import path from 'node:path';
import { userInfo } from 'node:os';
import { pathToFileURL } from 'node:url';
import { createFileStore, defaultStorageDirectory, readVpsApiKey } from '../catalog-service/file-store.js';
import { createCrmClient } from '../crm-service/client.js';
import { createCrmFileStore } from '../crm-service/file-store.js';
import { createBridgeClient, assertBridgeOrigin } from './client.js';
import { createCatalogPusher } from './catalog.js';
import { createEnquiryBridge } from './enquiries.js';
import { readBridgeToken } from './private-tokens.js';
import { readRoutingConfigurationFile } from './routing-config.js';
import { parseRoutingConfiguration } from '../routing.js';
import { fail, safeFailure } from './errors.js';

function argumentsFor(argv) {
  const [command, ...rest] = argv;
  const allowed = command === 'push-catalog' ? ['--origin', '--token-dir', '--catalog-dir', '--journal-dir']
    : ['export-enquiries', 'reconcile-enquiries'].includes(command) ? ['--origin', '--token-dir', '--crm-dir', '--routing-config'] : [];
  if (!allowed.length || rest.length % 2) fail('INVALID_ARGUMENT');
  const args = { command };
  for (let index = 0; index < rest.length; index += 2) {
    const key = rest[index], value = rest[index + 1];
    if (!allowed.includes(key) || Object.hasOwn(args, key) || typeof value !== 'string' || !value || value.startsWith('--')) fail('INVALID_ARGUMENT');
    args[key] = value;
  }
  assertBridgeOrigin(args['--origin']);
  for (const key of allowed.filter(key => key !== '--origin')) if (args[key] !== undefined && !path.isAbsolute(args[key])) fail('INVALID_ARGUMENT');
  return args;
}

export async function main(argv = process.argv.slice(2), dependencies = {}) {
  const { output = value => process.stdout.write(value), tokenReader = readBridgeToken, keyReader = readVpsApiKey,
    fileStore = createFileStore, crmStore = createCrmFileStore, bridgeClient = createBridgeClient, crmClient = createCrmClient,
    routingReader = readRoutingConfigurationFile } = dependencies;
  try {
    const args = argumentsFor(argv), origin = args['--origin'];
    let result;
    if (args.command === 'push-catalog') {
      const client = bridgeClient({ origin, catalogToken: await tokenReader('catalog', args['--token-dir']) });
      const catalogDirectory = args['--catalog-dir'] ?? defaultStorageDirectory();
      const journalDirectory = args['--journal-dir'] ?? path.join(userInfo().homedir, '.tngo-odoo', 'bridge', 'catalog-journal');
      if (path.resolve(catalogDirectory) === path.resolve(journalDirectory)
          || path.resolve(journalDirectory) === path.join(userInfo().homedir, '.tngo-odoo', 'crm')) fail('CONFIGURATION_ERROR');
      result = await createCatalogPusher({ origin, client, sourceStore: fileStore(catalogDirectory), journalStore: fileStore(journalDirectory) }).push();
    } else {
      if (!args['--routing-config']) fail('ROUTING_UNAVAILABLE');
      const routing = parseRoutingConfiguration(await routingReader(args['--routing-config']));
      if (!routing) fail('ROUTING_UNAVAILABLE');
      const enquiriesToken = await tokenReader('enquiries', args['--token-dir']);
      const apiKey = await keyReader();
      if (enquiriesToken === apiKey) fail('CONFIGURATION_ERROR');
      const bridge = createEnquiryBridge({ client: bridgeClient({ origin, enquiriesToken, routing }), crmStore: crmStore(args['--crm-dir']), odooClient: crmClient({ apiKey, routing }), routing });
      result = args.command === 'reconcile-enquiries' ? await bridge.reconcile() : await bridge.run();
    }
    output(JSON.stringify(result) + '\n');
    return 0;
  } catch (error) { output(JSON.stringify(safeFailure(error)) + '\n'); return 1; }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = await main();
