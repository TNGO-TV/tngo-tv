import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createStudioTemplateDraft, listStudioTemplates } from '../lib/domain/studio-templates/index.js';

// Render the actual page with its real template library. Only CSS imports are
// omitted; there is no service mock, fabricated course or live Odoo call.
async function renderHub() {
  const file = 'app/studio/templates/page.tsx';
  const source = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements.filter(node => !ts.isImportDeclaration(node))
    .map(node => node.getFullText(ast)).join('\n');
  const key = '__template_hub_' + crypto.randomUUID().replaceAll('-', '');
  globalThis[key] = { React, createStudioTemplateDraft, listStudioTemplates };
  const js = ts.transpileModule(`const {React,createStudioTemplateDraft,listStudioTemplates}=globalThis[${JSON.stringify(key)}];\n${body}`, {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React },
  }).outputText;
  try {
    const { default: Page } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
    return renderToStaticMarkup(React.createElement(Page));
  } finally { delete globalThis[key]; }
}

test('hub renders all approved templates with keyboard-native, initially closed guidance previews', async () => {
  const html = await renderHub();
  const cards = [...html.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/g)].map(match => match[1]);
  assert.equal(cards.length, 9);
  assert.equal((html.match(/<details\b/g) ?? []).length, 9);
  assert.doesNotMatch(html, /<details\b[^>]*\bopen(?:=|\s|>)/);
  for (const template of listStudioTemplates()) {
    const card = cards.find(value => value.includes(`id="${template.id}-title"`));
    assert.ok(card, `${template.id} has a visible labeled card`);
    assert.ok(card.includes(template.label));
    assert.match(card, /<summary>Preview <span class="templateVisuallyHidden">[^<]+<\/span>guidance<\/summary>/);
    assert.match(card, /Writing prompts/);
    for (const section of createStudioTemplateDraft(template.id).sections) {
      assert.ok(card.includes(section.title), `preview includes ${section.title}`);
    }
  }
  for (const id of ['creator-templates', 'brand-templates', 'academy-templates', 'workboards']) {
    assert.ok(html.includes(`href="#${id}"`));
    assert.ok(html.includes(`id="${id}"`));
  }
});

test('Academy starts in Course Studio while all Odoo actions stay on the fixed tenant', async () => {
  const html = await renderHub();
  const anchors = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)];
  const courseLinks = anchors.filter(match => match[1].includes('href="/course-studio?'));
  assert.deepEqual(courseLinks.map(match => /href="([^"]+)"/.exec(match[1])[1]), [
    '/course-studio?template=academy-programme',
    '/course-studio?template=academy-workshop',
    '/course-studio?template=academy-resource',
  ]);
  for (const link of courseLinks) assert.match(link[2], /Start in Course Studio/);

  const externalLinks = anchors.filter(match => match[1].includes('https://'));
  assert.equal(externalLinks.length, 15);
  const actions = externalLinks.map(match => {
    assert.match(match[1], /href="https:\/\/tngo-tv\.odoo\.com\/odoo\/action-\d+"/);
    assert.match(match[1], /target="_blank"/);
    assert.match(match[1], /rel="noopener noreferrer"/);
    assert.match(match[2], /opens in a new tab/);
    return Number(/action-(\d+)/.exec(match[1])[1]);
  });
  assert.deepEqual(actions, [1044, 1045, 1046, 1047, 1048, 1049, 1050, 1051, 1052, 1054, 1055, 1056, 1057, 1058, 1059]);
  assert.equal(externalLinks.filter(match => match[2].includes('Open Odoo brief')).length, 6);
  assert.equal(externalLinks.filter(match => match[2].includes('Open Odoo learning draft')).length, 3);
});

test('preview exposes guidance without creating forms, fake progress or publication actions', async () => {
  const html = await renderHub();
  assert.doesNotMatch(html, /<(?:form|input|textarea|button|iframe|script)\b/);
  assert.doesNotMatch(html, /\b(?:100%|learner count|total revenue|automatically saved|automatically published|single sign.on)\b/i);
  assert.match(html, /Course publication follows the existing review process/);
  assert.match(html, /may ask you to sign in/);
  assert.match(html, /Work created there stays in Odoo/);
  assert.equal((html.match(/The sections start empty/g) ?? []).length, 3);
});
