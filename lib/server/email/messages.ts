import {getD1} from '../../../db';
import { sesTransport,type SesEnvironment } from './ses';
import type { TemplateInput } from './layout';
import { template as template0 } from './templates/invite';
import { template as template1 } from './templates/welcome';
import { template as template2 } from './templates/email-verification';
import { template as template3 } from './templates/course-receipt';
import { template as template4 } from './templates/upload-published';
import { template as template5 } from './templates/upload-needs-changes';
import { template as template6 } from './templates/feedback-received';
export const emailTemplates={'invite':template0,'welcome':template1,'email-verification':template2,'course-receipt':template3,'upload-published':template4,'upload-needs-changes':template5,'feedback-received':template6};
export async function emailPreferenceAllows(db:D1Database,kind:keyof typeof emailTemplates,email:string,accountUserId?:string){
 if(kind==='invite'||kind==='email-verification'||kind==='welcome')return true;
 const row=accountUserId?await db.prepare("SELECT notifications_json FROM account_preferences WHERE account_user_id=?").bind(accountUserId).first<{notifications_json:string}>():await db.prepare("SELECT p.notifications_json FROM account_preferences p JOIN beta_invites b ON b.accepted_user_id=p.account_user_id WHERE b.email=? AND b.status='accepted'").bind(email.trim().toLowerCase()).first<{notifications_json:string}>();
 if(!row)return true;const preferences=JSON.parse(row.notifications_json) as Record<string,boolean>;
 const category=kind==='course-receipt'?'course':kind.startsWith('upload-')?'upload':null;
 return preferences.email!==false&&(!category||preferences[category]!==false);
}
export async function sendTngoEmail(env:SesEnvironment,kind:keyof typeof emailTemplates,input:TemplateInput,db=getD1()){
 if(!await emailPreferenceAllows(db,kind,input.to,input.accountUserId))return {messageId:null,skipped:true};
 return sesTransport(env).send(emailTemplates[kind](input));
}
