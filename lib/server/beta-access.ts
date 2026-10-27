import { betaEmail, betaRole, betaTokenPattern, betaOnboarding, randomInvitationToken, type BetaRole } from '../domain/beta';
import { sha256Hex } from './crypto';
import { BrandStudioInputError } from './brand-studio';
import type { EmailTransport } from './email/transport';

export type BetaInvite = { id: string; email: string; role: BetaRole; status: string; expiresAt: string; channelInvitationId: string | null; acceptedUserId: string | null };
const inviteSelect = `SELECT id,email,role,status,expires_at AS expiresAt,channel_invitation_id AS channelInvitationId,accepted_user_id AS acceptedUserId FROM beta_invites`;
export async function findBetaInvite(db: D1Database, hash: string, now = new Date().toISOString()) {
  if (!/^[a-f0-9]{64}$/.test(hash)) return null;
  return db.prepare(`${inviteSelect} WHERE token_hash=? AND status='invited' AND expires_at>? AND (role<>'brand' OR EXISTS(SELECT 1 FROM channel_invitations ci WHERE ci.id=beta_invites.channel_invitation_id AND ci.status='pending' AND ci.token_sha256=beta_invites.token_hash))`).bind(hash, now).first<BetaInvite>();
}
export async function issueBetaInvite(db: D1Database, input: { email: unknown; role: unknown; brand?: unknown }, actor: string) {
  const email = betaEmail(input.email), role = betaRole(input.role);
  if (!email || !role) throw new BrandStudioInputError('INVITATION_INVALID', 'Choose an email and role.');
  const channel = role === 'brand' ? await db.prepare(`SELECT c.id FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id AND w.status='active' WHERE c.id=? AND c.organization_id='org_tngo' AND c.channel_type='manufacturer'`).bind(typeof input.brand === 'string' ? input.brand : '').first<{id:string}>() : null;
  if (role === 'brand' && !channel) throw new BrandStudioInputError('BRAND_REQUIRED', 'Choose a brand.');
  const token = randomInvitationToken(), hash = await sha256Hex(token);
  const now = new Date().toISOString(), expiresAt = new Date(Date.now() + 14 * 86400000).toISOString();
  const id = `beta_${crypto.randomUUID()}`, channelId = channel ? `channel_invitation_${crypto.randomUUID()}` : null;
  const statements = [db.prepare(`UPDATE beta_invites SET status='expired',updated_at=? WHERE email=? AND status='invited' AND expires_at<=?`).bind(now,email,now)];
  if (channel) {
    statements.push(db.prepare(`UPDATE channel_invitations SET status='expired',version=version+1,updated_at=? WHERE channel_id=? AND invited_email=? AND status='pending' AND expires_at<=?`).bind(now,channel.id,email,now));
    statements.push(db.prepare(`INSERT INTO channel_invitations (id,organization_id,channel_id,invited_email,role,token_sha256,status,expires_at,invited_by,version,created_at,updated_at) VALUES (?,'org_tngo',?,?,'brand_admin',?,'pending',?,?,1,?,?)`).bind(channelId,channel.id,email,hash,expiresAt,actor,now,now));
  }
  statements.push(db.prepare(`INSERT INTO beta_invites (id,email,role,channel_invitation_id,token_hash,status,expires_at,invited_by,created_at,updated_at) VALUES (?,?,?,?,?,'invited',?,?,?,?)`).bind(id,email,role,channelId,hash,expiresAt,actor,now,now));
  try { await db.batch(statements); } catch { throw new BrandStudioInputError('INVITATION_CONFLICT', 'An invitation or membership already exists.',409); }
  return { id, email, role, expiresAt, token };
}
export async function acceptBetaInvite(db: D1Database, hash: string, user: {email:string;accountUserId:string}) {
  const now = new Date().toISOString();
  const invite = await findBetaInvite(db,hash,now);
  if (!invite) throw new BrandStudioInputError('INVITATION_UNAVAILABLE','This invitation is unavailable.',410);
  if (invite.email !== user.email.trim().toLowerCase()) throw new BrandStudioInputError('INVITATION_EMAIL_MISMATCH','Sign in with your invited email.',403);
  // The role comes only from D1. A single conditional write + trigger consumes
  // the invite and grants any channel membership atomically, including races.
  const claim = crypto.randomUUID();
  let result;
  try {
    result = await db.prepare(`UPDATE beta_invites SET status='accepted',accepted_user_id=?,accepted_at=?,claim_id=?,updated_at=? WHERE id=? AND email=? AND token_hash=? AND status='invited' AND expires_at>? RETURNING role`).bind(user.accountUserId,now,claim,now,invite.id,invite.email,hash,now).first<{role:BetaRole}>();
  } catch { throw new BrandStudioInputError('INVITATION_CONFLICT','This invitation is unavailable.',409); }
  if (!result) throw new BrandStudioInputError('INVITATION_UNAVAILABLE','This invitation is unavailable.',410);
  return { role: result.role, next: betaOnboarding[result.role] };
}
export async function revokeBetaInvite(db: D1Database,id: string) {
  const result = await db.prepare(`UPDATE beta_invites SET status='revoked',updated_at=? WHERE id=? AND status='invited' RETURNING id`).bind(new Date().toISOString(),id).first();
  if (!result) throw new BrandStudioInputError('INVITATION_UNAVAILABLE','This invitation is unavailable.',409);
}
export async function betaRateLimit(db:D1Database,key:string,max:number,now=Date.now()) {
  const window = Math.floor(now / 3600000);
  const result = await db.prepare(`INSERT INTO beta_rate_limits(key,window,count) VALUES (?,?,1) ON CONFLICT(key) DO UPDATE SET window=excluded.window,count=CASE WHEN beta_rate_limits.window=excluded.window THEN beta_rate_limits.count+1 ELSE 1 END WHERE beta_rate_limits.window<>excluded.window OR beta_rate_limits.count<? RETURNING count`).bind(key,window,max).first();
  if (!result) throw new BrandStudioInputError('RATE_LIMITED','Please try again later.',429);
}
export async function requestBetaAccess(db:D1Database,input:{email:unknown;role:unknown},ip:string,mail:EmailTransport,owner:string) {
  const email=betaEmail(input.email),role=betaRole(input.role);
  if (!email || !role) throw new BrandStudioInputError('WAITLIST_INVALID','Choose an email and role.');
  await betaRateLimit(db,`waitlist:ip:${await sha256Hex(ip)}`,5);
  await betaRateLimit(db,`waitlist:email:${await sha256Hex(email)}`,2);
  const id=`waitlist_${crypto.randomUUID()}`,now=new Date().toISOString();
  const created=await db.prepare(`INSERT INTO beta_waitlist(id,email,role,created_at) VALUES (?,?,?,?) ON CONFLICT(email) DO NOTHING RETURNING id`).bind(id,email,role,now).first();
  if (created && owner) {
    try { await mail.send({to:owner,subject:'TNGO access request',text:`${email}\n${role}`}); await db.prepare(`UPDATE beta_waitlist SET notified_at=? WHERE id=?`).bind(now,id).run(); } catch { /* Persisted and visible for retry; never discard the access request. */ }
  }
}
export function betaCookieHash(request:Request) {
  const value=/(?:^|;\s*)tngo_beta_invite=([a-f0-9]{64})(?:;|$)/.exec(request.headers.get('cookie')??'');
  return value?.[1]??'';
}
export function betaInviteCookie(hash:string,secure:boolean) {
  return `tngo_beta_invite=${hash}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${hash?14*86400:0}${secure?'; Secure':''}`;
}
export async function betaTokenHash(token:unknown) {
  if (typeof token!=='string' || !betaTokenPattern.test(token)) throw new BrandStudioInputError('INVITATION_INVALID','This invitation is unavailable.',410);
  return sha256Hex(token);
}
