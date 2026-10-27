import {sha256Hex} from './crypto';
import {publicAnalyticsConfig} from '../domain/product-analytics';
import {betaFunnelEvents,type BetaFunnelEvent} from '../domain/beta-funnel';
export type BetaAnalyticsEnvironment={POSTHOG_PROJECT_KEY?:string;TNGO_ENVIRONMENT?:string};
/** Invitation IDs anchor anonymous funnels. No emails, account IDs, URLs or IPs leave D1. */
export async function recordBetaFunnel(db:D1Database,env:BetaAnalyticsEnvironment,event:BetaFunnelEvent,subject:string){
 if(!(betaFunnelEvents as readonly string[]).includes(event))throw Error('FUNNEL_EVENT_INVALID');
 const invite=event==='invite_sent'?await db.prepare('SELECT id FROM beta_invites WHERE id=?').bind(subject).first<{id:string}>():await db.prepare("SELECT id FROM beta_invites WHERE accepted_user_id=? AND status='accepted'").bind(subject).first<{id:string}>();if(!invite)return;
 const key=await sha256Hex(invite.id),at=new Date().toISOString();
 await db.batch([
 db.prepare('INSERT INTO beta_funnel_subjects(subject_key,anonymous_id) VALUES(?,?) ON CONFLICT(subject_key) DO NOTHING').bind(key,crypto.randomUUID()),
 db.prepare('INSERT INTO beta_funnel_events(id,subject_key,event,created_at) VALUES(?,?,?,?) ON CONFLICT(subject_key,event) DO NOTHING').bind(crypto.randomUUID(),key,event,at)]);
 await flushBetaFunnel(db,env);
}
export async function flushBetaFunnel(db:D1Database,env:BetaAnalyticsEnvironment,fetcher:typeof fetch=fetch){
 const config=publicAnalyticsConfig(env);if(!config.enabled)return {delivered:0,configured:false};
 const pending=await db.prepare('SELECT e.id,e.event,e.created_at timestamp,s.anonymous_id FROM beta_funnel_events e JOIN beta_funnel_subjects s ON s.subject_key=e.subject_key WHERE e.delivered_at IS NULL ORDER BY e.created_at LIMIT 25').all<{id:string;event:string;timestamp:string;anonymous_id:string}>();let delivered=0;
 for(const row of pending.results??[]){try{const response=await fetcher(`${config.host}/capture/`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({api_key:config.projectKey,event:row.event,distinct_id:row.anonymous_id,timestamp:row.timestamp,properties:{$process_person_profile:false,$geoip_disable:true,$insert_id:row.id,environment:config.environment}}),signal:AbortSignal.timeout(5000)});if(!response.ok)break;await db.prepare('UPDATE beta_funnel_events SET delivered_at=? WHERE id=? AND delivered_at IS NULL').bind(new Date().toISOString(),row.id).run();delivered++;}catch{break;}}
 return {delivered,configured:true};
}
export async function betaFunnelCounts(db:D1Database){const rows=await db.prepare('SELECT event,count(*) count FROM beta_funnel_events GROUP BY event').all<{event:string;count:number}>();return Object.fromEntries(betaFunnelEvents.map(event=>[event,(rows.results??[]).find(row=>row.event===event)?.count??0]));}
