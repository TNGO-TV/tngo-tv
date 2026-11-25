import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import * as figma from './support/figma-layout-fixture.mjs';

async function load(file, deps = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements.filter(n => !ts.isImportDeclaration(n)).map(n => n.getFullText(ast)).join('\n');
  const key = `__settings_${crypto.randomUUID().replaceAll('-', '')}`; globalThis[key] = { React, ...deps };
  const js = ts.transpileModule(`const {${Object.keys(globalThis[key]).join(',')}}=globalThis[${JSON.stringify(key)}];\n${body}`, { fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React } }).outputText;
  try { return await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`); } finally { delete globalThis[key]; }
}
const user = { id: 'user_1', fullName: 'Pat Shooter', username: 'pat', primaryEmailAddress: { emailAddress: 'pat@tngo.test' }, totpEnabled: false };
const data = { scope: 's', privacy: 'private', comments: 'everyone', notifications: { email: true, follow: false }, blocks: [] };
const settings = (over = {}) => ({ user, isLoaded: true, isSignedIn: true, userId: 'user_1', current: { bio: '', socialAvailable: true }, data, busy: false, confirm: '', notice: '', showBlocks: false,
  setShowBlocks() {}, deletionDialog: { current: null }, setConfirmation() {}, preferences() {}, manageProfile() {}, save() {}, unblock() {}, remove() {}, cancel() {}, signOutNow() {}, setBio() {}, openDeletion() {}, retry() {}, ...over });

test('settings frame: email, password, the two checkboxes, Save changes, Sign out and the remaining settings below', async () => {
  const { SettingsFrame } = await load('app/account/settings/settings-frame.tsx', { ...figma.bind, FigmaLayoutView: figma.FigmaLayoutView, layouts: await figma.layout('account--settings'),
    bindFooter: () => {}, useAccountSettings: () => settings(), SettingsExtras: () => React.createElement('div', { 'data-extras': 'true' }, 'Notifications · Blocked accounts · Delete account') });
  const html = renderToStaticMarkup(React.createElement(SettingsFrame, { enabled: true }));
  assert.match(html, />pat@tngo\.test</);
  assert.match(html, />Change password</);
  assert.match(html, /aria-label="Email notifications" checked=""/);
  assert.match(html, /aria-label="Private profile" checked=""/);
  assert.match(html, /<button[^>]*aria-label="Save changes"/);
  assert.match(html, /<button[^>]*aria-label="Sign out"/);
  assert.match(html, /data-extras="true"/);
  const signedOut = renderToStaticMarkup(React.createElement((await load('app/account/settings/settings-frame.tsx', { ...figma.bind, FigmaLayoutView: figma.FigmaLayoutView, layouts: await figma.layout('account--settings'),
    bindFooter: () => {}, useAccountSettings: () => settings({ isSignedIn: false, user: null, data: null }), SettingsExtras: () => null })).SettingsFrame, { enabled: true }));
  assert.match(signedOut, /href="\/sign-in\?return_to=%2Faccount%2Fsettings"/);
  assert.doesNotMatch(signedOut, /pat@tngo/);
});
