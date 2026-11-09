import React, { useLayoutEffect, useMemo, useState } from 'react';
import { PanResponder, View, type LayoutChangeEvent } from 'react-native';
import { VideoView, type VideoPlayer } from 'expo-video';
import { storyPlacement, type StoryEdit } from '../../lib/domain/story-edit.ts';
import { Copy } from './foundations.tsx';
import { colors } from './theme.ts';

/** A 9:16 box that shows only the Story window of the source (the source is never re-encoded). */
type Drag = (dx: number, dy: number, width: number, height: number) => void;
/** Pan handling outside React state: the latest handler and box size are synced after render. */
function dragGesture() {
  let drag: Drag | undefined, box = { width: 0, height: 0 }, last = { x: 0, y: 0 };
  const responder = PanResponder.create({
    onStartShouldSetPanResponder: () => !!drag,
    onMoveShouldSetPanResponder: () => !!drag,
    onPanResponderGrant: () => { last = { x: 0, y: 0 }; },
    onPanResponderMove: (_event, state) => { drag?.(state.dx - last.x, state.dy - last.y, box.width, box.height);last = { x: state.dx, y: state.dy }; },
  });
  return { responder, sync(next: Drag | undefined, size: { width: number; height: number }) { drag = next;box = size; } };
}
/** A 9:16 box that shows only the Story window of the source (the source is never re-encoded). */
export function StoryWindow({ player, edit, label, onDrag, children }: { player: VideoPlayer; edit: StoryEdit | null; label: string; onDrag?: Drag; children?: React.ReactNode }) {
  const [size, setSize] = useState({ width: 0, height: 0 }), gesture = useMemo(() => dragGesture(), []), place = storyPlacement(edit);
  useLayoutEffect(() => gesture.sync(onDrag, size), [gesture, onDrag, size]);
  return <View accessibilityLabel={label} onLayout={(event: LayoutChangeEvent) => setSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}
    style={{ width: '100%', aspectRatio: 9 / 16, overflow: 'hidden', borderRadius: 10, backgroundColor: colors.deep }} {...(onDrag ? gesture.responder.panHandlers : {})}>
    {size.width > 0 && <VideoView player={player} nativeControls={false} contentFit="fill" allowsPictureInPicture={false}
      style={{ position: 'absolute', left: place.left * size.width, top: place.top * size.height, width: place.width * size.width, height: place.height * size.height }}/>}
    {children}
  </View>;
}

/** A labelled range from the frame's inputs (Start, End, Position, Zoom): drag along it, or use
 * the screen reader's adjust actions. */
type Range = { width: number; value: number; min: number; max: number; step: number; disabled: boolean; onChange: (value: number) => void };
function rangeGesture() {
  let range: Range = { width: 0, value: 0, min: 0, max: 1, step: 1, disabled: true, onChange: () => undefined }, origin = 0;
  const clamp = (n: number) => Math.max(range.min, Math.min(range.max, Math.round(n / range.step) * range.step));
  const responder = PanResponder.create({
    onStartShouldSetPanResponder: () => !range.disabled,
    onMoveShouldSetPanResponder: () => !range.disabled,
    onPanResponderGrant: event => { if (!range.width) return;origin = clamp(range.min + (event.nativeEvent.locationX / range.width) * (range.max - range.min));range.onChange(origin); },
    onPanResponderMove: (_event, gesture) => { if (range.width) range.onChange(clamp(origin + (gesture.dx / range.width) * (range.max - range.min))); },
  });
  return { responder, clamp, sync(next: Range) { range = next; } };
}
/** A labelled range from the frame's inputs (Start, End, Position, Zoom): drag along it, or use
 * the screen reader's adjust actions. */
export function StoryRange({ label, value, min, max, step, text, disabled = false, onChange }: { label: string; value: number; min: number; max: number; step: number; text: string; disabled?: boolean; onChange: (value: number) => void }) {
  const [width, setWidth] = useState(0), gesture = useMemo(() => rangeGesture(), []);
  useLayoutEffect(() => gesture.sync({ width, value, min, max, step, disabled, onChange }), [gesture, width, value, min, max, step, disabled, onChange]);
  const fraction = max > min ? (value - min) / (max - min) : 0;
  return <View accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text }} accessibilityState={{ disabled }}
    accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
    onAccessibilityAction={event => { if (!disabled) onChange(Math.max(min, Math.min(max, value + (event.nativeEvent.actionName === 'increment' ? step : -step)))); }}
    style={{ minHeight: 48, borderRadius: 8, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 13, justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}
    onLayout={event => setWidth(event.nativeEvent.layout.width - 26)} {...gesture.responder.panHandlers}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Copy kind="small">{label}</Copy><Copy kind="small">{text}</Copy></View>
    <View style={{ height: 3, marginTop: 6, backgroundColor: colors.border }}><View style={{ height: 3, width: `${Math.max(0, Math.min(1, fraction)) * 100}%`, backgroundColor: colors.accent }}/></View>
  </View>;
}

/** Seek a native player (kept out of render so React never sees the mutation). */
export function seekPlayer(player: VideoPlayer, seconds: number) { player.currentTime = seconds; }
export const mmss = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
