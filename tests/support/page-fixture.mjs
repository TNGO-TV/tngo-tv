import { transpileFixture } from "./fixture-logger.mjs";
// Loads a page module for tests that render with renderToStaticMarkup (imports are stripped,
// so a test injects what the module needs).
import { readFile } from "node:fs/promises";
import React from "react";
import { decodeHTMLStrict } from "entities";
import ts from "typescript";

export async function load(file, deps = {}) {
  const source = await readFile(new URL(`../../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n) && !(ts.isExportDeclaration(n) && n.moduleSpecifier))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = `__page_fixture_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = { React, ...deps };
  const js = transpileFixture(
    `const {${Object.keys(globalThis[key]).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      fileName: file,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
export async function quizModel() {
  return load("app/course-studio/quiz-model.ts");
}
export async function slideModel() {
  return load("app/course-studio/slide-model.ts");
}

export function videoModel(quiz) {
  return load("app/course-studio/video-model.ts", { ...quiz, decodeHTMLStrict });
}
