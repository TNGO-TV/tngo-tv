import { resolveViewer } from './request';
import { betaGateEnabled } from '../domain/beta';
import { getCustomerContext, ownerIdentityAllowed } from './customer-context';
import { betaCookieHash, findBetaInvite } from './beta-access';

export function betaPublicAsset(path:string) {
  return /^\/(?:assets|_next|_vinext|branding|fonts|icons)\//.test(path)
    || ['/favicon.ico','/favicon.svg','/manifest.webmanifest','/sw.js','/robots.txt'].includes(path);
}
export function betaPublicPath(path:string) {
  return betaPublicAsset(path) || /^\/legal(?:\/|$)/.test(path)
    || ['/age-gate','/request-access','/sign-in','/beta/invite','/beta/accept',
      '/api/internal/beta/delivery-events','/api/beta/invitation','/api/beta/accept','/api/beta/waitlist','/api/beta/access','/api/mobile/v1/session',
      '/api/webhooks/stripe-academy','/api/webhooks/cloudflare-stream','/api/webhooks/social-account'].includes(path)
    || path.startsWith('/__clerk/');
}
export async function betaAccessStatus(db:D1Database) {
  const context=getCustomerContext(),user=context?.user;
  if (!user) return {accepted:false,role:null};
  const staff=await db.prepare(`SELECT role FROM organization_memberships WHERE organization_id='org_tngo' AND user_email=? AND status='active' AND role IN ('owner','platform_owner','staff')`).bind(user.email).first<{role:string}>();
  if (staff && (staff.role==='staff' || ownerIdentityAllowed(user.email,user.accountUserId))) return {accepted:true,role:staff.role};
  const grant=await db.prepare(`SELECT role FROM beta_invites WHERE accepted_user_id=? AND email=? AND status='accepted'`).bind(user.accountUserId,user.email).first<{role:string}>();
  return {accepted:Boolean(grant),role:grant?.role??null};
}
/** Runs inside the verified identity context and BEFORE every page cache lookup. */
export async function enforceBetaGate(request:Request,db:D1Database,setting?:string):Promise<Response|null> {
  if (!betaGateEnabled(setting)) return null;
  const url=new URL(request.url);
  const path=url.pathname.replace(/\.rsc$/,'').replace(/\/$/,'') || '/';
  if (betaPublicPath(path)) return null;
  const deny=()=>path.startsWith('/api/')
    ? Response.json({error:'BETA_ACCESS_REQUIRED',message:'Request access.'},{status:403,headers:{'cache-control':'private, no-store'}})
    : new Response(null,{status:303,headers:{location:'/request-access','cache-control':'private, no-store'}});
  try {
    const status=await betaAccessStatus(db);
    if (status.accepted) return null;
    // Existing TV bearer credentials are verified by the shared device resolver.
    // A header email alone is never a beta grant.
    if(request.headers.has('authorization') && /^\/api\/v1\/(?:catalog\/home|playback-sessions|progress|watch\/[^/]+\/actions)$/.test(path)){
      const viewer=await resolveViewer(request);
      if(viewer?.authType==='device'){
        const allowed=await db.prepare("SELECT 1 FROM beta_invites WHERE email=? AND status='accepted' UNION ALL SELECT 1 FROM organization_memberships WHERE user_email=? AND organization_id='org_tngo' AND status='active' AND role IN ('owner','platform_owner','staff') LIMIT 1").bind(viewer.userEmail,viewer.userEmail).first();
        if(allowed)return null;
      }
    }
    const hash=betaCookieHash(request),invite=hash?await findBetaInvite(db,hash):null;
    const user=getCustomerContext()?.user;
    if (invite && !user && path==='/sign-up') return null;
    if (invite && user?.email===invite.email && !path.startsWith('/api/')) return new Response(null,{status:303,headers:{location:'/beta/accept','cache-control':'private, no-store'}});
    return deny();
  } catch { return deny(); } // Missing migrations never open the gate.
}
