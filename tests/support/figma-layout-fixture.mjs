// Loads the Figma frame renderer and binding helpers for page tests that render with
// renderToStaticMarkup (imports are stripped by the page loaders, so they are injected).
import { readFile } from 'node:fs/promises';
import React from 'react';
import ts from 'typescript';

const Link = ({ href, prefetch, children, ...props }) => React.createElement('a', { href, ...props }, children);
async function load(file, deps = {}) {
  const source = await readFile(new URL(`../../${file}`, import.meta.url), 'utf8');
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements.filter(n => !ts.isImportDeclaration(n) && !(ts.isExportDeclaration(n) && n.moduleSpecifier)).map(n => n.getFullText(ast)).join('\n');
  const key = `__figma_layout_${crypto.randomUUID().replaceAll('-', '')}`; globalThis[key] = { React, ...deps };
  const js = ts.transpileModule(`const {${Object.keys(globalThis[key]).join(',')}}=globalThis[${JSON.stringify(key)}];\n${body}`, { fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React } }).outputText;
  try { return await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`); } finally { delete globalThis[key]; }
}
// Static rendering draws the desktop frame, as the server does for a computer.
export const useViewport = () => ({ device: 'desktop', width: 1440 });
export const { FigmaLayoutView } = await load('app/figma-layouts/figma-layout-view.tsx', { Link, useViewport, Suspense: React.Suspense, use: React.use, useSyncExternalStore: React.useSyncExternalStore });
export const bind = await load('app/figma-layouts/bind.ts');
export const layout = async slug => JSON.parse(await readFile(new URL(`../../app/figma-layouts/data/${slug}.json`, import.meta.url), 'utf8'));
export async function academyBindings(extra = {}) {
  return load('app/academy/academy-exact-bindings.ts', { ...bind, formatCourseDuration: () => null, humanize: value => value, formatCoursePrice: () => null, academyChannels: [], academyChannelPath: slug => `/academy/${slug}`, ...extra });
}
export async function brandsBindings() {
  const academy = await academyBindings();
  return load('app/brands/brands-exact-bindings.ts', { ...bind, bindFooter: academy.bindFooter });
}
export async function watchBindings() {
  const academy = await academyBindings();
  return load('app/watch/watch-exact-bindings.ts', { ...bind, bindFooter: academy.bindFooter });
}
export async function creatorsBindings() {
  const academy = await academyBindings();
  return load('app/creators/creators-exact-bindings.ts', { ...bind, bindFooter: academy.bindFooter });
}
export async function creatorsPageDeps() {
  return { FigmaLayoutView, layouts: await layout('creators'), ...(await creatorsBindings()) };
}
export async function brandPageDeps() {
  const layouts = await layout('brands--_slug');
  return { ...await load('app/manufacturers/brand-channel-frame.tsx', { FigmaLayoutView, layouts }), layouts, ...(await load('app/channels/channel-frame-bindings.tsx', { ...bind, ...await load('lib/domain/brand-presentation.ts') })), BrandFollow: () => React.createElement('button', { type: 'button' }, 'Follow') };
}
export async function learnerFrames() {
  return load('app/academy/learn/[courseId]/learner-frames.ts', { ...bind });
}
export async function studioFrames() {
  const footer = await load('app/figma-layouts/footer.ts', { ...bind });
  return load('app/course-studio/studio-frames.ts', { ...bind, footerRoutes: footer.footerRoutes });
}

export async function brandsPageDeps() {
  const layouts = await layout('brands');
  return { ...await load('app/brands/brand-directory-frame.tsx', { FigmaLayoutView, layouts }), layouts, ...await brandsBindings() };
}
