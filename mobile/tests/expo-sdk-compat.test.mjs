import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
const require = createRequire(new URL('../package.json', import.meta.url));
const expoRequire = createRequire(require.resolve('expo/package.json'));
const cliRoot = dirname(expoRequire.resolve('@expo/cli/package.json'));
const { PluginSchema, DevToolsPluginOutputSchema } = require(join(cliRoot,'build/src/start/server/DevToolsPlugin.schema.js'));
const { createMCPDevToolsExtensionSchema } = require(join(cliRoot,'build/src/start/server/createMCPDevToolsExtensionSchema.js'));
test('patched Zod remains compatible with the installed Expo 56 devtools schemas', () => {
  const plugin = PluginSchema.parse({packageName:'tngo-mobile',packageRoot:'/workspace/mobile',cliExtensions:{description:'TNGO',entryPoint:'index.js',commands:[{name:'open',title:'Open',environments:['cli','mcp'],parameters:[{name:'route',type:'text'},{name:'width',type:'number'},{name:'confirmed',type:'confirm'}]}]}});
  const schema=createMCPDevToolsExtensionSchema(plugin);
  assert.equal(schema.parse({command:'open',route:'/',width:390,confirmed:true}).command,'open');
  assert.equal(schema.safeParse({command:'unknown'}).success,false);
  assert.equal(schema.safeParse({command:'open',width:'390'}).success,false);
  assert.equal(schema.safeParse({command:'open',extra:'value'}).success,false);
  assert.equal(PluginSchema.safeParse({packageName:'',packageRoot:'/workspace'}).success,false);
  assert.equal(DevToolsPluginOutputSchema.parse([{type:'text',text:'TNGO',level:'info'}])[0].text,'TNGO');
});
