import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { load } from './helpers/studios-fixture.mjs';
test('native assessment coordinator: forced interleaving, monotonic completion, idempotency and policy', () => {
  const output = execFileSync('python3', ['tests/academy_native_assessment_test.py', '-v'], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' }, stdio: ['ignore','pipe','pipe'] });
  assert.equal(typeof output, 'string');
});
test('native adapter has a repeatable-read MVCC fence and native progress lock', async () => {
  const code = await readFile('integrations/odoo/addons/tngo_academy_assessment/models/quiz.py','utf8');
  assert.match(code,/SELECT id FROM slide_slide WHERE id=%s FOR UPDATE/);
  assert.match(code,/UPDATE slide_slide SET tngo_assessment_epoch=COALESCE/);
  assert.match(code,/SELECT id FROM slide_slide_partner WHERE id=%s FOR UPDATE/);
  assert.doesNotMatch(code,/\['completed'\]\s*=\s*False/);
});
test('assessment transport fails closed without the native contract and never writes progress itself', async () => {
  class InputError extends Error { constructor(code,message,status){super(message);this.code=code;this.status=status;} }
  const requests=[];
  const service=await load('lib/server/odoo/assessment.ts',{AcademyLearnerInputError:InputError,getAcademyOdooConfig:()=>({target:'test'}),assertOdooTestCopyDb:async()=>{},odooTestCopy:async(model,method,args)=>{requests.push({model,method,args});return[];}});
  await assert.rejects(service.nativeQuizSubmit(2,4,{answers:[],revision:'a'.repeat(64),requestKey:'11111111-1111-4111-8111-111111111111'}),e=>e.status===503);
  assert.deepEqual(requests.map(r=>[r.model,r.method]),[['ir.module.module','search_read']]);
});
test('network-outcome retry passes the identical request key and body to the native transaction', async () => {
  class InputError extends Error {}
  const calls=[];let fail=true;
  const result={passed:true,completed:true,score:100,passMark:75,attempts:1,points:1,totalPoints:1,pointsAwarded:10,canRetry:false};
  const service=await load('lib/server/odoo/assessment.ts',{AcademyLearnerInputError:InputError,getAcademyOdooConfig:()=>({target:'test'}),assertOdooTestCopyDb:async()=>{},odooTestCopy:async(model,method,args)=>{if(model==='ir.module.module')return[{id:1}];calls.push(args);if(fail){fail=false;throw Error('response lost after commit');}return result;}});
  const input={answers:[{questionId:1,answerIds:[11]}],revision:'a'.repeat(64),requestKey:'11111111-1111-4111-8111-111111111111'};
  await assert.rejects(service.nativeQuizSubmit(2,4,input));
  assert.deepEqual(await service.nativeQuizSubmit(2,4,input),result);assert.deepEqual(calls[0],calls[1]);
  assert.equal(calls.length,2);
});

test('native definition boundary rejects malformed question entries without throwing', async () => {
  const { isQuizDefinition, quizAnswerComplete } = await load('lib/domain/academy-assessment.ts', {});
  const definition = {version:1,revision:'a'.repeat(64),policy:{passMark:75,maxAttempts:2},questions:[null]};
  assert.equal(isQuizDefinition(definition),false);
  definition.questions=[{id:1,title:'Native question',kind:'multiple',points:2,answers:[null]}];
  assert.equal(isQuizDefinition(definition),false);
  assert.equal(quizAnswerComplete({id:1,kind:'ordering',answers:[{id:2},{id:3}]},{questionId:1,answerIds:[2,2]}),false);
});
