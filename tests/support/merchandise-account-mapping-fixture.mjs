import {paymentOperationFixture} from "./merchandise-payment-operation-fixture.mjs";
import {load} from "../helpers/studios-fixture.mjs";
export async function merchandiseAccountMappingFixture(t){
 const f=await paymentOperationFixture(t),deps={...f.deps,...await load("lib/server/merchandise-account-mappings.ts",f.deps)};
 const owner={accountUserId:"clerk:user_merchowner",email:"merchowner@fixture.test",provider:"clerk"};
 f.raw.prepare("INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('merch_mapping_owner','org_tngo',?,'owner','active')").run(owner.email);
 const asOwner=fn=>deps.withCustomerContext({user:owner,clerkSessionPresent:true,canUseOwnerMembership:true},fn);
 const registry=deps.createMerchandiseAccountMappings({db:f.db});
 const approvedAccount={binding:structuredClone(f.binding),pricelistId:201};
 const input={accountUserId:f.account,expectedRevision:0,requestId:"merch-mapping-provision-001",reason:"Reviewed synthetic merchandise customer mapping",approvedAccount};
 const revoke={accountUserId:f.account,expectedRevision:1,requestId:"merch-mapping-revoke-001",reason:"Withdraw synthetic customer mapping"};
 const directDb={prepare:f.db.prepare,batch:async statements=>{f.raw.exec("BEGIN IMMEDIATE");try{const result=[];for(const statement of statements)result.push(await statement.run());f.raw.exec("COMMIT");return result;}catch(error){if(f.raw.isTransaction)f.raw.exec("ROLLBACK");throw error;}}};
 const second=deps.createMerchandiseAccountMappings({db:directDb});
 const count=()=>f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='merchandise_account_mapping'").get().n;
 const get=()=>f.asUser(()=>registry.approvedAccount(f.account));
 return {...f,deps,owner,asOwner,registry,approvedAccount,input,revoke,second,count,get};
}
