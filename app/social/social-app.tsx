'use client';
import Link from 'next/link';
import { SOCIAL_COMMUNITY_ENABLED } from '../../lib/domain/social-features';
import { useEffect, useRef, useState } from 'react';
import type { SocialFlare, SocialProfile } from '../../lib/domain/social';
import { REPORT_REASONS } from '../../lib/domain/social';
import { CourseFilmRow, type FilmTileCourse } from '../academy/_ui/media';
import { StoriesRow, StoryViewer } from './story-screens';
import { StoryComposer } from './story-composer';
import { FlareComposer } from './flare-composer';
import { CommentsScreen, NotificationsScreen, OnboardingScreen, SettingsScreen } from './community-screens';
function SocialLink(props:React.ComponentProps<typeof Link>){const href=typeof props.href==='string'?props.href:'';if(!SOCIAL_COMMUNITY_ENABLED&&(href.startsWith('/social/comments/')||href==='/social/notifications'))return <span className={props.className} aria-disabled="true">{props.children}</span>;return <Link {...props}/>;}
export async function socialApi(path: string, body?: unknown) { const response = await fetch('/api/social/' + path, { method: body === undefined ? 'GET' : 'POST', headers: body === undefined ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' }); const data = await response.json() as {
    error?: string;
    flare: SocialFlare;
    profile: SocialProfile;
}; if (!response.ok)
    throw new Error(data.error ?? 'SOCIAL_UNAVAILABLE'); return data; }
export function useSocialData(path: string) { const [data, setData] = useState<Record<string, unknown> | null>(null), [error, setError] = useState(''), [version, setVersion] = useState(0); useEffect(() => { const controller = new AbortController(); let active = true; fetch('/api/social/' + path, { signal: controller.signal, cache: 'no-store' }).then(async (r) => { const value = await r.json() as Record<string, unknown>; if (!r.ok)
    throw new Error(String(value.error)); if (active) {
    setData(value);
    setError('');
} }).catch(e => { if (active)
    setError(e.message); }); return () => { active = false; controller.abort(); setData(null); }; }, [path, version]); return { data, error, reload: () => setVersion(v => v + 1) }; }
export function SocialModal({ title, children, close }: {
    title: string;
    children: React.ReactNode;
    close: () => void;
}) { const ref = useRef<HTMLDialogElement>(null); useEffect(() => { ref.current?.showModal(); }, []); return <dialog ref={ref} className="socialModal" onCancel={close} aria-label={title}><h2>{title}</h2>{children}<button className="socialPill outline" onClick={close}>Cancel</button></dialog>; }
export function ReportButton({ type, id }: {
    type: string;
    id: string;
}) { const [open, setOpen] = useState(false), [reason, setReason] = useState<string>(REPORT_REASONS[0]), [details, setDetails] = useState(''), [reported, setReported] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false); return <><button className="socialPill outline" onClick={() => setOpen(true)}>{reported ? 'Reported' : 'Report'}</button>{open && <SocialModal title={'Report ' + type} close={() => setOpen(false)}>{reported ? <p role="status">Reported</p> : <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(''); try {
    await socialApi('reports', { targetType: type, targetId: id, reason, details });
    setReported(true);
}
catch (e) {
    setError((e as Error).message);
}
finally {
    setBusy(false);
} }}><fieldset><legend>Reason</legend>{REPORT_REASONS.map(r => <label key={r} className="socialReason"><input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)}/>{r}</label>)}</fieldset><label>Details<textarea maxLength={2000} value={details} onChange={e => setDetails(e.target.value)}/></label><button disabled={busy} className="socialPill primary">Submit</button>{error && <p role="alert">{error}</p>}</form>}</SocialModal>}</>; }
export function FlareCard({ flare, onChange, detail = false }: {
    flare: SocialFlare;
    onChange?: (f: SocialFlare) => void;
    detail?: boolean;
}) {
    const [current, setCurrent] = useState(flare), [share, setShare] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false), [copied, setCopied] = useState(false);
    const act = async (action: string, on: boolean) => { setBusy(true); setError(''); try {
        const { flare: updated } = await socialApi('flares/' + current.id + '/reaction', { action, on });
        setCurrent(updated);
        onChange?.(updated);
        return true;
    }
    catch (e) {
        setError((e as Error).message);
        return false;
    }
    finally {
        setBusy(false);
    } };
    return <article className="socialFlare"><header className="socialIdentity"><SocialLink href={'/social/profiles/' + current.profile_id}>{current.name}</SocialLink>{current.verified === 1 && <span className="socialVerified" aria-label="Verified">✓</span>}<time dateTime={current.created_at}>{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(current.created_at))}</time></header><div className="socialPictures">{current.images.map((im, i) => <SocialLink key={im.id} href={detail ? '#flare-actions' : '/social/flares/' + current.id} aria-label="Open Flare"><picture><source type="image/avif" srcSet={[360, 720, 1080].map(w => `/api/social/images/${im.id}?width=${w} ${w}w`).join(',')}/><img src={'/api/social/images/' + im.id + '?width=720'} srcSet={[360, 720, 1080].map(w => `/api/social/images/${im.id}?width=${w} ${w}w`).join(',')} sizes="(max-width:767px) calc(100vw - 40px), (max-width:1919px) 44vw, 44vw" width={im.width} height={im.height} alt={im.alt} loading={i === 0 && detail ? 'eager' : 'lazy'} decoding="async"/></picture></SocialLink>)}</div>{current.caption && <p className="socialCaption">{current.caption}</p>}<div className="socialActions" id={detail ? 'flare-actions' : undefined}>{(['hit', 'miss'] as const).map(k => <button disabled={busy} key={k} aria-pressed={current.mine === k} className="socialPill" onClick={() => act(k, current.mine !== k)}>{k === 'hit' ? 'Hit' : 'Miss'} {current[k] || ''}</button>)}<SocialLink className="socialPill" href={'/social/comments/' + current.id}>Reply</SocialLink><button className="socialPill" onClick={() => setShare(true)}>Flip {current.flip || ''}</button><button disabled={busy} className="socialPill" aria-pressed={!!current.saved} onClick={() => act('bunker', !current.saved)}>Bunker</button><ReportButton type="flare" id={current.id}/></div>{current.status === 'draft' && <SocialLink href={'/social/create?draft=' + current.id}>Edit draft</SocialLink>}{error && <p role="alert">{error}</p>}{share && <SocialModal title="Flip" close={() => setShare(false)}><button disabled={busy} className="socialPill primary" onClick={async () => { if (await act('flip', !current.flipped))
        setShare(false); }}>{current.flipped ? 'Remove Flip' : 'Flip to my feed'}</button><button className="socialPill" disabled>Send in a message</button><button className="socialPill" onClick={async () => { try {
        await navigator.clipboard.writeText(new URL('/social/flares/' + current.id, location.origin).href);
        setCopied(true);
    }
    catch {
        setError('COPY_LINK_UNAVAILABLE');
    } }}>{copied ? 'Copied' : 'Copy link'}</button></SocialModal>}</article>;
}
export function SocialEmptyTile({ shape = 'flare' }: { shape?: 'flare' | 'story' | 'film' }) { return <div className={'socialEmptyTile ' + shape} aria-hidden="true"><img src="/branding/tngo-icon.png" alt="" width="32" height="32"/></div>; }
export function SocialList({ items }: {
    items: SocialFlare[];
}) { return items.length ? <div className="socialFeed">{items.map(f => <FlareCard key={f.id + f.version} flare={f}/>)}</div> : <div className="socialFeed socialEmptyFeed">{[0,1,2].map(n => <SocialEmptyTile key={n}/>)}</div>; }
export function FollowRow({ profile, reload }: {
    profile: SocialProfile & {
        following?: number;
    };
    reload: () => void;
}) { const [busy, setBusy] = useState(false), [error, setError] = useState(''); return <article className="socialPerson"><SocialLink href={'/social/profiles/' + profile.id}><strong>{profile.name}</strong><small>{profile.type}</small></SocialLink><button disabled={busy} className="socialPill" aria-pressed={!!profile.following} onClick={async () => { setBusy(true); try {
    await socialApi('profiles/' + profile.id + '/follow', { on: !profile.following });
    reload();
}
catch (e) {
    setError((e as Error).message);
}
finally {
    setBusy(false);
} }}>{profile.following ? 'Following' : 'Follow'}</button><ReportButton type="profile" id={profile.id}/>{error && <p role="alert">{error}</p>}</article>; }
function ProfileSetup({ reload, profile, channels = [] }: {
    reload: () => void;
    profile?: SocialProfile | null;
    channels?: Array<{
        id: string;
        name: string;
        type: string;
    }>;
}) { const [name, setName] = useState(profile?.name ?? ''), [bio, setBio] = useState(profile?.bio ?? ''), [error, setError] = useState(''), [channelId, setChannelId] = useState(profile?.channel_id ?? ''); return <form className="socialForm" onSubmit={async (e) => { e.preventDefault(); try {
    await socialApi('me', { name, bio, channelId: channelId || undefined });
    if (!profile) { location.assign('/social/onboarding'); return; }
    reload();
}
catch (e) {
    setError((e as Error).message);
} }}><>{channels.length > 0 && <label>Channel<select value={channelId} onChange={e => setChannelId(e.target.value)}><option value="">Viewer</option>{channels.map(c => <option key={c.id} value={c.id}>{c.name} · {c.type}</option>)}</select></label>}</><label>Name<input autoComplete="nickname" required maxLength={80} value={name} onChange={e => setName(e.target.value)}/></label><label>Bio<textarea maxLength={500} value={bio} onChange={e => setBio(e.target.value)}/></label><button className="socialPill primary">Save profile</button>{error && <p role="alert">{error}</p>}</form>; }
function Discover() { const [q, setQ] = useState(''), [type, setType] = useState(''), [mode, setMode] = useState('discover'), { data, error, reload } = useSocialData('profiles?q=' + encodeURIComponent(q) + '&type=' + type + '&mode=' + mode); return <><h1>Follow &amp; Discover</h1><div className="socialTabs">{['discover', 'following', 'followers'].map(m => <button className={mode === m ? 'active' : ''} onClick={() => setMode(m)} key={m}>{m[0].toUpperCase() + m.slice(1)}</button>)}</div><label>Search<input type="search" value={q} maxLength={100} onChange={e => setQ(e.target.value)}/></label><div className="socialTabs">{['', 'viewer', 'creator', 'brand', 'instructor'].map(t => <button className={type === t ? 'active' : ''} key={t} onClick={() => setType(t)}>{t ? t[0].toUpperCase() + t.slice(1) + 's' : 'All'}</button>)}</div><DataState error={error} data={data} retry={reload}/>{data && <div className="socialPeople">{(data.profiles as SocialProfile[]).map(p => <FollowRow key={p.id} profile={p} reload={reload}/>)}</div>}</>; }
function ProfileView({ id, me }: {
    id: string;
    me: SocialProfile;
}) { const { data, error, reload } = useSocialData('profiles/' + id), p = data?.profile as SocialProfile & {
    following?: number;
} | undefined; return <><h1>Profile</h1><DataState error={error} data={data} retry={reload}/>{p && <><div className="socialTabs"><span className="active">{p.type[0].toUpperCase() + p.type.slice(1)}</span></div><div className="socialIdentity"><strong>{p.name}</strong>{p.verified === 1 && <span className="socialVerified">✓ Verified</span>}</div>{p.id !== me.id && <><FollowRow profile={p} reload={reload}/><button className="socialPill outline" onClick={async () => { await socialApi('profiles/' + p.id + '/block', { on: true }); location.assign('/social'); }}>Block</button></>}{p.bio && <p>{p.bio}</p>}{p.channel_slug && p.type !== 'viewer' && <SocialLink className="socialPill" href={(p.type === 'brand' ? '/brands/' : p.type === 'instructor' ? '/instructors/' : '/creators/') + p.channel_slug}>{p.type === 'brand' ? 'Visit brand channel' : p.type === 'creator' ? 'Visit channel' : 'Courses'}</SocialLink>}{p.id === me.id && <div className="socialActions"><SocialLink className="socialPill" href="/social/settings">Settings</SocialLink>{!p.onboarded&&<SocialLink className="socialPill" href="/social/onboarding">Pick interests</SocialLink>}</div>}{p.id === me.id && <details><summary>Edit profile</summary><ProfileSetup profile={p} reload={reload}/></details>}<>{p.type === 'instructor' && (data!.courses as FilmTileCourse[]).length > 0 && <section className="socialCourses"><h2>Courses</h2><CourseFilmRow courses={data!.courses as FilmTileCourse[]} min={0}/></section>}</><SocialList items={data!.items as SocialFlare[]}/></>}</>; }
function Feed({ mode = 'discover', bunker = false }: { mode?: string; bunker?: boolean; }) {
    const [selected, setSelected] = useState(mode), [extra, setExtra] = useState<SocialFlare[]>([]), [more, setMore] = useState(true), [busy, setBusy] = useState(false), [failure, setFailure] = useState('');
    const endpoint = bunker ? 'bunker' : 'feed?mode=' + selected;
    const { data, error, reload } = useSocialData(endpoint);
    const first = (data?.items ?? []) as SocialFlare[], items = [...first, ...extra.filter(item => !first.some(existing => existing.id === item.id))];
    const loadMore = async () => {
        const last = items.at(-1); if (!last || busy) return;
        setBusy(true); setFailure('');
        try {
            const response = await fetch('/api/social/' + endpoint + '&before=' + encodeURIComponent(last.created_at) + '&beforeId=' + encodeURIComponent(last.id), { cache: 'no-store' });
            const result = await response.json() as { items: SocialFlare[]; error?: string };
            if (!response.ok) throw new Error(result.error);
            setExtra(old => [...old, ...result.items.filter(item => !old.some(existing => existing.id === item.id))]);
            setMore(result.items.length === 24);
        } catch (e) { setFailure((e as Error).message); } finally { setBusy(false); }
    };
    return <><div className="socialTitle"><h1>{bunker ? 'Bunker' : 'Feed'}</h1>{!bunker && <SocialLink className="socialPill primary" href="/social/create">New Flare</SocialLink>}</div>{!bunker && <div className="socialTabs">{['following', 'discover'].map(t => <button key={t} onClick={() => { setSelected(t); setExtra([]); setMore(true); }} className={selected === t ? 'active' : ''}>{t === 'following' ? 'Following' : 'Discover'}</button>)}</div>}<StoriesRow mode={bunker ? 'bunker' : selected}/><DataState error={error} data={data} retry={reload}/>{data && <><h2>Flares</h2><SocialList items={items}/></>}{!bunker && first.length === 24 && more && <button className="socialPill" disabled={busy} onClick={loadMore}>More</button>}{failure && <p role="alert">{failure}</p>}</>;
}
function FlareView({ id }: {
    id: string;
}) { const { data, error, reload } = useSocialData('flares/' + id); return <><h1>Flares</h1><DataState error={error} data={data} retry={reload}/>{data && <div className="socialDetail"><FlareCard flare={data.flare as SocialFlare} detail/></div>}</>; }
export function DataState({ error, data, retry }: {
    error: string;
    data: unknown;
    retry: () => void;
}) { return error ? <div role="alert"><p>{error === 'SIGN_IN_REQUIRED' ? 'Sign in' : error.replaceAll('_', ' ')}</p>{error === 'SIGN_IN_REQUIRED' ? <SocialLink className="socialPill primary" href="/sign-in?return_to=%2Fsocial">Sign in</SocialLink> : <button className="socialPill" onClick={retry}>Retry</button>}</div> : !data ? <div className="socialLoading" role="status" aria-label="Loading"><progress /></div> : null; }
export function SocialApp({ path }: {
    path: string[];
}) {
    const { data, error, reload } = useSocialData('me'), me = data?.profile as SocialProfile | null | undefined, [page, target] = path;
    const active = page === 'discover' ? 'Discover' : page === 'notifications' ? 'Notifications' : page === 'bunker' ? 'Bunker' : ['profiles', 'settings'].includes(page) ? 'Profile' : 'Feed';
    const links = [['Feed', '/social', 'home'], ['Discover', '/social/discover', 'search'], ['New Flare', '/social/create', 'add'], ['Notifications', '/social/notifications', 'notifications'], ['Profile', me ? '/social/profiles/' + me.id : '/social/profile', 'account']];
    useEffect(() => { const listener = (e: KeyboardEvent) => { if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) || innerWidth < 1920 || ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName))
        return; const focused = document.activeElement; if (focused?.closest('dialog'))
        return; const items = Array.from(document.querySelectorAll<HTMLElement>('.socialShell a[href],.socialShell button:not(:disabled)')).filter(el => el.offsetParent !== null); const index = items.indexOf(focused as HTMLElement); const next = items[index + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1)]; if (next) {
        e.preventDefault();
        next.focus();
    } }; addEventListener('keydown', listener); return () => removeEventListener('keydown', listener); }, []);
    const status = error === 'PROFILE_REQUIRED' || data && !me;
    return <div className="socialShell"><header className="socialHeader"><SocialLink href="/" aria-label="TNGO TV"><img src="/tngo-logo.png" width="80" height="60" alt="TNGO"/></SocialLink><nav aria-label="Social">{[['Feed', '/social'], ['Discover', '/social/discover'], ['Notifications', '/social/notifications'], ['Bunker', '/social/bunker'], ['Profile', me ? '/social/profiles/' + me.id : '/social/profile']].map(([label, href]) => <SocialLink className={active === label ? 'active' : ''} href={href} key={label}>{label}</SocialLink>)}</nav><SocialLink className="socialPill outline tvLink" href="/">TNGO TV</SocialLink><SocialLink className="socialPill primary newFlareLink" href="/social/create">New Flare</SocialLink><SocialLink className="socialPhoneSearch" href="/social/discover" aria-label="Search">⌕</SocialLink></header><main className="socialMain"><DataState error={error} data={data} retry={reload}/>{status ? <><h1>Profile</h1><ProfileSetup reload={reload} channels={data?.channels as Array<{
        id: string;
        name: string;
        type: string;
    }>}/></> : me ? (!page ? <Feed /> : page === 'create' ? <FlareComposer /> : page === 'discover' ? <Discover /> : page === 'profiles' && target ? <ProfileView id={target} me={me}/> : page === 'profile' ? <ProfileView id={me.id} me={me}/> : page === 'flares' && target ? <FlareView id={target}/> : page === 'stories' && target === 'create' ? <StoryComposer/> : page === 'stories' && !target ? <><h1>Stories</h1><StoriesRow/></> : page === 'stories' && target ? <StoryViewer key={target} id={target} me={me}/> : page === 'notifications' ? <NotificationsScreen/> : page === 'settings' ? <SettingsScreen/> : page === 'onboarding' ? <OnboardingScreen/> : page === 'comments' && target ? <CommentsScreen targetId={target} type={path[2] === 'story' ? 'story' : 'flare'} me={me}/> : page === 'bunker' ? <Feed bunker/> : <p>Not found</p>) : null}</main><nav className="socialBottom" aria-label="Social phone navigation">{links.map(([label, href, icon]) => <SocialLink key={label} className={(page === 'create' ? label === 'New Flare' : label === active) ? 'active' : ''} href={href}><span aria-hidden="true" className={icon === 'add' ? 'socialAdd' : ''}>{icon === 'add' ? '+' : icon === 'home' ? '⌂' : icon === 'search' ? '⌕' : icon === 'notifications' ? '▤' : '♙'}</span>{label}</SocialLink>)}</nav></div>;
}
