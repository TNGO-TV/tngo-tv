import assert from "node:assert/strict";
import test from "node:test";
import * as fs from "node:fs/promises";
import {constants} from "node:fs";
import path from "node:path";
import {load} from "./helpers/studios-fixture.mjs";
import {readBridgeToken} from "../integrations/odoo-candidate/bridge-service/private-tokens.js";
const safeRoot=process.env.TNGO_BRIDGE_TOKEN_TEST_ROOT;
const realStorage={skip:process.platform!=="linux"?"Private storage requires Linux.":!safeRoot?"Set TNGO_BRIDGE_TOKEN_TEST_ROOT to an existing safe non-live fixture root.":false};
async function fixture(t,{unsafe=false}={}){
 const policy=await load("lib/domain/commerce-policy.ts"),domain=await load("lib/domain/booking-payment-bridge.ts",policy);
 const reader=await load("integrations/odoo-candidate/bridge-service/booking-mappings.js",{constants,fs,path,...policy,...domain});
 const base=unsafe?path.join(process.cwd(),".sites-runtime","tmp"):safeRoot;
 assert.ok(base&&path.isAbsolute(base)&&path.normalize(base)===base&&base!=="/"&&!base.includes("/.tngo-odoo"),"A dedicated non-live test root is required");
 if(unsafe)await fs.mkdir(base,{recursive:true,mode:0o700});
 else{
  let current="/";
  for(const part of base.split("/").filter(Boolean)){current=path.join(current,part);const stat=await fs.lstat(current);
   assert.ok(stat.isDirectory()&&!stat.isSymbolicLink()&&[0,process.getuid()].includes(stat.uid)&&!(stat.mode&0o022),"Unsafe fixture ancestry must not be repaired");}
 }
 const directory=await fs.mkdtemp(path.join(base,"booking-mapping-"));await fs.chmod(directory,0o700);
 t.after(async()=>{const resolved=path.resolve(directory);assert.ok(resolved.startsWith(path.resolve(base)+path.sep));await fs.rm(resolved,{recursive:true,force:true});});
 const file=path.join(directory,"mapping.json"),mapping={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",
 bookingId:"instructor_"+"a".repeat(64),nativeEventId:51,nativeBookingId:71,accountUserId:"clerk:user_fixture",instructorChannelId:"instructor_fixture",
 productId:301,currencyId:2,currency:"USD",stripeCustomerId:"cus_fixture",revision:1};
 const value={schemaVersion:1,companyId:1,websiteId:1,mode:"test",mappings:[mapping]};
 await fs.writeFile(file,JSON.stringify(value),{mode:0o600});
 return {reader,directory,file,mapping,value};
}
test("real protected mapping file reads exact subjects without creating credentials or changing permissions",realStorage,async t=>{
 const f=await fixture(t),before=await fs.stat(f.file);
 assert.deepEqual(await f.reader.readBookingPaymentMappings(f.file),[f.mapping]);
 const after=await fs.stat(f.file);assert.equal(after.mode,before.mode);assert.equal(after.mtimeMs,before.mtimeMs);
});
test("mapping loader rejects public files, symlinks, duplicate identities and malformed tenancy",realStorage,async t=>{
 const f=await fixture(t);
 await fs.chmod(f.file,0o644);await assert.rejects(f.reader.readBookingPaymentMappings(f.file),/BOOKING_MAPPING_FILE_UNAVAILABLE/);
 await fs.chmod(f.file,0o600);
 const link=path.join(f.directory,"alias.json");await fs.symlink(f.file,link);await assert.rejects(f.reader.readBookingPaymentMappings(link),/BOOKING_MAPPING_FILE_UNAVAILABLE/);
 for(const value of [{...f.value,companyId:2},{...f.value,mappings:[f.mapping,f.mapping]},{...f.value,mappings:[{...f.mapping,role:"owner"}]}]){
  await fs.writeFile(f.file,JSON.stringify(value));await assert.rejects(f.reader.readBookingPaymentMappings(f.file),/BOOKING_MAPPING_FILE_UNAVAILABLE/);
 }
});
test("existing private token reader gives commerce its own fixed token filename",realStorage,async t=>{
 const f=await fixture(t),token="a".repeat(64);
 await fs.writeFile(path.join(f.directory,"commerce-token"),token+"\n",{mode:0o600});
 await fs.writeFile(path.join(f.directory,"catalog-token"),"b".repeat(64),{mode:0o600});
 assert.equal(await readBridgeToken("commerce",f.directory),token);
 assert.equal(await readBridgeToken("catalog",f.directory),"b".repeat(64));
 await assert.rejects(readBridgeToken("arbitrary-file",f.directory));
});

test("actual writable development ancestry is refused without relaxing private-file controls",{skip:process.platform!=="linux"},async t=>{
 const current=await fs.stat(process.cwd());if(!(current.mode&0o022)){t.skip("This checkout is not group/other writable.");return;}
 const f=await fixture(t,{unsafe:true}),before=await fs.stat(f.file);
 await assert.rejects(f.reader.readBookingPaymentMappings(f.file),/BOOKING_MAPPING_FILE_UNAVAILABLE/);
 await fs.writeFile(path.join(f.directory,"commerce-token"),"c".repeat(64),{mode:0o600});
 await assert.rejects(readBridgeToken("commerce",f.directory),/UNSAFE_STORAGE/);
 const after=await fs.stat(f.file);assert.equal(after.mode,before.mode);assert.equal(after.mtimeMs,before.mtimeMs);
});
