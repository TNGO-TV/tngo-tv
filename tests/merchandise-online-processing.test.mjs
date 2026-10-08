import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
test("native processing claim and dispatch preserve one simulated provider effect across failures",()=>{
 const r=spawnSync("python3",["tests/odoo_online_processing_action_test.py"],{cwd:process.cwd(),encoding:"utf8",env:{...process.env,PYTHONDONTWRITEBYTECODE:"1"},timeout:30000});
 assert.equal(r.error,undefined,String(r.error));assert.equal(r.status,0,r.stdout+"\n"+r.stderr);
});
