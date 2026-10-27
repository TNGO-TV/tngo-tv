import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {load} from './helpers/studios-fixture.mjs';
class BrandStudioInputError extends Error{}
async function fixture(){
 const raw=new DatabaseSync(':memory:');raw.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE social_profiles(id TEXT PRIMARY KEY,account_user_id TEXT,name TEXT,bio TEXT,privacy TEXT,status TEXT,settings_json TEXT DEFAULT '{}',interests_json TEXT,updated_at TEXT);
 CREATE TABLE social_blocks(blocker_id TEXT,blocked_id TEXT);
 CREATE TABLE devices(user_email TEXT,status TEXT,updated_at TEXT);
 CREATE TABLE channel_memberships(account_user_id TEXT,status TEXT,revoked_by TEXT,revoked_at TEXT,revocation_reason TEXT,version INTEGER,updated_at TEXT,CHECK(status<>'revoked' OR (revoked_by IS NOT NULL AND revoked_at IS NOT NULL AND revocation_reason IS NOT NULL)));
 CREATE TABLE organization_memberships(user_email TEXT,status TEXT);
 CREATE TABLE beta_invites(id TEXT,accepted_user_id TEXT,email TEXT,role TEXT,status TEXT,created_at TEXT,accepted_at TEXT);
 CREATE TABLE beta_waitlist(email TEXT);
 CREATE TABLE beta_delivery_queue(email TEXT);
 CREATE TABLE community_member_profiles(account_user_id TEXT);
 CREATE TABLE community_verifications(account_user_id TEXT);
 CREATE TABLE community_verification_audit(account_user_id TEXT);
 INSERT INTO social_profiles VALUES('profile-one','clerk:user_one','Member','Personal bio','public','active','{}','[]','now'),('profile-two','clerk:user_two','Other','Other bio','public','active','{}','[]','now');
 INSERT INTO devices VALUES('one@fixture.invalid','active','now'),('two@fixture.invalid','active','now');
 INSERT INTO channel_memberships VALUES('clerk:user_one','active',NULL,NULL,NULL,1,'now');
 INSERT INTO organization_memberships VALUES('one@fixture.invalid','active');`);
 raw.exec(await readFile(new URL('../drizzle/0103_beta_accounts.sql',import.meta.url),'utf8'));raw.exec(await readFile(new URL('../drizzle/0102_beta_feedback.sql',import.meta.url),'utf8'));
 class S{constructor(sql,args=[]){Object.assign(this,{sql,args});}bind(...args){return new S(this.sql,args);}async first(){return raw.prepare(this.sql).get(...this.args)??null;}async all(){return {results:raw.prepare(this.sql).all(...this.args)};}async run(){return raw.prepare(this.sql).run(...this.args);}}
 const db={prepare:sql=>new S(sql),async batch(statements){raw.exec('BEGIN');try{for(const s of statements)await s.run();raw.exec('COMMIT');}catch(e){raw.exec('ROLLBACK');throw e;}}};
 const crypto=await load('lib/server/crypto.ts'),deletion=await load('lib/server/account-deletion.ts',{...crypto,eraseSocialAccount:async userId=>{raw.prepare('DELETE FROM social_profiles WHERE account_user_id=?').run(userId);}}),preferences=await load('lib/server/account-preferences.ts',{BrandStudioInputError});
 return {raw,db,deletion,preferences};
}
const user={accountUserId:'clerk:user_one',email:'one@fixture.invalid'};
test('preferences synchronize privacy and notifications; unblock only affects own block',async()=>{
 const f=await fixture();f.raw.exec("INSERT INTO social_blocks VALUES('profile-one','profile-two'),('profile-two','profile-one');");const notifications={email:false,follow:false,reply:true,upload:true,course:true};await f.preferences.saveAccountPreferences(f.db,user.accountUserId,{privacy:'private',notifications});assert.equal((await f.preferences.readAccountPreferences(f.db,user.accountUserId)).privacy,'private');assert.equal(f.raw.prepare("SELECT privacy FROM social_profiles WHERE id='profile-two'").get().privacy,'public');await f.preferences.unblockAccount(f.db,user.accountUserId,'profile-two');assert.equal(f.raw.prepare('SELECT count(*) n FROM social_blocks').get().n,1);assert.equal(JSON.parse(f.raw.prepare("SELECT settings_json FROM social_profiles WHERE id='profile-one'").get().settings_json).notifications.follow,false);f.raw.close();
});
test('deletion disables access before Clerk acknowledgement and retries without resetting deadline',async()=>{
 const f=await fixture();const first=await f.deletion.requestAccountDeletion(f.db,user,async()=>{throw Error('unavailable');});assert.equal(first.pending,true);assert.equal(f.raw.prepare("SELECT status FROM social_profiles WHERE id='profile-one'").get().status,'deleted');assert.equal(f.raw.prepare("SELECT status FROM devices WHERE user_email=?").get(user.email).status,'revoked');assert.equal(f.raw.prepare('SELECT status FROM channel_memberships').get().status,'revoked');const deadline=f.raw.prepare('SELECT purge_after FROM account_deletions').get().purge_after;
 let deletedId;await f.deletion.requestAccountDeletion(f.db,user,async id=>{deletedId=id;});assert.equal(deletedId,'user_one');assert.equal(f.raw.prepare('SELECT purge_after FROM account_deletions').get().purge_after,deadline);assert.ok(f.raw.prepare('SELECT clerk_deleted_at FROM account_deletions').get().clerk_deleted_at);assert.equal(f.raw.prepare("SELECT status FROM social_profiles WHERE id='profile-two'").get().status,'active');f.raw.close();
});
test('30-day private purge removes owned PII and screenshots, preserves other accounts and never falsely marks full purge',async()=>{
 const f=await fixture();await f.deletion.requestAccountDeletion(f.db,user,async()=>{});
 const values=['one',user.accountUserId,'viewer','/account',390,'Personal message','private-key','image/png','now','now'];f.raw.prepare('INSERT INTO beta_feedback(id,account_user_id,role,url,width,message,screenshot_key,screenshot_type,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(...values);f.raw.prepare('INSERT INTO community_member_profiles VALUES(?)').run(user.accountUserId);
 const removed=[],bucket={delete:async key=>removed.push(key)};
 assert.equal((await f.deletion.purgeAccountPrivateData(f.db,bucket,user.accountUserId)).purged,false);assert.equal(removed.length,0);
 const result=await f.deletion.purgeAccountPrivateData(f.db,bucket,user.accountUserId,new Date(Date.now()+31*86400000).toISOString());assert.equal(result.privateDataPurged,true);assert.equal(f.raw.prepare('SELECT count(*) n FROM beta_feedback').get().n,0);assert.deepEqual(removed,['private-key']);assert.equal(f.raw.prepare('SELECT name FROM social_profiles').get().name,'Other');assert.equal(f.raw.prepare('SELECT purged_at FROM account_deletions').get().purged_at,null);f.raw.close();
});
test('JSON ZIP has valid local, central and end records and contains the expected account JSON',async()=>{
 const {accountJsonZip}=await load('lib/domain/account-zip.ts');const zip=accountJsonZip({account:{id:'one'}}),view=new DataView(zip.buffer);assert.equal(view.getUint32(0,true),0x04034b50);const length=view.getUint32(18,true),nameLength=view.getUint16(26,true);assert.deepEqual(JSON.parse(new TextDecoder().decode(zip.slice(30+nameLength,30+nameLength+length))),{account:{id:'one'}});assert.equal(view.getUint32(30+nameLength+length,true),0x02014b50);assert.equal(view.getUint32(zip.length-22,true),0x06054b50);
});
