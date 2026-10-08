import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {writeFile,readFile} from "node:fs/promises";
if(process.env.TNGO_NATIVE_CAPTURE_CONTAINER!=="1")throw Error("isolated fixture required");
const scenarios=[
 {name:"empty secret",key:"",data:Buffer.alloc(0)},
 {name:"short secret",key:"short",data:Buffer.alloc(0)},
 {name:"path substitution",key:"../"+"a".repeat(32),data:Buffer.alloc(0)},
 {name:"preset injection",key:"a".repeat(32)+"\nrtmp_app=foreign",data:Buffer.alloc(0)},
 {name:"NUL injection",key:"a".repeat(32)+"\0",data:Buffer.alloc(0)},
 {name:"oversized secret",key:"a".repeat(513),data:Buffer.alloc(0)},
 {name:"empty media",key:"a".repeat(32),data:Buffer.alloc(0)},
 {name:"invalid FLV",key:"a".repeat(32),data:Buffer.from("synthetic malformed media")},
];
const results=[];
for(const scenario of scenarios){
 const args=["/etc/ssl/cert.pem"],env={PATH:process.env.PATH,LANG:"C.UTF-8"};
 assert.equal(JSON.stringify({args,env}).includes("rtmp_app=foreign"),false);
 const child=spawn("tngo-cloudflare-remux",args,{stdio:["pipe","pipe","pipe","pipe"],env});
 let output="",error="";
 child.stdout.on("data",x=>{output+=x;});child.stderr.on("data",x=>{error+=x;});
 child.stdin.on("error",()=>{});child.stdio[3].on("error",()=>{});
 const done=new Promise(resolve=>child.once("close",resolve));
 const timer=setTimeout(()=>child.kill("SIGKILL"),3000);
 child.stdio[3].end(scenario.key);child.stdin.end(scenario.data);
 const code=await done;clearTimeout(timer);
 assert.equal(code,70);assert.equal(output,"");
 assert.ok(error===""||error==="CAPTURE_NATIVE_COPY_FAILED\n");
 results.push({scenario:scenario.name,rejected:true,secretNotLogged:true});
}
const supervisor=spawn(process.execPath,["--input-type=module","-e",
 'import {spawn} from "node:child_process"; const child=spawn("tngo-cloudflare-remux",["/etc/ssl/cert.pem"],{stdio:["pipe","ignore","ignore","pipe"]}); child.stdin.on("error",()=>{}); child.stdio[3].on("error",()=>{}); setTimeout(()=>console.log(child.pid),200); setInterval(()=>{},1000);'
],{stdio:["ignore","pipe","ignore"]});
const nativePid=await new Promise(resolve=>supervisor.stdout.once("data",data=>resolve(Number(data.toString().trim()))));
assert.ok(Number.isSafeInteger(nativePid)&&nativePid>0);
supervisor.kill("SIGTERM");
await new Promise(resolve=>supervisor.once("close",resolve));
let stopped=false;
for(let attempt=0;attempt<100;attempt++){
 try{const stat=await readFile("/proc/"+nativePid+"/stat","utf8");if(stat.slice(stat.lastIndexOf(")")+2).startsWith("Z")){stopped=true;break;}}
 catch(error){if(error.code==="ENOENT"){stopped=true;break;}throw error;}
 await new Promise(resolve=>setTimeout(resolve,10));
}
assert.equal(stopped,true,"Native forwarding must terminate after its supervising process dies");
results.push({scenario:"supervisor process death",rejected:true,secretNotLogged:true});
await writeFile("/work/native-provider-boundaries.json",JSON.stringify({passed:true,results,realProviderDelivery:false,containerNetwork:"none"},null,2));
console.log(JSON.stringify({passed:true,boundaries:results.length}));
