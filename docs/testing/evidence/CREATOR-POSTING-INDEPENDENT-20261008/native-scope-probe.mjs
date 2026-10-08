import assert from "node:assert/strict";
import {mock} from "node:test";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
const {creatorPostingFixture}=await import(pathToFileURL(resolve("tests/support/creator-native-posting-fixture.mjs")).href);
const cases=[];
for(const [field,value] of [["journal_id",999],["reversed_entry_id",999]]){
 const cleanups=[],f=await creatorPostingFixture({mock,after:fn=>cleanups.push(fn)});
 try{
  await f.service.execute(f.invoiceId);
  f.rows["account.move"][0][field]=value;
  let result,error;try{result=await f.service.execute(f.invoiceId);}catch(e){error=e.code;}
  cases.push({field,substitution:value,status:result?.status,error,nativePosts:f.control.posts,
   requestedFields:f.calls.filter(c=>c.path==="/json/2/account.move/search_read").at(-1).args.fields});
  if(result?.status==="posted")process.exitCode=1;
 }finally{for(const cleanup of cleanups)await cleanup();mock.restoreAll();}
}
console.log(JSON.stringify(cases,null,2));
