import { recordInvitationFunnel } from './funnel';
import { template as invitationEmail } from './email/templates/invite';
import { previewInvitationCsv } from '../domain/invitation-import';
import { issueInvitationInvite } from './invitations';
import { sesReadiness,sesTransport,type SesEnvironment } from './email/ses';
import { BrandStudioInputError } from './brand-studio';
export async function importInvitationInvites(db:D1Database,csv:string,actor:string,commit=false){
 const [invites,queued,channels]=await Promise.all([
 db.prepare("SELECT email FROM invitations WHERE status IN ('invited','accepted') AND (status='accepted' OR expires_at>?)").bind(new Date().toISOString()).all<{email:string}>(),
 db.prepare("SELECT email FROM invitation_delivery_queue WHERE state IN ('queued','sending','sent')").all<{email:string}>(),
 db.prepare("SELECT c.id,c.slug,c.name FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.status='active' WHERE c.organization_id='org_tngo' AND c.channel_type='manufacturer'").all<{id:string;slug:string;name:string}>()]);
 const brands=new Map<string,string>();for(const c of channels.results??[])for(const key of [c.id,c.slug,c.name])brands.set(key.toLowerCase(),c.id);
 let rows;try{rows=previewInvitationCsv(csv,new Set([...invites.results??[],...queued.results??[]].map(r=>r.email)),brands);}catch{throw new BrandStudioInputError('CSV_INVALID','Use email, role, brand columns. Up to 1000 rows.');}
 if(commit){if(!rows.length||rows.some(row=>row.error))throw new BrandStudioInputError('CSV_INVALID','Resolve the preview errors first.');const now=new Date().toISOString();try{await db.batch(rows.map(row=>db.prepare('INSERT INTO invitation_delivery_queue(id,email,role,brand,actor,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').bind(`delivery_${crypto.randomUUID()}`,row.email,row.role,row.brand||null,actor,now,now)));}catch{throw new BrandStudioInputError('CSV_CONFLICT','An email was already queued. Preview again.',409);}}
 return rows;
}
/** One provider call per dispatch; the global D1 reservation serializes all browser tabs. */
export async function dispatchInvitationInvite(db:D1Database,env:SesEnvironment & {POSTHOG_PROJECT_KEY?:string;TNGO_ENVIRONMENT?:string},origin:string){
 const quota=await sesReadiness(env);if(!quota.ready)return {blocked:true,reason:!quota.production?'Request SES production access':quota.max24HourSend<1000?'Request SES production access with at least 1000 messages/day':'SES sending paused or daily quota exhausted',quota};
 const now=Date.now(),at=new Date(now).toISOString();
 // Never auto-retry an ambiguous send: a provider may have accepted before a disconnect.
 await db.prepare("UPDATE invitation_delivery_queue SET state='failed',failure='Delivery acknowledgement unavailable',updated_at=? WHERE state='sending' AND lease_until<=?").bind(at,at).run();
 const delay=Math.max(1000,Math.ceil(1000/quota.maxSendRate));
 const reserved=await db.prepare('UPDATE invitation_delivery_control SET next_send_at=? WHERE id=1 AND next_send_at<=? RETURNING id').bind(now+delay,now).first();if(!reserved)return {waiting:true,retryAfterMs:delay};
 const row=await db.prepare("UPDATE invitation_delivery_queue SET state='sending',lease_until=?,updated_at=? WHERE id=(SELECT id FROM invitation_delivery_queue WHERE state='queued' ORDER BY created_at,id LIMIT 1) AND state='queued' RETURNING id,email,role,brand,actor").bind(new Date(now+60000).toISOString(),at).first<{id:string;email:string;role:string;brand:string|null;actor:string}>();if(!row)return {empty:true};
 let invite;
 try{
 invite=await issueInvitationInvite(db,row,row.actor);
 await db.prepare('UPDATE invitation_delivery_queue SET invite_id=? WHERE id=?').bind(invite.id,row.id).run();
 const link=new URL(`/invite#invite=${invite.token}`,origin).href;
 const receipt=await sesTransport(env).send(invitationEmail({to:row.email,url:link}));
 await db.prepare("UPDATE invitation_delivery_queue SET state='sent',message_id=?,updated_at=? WHERE id=? AND state='sending'").bind(receipt.messageId,new Date().toISOString(),row.id).run();
 try{await recordInvitationFunnel(db,env,'invite_sent',invite.id);}catch{/* Delivery remains acknowledged. */}
 return {sent:true,retryAfterMs:delay};
 }catch{if(invite)await db.prepare("UPDATE invitations SET status='failed',updated_at=? WHERE id=? AND status='invited'").bind(new Date().toISOString(),invite.id).run().catch(()=>undefined);await db.prepare("UPDATE invitation_delivery_queue SET state='failed',failure='Delivery unavailable',updated_at=? WHERE id=?").bind(new Date().toISOString(),row.id).run();return {failed:true,retryAfterMs:delay};}
}
export async function failInvitationDelivery(db:D1Database,messageId:string,kind:'Bounce'|'Complaint'){
 const at=new Date().toISOString();await db.batch([
 db.prepare("UPDATE invitations SET status='failed',updated_at=? WHERE id=(SELECT invite_id FROM invitation_delivery_queue WHERE message_id=?) AND status='invited'").bind(at,messageId),
 db.prepare("UPDATE invitation_delivery_queue SET state='failed',failure=?,updated_at=? WHERE message_id=?").bind(kind,at,messageId)]);
}
