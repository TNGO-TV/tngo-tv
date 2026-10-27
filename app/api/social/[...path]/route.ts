import {socialProfileMedia,socialConnections,nativeSocialCourses} from '../../../../lib/server/social-profiles';
import { getPublishedInstructorProfile } from '../../../../lib/server/instructor-public-profiles';
import { renderSocialImage } from '../../../../lib/server/social-images';
import { communityReport,handleSocialCommunity } from '../../../../lib/server/social-community';
import { getD1 } from '../../../../db';
import { getMediaBucket } from '../../../../lib/server/storage';
import { requireStudioOwner } from '../../../../lib/server/studio';
import { boundedBody, socialJson, socialReply } from '../../../../lib/server/social-http';
import { blockProfile, currentSocialProfile, discoverProfiles, followProfile, getSocialFlare, id, listSocialFlares, now, reactToFlare, reportSocial, saveSocialFlare, saveSocialProfile, socialLimit, socialProfile, socialUser, SocialError } from '../../../../lib/server/social';
import { opaqueId, sanitiseFlareWebp } from '../../../../lib/domain/social';
type Context = {
    params: Promise<{
        path: string[];
    }>;
};
async function route(request: Request, context: Context): Promise<Response> {
    const { path } = await context.params;
    const [area, target, operation] = path, url = new URL(request.url), write = request.method !== 'GET';
    if (['stories','story-source','comments','notifications','settings','onboarding','export'].includes(area)) return handleSocialCommunity(request,path);
    if (area === 'moderation') {
        const auth = await requireStudioOwner(request, { sameOrigin: write });
        if (auth.response)
            return auth.response;
        return socialReply(async () => {
            const db = getD1();
            if (!write) {
                const rows = await db.prepare("SELECT r.*,p.name target_name,c.flare_id comment_flare_id,c.story_id comment_story_id FROM social_reports r JOIN social_profiles p ON p.id=r.target_profile_id LEFT JOIN social_comments c ON r.target_type='comment' AND c.id=r.target_id WHERE r.status='pending' ORDER BY r.created_at LIMIT 100").all();
                return { reports: rows.results ?? [] };
            }
            const input = await socialJson(request), action = String(input.action);
            if (!target || !['accept', 'remove', 'ban'].includes(action))
                throw new SocialError('INVALID_ACTION');
            const report = await db.prepare("SELECT * FROM social_reports WHERE id=? AND status='pending'").bind(opaqueId(target)).first<{
                target_type: string;
                target_id: string;
                target_profile_id: string;
            }>();
            if (!report)
                throw new SocialError('NOT_FOUND', 404);
            const statements = [];
            if (action === 'ban')
                statements.push(db.prepare("UPDATE social_profiles SET status='banned',updated_at=? WHERE id=?").bind(now(), report.target_profile_id));
            if (action === 'remove') {
                if (report.target_type === 'profile')
                    statements.push(db.prepare("UPDATE social_profiles SET status='banned',updated_at=? WHERE id=?").bind(now(), report.target_id));
                else if (report.target_type === 'flare')
                    statements.push(db.prepare("UPDATE social_flares SET status='removed',updated_at=? WHERE id=?").bind(now(), report.target_id));
                else if(report.target_type==='story') statements.push(db.prepare("UPDATE social_stories SET status='removed' WHERE id=?").bind(report.target_id));
                else if(report.target_type==='comment') statements.push(db.prepare("UPDATE social_comments SET status='removed',body='',updated_at=? WHERE id=?").bind(now(),report.target_id));
                else throw new SocialError('INVALID_TARGET');
            }
            statements.push(db.prepare("UPDATE social_reports SET status=?,resolved_by=?,resolved_at=? WHERE id=? AND status='pending'").bind(action === 'accept' ? 'accepted' : action === 'remove' ? 'removed' : 'banned', auth.actor, now(), target));
            await db.batch(statements);
            return { ok: true };
        });
    }
    // Image responses remain private: cached public media must never bypass a new block or removal.
    if (area === 'images' && target && request.method === 'GET') {
        let profile;
        try {
            profile = await currentSocialProfile(request);
            const image = await getD1().prepare('SELECT profile_id,flare_id,object_key,width,height FROM social_images WHERE id=?').bind(opaqueId(target)).first<{
                profile_id: string;
                flare_id: string | null;
                object_key: string;
                width: number;
                height: number;
            }>();
            if (!image)
                throw new SocialError('NOT_FOUND', 404);
            if (image.flare_id)
                await getSocialFlare(profile.id, image.flare_id);
            else if (image.profile_id !== profile.id)
                throw new SocialError('NOT_FOUND', 404);
            const object = await getMediaBucket().get(image.object_key);
            if (!object) throw new SocialError('NOT_FOUND', 404);
            const width=Math.max(240,Math.min(1440,Number(url.searchParams.get('width'))||720));
            const rendered=await renderSocialImage(object.body,width,request.headers.get('accept')??'image/webp');
            return new Response(rendered.body,{headers:{'content-type':rendered.headers.get('content-type')??'image/webp','cache-control':'private, no-store','x-content-type-options':'nosniff','vary':'Accept'}});
        }
        catch (e) {
            return socialReply(async () => { throw e; });
        }
    }
    return socialReply(async () => {
        if (area === 'me' && !write) {
            const user = socialUser(request);
            const profile = await getD1().prepare("SELECT id,name,bio,type,privacy,channel_id,verified,status,onboarded,interests_json FROM social_profiles WHERE account_user_id=?").bind(user.accountUserId).first();
            const channels = await getD1().prepare("SELECT c.id,c.slug,c.channel_type type,c.name FROM channels c JOIN channel_memberships m ON m.channel_id=c.id AND m.organization_id=c.organization_id WHERE c.organization_id='org_tngo' AND m.account_user_id=? AND m.status='active' AND m.role IN ('brand_admin','brand_editor')").bind(user.accountUserId).all();
            return { profile, displayName: user.displayName, channels: channels.results ?? [] };
        }
        if (area === 'me' && request.method === 'POST')
            return { profile: await saveSocialProfile(request, await socialJson(request)) };
        const viewer = await currentSocialProfile(request);
        if (area === 'feed' && request.method === 'GET')
            return { items: await listSocialFlares(viewer.id, { mode: url.searchParams.get('mode') ?? 'discover', before: url.searchParams.get('before') ?? undefined, beforeId: url.searchParams.get('beforeId') ?? undefined }) };
        if (area === 'bunker' && request.method === 'GET')
            return { items: await listSocialFlares(viewer.id, { mode: 'bunker' }) };
        if (area === 'profiles' && request.method === 'GET') {
            if (!target)
                return { profiles: await discoverProfiles(viewer.id, url.searchParams.get('q') ?? '', url.searchParams.get('type') ?? '', url.searchParams.get('mode') ?? 'discover') };
            const profile = await socialProfile(viewer.id, opaqueId(target));
            if(operation==='media')return socialProfileMedia(viewer.id,profile.id,url.searchParams.get('kind')??'films');
            if(operation==='connections')return socialConnections(viewer.id,profile.id,url.searchParams.get('mode')??'followers',url.searchParams.get('beforeName')??'',url.searchParams.get('beforeId')??'');
            if(operation==='flares')return {items:await listSocialFlares(viewer.id,{profile:profile.id,drafts:profile.id===viewer.id,before:url.searchParams.get('before')??undefined,beforeId:url.searchParams.get('beforeId')??undefined})};
            const nativeCourses = profile.type==='instructor'?await nativeSocialCourses(viewer.id,profile.id):null;
            const instructor = nativeCourses===null && profile.type === 'instructor' && profile.channel_slug ? await getPublishedInstructorProfile(profile.channel_slug) : null;
            return { profile, courses: nativeCourses ?? instructor?.courses ?? [], items: await listSocialFlares(viewer.id, { profile: target, drafts: target === viewer.id }) };
        }
        if (area === 'profiles' && target && write) {
            const input = await socialJson(request);
            if (operation === 'follow')
                await followProfile(viewer.id, opaqueId(target), input.on === true);
            else if (operation === 'block')
                await blockProfile(viewer.id, opaqueId(target), input.on === true);
            else
                throw new SocialError('NOT_FOUND', 404);
            return { ok: true };
        }
        if (area === 'flares' && request.method === 'GET') {
            if (!target)
                return { items: await listSocialFlares(viewer.id, { profile: viewer.id, drafts: true }) };
            return { flare: await getSocialFlare(viewer.id, opaqueId(target)) };
        }
        if (area === 'flares' && request.method === 'POST') {
            const input = await socialJson(request);
            if (target && operation === 'reaction')
                return { flare: await reactToFlare(viewer.id, opaqueId(target), String(input.action), input.on === true) };
            if (!target)
                return { flare: await saveSocialFlare(viewer.id, input) };
        }
        if (area === 'images' && request.method === 'POST' && !target) {
            await socialLimit(viewer.id, 'image', 30, 600);
            const image = sanitiseFlareWebp(await boundedBody(request, 12 * 1024 * 1024));
            const rendered=await renderSocialImage(new Blob([image.bytes.buffer as ArrayBuffer]).stream(),1080,'image/webp');
            const clean=sanitiseFlareWebp(new Uint8Array(await rendered.arrayBuffer()));
            const imageId = id(), key = `social/${viewer.id}/${imageId}.webp`;
            await getMediaBucket().put(key, clean.bytes, { httpMetadata: { contentType: 'image/webp' } });
            try {
                await getD1().prepare('INSERT INTO social_images(id,profile_id,object_key,width,height,created_at) VALUES(?,?,?,?,?,?)').bind(imageId, viewer.id, key, clean.width, clean.height, now()).run();
            }
            catch (e) {
                await getMediaBucket().delete(key);
                throw e;
            }
            return { image: { id: imageId, width: clean.width, height: clean.height, alt: '', position: 0 } };
        }
        if (area === 'reports' && request.method === 'POST'){const input=await socialJson(request);return ['story','comment'].includes(String(input.targetType))?communityReport(viewer.id,input):reportSocial(viewer.id,input);}
        throw new SocialError('NOT_FOUND', 404);
    });
}
export const GET = route;
export const POST = route;
