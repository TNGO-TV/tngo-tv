import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { createPublishedRead } from "../src/published-read.ts";
import { createTransport } from "../src/transport.ts";
import { parseChannels, parseCourses, academyChannels } from "../src/site-data.ts";
import {
  parseBrand,
  parseBrands,
  isProofResearchChannel,
  loadBrandPages,
} from "../src/catalogue.ts";
import { loadLearnerCourse } from "../src/learning.ts";
import { AppError, errorMessage } from "../src/contracts.ts";

// Execute the production screen and read hook with controlled navigation/AppState
// events. API responses are local fixtures; no native or provider acceptance claim.
async function load(file, dependencies, names) {
  const source = await readFile(new URL(`../src/${file}`, import.meta.url), "utf8");
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = tree.statements
    .filter(
      (node) =>
        !ts.isImportDeclaration(node) &&
        (!names || (ts.isFunctionDeclaration(node) && names.includes(node.name?.text))),
    )
    .map((node) => node.getFullText(tree))
    .join("\n");
  const key = `__app_read_${crypto.randomUUID().replaceAll("-", "")}`;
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
const settle = () => new Promise(setImmediate);
const course = {
  course: {
    id: "course_00000000-0000-4000-8000-000000000001",
    title: "Published course",
    modules: [],
  },
  enrollment: {
    id: "enrol_00000000-0000-4000-8000-000000000009",
    status: "active",
    progressPercent: 20,
  },
};
const fixtures = {
  "/api/v1/channels/founding-brands": { channels: [{ slug: "pof-usa", name: "POF USA" }] },
  "/api/mobile/v1/catalogue": { brands: [{ slug: "pof-usa", name: "POF USA" }] },
  "/api/mobile/v1/brands/pof-usa": {
    slug: "pof-usa",
    name: "POF USA",
    films: [],
    stories: [],
    flares: [],
  },
  "/api/academy/learner/courses/course_00000000-0000-4000-8000-000000000001": course,
};
async function screen(name) {
  let focus,
    appState,
    store,
    withdrawn = false,
    delayed = false;
  const calls = [],
    releases = [];
  const hooks = {
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
    useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
    useFocusEffect: (effect) => {
      focus = effect;
    },
    useState: (initial) => [typeof initial === "function" ? initial() : initial, () => {}],
    useRef: (value) => ({ current: value }),
    useEffect: () => {},
  };
  const { usePublicResource } = await load("public-resource.ts", {
    ...hooks,
    createPublishedRead: (fn) => (store = createPublishedRead(fn)),
    AppState: {
      addEventListener: (_event, callback) => {
        appState = callback;
        return {
          remove: () => {
            appState = undefined;
          },
        };
      },
    },
  });
  const { useResource } = await load("screen-data.ts", hooks);
  const api = createTransport(
    "https://tngo.tv",
    async () => "local-session-fixture",
    async (url, options) => {
      calls.push({ path: url.pathname, method: options.method, signal: options.signal });
      const response = () =>
        Response.json(withdrawn ? { error: "NOT_FOUND" } : fixtures[url.pathname], {
          status: withdrawn ? 404 : 200,
        });
      if (delayed) return new Promise((resolve) => releases.push(() => resolve(response())));
      return response();
    },
  );
  const components = await load(
    name === "LearnerCourseScreen"
      ? "learning-screens.tsx"
      : name === "Featured"
        ? "watch-screen.tsx"
        : "App.tsx",
    {
      ...hooks,
      usePublicResource,
      useResource,
      h: (type, props, ...children) => ({ type, props, children }),
      Fragment: "fragment",
      View: "View",
      ScrollView: "ScrollView",
      Pressable: "Pressable",
      ActivityIndicator: "ActivityIndicator",
      Image: "Image",
      PublicStatus: "PublicStatus",
      Copy: "Copy",
      Action: "Action",
      Rail: "Rail",
      EmptyMedia: "EmptyMedia",
      Picture: "Picture",
      MediaRows: "MediaRows",
      Chip: "Chip",
      Footer: "Footer",
      Status: "Status",
      Failure: "Failure",
      CourseContent: "CourseContent",
      TngoSquadIcon: "TngoSquadIcon",
      TngoRangeDayIcon: "TngoRangeDayIcon",
      TngoFeaturedIcon: "TngoFeaturedIcon",
      TngoAcademyIcon: "TngoAcademyIcon",
      Animated: {
        Value: class {
          constructor(value) {
            this.value = value;
          }
        },
      },
      colors: {},
      useThemeColors: () => ({}),
      ThemeModeContext: { Provider: "ThemeProvider" },
      palette: { light: {} },
      parseChannels,
      parseCourses,
      parseBrand,
      parseBrands,
      isProofResearchChannel,
      loadBrandPages,
      watchItems: () => [],
      formats: [["films", "Films"]],
      MissingChannels: "MissingChannels",
      siteImage: (value) => value,
      academyChannels,
      loadLearnerCourse,
      AppError,
      errorMessage,
    },
    [name],
  );
  components[name]({
    api,
    width: 390,
    query: "",
    initialFormat: "films",
    slug: "pof-usa",
    id: "course_00000000-0000-4000-8000-000000000001",
    onBrand() {},
    onChannel() {},
    onCourse() {},
    myLearning() {},
    onLesson() {},
    publicCourse() {},
    play() {},
  });
  assert.equal(
    typeof focus,
    "function",
    `${name} must revalidate on navigation focus, not only initial mount`,
  );
  return {
    calls,
    releases,
    api,
    get store() {
      return store;
    },
    focus: () => focus(),
    state: (value) => appState?.(value),
    withdraw: () => {
      withdrawn = true;
    },
    delay: () => {
      delayed = true;
    },
  };
}

for (const name of ["Brands", "Brand", "Featured", "Academy", "LearnerCourseScreen"]) {
  test(`${name} clears old records on background, refetches on focus and never masks withdrawal`, async () => {
    const ui = await screen(name);
    const blur = ui.focus();
    await settle();
    assert.ok(ui.store.snapshot().data);
    const count = ui.calls.length;
    ui.state("background");
    assert.equal(ui.store.snapshot().data, undefined);
    ui.state("active");
    await settle();
    assert.ok(ui.store.snapshot().data);
    assert.equal(ui.calls.length, count * 2);
    blur();
    assert.equal(ui.store.snapshot().data, undefined);
    ui.withdraw();
    const leave = ui.focus();
    await settle();
    assert.equal(ui.store.snapshot().data, undefined);
    assert.equal(ui.store.snapshot().error.code, "NOT_FOUND");
    assert.ok(ui.calls.every((call) => call.method === "GET"));
    leave();
    ui.api.clear();
  });
}
test("leaving enrolled-course view aborts its in-flight request and discards a late private response", async () => {
  const ui = await screen("LearnerCourseScreen");
  ui.delay();
  const leave = ui.focus();
  await settle();
  assert.equal(ui.calls.length, 1);
  leave();
  assert.equal(ui.calls[0].signal.aborted, true);
  ui.releases[0]();
  await settle();
  assert.deepEqual(ui.store.snapshot(), {});
  ui.api.clear();
});
