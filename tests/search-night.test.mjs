import { readFile } from "node:fs/promises";
import test from 'node:test';import assert from 'node:assert/strict';import {studiosFixture,load} from './helpers/studios-fixture.mjs';
import { storyEditDeps } from './support/story-edit-deps.mjs';
async function setup(){const f=await studiosFixture(),domain=await load('lib/domain/social.ts'),social=await load('lib/server/social.ts',{...domain,getD1:()=>f.db,getCustomerContext:()=>({user:{accountUserId:'search-owner'}}),requireSameOrigin:()=>null}),searchDomain=await load('lib/domain/search.ts'),stories=await load('lib/server/social-stories.ts',{...storyEditDeps,...domain,...social,getD1:()=>f.db});const publicFilms=await load('lib/server/public-watch-film.ts',{getD1:()=>f.db,muxPlaybackConfigured:()=>true,shortFormEligibleSql:()=>'(1)',isExcludedMarketingVideo:()=>false,getPublicCreatorFilm:async()=>null});const search=await load('lib/server/search.ts',{...searchDomain,...social,...stories,...publicFilms,getD1:()=>f.db,publicSearchCourse:async()=>null,getNewsArticle:async()=>null,getVerifiedBrandChannel:async()=>null});const profiles=[];for(const account of ['a','b']){profiles.push(await load('lib/server/social.ts',{...domain,getD1:()=>f.db,getCustomerContext:()=>({user:{accountUserId:'search-'+account}}),requireSameOrigin:()=>null}).then(service=>service.saveSocialProfile(new Request('https://offline.invalid',{method:'POST'}),{name:'Artemis '+account,bio:''})));}return {...f,social,search,searchDomain,profiles};}
async function flare(f,owner,status='published',visibility='public'){const id=crypto.randomUUID(),image=crypto.randomUUID();f.raw.prepare('INSERT INTO social_images(id,profile_id,object_key,width,height,created_at) VALUES(?,?,?,1080,1350,?)').run(image,owner,'search/'+image,new Date().toISOString());return f.social.saveSocialFlare(owner,{id,caption:'Artemis optics',tags:[],status,visibility,images:[{id:image,alt:''}]});}
test('FTS follows publish, text edit and removal atomically; drafts never match',async()=>{const f=await setup();try{const [a,b]=f.profiles.map(p=>p.id),draft=await flare(f,a,'draft');assert.equal((await f.search.searchPublished('optics','flares',b)).items.length,0);await f.social.saveSocialFlare(a,{...draft,tags:[],status:'published'});assert.equal((await f.search.searchPublished('optics','flares',b)).items.length,1);f.raw.prepare('UPDATE social_flares SET caption=? WHERE id=?').run('Artemis precision',draft.id);assert.equal((await f.search.searchPublished('optics','flares',b)).items.length,0);assert.equal((await f.search.searchPublished('precision','flares',b)).items.length,1);f.raw.prepare("UPDATE social_flares SET status='removed' WHERE id=?").run(draft.id);assert.equal((await f.search.searchPublished('precision','flares',b)).items.length,0);}finally{f.close();}});
test('Search honors followers, bidirectional blocks, bans and absent Social profiles',async()=>{const f=await setup();try{const [a,b]=f.profiles.map(p=>p.id);await flare(f,a,'published','followers');assert.equal((await f.search.searchPublished('optics','all',b)).items.length,0);await f.social.followProfile(b,a,true);assert.equal((await f.search.searchPublished('optics','all',b)).items.length,1);await f.social.blockProfile(a,b,true);assert.equal((await f.search.searchPublished('optics','all',b)).items.length,0);assert.equal((await f.search.searchPublished('Artemis','people',b)).items.some(x=>x.id==='person:'+a),false);await f.social.blockProfile(a,b,false);await flare(f,a);assert.equal((await f.search.searchPublished('optics','all',null)).items.length,0);f.raw.prepare("UPDATE social_profiles SET status='banned' WHERE id=?").run(a);assert.equal((await f.search.searchPublished('optics','all',b)).items.length,0);}finally{f.close();}});
test('Stale private film candidates cannot bypass real public Watch SQL; search syntax is bounded',async()=>{const f=await setup();try{f.raw.prepare('INSERT INTO tngo_search_documents(id,kind,target_id,title,body) VALUES(?,?,?,?,?)').run('official:media_ui_fixture','films','media_ui_fixture','PrivateNeedle','');assert.equal((await f.search.searchPublished('PrivateNeedle','films',null)).items.length,0);assert.equal(f.searchDomain.searchExpression('" OR *'), '"OR"*');assert.equal(f.searchDomain.searchExpression('***'), '');assert.equal(f.searchDomain.searchExpression('one two').split(' AND ').length,2);assert.ok(f.searchDomain.searchExpression('word '.repeat(100)).split(' AND ').length<=12);}finally{f.close();}});

