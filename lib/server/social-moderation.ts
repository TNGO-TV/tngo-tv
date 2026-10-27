import { getD1 } from '../../db';
import { id, now, SocialError } from './social';
import { opaqueId, textValue } from '../domain/social';

export async function listSocialReports() {
    const result = await getD1().prepare("SELECT r.*,p.name target_name,c.flare_id comment_flare_id,c.story_id comment_story_id FROM social_reports r JOIN social_profiles p ON p.id=r.target_profile_id LEFT JOIN social_comments c ON r.target_type='comment' AND c.id=r.target_id WHERE r.status='pending' ORDER BY r.created_at,r.id LIMIT 100").all();
    return { reports: result.results ?? [] };
}

/** Call only after requireStudioOwner, including its same-origin check for writes. */
export async function resolveSocialReport(actor: string, target: string, input: Record<string, unknown>) {
    const action = String(input.action), reportId = opaqueId(target), db = getD1();
    if (!['accept', 'remove', 'warn', 'ban'].includes(action)) throw new SocialError('INVALID_ACTION');
    const report = await db.prepare("SELECT target_type,target_id,target_profile_id,reason FROM social_reports WHERE id=? AND status='pending'").bind(reportId).first<{target_type:string;target_id:string;target_profile_id:string;reason:string}>();
    if (!report) throw new SocialError('NOT_FOUND', 404);
    const at = now(), status = action === 'ban' ? 'banned' : action === 'remove' ? 'removed' : 'accepted';
    const statements = [db.prepare("UPDATE social_reports SET status=?,resolved_by=?,resolved_at=? WHERE id=? AND status='pending'").bind(status, actor, at, reportId),
        // D1 batch is transactional: a second resolver cannot warn or remove after losing the claim.
        db.prepare("SELECT json(CASE WHEN changes()=1 THEN '{}' ELSE 'report already resolved' END)")];
    if (action === 'warn') statements.push(db.prepare('INSERT INTO social_warnings(id,report_id,profile_id,message,issued_by,created_at) VALUES(?,?,?,?,?,?)').bind(id(), reportId, report.target_profile_id, textValue(input.message ?? report.reason, 2000, true), actor, at));
    if (action === 'ban' || action === 'remove' && report.target_type === 'profile') statements.push(db.prepare("UPDATE social_profiles SET status='banned',updated_at=? WHERE id=?").bind(at, report.target_profile_id));
    if (action === 'remove' && report.target_type !== 'profile') {
        if (report.target_type === 'flare') statements.push(db.prepare("UPDATE social_flares SET status='removed',updated_at=? WHERE id=?").bind(at, report.target_id));
        else if (report.target_type === 'story') statements.push(db.prepare("UPDATE social_stories SET status='removed' WHERE id=?").bind(report.target_id));
        else if (report.target_type === 'comment') statements.push(db.prepare("UPDATE social_comments SET status='removed',body='',updated_at=? WHERE id=?").bind(at, report.target_id));
        else throw new SocialError('INVALID_TARGET');
    }
    await db.batch(statements);
    return { ok: true };
}

export async function socialWarnings(profile: string) {
    const result = await getD1().prepare('SELECT id,message,created_at FROM social_warnings WHERE profile_id=? AND acknowledged_at IS NULL ORDER BY created_at DESC,id DESC LIMIT 20').bind(profile).all();
    return { warnings: result.results ?? [] };
}
export async function acknowledgeSocialWarning(profile: string, warning: string) {
    const result = await getD1().prepare('UPDATE social_warnings SET acknowledged_at=COALESCE(acknowledged_at,?) WHERE id=? AND profile_id=? RETURNING id').bind(now(), opaqueId(warning), profile).first();
    if (!result) throw new SocialError('NOT_FOUND', 404);
    return { ok: true };
}
