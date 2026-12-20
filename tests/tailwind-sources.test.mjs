import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { compile } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";
import { transform } from "lightningcss";
import postcss from "postcss";

const root = resolve(import.meta.dirname, "..");
const client = "dist/client";

function stylesheetHashes(project) {
  const directory = join(project, client);
  const files = readdirSync(directory, { recursive: true })
    .filter((path) => path.endsWith(".css"))
    .sort();
  assert.ok(files.length, "The production build emitted stylesheets");
  return Object.fromEntries(
    files.map((path) => [
      path,
      createHash("sha256")
        .update(readFileSync(join(directory, path)))
        .digest("hex"),
    ]),
  );
}

test("words under tests, scripts and docs leave every emitted stylesheet byte-identical", (t) => {
  const before = stylesheetHashes(root);
  const fixture = mkdtempSync(join(tmpdir(), "tailwind-build-"));
  t.after(() => rmSync(fixture, { force: true, recursive: true }));

  const tracked = execFileSync("git", ["ls-files", "-z", "--", ".", ":!mobile", ":!.github"], {
    cwd: root,
    encoding: "utf8",
  });
  for (const path of tracked.split("\0").filter(Boolean)) {
    mkdirSync(dirname(join(fixture, path)), { recursive: true });
    copyFileSync(join(root, path), join(fixture, path));
  }
  symlinkSync(join(root, "node_modules"), join(fixture, "node_modules"), "dir");
  // Assemble distinct valid candidates so this test's source cannot seed the baseline.
  for (const [index, path] of [
    "tests/probe.test.mjs",
    "scripts/probe.mjs",
    "docs/probe.md",
  ].entries()) {
    writeFileSync(join(fixture, path), `/* z-[${9876540 + index}] */\n`);
  }
  execFileSync(process.execPath, ["node_modules/vinext/dist/cli.js", "build"], {
    cwd: fixture,
    maxBuffer: 8 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  assert.deepEqual(stylesheetHashes(fixture), before);
});

function utilityClasses(css) {
  const names = new Set();
  postcss.parse(css).walkAtRules("layer", (rule) => {
    if (rule.params !== "utilities") return;
    transform({
      filename: "utilities.css",
      code: Buffer.from(rule.toString()),
      visitor: {
        Selector(parts) {
          for (const part of parts) if (part.type === "class") names.add(part.name);
        },
      },
    });
  });
  return names;
}

test("the site layout ships every Tailwind utility detected independently across app", async () => {
  const app = join(root, "app");
  const candidates = new Scanner({
    sources: [{ base: app, pattern: "**/*", negated: false }],
  }).scan();
  const compiler = await compile(readFileSync(join(app, "globals.css"), "utf8"), {
    base: app,
    onDependency() {},
  });
  const expected = utilityClasses(compiler.build(candidates));
  assert.ok(expected.size, "The independent app scan generated utility selectors");
  const assets = join(root, client, "assets");
  // Entry-aware chunking keeps the Worker viewport dependency out of layout.
  // Its entry-reachability suffix changes the filename, not the requirement
  // that exactly one site layout stylesheet contains every app utility.
  const layouts = readdirSync(assets).filter((name) =>
    /^site-layout(?:~[^.]+)?-[^.]+\.css$/.test(name),
  );
  assert.equal(layouts.length, 1);
  const actual = utilityClasses(readFileSync(join(assets, layouts[0]), "utf8"));
  assert.deepEqual(
    [...expected].filter((name) => !actual.has(name)),
    [],
  );
});
