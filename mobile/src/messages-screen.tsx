import React, { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { Action, Copy, SlotMedia, FoundationIcon } from './foundations.tsx';
import { SocialInput, SocialStatus, SocialTab, ReportButton, useSocialMutation } from './social-screens.tsx';
import { usePublicResource } from './public-resource.ts';
import { parseSocialMe, parseSocialFeed, socialId, socialOK, type SocialApi } from './social-data.ts';
import { parseMessageHistory, parseMessageInbox, parseMessageSent } from './messages-data.ts';
import { colors } from './theme.ts';
import { SocialImage } from './social-media.tsx';
import { AppError, errorMessage } from './contracts.ts';

export function MessagesScreen({ api, width, peerId, sharedFlareId, open, profile, flare }: {
  api: SocialApi; width: number; peerId?: string; sharedFlareId?: string;
  open: (peer?: string, sharedFlareId?: string) => void; profile: (id: string) => void; flare: (id: string) => void;
}) {
  const inbox = usePublicResource(useCallback(signal => api.request('/api/social/messages', parseMessageInbox, { signal }), [api]));
  const me = usePublicResource(useCallback(signal => api.request('/api/social/me', parseSocialMe, { signal }), [api]));
  const [before, setBefore] = useState<number>();
  const history = usePublicResource(useCallback(async signal => {
    if (!peerId) return null;
    const path = '/api/social/messages/' + socialId(peerId);
    const readPath = path + (before ? '?before=' + before : '');
    const data = await api.request(readPath, parseMessageHistory, { signal });
    const last = data.items.at(-1);
    if (!signal.aborted && last) await api.request(path + '/read', socialOK, { body: { throughSequence: last.sequence }, idempotencyKey: randomUUID(), signal });
    return data;
  }, [api, peerId, before]));
  const published = usePublicResource(useCallback(signal => api.request('/api/social/flares', parseSocialFeed, { signal }), [api]));
  const [search, setSearch] = useState(''), [tab, setTab] = useState('All'), [creating, setCreating] = useState(false);
  const [body, setBody] = useState(''), [shareId, setShareId] = useState(sharedFlareId), [attaching, setAttaching] = useState(false);
  const pending = useRef<{ id: string; body: string; flareId: string | null } | null>(null), mutation = useSocialMutation();
  const rows = creating ? inbox.data?.contacts.map(peer => ({ peer, preview: peer.type, unread: 0, messageId: undefined as string | undefined })) ?? [] : inbox.data?.conversations ?? [];
  const available = (published.data ?? []).filter(item => item.status === 'published');
  const visible = rows.filter(row => row.peer.name.toLowerCase().includes(search.toLowerCase()) && (tab !== 'Unread' || row.unread > 0));
  return <View style={{ padding: 20, paddingTop: 24, gap: 32, width: width + 40 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 24 }}><Copy kind="h2" style={{ color: colors.accent }}>Messages</Copy><Action label={peerId ? 'Back' : creating ? 'Back' : 'New message'} small raised={!!peerId} onPress={() => peerId ? open() : setCreating(!creating)}/></View>
    {!peerId ? <><View style={{ flexDirection: 'row', gap: 24 }}>{['All', 'Unread', 'Requests'].map(name => <SocialTab key={name} label={name} selected={tab === name} onPress={() => setTab(name)}/>)}</View><SocialInput label="Search" value={search} onChange={setSearch} maxLength={100}/><SocialStatus resource={inbox}/>{visible.length && tab !== 'Requests' ? visible.map(row => <View key={row.peer.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, backgroundColor: colors.panel }}><FoundationIcon name="Account"/><View style={{ flex: 1, gap: 4 }}><Copy kind="title" style={{ lineHeight: 23 }}>{row.peer.name}</Copy><Copy kind="small" muted style={{ lineHeight: 20 }}>{row.preview || row.peer.type}{row.unread ? ' · ' + row.unread : ''}</Copy></View><Action label="Open" small raised onPress={() => open(row.peer.id, shareId)}/><ReportButton api={api} type={row.messageId ? "message" : "profile"} id={row.messageId ?? row.peer.id}/></View>) : [0, 1, 2, 3, 4, 5].map(n => <View key={n} style={{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, backgroundColor: colors.panel }}><FoundationIcon name="Account"/><View style={{ flex: 1, gap: 4 }}><Copy kind="title" style={{ lineHeight: 23 }}>Title</Copy><Copy kind="small" muted style={{ lineHeight: 20 }}>Label</Copy></View><Action label="Open" small raised disabled dimDisabled={false} onPress={() => {}}/><Action label="Report" small secondary disabled dimDisabled={false} onPress={() => {}}/></View>)}</> : <>
      <SocialStatus resource={history}/>{history.data && <><View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><FoundationIcon name="Account"/><View><Copy kind="title">{history.data.profile.name}</Copy><Copy kind="small" muted>{history.data.profile.type}</Copy></View></View><View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}><Action label="Profile" small raised onPress={() => profile(peerId)}/><Action label={history.data.muted ? 'Unmute' : 'Mute'} small raised disabled={mutation.blocked} onPress={() => void mutation.run(async signal => { await api.request('/api/social/messages/' + peerId + '/mute', socialOK, { body: { muted: !history.data?.muted }, idempotencyKey: randomUUID(), signal });if (!signal.aborted) history.retry(); })}/><Action label="Block" small raised disabled={mutation.blocked} onPress={() => void mutation.run(async signal => { await api.request('/api/social/profiles/' + peerId + '/block', socialOK, { body: { on: true }, idempotencyKey: randomUUID(), signal });if (!signal.aborted) open(); })}/></View>
      {(history.data.next != null || before) && <View style={{ flexDirection: 'row', gap: 8 }}>{history.data.next != null && <Action label="Earlier messages" small raised onPress={() => setBefore(history.data!.next!)}/>} {!!before && <Action label="Latest messages" small raised onPress={() => setBefore(undefined)}/>}</View>}
      {history.data.items.length ? history.data.items.map(message => <View key={message.id} style={{ gap: 8, alignItems: message.senderId === me.data?.id ? 'flex-end' : 'flex-start' }}><View style={{ minHeight: 72, padding: 12, width: width * .78, justifyContent: 'center', backgroundColor: colors.placeholder }}>{!!message.body && <Copy kind="small">{message.body}</Copy>}{message.sharedFlare && (message.flare ? <><Action label="Flare" small raised onPress={() => flare(message.flare!.id)}/>{message.flare.images[0] && <SocialImage api={api} image={message.flare.images[0]} width={Math.min(108, width * .6)}/>}</> : <Copy kind="small" muted>Flare unavailable</Copy>)}</View><ReportButton api={api} type="message" id={message.id}/></View>) : [0, 1, 2, 3].map(n => <View key={n} style={{ gap: 8, alignItems: n % 2 ? 'flex-end' : 'flex-start' }}><View style={{ minHeight: 72, padding: 12, width: width * .78, justifyContent: 'center', backgroundColor: colors.placeholder }}><Copy kind="small" muted>Message · 3 lines</Copy></View><Action label="Report" small secondary disabled dimDisabled={false} onPress={() => {}}/></View>)}
      <SocialInput label="Message" value={body} onChange={setBody} maxLength={2000}/><Action label="Attach" small raised onPress={() => setAttaching(!attaching)}/>{shareId && <Action label="Remove Flare" small secondary onPress={() => setShareId(undefined)}/>} {attaching && <View style={{ gap: 12 }}><Copy kind="title">Flares</Copy>{available.length ? available.map(item => <Action key={item.id} label={item.caption || 'Flare'} small raised onPress={() => { setShareId(item.id);setAttaching(false); }}/>) : <SlotMedia width={Math.min(108, width)} kind="flare"/>}</View>}
      <Action label="Send" small disabled={mutation.blocked || (!body.trim() && !shareId)} onPress={() => void mutation.run(async signal => { const previous = pending.current;if (!previous || previous.body !== body.trim() || previous.flareId !== (shareId ?? null)) pending.current = { id: randomUUID(), body: body.trim(), flareId: shareId ?? null };const input = pending.current!;await api.request('/api/social/messages/' + peerId, parseMessageSent, { body: input, idempotencyKey: input.id, signal });if (!signal.aborted) { pending.current = null;setBody('');setShareId(undefined);setBefore(undefined);history.retry();inbox.retry(); } })}/></>}
      {!!mutation.error && <><Copy>{mutation.error instanceof AppError ? errorMessage[mutation.error.code] : errorMessage.UNAVAILABLE}</Copy><Action label="Retry" small secondary onPress={mutation.reset}/></>}
    </>}
  </View>;
}
