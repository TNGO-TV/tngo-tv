import { AppError, parsePercent } from "./contracts.ts";
import type { Account, Course, Film, Lesson, MobileAPI } from "./contracts.ts";
export const fixtureAccounts: Account[] = [
  { id: "fixture-a", displayName: "Demo learner A" },
  { id: "fixture-b", displayName: "Demo learner B" },
];
export const films: Film[] = [
  {
    id: "system-test",
    title: "Player connection check",
    description:
      "Bundled synthetic test video. This is not a published TNGO film.",
    kind: "fixture",
    captions: "en",
  },
];
/** Memory only; dispose on account changes. No customer data or disk persistence. */
export function fixtureAPI(
  account: Account | null,
  connected: () => boolean,
): MobileAPI {
  let percent = 0;
  const check = (signal?: AbortSignal, privateData = false) => {
    if (signal?.aborted) throw new AppError("CANCELLED");
    if (!connected()) throw new AppError("OFFLINE");
    if (privateData && !account) throw new AppError("AUTH_REQUIRED");
  };
  const course = (): Course => ({
    id: "demo-course",
    title: "Using the TNGO player",
    lessonId: "demo-lesson",
    percent,
    completed: percent === 100,
  });
  return {
    async catalogue(signal) {
      check(signal);
      return films;
    },
    async library(signal) {
      check(signal, true);
      return account?.id === "fixture-a" ? [course()] : [];
    },
    async lesson(courseId, lessonId, signal): Promise<Lesson> {
      check(signal, true);
      if (account?.id !== "fixture-a") throw new AppError("FORBIDDEN");
      if (courseId !== "demo-course" || lessonId !== "demo-lesson")
        throw new AppError("NOT_FOUND");
      return {
        id: lessonId,
        courseId,
        title: "Player controls",
        body: "Demo lesson: use Play to start the test clip, pause before leaving, and turn English captions on or off. This fixture contains no firearms instruction.",
      };
    },
    async progress(courseId, value, signal) {
      check(signal, true);
      if (account?.id !== "fixture-a") throw new AppError("FORBIDDEN");
      if (courseId !== "demo-course") throw new AppError("NOT_FOUND");
      percent = parsePercent(value);
      return course();
    },
  };
}
