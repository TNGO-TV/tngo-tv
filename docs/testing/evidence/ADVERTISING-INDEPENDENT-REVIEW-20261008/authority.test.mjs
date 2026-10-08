import assert from 'node:assert/strict';
import test from 'node:test';
import {studiosFixture,load,insert} from '/srv/ammosync/workspaces/tngo-next15-integration-20261008/tests/helpers/studios-fixture.mjs';
const req=(method,body)=>new Request('http://fixture.test/api/studio/partner-messages',{method,headers:{origin:'http://fixture.test','content-type':'application/json','idempotency-key':'independent-review-revoke'},body:JSON.stringify(body)});
const context={params:Promise.resolve({messageId:'partner_house_origin_v11'})};
for(const method of ['POST','PATCH'])test('active '+method+' must reject current owner revocation before the commit',async t=>{
 const f=await studiosFixture();t.after(f.close);
 insert(f.raw,'organization_memberships',{id:'member_advert_owner',organization_id:'org_tngo',user_email:f.auth.actor,role:'owner',status:'active',created_at:new Date().toISOString()});
 const owner=await load('lib/server/studio.ts',{getD1:()=>f.db,apiError:f.deps.apiError,requireSameOrigin:f.deps.requireSameOrigin,requireActor:()=>({actor:f.auth.actor,response:null}),ownerIdentityAllowed:()=>true});
 const route=await f.route(method==='POST'?'app/api/studio/partner-messages/route.ts':'app/api/studio/partner-messages/[messageId]/route.ts',{requireStudioOwner:owner.requireStudioOwner});
 const batch=f.db.batch.bind(f.db);
 f.db.batch=async statements=>{f.raw.prepare("UPDATE organization_memberships SET status='revoked' WHERE id='member_advert_owner'").run();return batch(statements);};
 const input={...f.deps.housePartnerMessages[0],headline:'Publication after owner revoked',publicationConfirmed:true,version:1};
 const response=await route[method](req(method,input),context);
 const stored=f.raw.prepare("SELECT count(*) n FROM partner_messages WHERE headline='Publication after owner revoked'").get().n;
 console.log(JSON.stringify({method,response:response.status,publishedRecords:stored,ownerStatus:f.raw.prepare("SELECT status FROM organization_memberships WHERE id='member_advert_owner'").get().status}));
 assert.equal(stored,0);
});
