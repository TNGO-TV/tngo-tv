import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {load} from './helpers/studios-fixture.mjs';
const domain=await load('lib/domain/beta-funnel.ts'),analytics=await load('lib/domain/product-analytics.ts'),crypto=await load('lib/server/crypto.ts');
async function fixture(){const raw=new DatabaseSync(':memory:');raw.exec("PRAGMA foreign_keys=ON;CREATE TABLE beta_invites(id TEXT PRIMARY KEY,accepted_user_id TEXT,status TEXT);INSERT INTO beta_invites VALUES('beta_one','clerk:user_one','accepted');");raw.exec(await readFile(new URL('../drizzle/0104_beta_funnel.sql',import.meta.url),'utf8'));
 class S{constructor(sql,args=[]){Object.assign(this,{sql,args});}bind(...args){return new S(this.sql,args);}async first(){return raw.prepare(this.sql).get(...this.args)??null;}async all(){return {results:raw.prepare(this.sql).all(...this.args)};}async run(){return raw.prepare(this.sql).run(...this.args);}}
 const db={prepare:sql=>new S(sql),async batch(statements){for(const s of statements)await s.run();}},service=await load('lib/server/beta-funnel.ts',{...domain,...analytics,...crypto});return {raw,db,service};}
test('beta funnel deduplicates stages and links invitation to accepted account anonymously',async()=>{
 const f=await fixture();await f.service.recordBetaFunnel(f.db,{},'invite_sent','beta_one');await f.service.recordBetaFunnel(f.db,{},'invite_accepted','clerk:user_one');await f.service.recordBetaFunnel(f.db,{},'invite_accepted','clerk:user_one');await f.service.recordBetaFunnel(f.db,{},'first_play','clerk:user_other');
 const counts=await f.service.betaFunnelCounts(f.db);assert.equal(counts.invite_sent,1);assert.equal(counts.invite_accepted,1);assert.equal(counts.first_play,0);assert.equal(f.raw.prepare('SELECT count(*) n FROM beta_funnel_subjects').get().n,1);f.raw.close();
});
test('US PostHog payload contains random anonymous id and no account, invite, email, path or IP; failed delivery stays pending',async()=>{
 const f=await fixture();await f.service.recordBetaFunnel(f.db,{},'invite_accepted','clerk:user_one');let sent;
 const env={POSTHOG_PROJECT_KEY:'phc_1234567890',TNGO_ENVIRONMENT:'test'};
 await f.service.flushBetaFunnel(f.db,env,async(url,options)=>{assert.equal(url,'https://us.i.posthog.com/capture/');sent=JSON.parse(options.body);return new Response('unavailable',{status:503});});assert.equal(f.raw.prepare('SELECT delivered_at FROM beta_funnel_events').get().delivered_at,null);assert.equal(sent.properties.$process_person_profile,false);assert.equal(sent.properties.$geoip_disable,true);assert.ok(!JSON.stringify(sent).includes('clerk:'));assert.ok(!JSON.stringify(sent).includes('beta_one'));assert.match(sent.distinct_id,/^[a-f0-9-]{36}$/);
 await f.service.flushBetaFunnel(f.db,env,async()=>new Response('ok'));assert.ok(f.raw.prepare('SELECT delivered_at FROM beta_funnel_events').get().delivered_at);f.raw.close();
});
test('invitation URLs are stripped of bearer fragments and beta forms/review text are masked',()=>{
 const properties={$current_url:'https://tngo.tv/beta/invite#invite=private-token',$referrer:'https://tngo.tv/beta/invite?invite=private-token',email:'person@fixture.invalid'};analytics.redactCaptureProperties(properties);assert.equal(properties.$current_url,'https://tngo.tv/beta/invite');assert.equal(properties.$referrer,'https://tngo.tv/beta/invite');assert.equal(properties.email,undefined);assert.ok(!JSON.stringify(properties).includes('private-token'));assert.ok(analytics.ACCOUNT_TEXT_MASK.includes('.betaPage'));assert.ok(analytics.ACCOUNT_TEXT_MASK.includes('.feedbackDialog'));
});
