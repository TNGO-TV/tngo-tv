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

test('community frame: display name, chosen interests, the choices above Save profile and the review status', async () => {
  const domain = await load('lib/domain/community-profile.ts');
  const deps = (member, review) => ({ ...figma.bind, FigmaLayoutView: figma.FigmaLayoutView, bindFooter: () => {}, Link: ({ href, children }) => React.createElement('a', { href }, children),
    COMMUNITY_INTERESTS: domain.COMMUNITY_INTERESTS, useCommunityProfile: () => member, useCommunityVerification: () => review });
  const layouts = await figma.layout('account--community');
  const member = { profile: { displayName: 'Pat', bio: '', interests: ['hunting'], version: 1 }, setProfile() {}, message: '', busy: false, signedOut: false, conflict: false, reloadProfile() {}, save() {} };
  const review = { verification: { status: 'pending' }, copy: { title: 'Your request is with TNGO.', detail: 'Your identity review is pending.' }, canRequest: false, busy: false, signedOut: false, message: '', load() {}, requestReview() {} };
  const { CommunityFrame } = await load('app/account/community/community-frame.tsx', { ...deps(member, review), layouts });
  const html = renderToStaticMarkup(React.createElement(CommunityFrame));
  assert.match(html, /aria-label="Display name"[^>]*value="Pat"/);
  assert.match(html, /class="communityFrameSummary">[^<]*[Hh]unting/);
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, domain.COMMUNITY_INTERESTS.length);
  assert.match(html, />Save profile</);
  assert.match(html, /Your request is with TNGO\. Your identity review is pending\./);
  assert.match(html, /<button[^>]*aria-label="Request verification"[^>]*disabled/);
  assert.doesNotMatch(html, /Verification status · 2 lines/);
  const out = await load('app/account/community/community-frame.tsx', { ...deps({ ...member, profile: null, signedOut: true }, { ...review, signedOut: true, copy: null }), layouts });
  const signedOut = renderToStaticMarkup(React.createElement(out.CommunityFrame));
  assert.equal((signedOut.match(/href="\/sign-in\?return_to=%2Faccount%2Fcommunity"/g) ?? []).length, 2);
});