test('Native D1 course publish hook is transactional and withdrawal revalidation is fail closed',async()=>{const f=await studiosFixture();try{f.raw.prepare("INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,status,title,summary,slug) VALUES(?,?,'firearms-101','instructor',?,?,?,?)").run('course','org_tngo','draft','Artemis course','','artemis');const domain=await load('lib/domain/social.ts'),courses=await load('lib/server/search-courses.ts',{...domain,getD1:()=>f.db});await f.db.batch(courses.courseSearchStatements('course'));assert.equal(f.raw.prepare("SELECT count(*) n FROM tngo_search_documents WHERE id='d1-course:course'").get().n,0);await f.db.batch([f.db.prepare("UPDATE courses SET status='published' WHERE id='course'"),...courses.courseSearchStatements('course')]);assert.equal(f.raw.prepare("SELECT count(*) n FROM tngo_search_documents WHERE id='d1-course:course'").get().n,1);assert.equal((await courses.publicSearchCourse('course')).slug,'artemis');f.raw.prepare("UPDATE courses SET status='archived' WHERE id='course'").run();assert.equal(await courses.publicSearchCourse('course'),null);await f.db.batch(courses.courseSearchStatements('course'));assert.equal(f.raw.prepare("SELECT count(*) n FROM tngo_search_documents WHERE id='d1-course:course'").get().n,0);}finally{f.close();}});

test('legacy course search documents never resolve; only the one courses table is read',async()=>{const domain=await load('lib/domain/social.ts'),service=await load('lib/server/search-courses.ts',{...domain,getD1:()=>({prepare(sql){assert.doesNotMatch(sql,/academy_courses|programmes/);assert.match(sql,/FROM courses/);return {bind:()=>({first:async()=>null})};}})});assert.equal(await service.publicSearchCourse('legacy-course'),null);});

test('course search accepts published titles containing test and rechecks withdrawal', async t => {
  const f = await studiosFixture();
  t.after(() => f.close());
  const title = 'Accuracy test: Type B';
  f.raw.prepare("INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,status,title,slug) VALUES(?,'org_tngo','firearms-101','instructor','published',?,?)").run('accuracy', title, 'accuracy');
  const courses = await load('lib/server/search-courses.ts', { ...await load('lib/domain/social.ts'), getD1: () => f.db });
  await f.db.batch(courses.courseSearchStatements('accuracy'));
  const search = await load('lib/server/search.ts', { ...await load('lib/domain/search.ts'), ...courses, getD1: () => f.db });
  const results = async () => (await search.searchPublished(title, 'courses', null)).items;
  assert.deepEqual((await results()).map(course => course.title), [title]);
  f.raw.prepare("UPDATE courses SET status='archived' WHERE id=?").run('accuracy');
  assert.deepEqual(await results(), []);
});

test("search shows a brand's logo drawn for white pages, and never cuts a picture", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  const { title } = f.raw
    .prepare("SELECT title FROM tngo_search_documents WHERE id LIKE 'brand:%' LIMIT 1")
    .get();
  const search = await load("lib/server/search.ts", {
    ...(await load("lib/domain/search.ts")),
    ...(await load("lib/domain/brand-presentation.ts")),
    getD1: () => f.db,
    getVerifiedBrandChannel: async () => ({
      name: "Zephyrline",
      slug: "zephyrline",
      logo: {
        hero: "/api/v1/brand-artwork/zephyrline/logo_on_dark?v=1",
        card: "/api/v1/brand-artwork/zephyrline/logo_on_light?v=1",
      },
    }),
  });
  const { items } = await search.searchPublished(title, "brands", null);
  assert.ok(items.length > 0);
  assert.match(items[0].image, /\/logo_on_light\?/);
  assert.match(items[0].imageSet, /480w/);
  const page = await readFile(new URL("../app/search/search-app.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(page, /object-cover/);
  assert.match(page, /object-contain/);
});
