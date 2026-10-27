import test from 'node:test';
import assert from 'node:assert/strict';
import {load} from './helpers/studios-fixture.mjs';
const layout=await load('lib/server/email/layout.ts');
for(const kind of ['invite','welcome','email-verification','course-receipt','upload-published','upload-needs-changes','feedback-received'])test(kind+' has one safe branded action and a plain text equivalent',async()=>{
 const {template}=await load('lib/server/email/templates/'+kind+'.ts',layout);
 const message=template({to:'recipient@fixture.invalid',url:'https://tngo.tv/account?a=1&b=2'});
 assert.equal((message.html.match(/<a /g)??[]).length,1);assert.match(message.html,/alt="TNGO"/);assert.match(message.html,/&amp;b=2/);assert.ok(message.text.includes('https://tngo.tv/account'));assert.ok(!message.html.includes('OWNER TO CONFIRM'));
 assert.throws(()=>template({to:'recipient@fixture.invalid',url:'https://attacker.invalid/account'}));
 assert.throws(()=>template({to:'recipient@fixture.invalid',url:'javascript:alert(1)'}));
});
