import { BrandStudioInputError } from './brand-studio';
export const defaultNotifications={email:true,follow:true,reply:true,upload:true,course:true};
export async function readAccountPreferences(db:D1Database,userId:string){
 const stored=await db.prepare('SELECT privacy,notifications_json notifications FROM account_preferences WHERE account_user_id=?').bind(userId).first<{privacy:string;notifications:string}>();
 const social=await db.prepare('SELECT id,privacy FROM social_profiles WHERE account_user_id=? AND status=\'active\'').bind(userId).first<{id:string;privacy:string}>();
 const blocks=social?await db.prepare('SELECT p.id,p.name FROM social_blocks b JOIN social_profiles p ON p.id=b.blocked_id WHERE b.blocker_id=? ORDER BY p.name').bind(social.id).all():{results:[]};
 return {privacy:social?.privacy??stored?.privacy??'public',notifications:stored?{...defaultNotifications,...JSON.parse(stored.notifications)}:defaultNotifications,blocks:blocks.results??[]};
}
export async function saveAccountPreferences(db:D1Database,userId:string,input:{privacy?:unknown;notifications?:unknown}){
 if(!['public','private'].includes(String(input.privacy))||!input.notifications||typeof input.notifications!=='object'||Array.isArray(input.notifications))throw new BrandStudioInputError('PREFERENCES_INVALID','Check your preferences.');
 const notifications:Record<string,boolean>={};for(const key of Object.keys(defaultNotifications)){const value=(input.notifications as Record<string,unknown>)[key];if(typeof value!=='boolean')throw new BrandStudioInputError('PREFERENCES_INVALID','Check your preferences.');notifications[key]=value;}
 const at=new Date().toISOString();await db.batch([
 db.prepare('INSERT INTO account_preferences(account_user_id,privacy,notifications_json,updated_at) VALUES(?,?,?,?) ON CONFLICT(account_user_id) DO UPDATE SET privacy=excluded.privacy,notifications_json=excluded.notifications_json,updated_at=excluded.updated_at').bind(userId,input.privacy,JSON.stringify(notifications),at),
 db.prepare('UPDATE social_profiles SET privacy=?,settings_json=json_set(settings_json,\'$.notifications.follow\',json(?),\'$.notifications.reply\',json(?)),updated_at=? WHERE account_user_id=? AND status=\'active\'').bind(input.privacy,JSON.stringify(notifications.follow),JSON.stringify(notifications.reply),at,userId)]);
}
export async function unblockAccount(db:D1Database,userId:string,target:unknown){if(typeof target!=='string'||target.length>200)throw new BrandStudioInputError('ACCOUNT_INVALID','Choose an account.');await db.prepare('DELETE FROM social_blocks WHERE blocker_id=(SELECT id FROM social_profiles WHERE account_user_id=?) AND blocked_id=?').bind(userId,target).run();}
