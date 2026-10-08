import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {load} from "./helpers/studios-fixture.mjs";
const deps={...await load("lib/domain/commerce-policy.ts")};
Object.assign(deps,await load("lib/domain/booking-operation-bridge.ts",deps));
const cli=await load("integrations/odoo-candidate/bridge-service/booking-operations-cli.ts",{...deps,path,pathToFileURL});
const args=["--origin","https://tngo.tv","--operation-id","booking_op_"+"a".repeat(64),"--mapping-id","booking_mapping_"+"b".repeat(64),"--reserve-action-id","802","--reserve-model-id","92","--admin-group-id","5"];
test("booking CLI accepts only explicit fixed action identity and normalized existing-route configuration",()=>{
 const parsed=cli.bookingOperationArguments(args);assert.deepEqual(parsed.reservation,{actionId:802,modelId:92,administratorGroupId:5});assert.equal(parsed.cancellation,undefined);
});
test("booking CLI rejects arbitrary credentials, hosts, identity substitution and incomplete descriptors before credential reads",()=>{
 for(const extra of [["--key","secret"],["--origin","https://foreign.test"],["--journal-dir","relative/path"],["--token-dir","/"],["--unknown","value"],["--cancel-action-id","801"],["--reserve-action-id","9007199254740992"],["--orphan"]])assert.throws(()=>cli.bookingOperationArguments([...args,...extra]),{code:"BOOKING_OPERATION_ARGUMENT_INVALID"});
 assert.throws(()=>cli.bookingOperationArguments(args.map(v=>v==="https://tngo.tv"?"http://tngo.tv":v)),{code:"BOOKING_OPERATION_ARGUMENT_INVALID"});
});
