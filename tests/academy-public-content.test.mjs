import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './helpers/studios-fixture.mjs';

const titles = ['TNGO Test — Range Day', 'Demo course', 'Example course', 'Sample course', 'Fixture course', '   ', 'Firearms 101'];

test('Odoo catalogue excludes technical content from lists and direct course lookups', async () => {
  const rows = titles.map((name, index) => ({ id: index + 1, name, product_id: false }));
  const requests = [];
  const api = await load('lib/server/odoo/catalogue.ts', {
    assertOdooTestCopyDb: async () => {},
    odooTestCopyConfigured: () => true,
    cacheRemember: (_key, read) => read(), cacheInvalidate: () => 0,
    OdooModels: { slideChannel: 'channels', slideChannelTag: 'tags', slideSlide: 'slides' },
    OdooFields: { 'slide.channel': [], 'slide.channel.tag': [], 'slide.slide': [] },
    odooTestCopy: async (model, _method, args) => {
      requests.push(model);
      if (model !== 'channels') return [];
      const id = args.domain.find(([field]) => field === 'id')?.[2];
      return id ? rows.filter(row => row.id === id) : rows;
    },
    courseId: id => `odoo-${id}`, courseSlug: row => `course-${row.id}`,
    parseOdooCourseId: value => Number(value.replace('odoo-', '')) || null,
    mapCourse: row => ({ id: `odoo-${row.id}`, title: row.name, academyChannelSlug: 'firearms-101' }),
    mapModules: () => [], getAcademyOdooConfig: () => ({ origin: 'https://fixture.invalid' }),
  });
  assert.deepEqual((await api.listOdooPublishedCourses()).map(row => row.title), ['Firearms 101']);
  assert.deepEqual(await api.listOdooPublishedCourses('sport-shooting'), []);
  for (const row of rows.slice(0, -1)) {
    requests.length = 0;
    assert.equal(await api.getOdooPublishedCourseWithMux(`course-${row.id}`), null);
    assert.equal(await api.getOdooPublishedCourseWithMux(`odoo-${row.id}`, 'id'), null);
    assert.ok(requests.every(model => model === 'channels'), 'Excluded courses never load lessons or pricing');
  }
  assert.equal((await api.getOdooPublishedCourseWithMux('course-7')).title, 'Firearms 101');
});

test('D1 catalogue, instructor listing, sitemap and learner library exclude technical records', async () => {
  const rows = titles.map((title, index) => ({ id: String(index), slug: `course-${index}`, title, accessModel: 'free', lessonCount: 0 }));
  let direct = rows[0];
  const statement = {
    bind() { return this; }, all: async () => ({ results: rows }), first: async () => direct,
  };
  const api = await load('lib/server/academy-public.ts', {
    getD1: () => ({ prepare: () => statement }),
    odooTestCopyConfigured: () => false,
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
