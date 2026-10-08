import assert from "node:assert/strict";
import test from "node:test";
import * as fs from "node:fs/promises";
import {constants} from "node:fs";
import path from "node:path";
import {load} from "./helpers/studios-fixture.mjs";
import {creatorSettlementBridgeFixture} from "./support/creator-settlement-bridge-fixture.mjs";
import {createFileStore} from "../integrations/odoo-candidate/catalog-service/file-store.js";
import {readBridgeToken} from "../integrations/odoo-candidate/bridge-service/private-tokens.js";
const safeRoot=process.env.TNGO_BRIDGE_TOKEN_TEST_ROOT;
const realStorage={skip:process.platform!=="linux"?"Private storage requires Linux.":!safeRoot?"Set TNGO_BRIDGE_TOKEN_TEST_ROOT to an existing safe non-live fixture root.":false};
async function fixture(t,{unsafe=false}={}){
 const f=await creatorSettlementBridgeFixture(t),deps=f.deps;
 const reader=await load("integrations/odoo-candidate/bridge-service/creator-settlement-descriptor.js",{constants,fs,path,...deps});
 const base=unsafe?path.join(process.cwd(),".sites-runtime","tmp"):safeRoot;
 assert.ok(base&&path.isAbsolute(base)&&path.normalize(base)===base&&base!=="/"&&!base.includes("/.tngo-odoo"),"A dedicated non-live test root is required");
 if(unsafe)await fs.mkdir(base,{recursive:true,mode:0o700});
 else{
  let current="/";
  for(const part of base.split("/").filter(Boolean)){current=path.join(current,part);const stat=await fs.lstat(current);
   assert.ok(stat.isDirectory()&&!stat.isSymbolicLink()&&[0,process.getuid()].includes(stat.uid)&&!(stat.mode&0o022),"Unsafe fixture ancestry must not be repaired");}
 }
 const directory=await fs.mkdtemp(path.join(base,"creator-descriptor-"));await fs.chmod(directory,0o700);
 t.after(async()=>{const resolved=path.resolve(directory);assert.ok(resolved.startsWith(path.resolve(base)+path.sep));await fs.rm(resolved,{recursive:true,force:true});});
 const file=path.join(directory,"descriptor.json"),value=f.descriptor;
 await fs.writeFile(file,JSON.stringify(value),{mode:0o600});
 return {...f,reader,directory,file,value};

}
test("real protected Creator descriptor reads exact approved scope without creating credentials or changing permissions",realStorage,async t=>{
 const f=await fixture(t),before=await fs.stat(f.file);
 assert.deepEqual(await f.reader.readCreatorSettlementDescriptor(f.file),f.descriptor);
 const after=await fs.stat(f.file);assert.equal(after.mode,before.mode);assert.equal(after.mtimeMs,before.mtimeMs);
});
test("Creator descriptor rejects public files, symlinks, unknown keys and foreign tenancy",realStorage,async t=>{
 const f=await fixture(t);
 await fs.chmod(f.file,0o644);await assert.rejects(f.reader.readCreatorSettlementDescriptor(f.file),/CREATOR_SETTLEMENT_DESCRIPTOR_FILE_UNAVAILABLE/);
 await fs.chmod(f.file,0o600);
 const link=path.join(f.directory,"alias.json");await fs.symlink(f.file,link);await assert.rejects(f.reader.readCreatorSettlementDescriptor(link),/CREATOR_SETTLEMENT_DESCRIPTOR_FILE_UNAVAILABLE/);
 for(const value of [{...f.value,config:{...f.value.config,companyId:2}},{...f.value,actionCodeSha256:"a".repeat(64)},{...f.value,role:"owner"}]){
  await fs.writeFile(f.file,JSON.stringify(value));await assert.rejects(f.reader.readCreatorSettlementDescriptor(f.file),/CREATOR_SETTLEMENT_DESCRIPTOR_FILE_UNAVAILABLE/);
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
 await assert.rejects(f.reader.readCreatorSettlementDescriptor(f.file),/CREATOR_SETTLEMENT_DESCRIPTOR_FILE_UNAVAILABLE/);
 await fs.writeFile(path.join(f.directory,"commerce-token"),"c".repeat(64),{mode:0o600});
 await assert.rejects(readBridgeToken("commerce",f.directory),/UNSAFE_STORAGE/);
 const after=await fs.stat(f.file);assert.equal(after.mode,before.mode);assert.equal(after.mtimeMs,before.mtimeMs);
});

test("actual durable journal recovers a committed pending acknowledgement after a new dispatcher instance",realStorage,async t=>{
 const f=await fixture(t),journalDir=path.join(f.directory,"journal");
 const options={...f.bridgeOptions,journal:createFileStore(journalDir)};
 f.control.loseConfirm=true;
 await assert.rejects(f.deps.createCreatorSettlementVpsBridge(options).run(f.invoiceId),{code:"CREATOR_SETTLEMENT_BRIDGE_UNAVAILABLE"});
 const file=path.join(journalDir,"catalog-state.json"),pending=JSON.parse(await fs.readFile(file,"utf8")).pending;
 assert.equal(pending.operation,"confirm");assert.equal((await fs.stat(file)).mode&0o7777,0o600);
 const second=f.deps.createCreatorSettlementVpsBridge({...options,journal:createFileStore(journalDir)});
 assert.equal((await second.run(f.invoiceId)).replayed,true);assert.equal(f.control.posts,1);
 assert.equal(JSON.parse(await fs.readFile(file,"utf8")).pending,null);
});
