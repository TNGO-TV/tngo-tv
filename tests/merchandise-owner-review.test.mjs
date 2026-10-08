import test from 'node:test';
import assert from 'node:assert/strict';
import {load} from './helpers/studios-fixture.mjs';
const api=await load('app/studio/merchandise/review-contract.ts');
const snapshot=()=>[1001,1,101,'USD','out_refund',901,90,'2026-10-08','2026-10-08','reviewed accounting reference',100,23,123,[[2001,99,77,'Reviewed refund',1,100,0,[10],[201],100,123]],[[2001,'product',77,101,'USD',123,123,null,null],[2002,'payment_term',78,101,'USD',-123,-123,null,null]]];
test('monetary input preserves cents and refuses exponents, negative values and excess precision',()=>{
 assert.equal(api.amount('1.23'),123);assert.equal(api.amount('0'),0);assert.equal(api.amount('123.4'),12340);
 for(const value of ['1e2','-1','1.234','NaN','', '1,234','999999.999'])assert.equal(api.amount(value),null);
});
test('accounting review requires the complete labeled tuple and balanced journal',()=>{
 assert.deepEqual(api.snapshotResponse(snapshot()),snapshot());
 for(const change of [s=>s.pop(),s=>s[1]=3,s=>s[3]='ZAR',s=>s[4]='out_invoice',s=>s[0]=901,s=>s[7]='2026-02-31',s=>s[12]=124,s=>s[13][0][4]=Infinity,s=>s[13][0][7]=[10,10],s=>s[14][1][5]=-122,s=>s[14][1][0]=2001,s=>s[14][1][8]='native selector']){const s=snapshot();change(s);assert.equal(api.snapshotResponse(s),null);}
});
test('draft-required credit phases refuse absent or malformed snapshots',()=>{
 const op={creditOperationId:'merch_credit_'+'a'.repeat(64),refundOperationId:'merch_refund_'+'b'.repeat(64),orderId:'merch_'+'c'.repeat(64),version:3,phase:'draft_claimed',pending:false,providerStatus:'succeeded',requiresDraftReview:true,mode:'test'};
 assert.equal(api.creditResponse({...op,phase:"request_retained",requiresDraftReview:false,draftReview:{}}),null);
 assert.equal(api.creditResponse(op),null);assert.ok(api.creditResponse({...op,draftReview:{snapshotSha256:'d'.repeat(64),snapshot:snapshot()}}));
 assert.equal(api.creditResponse({...op,mode:'live',draftReview:{snapshotSha256:'d'.repeat(64),snapshot:snapshot()}}),null);
});
test('read-only recovery IDs match server journal canonical hashing and stay scoped to request identity',async()=>{
 const {createHash}=await import('node:crypto');const h=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
 assert.equal(await api.recoveryId('refund','merch_example','request-one'),'merch_refund_'+h(['tngo-merchandise-refund-v1','org_tngo','merch_example','request-one']));
 assert.notEqual(await api.recoveryId('refund','merch_example','request-one'),await api.recoveryId('refund','merch_example','request-two'));
 assert.equal(await api.recoveryId('credit','merch_refund_example'),'merch_credit_'+h(['tngo-merchandise-credit-v1','org_tngo','merch_refund_example']));
});

const completed=()=>({creditOperationId:'merch_credit_'+'a'.repeat(64),refundOperationId:'merch_refund_'+'b'.repeat(64),orderId:'merch_'+'c'.repeat(64),version:4,phase:'accounting_verified',pending:false,providerStatus:'succeeded',requiresDraftReview:false,mode:'test',draftReview:{snapshotSha256:'d'.repeat(64),snapshot:snapshot()},accounting:{accountingVerified:true,orderVersion:7,status:'partially_refunded',refundedMinor:123,currency:'USD',held:false,mode:'test'}});
test('completed credits preserve credit version and require verified bounded accounting and retained review',()=>{
 const done=completed();const {accounting,...applied}=done;applied.phase='applied';
 assert.ok(api.creditResponse(done,applied));assert.ok(api.creditResponse(done,done));
 assert.equal(api.creditResponse(applied,done),null);
 assert.equal(api.creditResponse({...done,version:3},done),null);
 assert.equal(api.creditResponse({...done,orderId:'merch_'+'e'.repeat(64)},done),null);
 for(const patch of [{accounting:undefined},{draftReview:undefined},{requiresDraftReview:true},{providerStatus:'unknown'},...[
  {accountingVerified:false},{orderVersion:0},{status:'paid'},{refundedMinor:-1},{refundedMinor:1.5},{refundedMinor:100000000},{currency:'ZAR'},{held:'false'},{mode:'live'}
 ].map(change=>({accounting:{...accounting,...change}}))])assert.equal(api.creditResponse({...done,...patch}),null);
 assert.ok(api.creditResponse({...done,accounting:{...accounting,status:'refunded'}}));
 assert.equal(api.creditResponse({...applied,accounting}),null);
});
test('completed provider outcomes and observation leases remain visible only with a held projection',()=>{
 const done=completed();
 for(const status of ['pending','requires_action','failed','canceled']){
  assert.equal(api.creditResponse({...done,providerStatus:status}),null);
  assert.ok(api.creditResponse({...done,providerStatus:status,accounting:{...done.accounting,held:true}}));
 }
 assert.equal(api.creditResponse({...done,pending:true}),null);
 assert.ok(api.creditResponse({...done,pending:true,accounting:{...done.accounting,held:true}}));
 assert.ok(api.creditResponse({...done,accounting:{...done.accounting,held:true}}));
});
