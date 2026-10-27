import assert from 'node:assert/strict';
import test from 'node:test';
import {loadD1Module} from './support/academy-d1-fixture.mjs';
test('Odoo is disabled by default, only literal true opts in',async()=>{
 const {isOdooEnabled}=await loadD1Module('lib/domain/odoo-enabled.ts');
 for(const flag of [undefined,null,false,'false','TRUE','1',true])assert.equal(isOdooEnabled(flag),false);
 assert.equal(isOdooEnabled('true'),true);
});
test('configured credentials cannot cause Odoo calls while disabled',async()=>{
 const {isOdooEnabled}=await loadD1Module('lib/domain/odoo-enabled.ts');let calls=0;
 const gate=await loadD1Module('lib/server/odoo-enabled.ts',{env:{ODOO_ENABLED:'false'},isOdooEnabled});
 const transport=await loadD1Module('lib/server/odoo-test-copy.ts',{env:{ODOO_TEST_COPY_API_KEY:'fixture'},...gate,getAcademyOdooConfig:()=>{throw Error('Configuration should not be read');},fetch:async()=>{calls++;throw Error('Network forbidden');}});
 assert.equal(transport.odooTestCopyConfigured(),false);
 await assert.rejects(()=>transport.odooTestCopy('slide.channel','search_read'),/ODOO_DISABLED/);
 assert.equal(calls,0);
});
