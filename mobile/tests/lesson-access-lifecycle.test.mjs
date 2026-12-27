import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { createPublishedRead } from "../src/published-read.ts";
import { loadLesson } from "../src/learning.ts";
import { createTransport } from "../src/transport.ts";
import { AppError } from "../src/contracts.ts";
import { lessonBase, quizSubmission, answerComplete } from "../src/lesson-tools.ts";

// Production functions with a controlled hook scheduler. This checks lifecycle
// and pending request identity, not native layout or provider acceptance.
async function source(file, dependencies, names) {
  const text = await readFile(new URL(`../src/${file}`, import.meta.url), "utf8");
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = tree.statements
    .filter(
      (node) =>
        !ts.isImportDeclaration(node) &&
        (!names || (ts.isFunctionDeclaration(node) && names.includes(node.name?.text))),
    )
    .map((node) => node.getFullText(tree))
    .join("\n");
  const key = `__lesson_test_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = dependencies;
  const exports =
    names?.filter((name) => !new RegExp(`export function ${name}\\b`).test(body)) ?? [];
  const code = ts.transpileModule(
    `const {${Object.keys(dependencies).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}\n${exports.length ? `export {${exports.join(",")}};` : ""}`,
    {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React,
        jsxFactory: "h",
        jsxFragmentFactory: "Fragment",
      },
    },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
function hooks() {
  let cursor = 0,
    effects = [];
  const slots = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const api = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial;
      return [
        slots[i],
        (value) => {
          slots[i] = typeof value === "function" ? value(slots[i]) : value;
        },
      ];
    },
    useRef(initial) {
      const i = cursor++;
      return (slots[i] ??= { current: initial });
    },
    useMemo(fn, deps) {
      const i = cursor++;
      if (!same(slots[i]?.deps, deps)) slots[i] = { deps, value: fn() };
      return slots[i].value;
    },
    useCallback(fn, deps) {
      return api.useMemo(() => fn, deps);
    },
    useEffect(fn, deps) {
      const i = cursor++;
      if (!same(slots[i]?.deps, deps)) {
        effects.push(() => {
          slots[i]?.cleanup?.();
          slots[i] = { deps, cleanup: fn() };
        });
      }
    },
    useSyncExternalStore(_subscribe, snapshot) {
      return snapshot();
    },
  };
  return {
    ...api,
    render(fn, props) {
      cursor = 0;
      const result = fn(props);
      const pending = effects;
      effects = [];
      pending.forEach((effect) => effect());
      return result;
    },
  };
}
const h = (type, props, ...children) => ({ type, props: props ?? {}, children });
const all = (node) =>
  !node || typeof node !== "object"
    ? []
    : Array.isArray(node)
      ? node.flatMap(all)
      : [node, ...all(node.children)];
const find = (tree, predicate) => all(tree).find(predicate);
const settle = () => new Promise(setImmediate);
const assessment = {
  revision: "a".repeat(64),
  policy: { passMark: 80, maxAttempts: 3 },
  questions: [
    { id: 1, title: "Safe direction", kind: "single", answers: [{ id: 1, title: "Downrange" }] },
  ],
};
const lesson = {
  id: "lesson_00000000-0000-4000-8000-000000000102",
  title: "Range lesson",
  description: "",
  type: "quiz",
  available: true,
  playable: false,
  completed: false,
};
const initial = {
  course: {
    id: "course_00000000-0000-4000-8000-000000000001",
    title: "Range course",
    modules: [{ id: "module_1", title: "Safety", lessons: [lesson] }],
    enrollment: { id: "enrollment_1", status: "active", percent: 0 },
  },
  lesson,
  manifest: null,
};
const payload = () => ({
  course: {
    ...initial.course,
    modules: [
      {
        id: "module_1",
        title: "Safety",
        lessons: [
          {
            id: lesson.id,
            title: lesson.title,
            lessonType: lesson.type,
            progress: { status: "not_started" },
          },
        ],
      },
    ],
  },
  enrollment: { id: "enrollment_1", status: "active", progressPercent: 0 },
});
async function screen(type = "quiz", currentState = "active") {
  const scheduler = hooks();
  let focus,
    listener,
    delayed = false,
    status = 200,
    changedType = false;
  const calls = [],
    releases = [],
    completions = [];
  const api = createTransport(
    "https://tngo.tv",
    async () => "local-session-fixture",
    async (url, options) => {
      calls.push({ path: url.pathname, method: options.method, signal: options.signal });
      const data = payload();
      data.course.modules[0].lessons[0].lessonType = type;
      if (changedType) data.course.modules[0].lessons[0].lessonType = "article";
      const response = Response.json(status === 200 ? data : { error: "NOT_FOUND" }, { status });
      if (delayed) return new Promise((resolve) => releases.push(() => resolve(response)));
      return response;
    },
  );
  const { usePublicResource } = await source("public-resource.ts", {
    ...scheduler,
    createPublishedRead,
    useFocusEffect: (fn) => {
      focus = fn;
    },
    AppState: {
      currentState,
      addEventListener: (_name, fn) => {
        listener = fn;
        return {
          remove: () => {
            listener = undefined;
          },
        };
      },
    },
  });
  const content = { data: { article: null, resources: [], chapters: [], assessment }, retry() {} };
  const { LessonBody } = await source(
    "learning-screens.tsx",
    {
      ...scheduler,
      h,
      Fragment: "Fragment",
      usePublicResource,
      useResource: () => content,
      loadLesson,
      lessonBase,
      AppError,
      completeLesson: (...args) => new Promise((resolve) => completions.push({ args, resolve })),
      colors: {},
      useThemeColors: () => ({}),
      ThemeModeContext: { Provider: "ThemeProvider" },
      LessonPlaybackAccess: { Provider: "AccessProvider" },
      View: "View",
      Pressable: "Pressable",
      Copy: "Copy",
      Action: "Action",
      ActivityIndicator: "ActivityIndicator",
      ScrollView: "ScrollView",
      Player: "Player",
      LessonQuiz: "LessonQuiz",
      NotesPanel: "NotesPanel",
      TranscriptPanel: "TranscriptPanel",
      ResourcesPanel: "ResourcesPanel",
      ForumPanel: "ForumPanel",
      CourseContent: "CourseContent",
      ToolError: "ToolError",
      Failure: "Failure",
      LessonFileView: "LessonFileView",
    },
    ["LessonBody"],
  );
  const props = {
    api,
    data: { ...initial, lesson: { ...initial.lesson, type } },
    onLesson() {},
    back() {},
    reload() {
      throw new Error("Must not unmount/reload editable lesson");
    },
  };
  const render = () => scheduler.render(LessonBody, props);
  render();
  return {
    api,
    calls,
    releases,
    completions,
    render,
    focus: () => {
      assert.equal(
        typeof focus,
        "function",
        "lesson must subscribe to focus-aware access validation",
      );
      return focus();
    },
    state: (value) => listener?.(value),
    withdraw: () => {
      status = 404;
    },
    changeType: () => {
      changedType = true;
    },
    delay: (value) => {
      delayed = value;
    },
  };
}
function access(tree) {
  return find(tree, (node) => node.props.testID === "lesson-access-content");
}
function quiz(tree) {
  return find(tree, (node) => node.type === "LessonQuiz");
}

test("lesson gate conceals pending reads and withdrawal without unmounting the assessment", async () => {
  const ui = await screen();
  let tree = ui.render();
  const original = quiz(tree);
  assert.equal(access(tree)?.props.style.display, "none");
  const leave = ui.focus();
  await settle();
  tree = ui.render();
  assert.equal(access(tree).props.style.display, "flex");
  ui.state("background");
  tree = ui.render();
  assert.equal(access(tree).props.style.display, "none");
  assert.equal(access(tree).props.pointerEvents, "none");
  assert.equal(access(tree).props.importantForAccessibility, "no-hide-descendants");
  assert.equal(quiz(tree).props.assessment, original.props.assessment);
  assert.equal(quiz(tree).props.key, original.props.key);
  const count = ui.calls.length;
  quiz(tree).props.onCompleted();
  await settle();
  assert.equal(
    ui.calls.length,
    count,
    "background write completion cannot start authorization or reopen content",
  );
  ui.withdraw();
  ui.state("active");
  await settle();
  tree = ui.render();
  assert.equal(access(tree).props.style.display, "none");
  assert.ok(find(tree, (node) => node.type === "Failure"));
  assert.equal(quiz(tree).props.assessment, original.props.assessment);
  assert.ok(ui.calls.every((call) => call.method === "GET"));
  leave();
  ui.api.clear();
});
test("older delayed successful authorization cannot reopen a newer denied lesson", async () => {
  const ui = await screen();
  ui.delay(true);
  const leave = ui.focus();
  await settle();
  ui.state("background");
  assert.equal(ui.calls[0].signal.aborted, true);
  ui.delay(false);
  ui.withdraw();
  ui.state("active");
  await settle();
  assert.equal(access(ui.render()).props.style.display, "none");
  ui.releases[0]();
  await settle();
  assert.equal(access(ui.render()).props.style.display, "none");
  leave();
  ui.api.clear();
});
test("fresh authorization reopens retained editing state, while changed lesson type stays closed", async () => {
  const ui = await screen();
  const leave = ui.focus();
  await settle();
  const original = quiz(ui.render());
  ui.state("background");
  ui.delay(true);
  ui.state("active");
  await settle();
  assert.equal(access(ui.render()).props.style.display, "none");
  ui.releases[0]();
  await settle();
  const reopened = ui.render();
  assert.equal(access(reopened).props.style.display, "flex");
  assert.equal(quiz(reopened).props.assessment, original.props.assessment);
  ui.state("background");
  ui.delay(false);
  ui.changeType();
  ui.state("active");
  await settle();
  assert.equal(access(ui.render()).props.style.display, "none");
  leave();
  ui.api.clear();
});
test("pending quiz retains revision, answers and UUID through access suspension and manual retry", async () => {
  const ui = await screen();
  const leave = ui.focus();
  await settle();
  const scheduler = hooks();
  const submissions = [];
  let reject;
  const { LessonQuiz } = await source(
    "lesson-quiz.tsx",
    {
      ...scheduler,
      h,
      Fragment: "Fragment",
      View: "View",
      Copy: "Copy",
      Action: "Action",
      QuestionInput: "QuestionInput",
      ToolError: "ToolError",
      AppError,
      randomUUID: () => "10000000-0000-4000-8000-000000000001",
      quizSubmission,
      answerComplete,
      submitAssessment: async (_api, _base, request) => {
        submissions.push(request);
        return new Promise((_resolve, fail) => {
          reject = fail;
        });
      },
    },
    ["LessonQuiz"],
  );
  let props = quiz(ui.render()).props;
  const render = () => scheduler.render(LessonQuiz, props);
  find(render(), (node) => node.type === "QuestionInput").props.onChange({
    questionId: 1,
    answerIds: [1],
  });
  find(render(), (node) => node.props.label === "Submit").props.onPress();
  await settle();
  assert.equal(submissions.length, 1);
  ui.state("background");
  props = quiz(ui.render()).props;
  render();
  reject(new AppError("UNAVAILABLE"));
  await settle();
  ui.state("active");
  await settle();
  props = quiz(ui.render()).props;
  find(render(), (node) => node.props.label === "Retry submission").props.onPress();
  await settle();
  assert.equal(submissions.length, 2);
  assert.equal(submissions[1], submissions[0]);
  assert.deepEqual(submissions[1].answers, [{ questionId: 1, answerIds: [1], point: undefined }]);
  reject(new AppError("UNAVAILABLE"));
  await settle();
  leave();
  ui.api.clear();
});
test("lesson playback context releases all video surfaces while access is closed", async () => {
  let allowed = false;
  const { Player } = await source(
    "player.tsx",
    {
      h,
      useContext: () => allowed,
      LessonPlaybackAccess: {},
      NativeAccess: {},
      ActivePlayer: "ActivePlayer",
    },
    ["Player"],
  );
  assert.equal(Player({ manifest: "https://stream.mux.com/test.m3u8" }), null);
  allowed = true;
  assert.equal(Player({ manifest: "https://stream.mux.com/test.m3u8" }).type, "ActivePlayer");
});

test("completion resolving in background cannot refresh or reopen lesson authorization", async () => {
  const ui = await screen("article");
  const leave = ui.focus();
  await settle();
  find(ui.render(), (node) => node.props.label === "Mark complete").props.onPress();
  await settle();
  assert.equal(ui.completions.length, 1);
  ui.state("background");
  const count = ui.calls.length;
  ui.completions[0].resolve(initial.course);
  await settle();
  assert.equal(ui.calls.length, count);
  assert.equal(access(ui.render()).props.style.display, "none");
  assert.equal(ui.completions.length, 1, "no automatic write retry");
  leave();
  ui.api.clear();
});
test("note draft and uncertain save survive a hidden lesson without a second write", async () => {
  const ui = await screen();
  const leave = ui.focus();
  await settle();
  find(
    ui.render(),
    (node) =>
      node.props.accessibilityRole === "tab" &&
      all(node.children).some((child) => child.children?.includes("My notes")),
  ).props.onPress();
  const original = find(ui.render(), (node) => node.type === "NotesPanel");
  const scheduler = hooks();
  const saves = [],
    notes = [];
  let reject;
  const { NotesPanel } = await source(
    "lesson-panels.tsx",
    {
      ...scheduler,
      h,
      Fragment: "Fragment",
      View: "View",
      Copy: "Copy",
      Action: "Action",
      Pressable: "Pressable",
      LessonInput: "LessonInput",
      ToolError: "ToolError",
      ActivityIndicator: "ActivityIndicator",
      useResource: () => ({ data: notes, retry() {} }),
      colors: {},
      timeLabel: () => "0:00",
      LESSON_NOTE_MAX_BYTES: 10_000,
      utf8ByteLength: (value) => new TextEncoder().encode(value).byteLength,
      randomUUID: () => "10000000-0000-4000-8000-000000000002",
      saveAnnotation: async (_api, _base, request) => {
        saves.push(request);
        return new Promise((_resolve, fail) => {
          reject = fail;
        });
      },
    },
    ["NotesPanel"],
  );
  let props = original.props;
  const render = () => scheduler.render(NotesPanel, props);
  find(render(), (node) => node.type === "LessonInput").props.onChange("Keep this draft");
  find(render(), (node) => node.props.label === "Save note").props.onPress();
  await settle();
  assert.equal(saves.length, 1);
  ui.state("background");
  props = find(ui.render(), (node) => node.type === "NotesPanel").props;
  assert.equal(
    find(render(), (node) => node.type === "LessonInput").props.value,
    "Keep this draft",
  );
  reject(new AppError("UNAVAILABLE"));
  await settle();
  ui.state("active");
  await settle();
  props = find(ui.render(), (node) => node.type === "NotesPanel").props;
  const retained = render();
  assert.equal(
    find(retained, (node) => node.type === "LessonInput").props.value,
    "Keep this draft",
  );
  assert.equal(find(retained, (node) => node.props.label === "Save note").props.disabled, true);
  assert.equal(saves.length, 1);
  assert.equal(saves[0].body, "Keep this draft");
  leave();
  ui.api.clear();
});

test("initial background focus and late completion after blur cannot authorize the screen", async () => {
  const ui = await screen("quiz", "background");
  const leave = ui.focus();
  await settle();
  assert.equal(ui.calls.length, 0);
  assert.equal(access(ui.render()).props.style.display, "none");
  ui.state("active");
  await settle();
  assert.equal(access(ui.render()).props.style.display, "flex");
  const completed = quiz(ui.render()).props.onCompleted;
  const count = ui.calls.length;
  leave();
  completed();
  await settle();
  assert.equal(ui.calls.length, count);
  assert.equal(access(ui.render()).props.style.display, "none");
  ui.api.clear();
});

test("checkpoint video reauthorizes its own lesson on return instead of reusing a cached manifest", async () => {
  const scheduler = hooks();
  let focus,
    listener,
    calls = 0,
    denied = false;
  const { usePublicResource } = await source("public-resource.ts", {
    ...scheduler,
    createPublishedRead,
    useFocusEffect: (fn) => {
      focus = fn;
    },
    AppState: {
      currentState: "active",
      addEventListener: (_event, fn) => {
        listener = fn;
        return { remove() {} };
      },
    },
  });
  const { Checkpoint } = await source(
    "lesson-quiz.tsx",
    {
      ...scheduler,
      h,
      usePublicResource,
      AppError,
      loadLesson: async () => {
        calls++;
        if (denied) throw new AppError("NOT_FOUND");
        return { manifest: `https://stream.mux.com/lesson${calls}.m3u8` };
      },
      Player: "Player",
      ToolError: "ToolError",
      ActivityIndicator: "ActivityIndicator",
    },
    ["Checkpoint"],
  );
  const props = {
    api: {},
    courseId: "course_00000000-0000-4000-8000-000000000001",
    question: { videoLessonId: "lesson_00000000-0000-4000-8000-000000000103", timestampMs: 1000 },
    reached: false,
    onReached() {},
    preview: false,
  };
  const render = () => scheduler.render(Checkpoint, props);
  render();
  assert.equal(typeof focus, "function");
  const leave = focus();
  await settle();
  const first = render().props.manifest;
  listener("background");
  assert.equal(render().type, "ActivityIndicator");
  listener("active");
  await settle();
  assert.notEqual(render().props.manifest, first);
  assert.equal(calls, 2);
  listener("background");
  denied = true;
  listener("active");
  await settle();
  assert.equal(render().type, "ToolError");
  leave();
});
