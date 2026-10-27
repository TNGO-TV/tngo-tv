import assert from 'node:assert/strict';
import test from 'node:test';
import { d1Fixture, loadD1Module } from './support/academy-d1-fixture.mjs';
import { insert } from './helpers/studios-fixture.mjs';

const titles = ['TNGO Test — Range Day', 'Demo course', 'Example course', 'Sample course', 'Fixture course', '   ', 'Firearms 101'];

test('D1 catalogue, instructor listing, sitemap and learner library exclude technical records', async t => {
  const { raw, db, core, deps } = await d1Fixture(t);
  raw.exec("DELETE FROM lessons; DELETE FROM courses");
  insert(raw, 'channels', { id: 'instructor', organization_id: 'org_tngo', slug: 'instructor', name: 'Instructor', channel_type: 'instructor', verification_status: 'verified', publishing_status: 'active' });
  raw.exec(`INSERT INTO organization_memberships (id, organization_id, user_email, role, status) VALUES ('owner_membership', 'org_tngo', 'owner@tngo.test', 'owner', 'active');
    INSERT INTO channel_studio_workspaces (channel_id, organization_id, status, template_key, template_version, terms_version, created_by, updated_by)
      VALUES ('instructor', 'org_tngo', 'active', 'standard_channel_v1', 1, 'channel_media_terms_v1', 'owner@tngo.test', 'owner@tngo.test');
    INSERT INTO academy_instructor_profiles (channel_id, organization_id, display_name, created_by, updated_by)
      VALUES ('instructor', 'org_tngo', 'Instructor', 'owner@tngo.test', 'owner@tngo.test');
    UPDATE academy_instructor_profiles SET verification_status = 'verified', verification_evidence_json = '{}', verification_evidence_sha256 = '${'1'.repeat(64)}',
      verified_by = 'owner@tngo.test', verified_at = CURRENT_TIMESTAMP, status = 'active', updated_by = 'owner@tngo.test', version = 2 WHERE channel_id = 'instructor';`);
  titles.forEach((title, index) => {
    raw.prepare("INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,slug,title,status) VALUES(?,'org_tngo','firearms-101','instructor',?,?,'published')").run(String(index), `course-${index}`, title);
    raw.prepare("INSERT INTO enrolments(id,course_id,account_user_id,source) VALUES(?,?,'account','free')").run(`enrolment-${index}`, String(index));
  });
  const source = await loadD1Module('lib/server/academy-source.ts', { ...core, createAcademyAdapter: (await import('../lib/server/d1-academy-adapter/index.js')).createAcademyAdapter });
  const api = { ...await loadD1Module('lib/server/academy-public.ts', { ...deps, ...core, getD1: () => db }), ...source };
  for (const result of [
    await api.listPublishedAcademyCourses(),
    await api.listPublishedAcademyCoursesByInstructor('instructor'),
    await api.getLearnerAcademyLibrary('account', 'account@fixture.invalid'),
  ]) assert.deepEqual(result.map(row => row.title), ['Firearms 101']);
  assert.deepEqual(await api.listPublishedAcademyCourseSlugs(), [{ slug: 'course-6' }]);
  for (let index = 0; index < titles.length - 1; index++)
    assert.equal(await api.getPublishedAcademyCourse(`course-${index}`), null);
  assert.equal((await api.getPublishedAcademyCourse('course-6'))?.title, 'Firearms 101');
});
