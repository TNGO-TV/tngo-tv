import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './helpers/studios-fixture.mjs';

const titles = ['TNGO Test — Range Day', 'Demo course', 'Example course', 'Sample course', 'Fixture course', '   ', 'Firearms 101'];

test('D1 catalogue, instructor listing, sitemap and learner library exclude technical records', async () => {
  const rows = titles.map((title, index) => ({ id: String(index), slug: `course-${index}`, title, accessModel: 'free', lessonCount: 0 }));
  let direct = rows[0];
  const statement = {
    bind() { return this; }, all: async () => ({ results: rows }), first: async () => direct,
  };
  const api = await load('lib/server/academy-public.ts', {
    getD1: () => ({ prepare: () => statement }),
    academyEnrollmentAccessPredicate: () => '1=1',
    stripeTestConfigurationStatus: () => ({ checkoutConfigured: false }),
  });
  for (const result of [
    await api.listPublishedAcademyCourses(),
    await api.listPublishedAcademyCoursesByInstructor('instructor'),
    await api.getLearnerAcademyLibrary('account', 'account@fixture.invalid'),
  ]) assert.deepEqual(result.map(row => row.title), ['Firearms 101']);
  assert.deepEqual(await api.listPublishedAcademyCourseSlugs(), [{ slug: 'course-6' }]);
  for (const row of rows.slice(0, -1)) {
    direct = row;
    assert.equal(await api.getPublishedAcademyCourse(row.slug), null);
  }
});
