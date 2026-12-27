import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Action, Copy, type } from "./foundations.tsx";
import { colors } from "./theme.ts";
import { AppError, errorMessage } from "./contracts.ts";
import { useResource } from "./screen-data.ts";
import {
  LESSON_NOTE_MAX_BYTES,
  parseCues,
  parseForum,
  parseNotes,
  postQuestion,
  saveAnnotation,
  timeLabel,
  utf8ByteLength,
  type Api,
  type Note,
  type Resource,
} from "./lesson-tools.ts";
import { LessonFileView } from "./lesson-files.tsx";

export function ToolError({
  error,
  retry,
  label = "Reload",
}: {
  error: unknown;
  retry?: () => void;
  label?: string;
}) {
  return (
    <View style={{ gap: 12 }} accessibilityLiveRegion="polite">
      <Copy>{error instanceof AppError ? errorMessage[error.code] : errorMessage.UNAVAILABLE}</Copy>
      {retry && <Action label={label} secondary onPress={retry} />}
    </View>
  );
}
export function LessonInput({
  label,
  value,
  onChange,
  multiline = false,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  disabled?: boolean;
}) {
  return (
    <TextInput
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={colors.muted}
      value={value}
      onChangeText={onChange}
      multiline={multiline}
      editable={!disabled}
      maxLength={multiline ? 10000 : 500}
      style={{
        ...type.body,
        color: colors.text,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 12,
        paddingHorizontal: 16,
        paddingVertical: 12,
        minHeight: multiline ? 100 : 48,
        textAlignVertical: "top",
      }}
    />
  );
}
export function NotesPanel({
  api,
  base,
  seconds,
  seek,
  video,
}: {
  api: Api;
  base: string;
  seconds: number;
  seek: (seconds: number) => void;
  video: boolean;
}) {
  const [saved, setSaved] = useState<Note[]>(),
    [body, setBody] = useState(""),
    [editing, setEditing] = useState<Note>();
  const [conflictRemote, setConflictRemote] = useState<Note | null>(null);
  const [error, setError] = useState<unknown>(),
    [pending, setPending] = useState(false),
    [reloadRequired, setReloadRequired] = useState(false);
  const guard = useRef(false),
    request = useRef<Note | null>(null),
    controller = useRef<AbortController | null>(null);
  useEffect(() => {
    controller.current = new AbortController();
    return () => controller.current?.abort();
  }, []);
  // Reconcile only after the server read completes; uncertain local edits survive
  // while the request is pending or the screen is in the background.
  const resource = useResource(
    useCallback(
      async (signal) => {
        const notes = await api.request(`${base}/notes`, parseNotes, { signal });
        if (!signal.aborted) {
          setReloadRequired(false);
          if (request.current) {
            const pendingDraft = request.current;
            const confirmed = notes.find((note) => note.id === pendingDraft.id);
            if (confirmed) {
              if (pendingDraft.kind === "note" && confirmed.body !== pendingDraft.body) {
                // Keep the learner's local draft separate from the newer remote revision.
                setEditing(confirmed);
                setConflictRemote(confirmed);
              } else {
                setConflictRemote(null);
                setEditing(confirmed.kind === "note" ? confirmed : undefined);
                setBody(confirmed.body);
              }
            }
            request.current = null;
          }
        }
        return notes;
      },
      [api, base],
    ),
  );
  const bodyBytes = utf8ByteLength(body.trim());
  const overBudget = bodyBytes > LESSON_NOTE_MAX_BYTES;
  const save = async (kind: Note["kind"], overrideTarget?: Note) => {
    const target = overrideTarget ?? editing;
    if (
      guard.current ||
      (!overrideTarget && reloadRequired) ||
      !resource.data ||
      !controller.current ||
      (kind === "note" && (!body.trim() || overBudget))
    )
      return;
    guard.current = true;
    setPending(true);
    setError(undefined);
    setConflictRemote(null);
    const note: Note = {
      id: target?.id ?? randomUUID(),
      kind: target?.kind ?? kind,
      timestampMs:
        target?.timestampMs ?? Math.min(86400000, Math.max(0, Math.round(seconds * 1000))),
      body: kind === "bookmark" ? "" : body.trim(),
      version: target?.version ?? 0,
    };
    request.current = note;
    try {
      const notes = await saveAnnotation(api, base, note, controller.current.signal);
      if (!controller.current.signal.aborted) {
        setSaved(notes);
        setBody("");
        setEditing(undefined);
        setConflictRemote(null);
        setReloadRequired(false);
        request.current = null;
      }
    } catch (reason) {
      if (!controller.current.signal.aborted) {
        setError(reason);
        setReloadRequired(true);
      }
    } finally {
      guard.current = false;
      if (!controller.current.signal.aborted) setPending(false);
    }
  };
  const reload = () => {
    setSaved(undefined);
    setError(undefined);
    setReloadRequired(true);
    resource.retry();
  };
  return (
    <View style={{ gap: 16 }} testID="lesson-notes">
      {resource.error ? (
        <ToolError error={resource.error} retry={reload} label="Reload notes" />
      ) : !resource.data ? (
        <ActivityIndicator accessibilityLabel="Loading notes" />
      ) : (
        <>
          <Copy kind="small">{timeLabel((editing?.timestampMs ?? seconds * 1000) / 1000)}</Copy>
          <LessonInput
            label="My notes"
            value={body}
            onChange={setBody}
            multiline
            disabled={pending || reloadRequired}
          />
          {overBudget && (
            <Copy kind="small">{`Note exceeds the ${LESSON_NOTE_MAX_BYTES.toLocaleString()} byte UTF-8 limit (${bodyBytes.toLocaleString()} bytes).`}</Copy>
          )}
          {conflictRemote && (
            <View
              style={{
                gap: 10,
                padding: 14,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: colors.border,
              }}
              accessibilityLiveRegion="polite"
            >
              <Copy kind="small">
                A newer version of this note was saved elsewhere. Your draft is still here.
              </Copy>
              <Copy kind="small">{conflictRemote.body}</Copy>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                <Action
                  label="Keep my draft"
                  small
                  disabled={pending || !body.trim() || overBudget}
                  onPress={() => void save("note", conflictRemote)}
                />
                <Action
                  label="Use server version"
                  small
                  secondary
                  disabled={pending}
                  onPress={() => {
                    setBody(conflictRemote.body);
                    setEditing(conflictRemote.kind === "note" ? conflictRemote : undefined);
                    setConflictRemote(null);
                    setReloadRequired(false);
                  }}
                />
              </View>
            </View>
          )}
          <Action
            label={editing ? "Save changes" : "Save note"}
            disabled={!body.trim() || overBudget || pending || reloadRequired}
            onPress={() => void save("note")}
          />
          {video && !editing && (
            <Action
              label="Bookmark"
              secondary
              disabled={pending || reloadRequired}
              onPress={() => void save("bookmark")}
            />
          )}
          {editing && (
            <Action
              label="Cancel"
              secondary
              disabled={pending}
              onPress={() => {
                setEditing(undefined);
                setConflictRemote(null);
                setBody("");
              }}
            />
          )}
          {!!error && <ToolError error={error} retry={reload} label="Reload notes" />}
          {(saved ?? resource.data).map((note) => (
            <View
              key={note.id}
              style={{ backgroundColor: colors.panel, padding: 18, borderRadius: 12, gap: 8 }}
            >
              <Pressable
                disabled={!video}
                accessibilityRole="button"
                accessibilityLabel={`Jump to ${timeLabel(note.timestampMs / 1000)}`}
                onPress={() => seek(note.timestampMs / 1000)}
              >
                <Copy kind="small" style={{ color: colors.accent }}>
                  {timeLabel(note.timestampMs / 1000)}
                </Copy>
              </Pressable>
              {note.kind === "bookmark" ? (
                <Copy kind="small">Bookmark</Copy>
              ) : (
                <Copy>{note.body}</Copy>
              )}
              {note.kind === "note" && (
                <Action
                  label="Edit note"
                  secondary
                  small
                  disabled={pending || reloadRequired}
                  onPress={() => {
                    setEditing(note);
                    setConflictRemote(null);
                    setBody(note.body);
                  }}
                />
              )}
            </View>
          ))}
        </>
      )}
    </View>
  );
}
export function TranscriptPanel({
  api,
  base,
  seconds,
  seek,
}: {
  api: Api;
  base: string;
  seconds: number;
  seek: (seconds: number) => void;
}) {
  const resource = useResource(
    useCallback((signal) => api.request(`${base}/captions`, parseCues, { signal }), [api, base]),
  );
  const [query, setQuery] = useState("");
  return (
    <View style={{ gap: 12 }} testID="lesson-transcript">
      {resource.error ? (
        <ToolError error={resource.error} retry={resource.retry} label="Reload transcript" />
      ) : !resource.data ? (
        <ActivityIndicator accessibilityLabel="Loading transcript" />
      ) : (
        resource.data.length > 0 && (
          <>
            <LessonInput label="Search transcript" value={query} onChange={setQuery} />
            {resource.data
              .filter((cue) => cue.text.toLowerCase().includes(query.toLowerCase()))
              .map((cue, index) => (
                <Pressable
                  key={`${cue.start}-${index}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${timeLabel(cue.start)} ${cue.text}`}
                  onPress={() => seek(cue.start)}
                  style={{
                    flexDirection: "row",
                    gap: 14,
                    padding: 12,
                    paddingVertical: 8,
                    borderRadius: 8,
                    backgroundColor:
                      seconds >= cue.start && seconds < cue.end ? colors.raised : colors.page,
                  }}
                >
                  <Copy kind="small" style={{ color: colors.accent }}>
                    {timeLabel(cue.start)}
                  </Copy>
                  <Copy style={{ flex: 1 }}>{cue.text}</Copy>
                </Pressable>
              ))}
          </>
        )
      )}
    </View>
  );
}
export function ForumPanel({ api, base, seconds }: { api: Api; base: string; seconds: number }) {
  const resource = useResource(
    useCallback((signal) => api.request(`${base}/forum`, parseForum, { signal }), [api, base]),
  );
  const [confirmed, setConfirmed] = useState<ReturnType<typeof parseForum>>(),
    [question, setQuestion] = useState(""),
    [pending, setPending] = useState(false),
    [error, setError] = useState<unknown>();
  const guard = useRef(false),
    controller = useRef<AbortController | null>(null),
    pendingQuestionKey = useRef<string | null>(null);
  useEffect(() => {
    controller.current = new AbortController();
    return () => controller.current?.abort();
  }, []);
  const questionBytes = utf8ByteLength(question.trim());
  const questionOverBudget = questionBytes > LESSON_NOTE_MAX_BYTES;
  const post = async () => {
    if (
      guard.current ||
      !question.trim() ||
      questionOverBudget ||
      !controller.current ||
      !resource.data?.available
    )
      return;
    guard.current = true;
    setPending(true);
    setError(undefined);
    const requestKey = pendingQuestionKey.current ?? randomUUID();
    pendingQuestionKey.current = requestKey;
    try {
      const result = await postQuestion(
        api,
        base,
        question,
        Math.min(86400000, Math.max(0, Math.round(seconds * 1000))),
        requestKey,
        controller.current.signal,
      );
      if (!controller.current.signal.aborted) {
        setConfirmed(result);
        if (result.submitted) {
          pendingQuestionKey.current = null;
          setQuestion("");
        }
      }
    } catch (reason) {
      if (!controller.current.signal.aborted) setError(reason);
    } finally {
      guard.current = false;
      if (!controller.current.signal.aborted) setPending(false);
    }
  };
  const forum = confirmed ?? resource.data;
  return (
    <View style={{ gap: 16 }} testID="lesson-forum">
      {resource.error ? (
        <ToolError error={resource.error} retry={resource.retry} label="Reload Q&A" />
      ) : !forum ? (
        <ActivityIndicator accessibilityLabel="Loading Q&A" />
      ) : !forum.available ? (
        <Copy>Q&A is not available for this lesson.</Copy>
      ) : (
        <>
          <Copy kind="small">{timeLabel(seconds)}</Copy>
          <LessonInput
            label="Ask the instructor"
            value={question}
            onChange={(next) => {
              setQuestion(next);
              setError(undefined);
              pendingQuestionKey.current = null;
            }}
            multiline
            disabled={pending}
          />
          {questionOverBudget && (
            <Copy kind="small">{`Question exceeds the ${LESSON_NOTE_MAX_BYTES.toLocaleString()} byte UTF-8 limit (${questionBytes.toLocaleString()} bytes).`}</Copy>
          )}
          <Action
            label={error ? "Retry post" : "Post"}
            disabled={pending || !question.trim() || questionOverBudget}
            onPress={() => void post()}
          />
          {forum.submitted && <Copy kind="small">Submitted</Copy>}
          {!!error && <ToolError error={error} retry={() => void post()} label="Retry post" />}
          {forum.posts.map((post) => (
            <View
              key={post.id}
              style={{ backgroundColor: colors.panel, padding: 18, borderRadius: 12, gap: 8 }}
            >
              <Copy kind="title">{post.title}</Copy>
              <Copy>{post.text}</Copy>
            </View>
          ))}
        </>
      )}
    </View>
  );
}
export function ResourcesPanel({ api, resources }: { api: Api; resources: Resource[] }) {
  const [selected, setSelected] = useState<number | string>(),
    [error, setError] = useState<unknown>();
  return (
    <View style={{ gap: 10 }} testID="lesson-resources">
      {resources.map((resource) => (
        <View
          key={resource.id}
          style={{
            gap: 14,
            borderWidth: 1,
            borderColor: colors.border,
            paddingHorizontal: 18,
            paddingVertical: 14,
            borderRadius: 12,
          }}
        >
          <Copy kind="title">{resource.name}</Copy>
          {resource.file ? (
            selected === resource.id ? (
              <LessonFileView api={api} path={resource.href} title={resource.name} />
            ) : (
              <Action label="Open" secondary small onPress={() => setSelected(resource.id)} />
            )
          ) : (
            <Action
              label="Open"
              secondary
              small
              onPress={() => {
                void Linking.openURL(resource.href).catch(() =>
                  setError(new AppError("UNAVAILABLE")),
                );
              }}
            />
          )}
        </View>
      ))}
      {!!error && <ToolError error={error} />}
    </View>
  );
}
