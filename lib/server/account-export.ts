import {socialExport} from './social-community';
/** Only direct, account-owned records. Credential and internal payload columns are never exported. */
const exportTables=['account_preferences','community_member_profiles','community_verifications','newsletter_preferences','academy_enrollments','academy_entitlements','academy_lesson_progress','academy_lesson_notes','academy_notes','academy_bookmarks','academy_resume','academy_annotations','academy_interaction_attempts','beta_feedback','enrolments','lesson_progress','quiz_attempts','certificates','course_reviews'] as const;
const privateColumn=/(token|secret|credential|signature|password|payload|snapshot|object_key|screenshot_key|claim_id)/i;
export async function exportAccountData(db:D1Database,user:{accountUserId:string;email:string}){
 const data:Record<string,unknown>={exportedAt:new Date().toISOString(),account:{id:user.accountUserId,email:user.email}};
 const present=await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all<{name:string}>(),tables=new Set((present.results??[]).map(row=>row.name));
 for(const table of exportTables){if(!tables.has(table))continue;const columns=await db.prepare(`PRAGMA table_info("${table}")`).all<{name:string}>(),names=(columns.results??[]).map(row=>row.name);const key=names.includes('account_user_id')?'account_user_id':names.includes('user_id')?'user_id':null;if(!key)continue;const fields=names.filter(name=>/^[a-z_]+$/.test(name)&&!privateColumn.test(name));const result=await db.prepare(`SELECT ${fields.map(name=>`"${name}"`).join(',')} FROM "${table}" WHERE "${key}"=? LIMIT 10001`).bind(user.accountUserId).all();if((result.results?.length??0)>10000)throw Error('EXPORT_REQUIRES_BATCH');data[table]=result.results??[];}
 const profile=await db.prepare('SELECT id FROM social_profiles WHERE account_user_id=?').bind(user.accountUserId).first<{id:string}>();if(profile)data.social=await socialExport(profile.id);
 const invites=await db.prepare('SELECT role,status,created_at,accepted_at FROM beta_invites WHERE accepted_user_id=? AND email=?').bind(user.accountUserId,user.email).all();data.invitations=invites.results??[];return data;
}
