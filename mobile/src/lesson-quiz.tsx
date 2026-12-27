import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Action, Copy } from "./foundations.tsx";
import { colors } from "./theme.ts";
import { AppError } from "./contracts.ts";
import { Player } from "./player.tsx";
import { loadLesson } from "./learning.ts";
import { loadPreview } from "./academy-read.ts";
import { usePublicResource } from "./public-resource.ts";
import { LessonFileView } from "./lesson-files.tsx";
import { ToolError } from "./lesson-panels.tsx";
import {
  answerComplete,
  quizSubmission,
  submitAssessment,
  type Api,
  type Assessment,
  type QuizAnswer,
  type QuizQuestion,
  type QuizResult,
} from "./lesson-tools.ts";

function Checkpoint({
  api,
  courseId,
  question,
  reached,
  onReached,
  preview,
}: {
  api: Api;
  courseId: string;
  question: QuizQuestion;
  reached: boolean;
  onReached: () => void;
  preview: boolean;
}) {
  const resource = usePublicResource(
    useCallback(
      async (signal) => {
        if (!question.videoLessonId) throw new AppError("INVALID_RESPONSE");
        const data = await (preview ? loadPreview : loadLesson)(
          api,
          courseId,
          question.videoLessonId,
          signal,
        );
        if (!data.manifest) throw new AppError("INVALID_RESPONSE");
        return data.manifest;
      },
      [api, courseId, question.videoLessonId, preview],
    ),
  );
  const [failed, setFailed] = useState(false);
  const reload = () => {
    setFailed(false);
    resource.retry();
  };
  return resource.error || failed ? (
    <ToolError error={resource.error} retry={reload} label="Reload video" />
  ) : !resource.data ? (
    <ActivityIndicator accessibilityLabel="Loading video" />
  ) : (
    <Player
      key={resource.data}
      manifest={resource.data}
      portrait={false}
      lesson
      pauseRequested={reached}
      onTime={(seconds) => {
        if (seconds * 1000 >= (question.timestampMs ?? 0)) onReached();
      }}
      onPlay={() => {}}
      onEnd={() => {}}
      onFail={() => setFailed(true)}
      onFlip={() => {}}
      flipReady={false}
    />
  );
}
function QuestionInput({
  api,
  courseId,
  question: q,
  answer,
  disabled,
  onChange,
  preview,
}: {
  api: Api;
  courseId: string;
  question: QuizQuestion;
  answer?: QuizAnswer;
  disabled: boolean;
  onChange: (answer: QuizAnswer) => void;
  preview: boolean;
}) {
  const [reached, setReached] = useState(false);
  const ids = answer?.answerIds ?? [];
  if (q.kind === "tap_image") {
    const nudge = (dx: number, dy: number) => {
      const current = answer?.point ?? { x: 0.5, y: 0.5 };
      onChange({
        questionId: q.id,
        point: {
          x: Math.max(0, Math.min(1, Number((current.x + dx).toFixed(2)))),
          y: Math.max(0, Math.min(1, Number((current.y + dy).toFixed(2)))),
        },
      });
    };
    return q.imagePath ? (
      <View style={{ gap: 12 }}>
        <LessonFileView
          api={api}
          path={q.imagePath}
          title={q.title}
          imageOnly
          point={answer?.point}
          disabled={disabled}
          onPoint={(point) => onChange({ questionId: q.id, point })}
        />
        {answer?.point && (
          <Copy kind="small">{`X ${Math.round(answer.point.x * 100)}% · Y ${Math.round(answer.point.y * 100)}%`}</Copy>
        )}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Action
            label="Move point left"
            small
            secondary
            disabled={disabled}
            onPress={() => nudge(-0.05, 0)}
          />
          <Action
            label="Move point right"
            small
            secondary
            disabled={disabled}
            onPress={() => nudge(0.05, 0)}
          />
          <Action
            label="Move point up"
            small
            secondary
            disabled={disabled}
            onPress={() => nudge(0, -0.05)}
          />
          <Action
            label="Move point down"
            small
            secondary
            disabled={disabled}
            onPress={() => nudge(0, 0.05)}
          />
          <Action
            label="Reset point"
            small
            secondary
            disabled={disabled}
            onPress={() => onChange({ questionId: q.id, point: { x: 0.5, y: 0.5 } })}
          />
        </View>
      </View>
    ) : (
      <ToolError error={new AppError("UNAVAILABLE")} />
    );
  }
  if (q.kind === "ordering") {
    const order = ids.length ? ids : q.answers.map((a) => a.id);
    const move = (index: number, delta: number) => {
      const next = [...order];
      [next[index], next[index + delta]] = [next[index + delta], next[index]];
      onChange({ questionId: q.id, answerIds: next });
    };
    return (
      <View style={{ gap: 12 }}>
        {order.map((id, index) => (
          <View
            key={id}
            style={{
              padding: 16,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 12,
              gap: 10,
            }}
          >
            <Copy>{q.answers.find((a) => a.id === id)?.title}</Copy>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Action
                label="Move up"
                small
                secondary
                disabled={disabled || index === 0}
                onPress={() => move(index, -1)}
              />
              <Action
                label="Move down"
                small
                secondary
                disabled={disabled || index === order.length - 1}
                onPress={() => move(index, 1)}
              />
            </View>
          </View>
        ))}
        <Action
          label="Confirm order"
          secondary
          disabled={disabled}
          onPress={() => onChange({ questionId: q.id, answerIds: order })}
        />
      </View>
    );
  }
  const locked = disabled || (q.kind === "checkpoint" && !reached);
  return (
    <View style={{ gap: 12 }}>
      {q.kind === "checkpoint" && (
        <Checkpoint
          api={api}
          courseId={courseId}
          question={q}
          reached={reached}
          onReached={() => setReached(true)}
          preview={preview}
        />
      )}
      {q.answers.map((option) => (
        <Pressable
          key={option.id}
          accessibilityRole={q.kind === "multiple" ? "checkbox" : "radio"}
          accessibilityState={{ checked: ids.includes(option.id), disabled: locked }}
          disabled={locked}
          onPress={() =>
            onChange({
              questionId: q.id,
              answerIds:
                q.kind === "multiple"
                  ? ids.includes(option.id)
                    ? ids.filter((id) => id !== option.id)
                    : [...ids, option.id]
                  : [option.id],
            })
          }
          style={{
            borderWidth: 1,
            borderColor: ids.includes(option.id) ? colors.accent : colors.border,
            borderRadius: 12,
            padding: 16,
            backgroundColor: ids.includes(option.id) ? colors.raised : colors.page,
          }}
        >
          <Copy>{option.title}</Copy>
        </Pressable>
      ))}
    </View>
  );
}
export function LessonQuiz({
  api,
  base,
  courseId,
  assessment,
  onCompleted,
  preview = false,
}: {
  api: Api;
  base: string;
  courseId: string;
  assessment: Assessment;
  onCompleted: () => void;
  preview?: boolean;
}) {
  const [index, setIndex] = useState(0),
    [answers, setAnswers] = useState<Record<number, QuizAnswer>>({}),
    [result, setResult] = useState<QuizResult>();
  const [working, setWorking] = useState(false),
    [submitted, setSubmitted] = useState(false),
    [error, setError] = useState<unknown>();
  const pending = useRef<ReturnType<typeof quizSubmission> | null>(null),
    guard = useRef(false),
    controller = useRef<AbortController | null>(null);
  useEffect(() => {
    controller.current = new AbortController();
    return () => controller.current?.abort();
  }, []);
  const submit = async () => {
    if (guard.current || result || !controller.current) return;
    guard.current = true;
    setWorking(true);
    setError(undefined);
    try {
      // Preserve the exact revision, UUID and answer snapshot after an uncertain response.
      pending.current ??= quizSubmission(assessment, answers, randomUUID());
      setSubmitted(true);
      const outcome = await submitAssessment(api, base, pending.current, controller.current.signal);
      if (!controller.current.signal.aborted) {
        setResult(outcome);
        if (outcome.completed) onCompleted();
      }
    } catch (reason) {
      if (!controller.current.signal.aborted) setError(reason);
    } finally {
      guard.current = false;
      if (!controller.current.signal.aborted) setWorking(false);
    }
  };
  if (result)
    return (
      <View style={{ gap: 16 }} accessibilityLiveRegion="polite">
        <Copy kind="h3">{result.passed ? "Passed" : "Not passed"}</Copy>
        <Copy kind="h2">{`${result.score}%`}</Copy>
        <Copy>{`Pass mark · ${result.passMark}%`}</Copy>
        <Copy>{`Score · ${result.points} / ${result.totalPoints}`}</Copy>
        {result.pointsAwarded > 0 && <Copy>{`Points awarded · ${result.pointsAwarded}`}</Copy>}
        {result.attempts > 0 && (
          <Copy>{`Attempts · ${result.attempts}${assessment.policy.maxAttempts ? ` / ${assessment.policy.maxAttempts}` : ""}`}</Copy>
        )}
        {result.canRetry && (
          <Action
            label="Retry"
            onPress={() => {
              pending.current = null;
              setSubmitted(false);
              setResult(undefined);
              setAnswers({});
              setIndex(0);
              setError(undefined);
            }}
          />
        )}
        {!result.passed && !result.canRetry && <Copy>Attempt limit reached</Copy>}
      </View>
    );
  const question = assessment.questions[index];
  if (!question) return <ToolError error={new AppError("UNAVAILABLE")} />;
  return (
    <View style={{ gap: 20 }} testID="lesson-assessment">
      <Copy kind="small">{`${index + 1} / ${assessment.questions.length}`}</Copy>
      <Copy kind="small">{`Pass mark · ${assessment.policy.passMark}%${assessment.policy.maxAttempts ? ` · Attempt limit · ${assessment.policy.maxAttempts}` : ""}`}</Copy>
      <Copy kind="h3">{question.title}</Copy>
      <QuestionInput
        key={question.id}
        api={api}
        courseId={courseId}
        question={question}
        answer={answers[question.id]}
        disabled={working || submitted}
        preview={preview}
        onChange={(answer) => setAnswers((current) => ({ ...current, [question.id]: answer }))}
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <Action
          label="Previous"
          secondary
          small
          disabled={index === 0 || working || submitted}
          onPress={() => setIndex((value) => value - 1)}
        />
        {index < assessment.questions.length - 1 ? (
          <Action
            label="Next"
            small
            disabled={working || submitted || !answerComplete(question, answers[question.id])}
            onPress={() => setIndex((value) => value + 1)}
          />
        ) : (
          <Action
            label={submitted ? "Retry submission" : "Submit"}
            small
            disabled={
              working || assessment.questions.some((q) => !answerComplete(q, answers[q.id]))
            }
            onPress={() => void submit()}
          />
        )}
      </View>
      {!!error && <ToolError error={error} />}
    </View>
  );
}
