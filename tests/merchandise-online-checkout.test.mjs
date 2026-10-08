import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
test("Online checkout preparation keeps exact requests, native transaction scope and delivery exclusion",()=>{
 const result=spawnSync("python3",["tests/odoo_online_checkout_action_test.py"],{cwd:process.cwd(),encoding:"utf8",env:{...process.env,PYTHONDONTWRITEBYTECODE:"1"},timeout:30000});
 assert.equal(result.error,undefined,String(result.error));
 assert.equal(result.status,0,result.stdout+"\n"+result.stderr);
});
