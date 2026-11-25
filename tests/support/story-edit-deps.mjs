import { loadD1Module } from './academy-d1-fixture.mjs';
/** Story edit helpers, for tests that load Story modules without resolving their imports. */
const domain = await loadD1Module('lib/domain/social.ts');
export const storyEditDeps = await loadD1Module('lib/domain/story-edit.ts', { SocialError: domain.SocialError });
