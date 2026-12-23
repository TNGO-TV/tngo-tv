"use client";
import { useRef, useState } from "react";
import { CourseVideo } from "../../course-video";
import {
  quizAnswerComplete,
  type QuizAnswer,
  type QuizDefinition,
  type QuizQuestion,
  type QuizResult,
} from "../../../../lib/domain/academy-assessment";
import { Glyph } from "../../../ui/glyph";

type Props = {
  assessment: QuizDefinition | null;
  endpoint: string;
  onPassed: () => void;
  preview?: boolean;
};
export function LessonQuiz({ assessment, endpoint, onPassed, preview = false }: Props) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, QuizAnswer>>({});
  const [result, setResult] = useState<QuizResult | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  // Retain the exact submission after an unknown network outcome. Only explicit
  // retry after a confirmed result starts a fresh attempt/key.
  const pending = useRef<{ requestKey: string; revision: string; answers: QuizAnswer[] } | null>(
    null,
  );
  if (!assessment) return <p role="status">This quiz is unavailable right now.</p>;
  const question = assessment.questions[index];
  async function submit() {
    if (!assessment || working) return;
    setWorking(true);
    setSubmitted(true);
    setError("");
    pending.current ??= {
      requestKey: crypto.randomUUID(),
      revision: assessment.revision,
      answers: assessment.questions.map((q) => answers[q.id]),
    };
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(pending.current),
      });
      const outcome = (await response.json()) as QuizResult & { message?: string };
      if (!response.ok) throw new Error(outcome.message || "Assessment unavailable.");
      setResult(outcome);
      if (outcome.passed) onPassed();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Submit failed");
    } finally {
      setWorking(false);
    }
  }
  if (result)
    return (
      <section className="acQuizResult">
        <h2>{result.passed ? "Passed" : "Not passed"}</h2>
        <strong>{result.score}%</strong>
        <p>Pass mark · {result.passMark}%</p>
        <p>
          Score · {result.points} / {result.totalPoints}
        </p>
        {result.pointsAwarded > 0 && <p>Points awarded · {result.pointsAwarded}</p>}
        {result.attempts > 0 && (
          <p>
            Attempts · {result.attempts}
            {assessment.policy.maxAttempts > 0 ? ` / ${assessment.policy.maxAttempts}` : ""}
          </p>
        )}
        {result.canRetry && (
          <button
            onClick={() => {
              pending.current = null;
              setSubmitted(false);
              setResult(null);
              setAnswers({});
              setIndex(0);
            }}
          >
            Retry
          </button>
        )}
        {!result.passed && !result.canRetry && <p role="status">Attempt limit reached</p>}
      </section>
    );
  if (!question)
    return preview ? <p role="status">No questions are available for this preview.</p> : null;
  return (
    <section className="acQuiz">
      <p>
        {index + 1} / {assessment.questions.length}
      </p>
      <p>
        Pass mark · {assessment.policy.passMark}%
        {assessment.policy.maxAttempts > 0
          ? ` · Attempt limit · ${assessment.policy.maxAttempts}`
          : ""}
      </p>
      <h2>{question.title}</h2>
      <QuestionInput
        key={question.id}
        question={question}
        answer={answers[question.id]}
        disabled={working || submitted}
        onChange={(answer) => setAnswers((current) => ({ ...current, [question.id]: answer }))}
      />
      <div className="acPlayerControls">
        <button
          disabled={index === 0 || working || submitted}
          onClick={() => setIndex((value) => value - 1)}
        >
          Previous
        </button>
        {index < assessment.questions.length - 1 ? (
          <button
            disabled={!quizAnswerComplete(question, answers[question.id]) || working || submitted}
            onClick={() => setIndex((value) => value + 1)}
          >
            Next
          </button>
        ) : preview ? (
          <p>Enrol in the course to submit your answers.</p>
        ) : (
          <button
            disabled={
              working || assessment.questions.some((q) => !quizAnswerComplete(q, answers[q.id]))
            }
            onClick={() => void submit()}
          >
            {submitted ? "Retry submission" : "Submit"}
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
function QuestionInput({
  question: q,
  answer,
  disabled,
  onChange,
}: {
  question: QuizQuestion;
  answer?: QuizAnswer;
  disabled: boolean;
  onChange: (answer: QuizAnswer) => void;
}) {
  const [checkpointReached, setCheckpointReached] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const ids = answer?.answerIds ?? [];
  if (q.kind === "tap_image")
    return (
      <fieldset disabled={disabled}>
        <legend>Choose a point on the image</legend>
        {q.imageUrl && (
          <div className="acQuizImage">
            <button
              type="button"
              aria-label="Select image point"
              disabled={!imageReady || disabled}
              onClick={(event) => {
                if (event.detail === 0) {
                  onChange({ questionId: q.id, point: answer?.point ?? { x: 0.5, y: 0.5 } });
                  return;
                }
                const box = event.currentTarget.getBoundingClientRect();
                onChange({
                  questionId: q.id,
                  point: {
                    x: Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)),
                    y: Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)),
                  },
                });
              }}
              onKeyDown={(event) => {
                const move = {
                  ArrowLeft: [-0.01, 0],
                  ArrowRight: [0.01, 0],
                  ArrowUp: [0, -0.01],
                  ArrowDown: [0, 0.01],
                }[event.key];
                if (!move) return;
                event.preventDefault();
                const point = answer?.point ?? { x: 0.5, y: 0.5 };
                onChange({
                  questionId: q.id,
                  point: {
                    x: Math.max(0, Math.min(1, point.x + move[0])),
                    y: Math.max(0, Math.min(1, point.y + move[1])),
                  },
                });
              }}
            >
              <img
                src={q.imageUrl}
                alt={q.title}
                onLoad={() => setImageReady(true)}
                onError={() => setImageReady(false)}
              />
              {answer?.point && (
                <span
                  aria-hidden="true"
                  style={{ left: `${answer.point.x * 100}%`, top: `${answer.point.y * 100}%` }}
                >
                  +
                </span>
              )}
            </button>
          </div>
        )}
        {answer?.point && (
          <output aria-live="polite">
            X {Math.round(answer.point.x * 100)}% · Y {Math.round(answer.point.y * 100)}%
          </output>
        )}
      </fieldset>
    );
  if (q.kind === "ordering") {
    const order = ids.length ? ids : q.answers.map((a) => a.id);
    const move = (index: number, delta: number) => {
      const next = [...order];
      [next[index], next[index + delta]] = [next[index + delta], next[index]];
      onChange({ questionId: q.id, answerIds: next });
    };
    return (
      <fieldset disabled={disabled}>
        <legend>Put the steps in order</legend>
        <ol className="acQuizOrder">
          {order.map((id, index) => (
            <li key={id}>
              <span>{q.answers.find((a) => a.id === id)?.title}</span>
              <button
                type="button"
                aria-label={`Move step ${index + 1} up`}
                disabled={index === 0 || disabled}
                onClick={() => move(index, -1)}
              >
                <Glyph name="up" />
              </button>
              <button
                type="button"
                aria-label={`Move step ${index + 1} down`}
                disabled={index === order.length - 1 || disabled}
                onClick={() => move(index, 1)}
              >
                <Glyph name="down" />
              </button>
            </li>
          ))}
        </ol>
        <button type="button" onClick={() => onChange({ questionId: q.id, answerIds: order })}>
          Confirm order
        </button>
      </fieldset>
    );
  }
  return (
    <>
      {q.kind === "checkpoint" && q.videoEndpoint && (
        <CourseVideo
          key={q.id}
          title={q.title}
          endpoint={q.videoEndpoint}
          pauseRequested={checkpointReached}
          onTimeChange={(seconds) => {
            if (seconds * 1000 >= (q.timestampMs ?? 0)) setCheckpointReached(true);
          }}
        />
      )}
      <fieldset
        disabled={disabled || (q.kind === "checkpoint" && !checkpointReached)}
        aria-label={q.title}
      >
        {q.answers.map((a) => (
          <label key={a.id}>
            <input
              type={q.kind === "multiple" ? "checkbox" : "radio"}
              name={`question-${q.id}`}
              checked={ids.includes(a.id)}
              onChange={() =>
                onChange({
                  questionId: q.id,
                  answerIds:
                    q.kind === "multiple"
                      ? ids.includes(a.id)
                        ? ids.filter((id) => id !== a.id)
                        : [...ids, a.id]
                      : [a.id],
                })
              }
            />
            {a.title}
          </label>
        ))}
      </fieldset>
    </>
  );
}
