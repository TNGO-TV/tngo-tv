import {sha256Hex} from './crypto';
import {eraseSocialAccount} from './social-account-deletion';
/** Durable tombstone is committed before calling Clerk, allowing safe retries. */
export async function requestAccountDeletion(db:D1Database,user:{accountUserId:string;email:string},deleteClerk:(id:string)=>Promise<unknown>){
 const at=new Date().toISOString(),purge=new Date(Date.now()+30*86400000).toISOString();
 await db.batch([
 db.prepare('INSERT INTO account_deletions(account_user_id,email,requested_at,purge_after) VALUES(?,?,?,?) ON CONFLICT(account_user_id) DO NOTHING').bind(user.accountUserId,user.email,at,purge),
 db.prepare("UPDATE social_profiles SET status='deleted',name='',bio='',privacy='private',settings_json='{}',interests_json='[]',updated_at=? WHERE account_user_id=?").bind(at,user.accountUserId),
 db.prepare("UPDATE devices SET status='revoked',updated_at=? WHERE user_email=?").bind(at,user.email),
 db.prepare("UPDATE channel_memberships SET status='revoked',revoked_by=?,revoked_at=?,revocation_reason='Account deleted',version=version+1,updated_at=? WHERE account_user_id=? AND status IN ('active','invited','suspended')").bind(user.email,at,at,user.accountUserId),
 db.prepare("UPDATE organization_memberships SET status='revoked' WHERE user_email=? AND status='active'").bind(user.email)]);
 try{await deleteClerk(user.accountUserId.replace(/^clerk:/,''));await db.prepare('UPDATE account_deletions SET clerk_deleted_at=?,failure=NULL WHERE account_user_id=?').bind(new Date().toISOString(),user.accountUserId).run();return {deleted:true,purgeAfter:purge};}catch{await db.prepare("UPDATE account_deletions SET failure='Clerk deletion pending' WHERE account_user_id=?").bind(user.accountUserId).run();return {deleted:false,pending:true,purgeAfter:purge};}
}
/** Purges owned beta/private profile data after 30 days. Legacy commerce coverage is an explicit release blocker. */
export async function purgeAccountPrivateData(db:D1Database,bucket:R2Bucket,userId:string,at=new Date().toISOString()){
 const row=await db.prepare('SELECT email FROM account_deletions WHERE account_user_id=? AND purge_after<=? AND clerk_deleted_at IS NOT NULL AND purged_at IS NULL').bind(userId,at).first<{email:string}>();if(!row)return {purged:false};
 const files=await db.prepare('SELECT screenshot_key key FROM beta_feedback WHERE account_user_id=? AND screenshot_key IS NOT NULL').bind(userId).all<{key:string}>();for(const file of files.results??[])await bucket.delete(file.key);
 await eraseSocialAccount(userId);
 const invitations=await db.prepare('SELECT id FROM beta_invites WHERE accepted_user_id=? OR email=?').bind(userId,row.email).all<{id:string}>();
 for(const invite of invitations.results??[])await db.prepare('DELETE FROM beta_funnel_subjects WHERE subject_key=?').bind(await sha256Hex(invite.id)).run();
 const redacted=`deleted_${await sha256Hex(userId)}`;
 await db.batch([
 db.prepare('DELETE FROM beta_feedback WHERE account_user_id=?').bind(userId),
 db.prepare('DELETE FROM account_preferences WHERE account_user_id=?').bind(userId),
 db.prepare('DELETE FROM community_verifications WHERE account_user_id=?').bind(userId),
 db.prepare('DELETE FROM community_verification_audit WHERE account_user_id=?').bind(userId),
 db.prepare('DELETE FROM community_member_profiles WHERE account_user_id=?').bind(userId),
 db.prepare('DELETE FROM beta_delivery_queue WHERE email=?').bind(row.email),
 db.prepare('DELETE FROM beta_invites WHERE accepted_user_id=? OR email=?').bind(userId,row.email),
 db.prepare('DELETE FROM beta_waitlist WHERE email=?').bind(row.email),
 db.prepare('DELETE FROM devices WHERE user_email=?').bind(row.email),
 db.prepare("UPDATE account_deletions SET failure='Legacy data purge coverage pending' WHERE account_user_id=?").bind(userId)]);
 // Do not mark purged_at: financial/legacy PII inventory has not passed acceptance.
 return {purged:false,privateDataPurged:true,reference:redacted};
}
