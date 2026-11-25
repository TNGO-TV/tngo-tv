import { readFile } from 'node:fs/promises';
import { stageH5pAssets } from './lib/h5p-asset-release.mjs';
const args = process.argv.slice(2), options = {};
for (let index = 0; index < args.length; index += 2) {
  if (!['--lock', '--sources', '--archives', '--output'].includes(args[index]) || !args[index + 1] || options[args[index]]) throw new Error('Usage: node scripts/h5p-stage-assets.mjs --lock FILE --sources DIR --archives DIR --output NEW_DIR');
  options[args[index]] = args[index + 1];
}
if (Object.keys(options).length !== 4) throw new Error('All four staging arguments are required');
const lock = JSON.parse(await readFile(options['--lock'], 'utf8'));
console.log(JSON.stringify(await stageH5pAssets({ lock, sourceRoot: options['--sources'], archiveRoot: options['--archives'], output: options['--output'] }), null, 2));
