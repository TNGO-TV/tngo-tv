import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';
import { sanitiseStoryMp4 } from '../../lib/domain/social-mp4.ts';
import { Action, Copy, SlotMedia } from './foundations.tsx';
import { SocialInput, SocialStatus, SocialTab, useSocialMutation } from './social-screens.tsx';
import { NativeAccess } from './native-access.ts';
import { usePublicResource } from './public-resource.ts';
import { parseStoryUpload } from './story-data.ts';
import { type SocialApi } from './social-data.ts';
import { AppError, errorMessage } from './contracts.ts';
import { Player } from './player.tsx';
import { colors } from './theme.ts';

type Selected = { uri: string; bytes: Uint8Array; key: string };
export function NativeStoryComposer({ api, width, cancel, done }: { api: SocialApi; width: number; cancel: () => void; done: (id: string) => void }) {
  const access = useContext(NativeAccess), mutation = useSocialMutation();
  const [selected, setSelected] = useState<Selected>(), [story, setStory] = useState<ReturnType<typeof parseStoryUpload>>();
  const [caption, setCaption] = useState(''), [visibility, setVisibility] = useState<'public' | 'followers'>('public');
  const [picking, setPicking] = useState(false), [preview, setPreview] = useState(false), [localError, setLocalError] = useState('');
  const mounted = useRef(false), busy = useRef(false);
  useEffect(() => { mounted.current = true;return () => { mounted.current = false; }; }, []);
  const status = usePublicResource(useCallback(async signal => {
    if (!story) return null;
    return api.request('/api/social/stories/' + story.id + '/status', parseStoryUpload, { body: {}, idempotencyKey: randomUUID(), signal });
  }, [api, story]));
  const current = status.data ?? story;
  const disabled = !access || picking || mutation.blocked;
  const pick = async (camera = false) => {
    if (disabled || busy.current) return;
    busy.current = true;setPicking(true);setLocalError('');
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new AppError('FORBIDDEN');
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['videos'], allowsEditing: true, videoMaxDuration: 60, videoQuality: ImagePicker.UIImagePickerControllerQualityType.High, videoExportPreset: ImagePicker.VideoExportPreset.Passthrough, exif: false };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !mounted.current) return;
      const asset = result.assets[0], file = new File(asset.uri);
      if ((asset.fileSize ?? file.size) > 20 * 1024 * 1024) throw new AppError('INVALID_RESPONSE');
      const clean = sanitiseStoryMp4(await file.bytes());
      if (!mounted.current) return;
      setSelected({ uri: asset.uri, bytes: clean.bytes, key: randomUUID() });setStory(undefined);setPreview(false);mutation.reset();
    } catch (error) {
      if (mounted.current) setLocalError(error instanceof AppError && error.code === 'FORBIDDEN' ? errorMessage.FORBIDDEN : 'Choose a 9:16 video up to 60 seconds and 20 MB.');
    } finally { busy.current = false;if (mounted.current) setPicking(false); }
  };
  return <View style={{ padding: 20, paddingTop: 24, gap: 32 }}>
    <Copy kind="h2" style={{ color: colors.accent }}>Create Story</Copy>
    <View style={{ flexDirection: 'row', gap: 24 }}><SocialTab label="View" selected={false} onPress={cancel}/><SocialTab label="Create" selected onPress={() => {}}/></View>
    <View style={{ gap: 24 }}>
      {selected && preview ? <Player manifest={selected.uri} portrait onPlay={() => {}} onEnd={() => {}} onFail={() => setLocalError(errorMessage.UNAVAILABLE)} onFlip={() => {}} flipReady={false}/> : <SlotMedia width={width} kind="story"/>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><Action label="Trim" small raised disabled={disabled} onPress={() => void pick()}/><Action label="Record in app" small raised disabled={disabled} onPress={() => void pick(true)}/></View>
      <Action label="Upload" small raised disabled={disabled} onPress={() => void pick()}/>
      <View accessibilityRole="progressbar" accessibilityLabel="Story upload" accessibilityValue={{ min: 0, max: 100, now: current?.status === 'draft' || current?.status === 'published' ? 100 : 0 }} style={{ height: 4, backgroundColor: current?.status === 'draft' ? colors.accent : colors.border, width }}/>
      <SocialInput label="Caption" value={caption} onChange={setCaption} maxLength={2200} disabled={disabled || current?.status === 'published'}/>
      <View style={{ flexDirection: 'row', gap: 24 }}>{(['public', 'followers'] as const).map(value => <SocialTab key={value} label={value === 'public' ? 'Public' : 'Followers'} selected={visibility === value} onPress={() => { if (!disabled && current?.status !== 'published') setVisibility(value); }}/>)}</View>
      <View style={{ flexDirection: 'row', gap: 8 }}><Action label="Cancel" small raised onPress={cancel}/><Action label="Preview" small raised disabled={disabled || !selected} onPress={() => setPreview(!preview)}/></View>
      {!!story && <SocialStatus resource={status}/>}
      {current?.status === 'processing' && <><Copy kind="small">Processing</Copy><Action label="Refresh" small raised disabled={disabled} onPress={status.retry}/></>}
      {current?.status === 'error' && <Copy>Story unavailable. Select the video again.</Copy>}
      <Action label="Publish Story" small disabled={disabled || !selected || current?.status === 'processing' || current?.status === 'error'} onPress={() => void mutation.run(async signal => {
        let ready = current;
        if (!ready) {
          const uploaded = await api.request('/api/social/stories', parseStoryUpload, { body: selected!.bytes, idempotencyKey: selected!.key, signal });
          if (signal.aborted) return;
          setStory(uploaded);ready = uploaded;
        }
        if (ready.status !== 'draft') return;
        const published = await api.request('/api/social/stories/' + ready.id + '/publish', parseStoryUpload, { body: { caption, visibility }, idempotencyKey: selected!.key, signal });
        if (!signal.aborted && published.status === 'published') done(published.id);
      })}/>
      {!!localError && <Copy>{localError}</Copy>}
      {!!mutation.error && <><Copy>{mutation.error instanceof AppError ? errorMessage[mutation.error.code] : errorMessage.UNAVAILABLE}</Copy><Action label="Retry" small secondary onPress={mutation.reset}/></>}
    </View>
  </View>;
}
