import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Platform, Pressable, View } from "react-native";
import { Directory, File, Paths } from "expo-file-system";
import { isAvailableAsync, shareAsync } from "expo-sharing";
import { randomUUID } from "expo-crypto";
import { fetchLessonFile, type Api } from "./lesson-tools.ts";
import type { LessonFile } from "./transport.ts";
import { Action, Copy } from "./foundations.tsx";
import { AppError, errorMessage } from "./contracts.ts";
import { colors } from "./theme.ts";

let initialized = false;
/** Only this App's temporary lesson directory; no offline rights or persistent library. */
export function initializeLessonFiles() {
  if (Platform.OS === "web" || initialized) return;
  const directory = new Directory(Paths.cache, "tngo-lesson-transient");
  if (directory.exists) directory.delete();
  directory.create(); initialized = true;
}
export type LocalFile = { uri: string; mime: string; dispose: () => void };
export function temporaryFile(data: LessonFile): LocalFile {
  if (Platform.OS === "web") {
    const uri = URL.createObjectURL(new Blob([new Uint8Array(data.bytes)], { type: data.mime }));
    return { uri, mime: data.mime, dispose: () => URL.revokeObjectURL(uri) };
  }
  initializeLessonFiles();
  const suffix = data.mime === "application/pdf" ? ".pdf" : data.mime === "image/png" ? ".png" : data.mime === "image/jpeg" ? ".jpg" : data.mime === "image/webp" ? ".webp" : ".bin";
  const file = new File(Paths.cache, "tngo-lesson-transient", randomUUID() + suffix);
  try { file.create(); file.write(data.bytes); }
  catch (error) { if (file.exists) file.delete(); throw error; }
  return { uri: file.uri, mime: data.mime, dispose: () => { if (file.exists) file.delete(); } };
}
type LessonFileProps = {
  api: Api; path: string; title: string; imageOnly?: boolean;
  point?: { x: number; y: number }; onPoint?: (point: { x: number; y: number }) => void; disabled?: boolean;
};
export function LessonFileView(props: LessonFileProps) {
  const [attempt, setAttempt] = useState(0);
  const [source, setSource] = useState({ api: props.api, revision: 0 });
  if (source.api !== props.api) setSource({ api: props.api, revision: source.revision + 1 });
  return <LessonFileContent key={`${source.revision}:${props.path}:${props.imageOnly ?? false}:${attempt}`} {...props} reload={() => setAttempt(value => value + 1)} />;
}
function LessonFileContent({ api, path, title, imageOnly = false, point, onPoint, disabled = false, reload }: LessonFileProps & { reload: () => void }) {
  const [file, setFile] = useState<LocalFile>(), [error, setError] = useState<unknown>();
  const [ratio, setRatio] = useState<number>(), [sharing, setSharing] = useState(false);
  const busy = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController(); let local: LocalFile | undefined;
    void fetchLessonFile(api, path, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      if (imageOnly && !data.mime.startsWith("image/")) throw new AppError("INVALID_RESPONSE");
      local = temporaryFile(data); setFile(local);
      if (data.mime.startsWith("image/")) Image.getSize(local.uri, (width, height) => {
        if (!controller.signal.aborted && width > 0 && height > 0) setRatio(width / height);
      }, () => { if (!controller.signal.aborted) setError(new AppError("INVALID_RESPONSE")); });
    }).catch((reason) => { if (!controller.signal.aborted) setError(reason); });
    return () => { controller.abort(); local?.dispose(); };
  }, [api, path, imageOnly]);
  const share = async () => {
    if (!file || busy.current) return;
    busy.current = true; setSharing(true);
    try {
      if (Platform.OS === "web") {
        const a = document.createElement("a"); a.href = file.uri; a.download = title; a.rel = "noopener"; a.click();
      } else {
        if (!await isAvailableAsync()) throw new AppError("UNAVAILABLE");
        await shareAsync(file.uri, { mimeType: file.mime, dialogTitle: title });
      }
    } catch { if (mounted.current) setError(new AppError("UNAVAILABLE")); }
    finally { busy.current = false; if (mounted.current) setSharing(false); }
  };
  return <View style={{ gap: 12 }} testID="lesson-file">
    {error ? <><Copy>{error instanceof AppError ? errorMessage[error.code] : errorMessage.UNAVAILABLE}</Copy><Action label="Reload file" secondary onPress={reload} /></> : !file ? <ActivityIndicator accessibilityLabel="Loading file" /> : <>
      {file.mime.startsWith("image/") && ratio && <Pressable disabled={!onPoint || disabled} accessibilityRole={onPoint ? "button" : "image"} accessibilityLabel={onPoint ? "Select image point" : title}
        onPress={(event) => { if (!onPoint) return; const { locationX, locationY } = event.nativeEvent; event.currentTarget.measure((_x, _y, width, height) => { if (mounted.current && width > 0 && height > 0) onPoint({ x: Math.max(0, Math.min(1, locationX / width)), y: Math.max(0, Math.min(1, locationY / height)) }); }); }}
        style={{ width: "100%", aspectRatio: ratio }}>
        <Image source={{ uri: file.uri }} accessibilityLabel={title} style={{ width: "100%", height: "100%" }} resizeMode="contain" />
        {point && <View style={{ position: "absolute", left: `${point.x * 100}%`, top: `${point.y * 100}%`, width: 12, height: 12, borderRadius: 6, backgroundColor: colors.accent, transform: [{ translateX: -6 }, { translateY: -6 }] }} />}
      </Pressable>}
      {file.mime === "application/pdf" && Platform.OS === "web" && <iframe title={title} src={file.uri} style={{ width: "100%", height: 500, border: 0 }} />}
      {!imageOnly && <Action label={file.mime === "application/pdf" ? "Open document" : "Download"} secondary disabled={sharing} onPress={() => void share()} />}
    </>}
  </View>;
}
