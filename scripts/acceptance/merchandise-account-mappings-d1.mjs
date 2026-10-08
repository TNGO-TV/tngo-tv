import assert from "node:assert/strict";
import {mock} from "node:test";
import {writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {Miniflare} from "miniflare";
import {merchandiseAccountMappingFixture} from "../../tests/support/merchandise-account-mapping-fixture.mjs";
const cleanups=[],checks=[];
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("local fixture")}}',d1Databases:["DB"],compatibilityDate:"2026-05-22"});
try{
 const f=await merchandiseAccountMappingFixture({after:fn=>cleanups.push(fn),mock}),db=await mf.getD1Database("DB");
 const schema=f.raw.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();await db.batch(schema.map(row=>db.prepare(row.sql)));
 const seed=[db.prepare("PRAGMA defer_foreign_keys=ON")];
 for(const table of schema){assert.match(table.name,/^[A-Za-z0-9_]+$/);for(const row of f.raw.prepare('SELECT * FROM "'+table.name+'"').all()){
  const columns=Object.keys(row);seed.push(db.prepare('INSERT INTO "'+table.name+'" ('+columns.map(k=>'"'+k+'"').join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')').bind(...Object.values(row)));
 }}await db.batch(seed);
 const constraints=f.raw.prepare("SELECT sql FROM sqlite_master WHERE type IN ('index','trigger') AND sql IS NOT NULL").all();await db.batch(constraints.map(row=>db.prepare(row.sql)));
 const registry=f.deps.createMerchandiseAccountMappings({db}),get=()=>f.asUser(()=>registry.approvedAccount(f.account));
 const rollback=f.deps.createMerchandiseAccountMappings({db:{prepare:db.prepare.bind(db),batch:statements=>db.batch([...statements,db.prepare("SELECT json_extract('forced rollback','$')")])}});
 await assert.rejects(f.asOwner(()=>rollback.provision(f.input)));assert.equal(await get(),null);checks.push("Actual local D1 final statement failure rolls back both immutable mapping receipt halves");
 let lose=true;const lost=f.deps.createMerchandiseAccountMappings({db:{prepare:db.prepare.bind(db),batch:async statements=>{const result=await db.batch(statements);if(lose){lose=false;throw Error("Synthetic lost mapping commit acknowledgment");}return result;}}});
 assert.equal((await f.asOwner(()=>lost.provision(f.input))).replayed,true);assert.deepEqual(await get(),f.approvedAccount);assert.equal((await f.asOwner(()=>registry.provision(f.input))).replayed,true);checks.push("Actual local D1 exact latest request and lost commit acknowledgement recover one paired revision");
 await assert.rejects(db.prepare("UPDATE audit_events SET payload_json='{}' WHERE entity_type='merchandise_account_mapping'").run());await assert.rejects(db.prepare("DELETE FROM audit_events WHERE entity_type='merchandise_account_mapping'").run());checks.push("Actual local D1 production audit triggers reject mapping alteration or deletion");
 await db.prepare("UPDATE organization_memberships SET status='suspended' WHERE id='merch_mapping_owner'").run();await assert.rejects(f.asOwner(()=>registry.inspect(f.account)));await assert.rejects(f.asOwner(()=>registry.revoke(f.revoke)));await db.prepare("UPDATE organization_memberships SET status='active' WHERE id='merch_mapping_owner'").run();checks.push("Actual local D1 active owner membership gates review and revocation");
 const captured=await f.asUser(()=>registry.capture(f.account));await f.asOwner(()=>registry.revoke(f.revoke));assert.equal(await get(),null);
 await assert.rejects(db.batch([captured.guardStatement,db.prepare("UPDATE merchandise_orders SET operation_token='unsafe-mapping' WHERE id=?").bind(f.order.orderId)]));assert.notEqual((await db.prepare("SELECT operation_token FROM merchandise_orders WHERE id=?").bind(f.order.orderId).first()).operation_token,"unsafe-mapping");checks.push("Actual local D1 captured mapping guard prevents a caller write after owner revocation");const second="clerk:user_second";
 await assert.rejects(f.asOwner(()=>registry.provision({...f.input,accountUserId:second,approvedAccount:{...f.approvedAccount,binding:{...f.binding,accountUserId:second}}})));checks.push("Actual local D1 revoked native partner and Stripe customer claims cannot move to another account");
 const accountA="clerk:user_concurrentA",accountB="clerk:user_concurrentB";
 const input=account=>({...f.input,accountUserId:account,approvedAccount:{binding:{...f.binding,accountUserId:account,partnerId:801,shippingPartnerId:802,stripeCustomerId:"cus_concurrent"},pricelistId:201}});
 const attempts=await Promise.allSettled([f.asOwner(()=>registry.provision(input(accountA))),f.asOwner(()=>registry.provision(input(accountB)))]);assert.equal(attempts.filter(v=>v.status==="fulfilled").length,1);checks.push("Actual local D1 concurrent cross-account identity claims have one winner");
 const output=resolve("docs/testing/evidence/MERCHANDISE-ACCOUNT-MAPPINGS-20261008/local-d1.json");await mkdir(resolve(output,".."),{recursive:true});await writeFile(output,JSON.stringify({runtime:"Installed Miniflare/workerd local D1",compatibilityDate:"2026-05-22",checks,passed:checks.length,mappingValues:"synthetic owner-reviewed fixtures",nativeProviderProof:false,productionAccess:false},null,2)+"\n");console.log(JSON.stringify({passed:checks.length,checks}));
}finally{mock.restoreAll();for(const fn of cleanups.reverse())await fn();await mf.dispose();}
