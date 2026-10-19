import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {seedPublishedPaidCourseWithCommerce} from './support/academy-commerce-fixture.mjs';
import { odooD1Stubs } from "./helpers/odoo-d1-stubs.mjs";

async function load(file,deps={}) {
  const source=await readFile(new URL(`../${file}`,import.meta.url),'utf8');
  const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
  const body=ast.statements.filter(n=>!ts.isImportDeclaration(n)).map(n=>n.getFullText(ast)).join('\n');
  const key='__sitemap_'+crypto.randomUUID().replaceAll('-','');globalThis[key]=deps;
  const js=ts.transpileModule(`const {${Object.keys(deps).join(',')}}=globalThis[${JSON.stringify(key)}];\n${body}`,{fileName:file,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.React}}).outputText;
  try{return await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);}finally{delete globalThis[key];}
}

async function fixture(){
  const raw=new DatabaseSync(':memory:');raw.exec('PRAGMA foreign_keys=ON');
  for(const file of (await readdir(new URL('../drizzle/',import.meta.url))).filter(n=>/^\d.*\.sql$/.test(n)).sort())raw.exec(await readFile(new URL(`../drizzle/${file}`,import.meta.url),'utf8'));
  seedPublishedPaidCourseWithCommerce(raw);
  const db={prepare:sql=>({all:async()=>({results:raw.prepare(sql).all().map(row=>({...row}))})})};
  const service=await load('lib/server/academy-public.ts',{getD1:()=>db,academyEnrollmentAccessPredicate:'1=1',...odooD1Stubs});
  return {raw,service};
}

test('sitemap reuses real publication gates and excludes unpublished/private records',async()=>{
  const {raw,service}=await fixture();
  try{
    assert.deepEqual(await service.listPublishedAcademyCourseSlugs(),[{slug:'stripe-paid-course'}]);
    // A separate draft never becomes discoverable merely because a programme exists.
    raw.exec("INSERT INTO programmes(id,organization_id,channel_id,slug,title,classification,created_by) VALUES('draft','org_tngo','stripe_academy_channel','private-draft','Private draft','education','owner@tngo.test')");
    assert.deepEqual(await service.listPublishedAcademyCourseSlugs(),[{slug:'stripe-paid-course'}]);
    raw.exec("UPDATE channels SET publishing_status='paused' WHERE id='stripe_instructor_channel'");
    assert.deepEqual(await service.listPublishedAcademyCourseSlugs(),[]);
  }finally{raw.close();}
});

test('sitemap canonicalizes, deduplicates and includes only public destinations supplied by eligibility services',async()=>{
  const {default:sitemap}=await load('app/sitemap.ts',{listNewsSlugs:async()=>['monday-muse-2026-10-12'],
    getVerifiedFoundingBrandChannels:async()=>[{channelPath:'/manufacturers/pof-usa'},{channelPath:'/manufacturers/pof-usa'}],
    listPublishedAcademyCourseSlugs:async()=>[{slug:'approved & reviewed'}],
  });
  const entries=await sitemap();const urls=entries.map(e=>e.url);
  assert.equal(urls.length,new Set(urls).size);
  assert.ok(urls.includes('https://tngo.tv/academy/courses/approved%20%26%20reviewed'));
  assert.ok(urls.includes('https://tngo.tv/manufacturers/pof-usa/library'));
  assert.ok(urls.includes('https://tngo.tv/news')&&urls.includes('https://tngo.tv/news/monday-muse-2026-10-12'),'published news is discoverable');
  for(const url of urls){assert.equal(new URL(url).origin,'https://tngo.tv');assert.doesNotMatch(url,/studio|account|checkout|learn\/|academy\/library|preview|upcoming|activate|\/tv$/);}
  const failed=await load('app/sitemap.ts',{listNewsSlugs:async()=>['monday-muse-2026-10-12'],getVerifiedFoundingBrandChannels:async()=>{throw Error('Unavailable');},listPublishedAcademyCourseSlugs:async()=>[]});
  await assert.rejects(()=>failed.default(),/Unavailable/,'a failed eligibility query must not return stale or fabricated records');
});

test('robots advertises the canonical sitemap and excludes private workflows while review noindex stays enforced',async()=>{
  const {default:robots}=await load('app/robots.ts');const rules=robots();
  assert.equal(rules.sitemap,'https://tngo.tv/sitemap.xml');
  for(const path of ['/api/','/studio','/account','/sign-in','/activate','/academy/learn/','/academy/checkout/','/academy/course-preview'])assert.ok(rules.rules.disallow.includes(path));
  assert.match(await readFile(new URL('../worker/index.ts',import.meta.url),'utf8'),/headers.set\("x-robots-tag", "noindex, nofollow, noarchive, noimageindex"\)/);
});

test('brand sitemap eligibility excludes inactive, unverified and incorrectly disclosed channels',async()=>{
  const {launchManufacturerChannels}=await load('lib/domain/manufacturer-channels.ts');
  const raw=new DatabaseSync(':memory:');
  try{
    raw.exec('CREATE TABLE channels(id,slug,name,description,organization_id,channel_type,verification_status,publishing_status); CREATE TABLE channel_relationship_disclosures(channel_id,disclosure_kind,status,version,disclosure_text,organization_id); CREATE TABLE channel_public_profiles(channel_id,organization_id,published_json,status);');
    for(const c of launchManufacturerChannels){
      raw.prepare('INSERT INTO channels VALUES(?,?,?,?,?,?,?,?)').run(c.slug,c.slug,c.name,'Fixture','org_tngo','manufacturer','verified','active');
      raw.prepare('INSERT INTO channel_relationship_disclosures VALUES(?,?,?,?,?,?)').run(c.slug,'official_channel_authorship','active',1,c.officialChannelDisclosure,'org_tngo');
    }
    const db={prepare:sql=>({bind:(...args)=>({all:async()=>({results:raw.prepare(sql).all(...args)})})})};
    const brands=await load('lib/server/founding-brand-channels.ts',{getD1:()=>db,launchManufacturerChannels,getPublishedBrandProfiles:async()=>[]});
    assert.equal((await brands.getVerifiedFoundingBrandChannels()).length,4);
    raw.exec("UPDATE channels SET publishing_status='paused' WHERE slug='pof-usa'; UPDATE channels SET verification_status='pending' WHERE slug='archon-firearms'; UPDATE channel_relationship_disclosures SET disclosure_text='Incorrect' WHERE channel_id='grayboe-rifle-stocks';");
    assert.deepEqual((await brands.getVerifiedFoundingBrandChannels()).map(c=>c.slug),['hardy-rifles']);
  }finally{raw.close();}
});


test('Creators home keeps every row with placeholder tiles and one sign-up action, including a catalogue outage',async()=>{
  for(const state of ['empty','failed']){
    const page=await load('app/creators/page.tsx',{
      React, SiteHeader:()=>null, AgeGateBoundary:()=>null, FrameFooter:()=>null, CREATOR_SIGN_UP_PATH:'/creators/sign-up',
      getCreatorHomeRows:async()=>{if(state==='failed')throw Error('Unavailable');return {channels:[],films:[],stories:[],flares:[]};},
      ...await load('app/creators/creator-rows.tsx',{React}),
    });
    const html=renderToStaticMarkup(await page.default());
    assert.equal((html.match(/href="\/creators\/sign-up"/g)??[]).length,1);
    for(const id of ['creator-films','creator-stories','creator-flares'])assert.ok(html.includes(`id="${id}"`));
    assert.equal((html.match(/data-placeholder="true"/g)??[]).length,4);
    assert.doesNotMatch(html,/16:9|9:16|4:5|Hardy|Carbon Hunter|enquire/);
  }
});

// Exercise the installed framework response path, not a hand-written serializer.
test('metadata route responses serialize canonical public XML and private robots exclusions',async()=>{
  const {handleMetadataRouteRequest}=await import('../node_modules/vinext/dist/server/metadata-route-response.js');
  const {launchManufacturerChannels}=await load('lib/domain/manufacturer-channels.ts');
  const sitemapModule=await load('app/sitemap.ts',{listNewsSlugs:async()=>['monday-muse-2026-10-12'],
    getVerifiedFoundingBrandChannels:async()=>launchManufacturerChannels,
    listPublishedAcademyCourseSlugs:async()=>[],
  });
  const robotsModule=await load('app/robots.ts');
  const metadataRoutes=[
    {type:'sitemap',servedUrl:'/sitemap.xml',contentType:'application/xml',isDynamic:true,module:sitemapModule},
    {type:'robots',servedUrl:'/robots.txt',contentType:'text/plain',isDynamic:true,module:robotsModule},
  ];
  const request=cleanPathname=>handleMetadataRouteRequest({metadataRoutes,cleanPathname,makeThenableParams:params=>Promise.resolve(params)});
  const response=await request('/sitemap.xml');
  assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/^application\/xml/);
  assert.equal(response.headers.get('cache-control'),'public, max-age=0, must-revalidate');
  const xml=await response.text();assert.match(xml,/<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
  const urls=[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
  const owned=['/','/watch','/brands','/shooting-sports','/creators',...launchManufacturerChannels.map(c=>c.channelPath)];
  for(const path of owned)assert.ok(urls.includes(`https://tngo.tv${path}`),path);
  assert.equal(urls.length,new Set(urls).size);
  for(const url of urls){assert.equal(new URL(url).origin,'https://tngo.tv');assert.doesNotMatch(url,/studio|account|checkout|learn\/|academy\/library|preview|upcoming|activate|\/tv$/);}
  const robots=await request('/robots.txt');assert.equal(robots.status,200);assert.match(robots.headers.get('content-type'),/^text\/plain/);
  const text=await robots.text();assert.match(text,/User-Agent: \*/i);assert.match(text,/Sitemap: https:\/\/tngo.tv\/sitemap.xml/);
  for(const path of robotsModule.default().rules.disallow)assert.ok(text.split('\n').includes(`Disallow: ${path}`),path);
  assert.equal(await request('/not-a-metadata-route'),null);
});

test('serialized sitemap does not fabricate catalogue entries on empty or failed eligibility',async()=>{
  const {handleMetadataRouteRequest}=await import('../node_modules/vinext/dist/server/metadata-route-response.js');
  for(const state of ['empty','brand-failed','course-failed']){
    const routeModule=await load('app/sitemap.ts',{listNewsSlugs:async()=>['monday-muse-2026-10-12'],
      getVerifiedFoundingBrandChannels:async()=>{if(state==='brand-failed')throw Error('Fixture eligibility failure');return [];},
      listPublishedAcademyCourseSlugs:async()=>{if(state==='course-failed')throw Error('Fixture eligibility failure');return [];},
    });
    const request=()=>handleMetadataRouteRequest({metadataRoutes:[{type:'sitemap',servedUrl:'/sitemap.xml',contentType:'application/xml',isDynamic:true,module:routeModule}],cleanPathname:'/sitemap.xml',makeThenableParams:params=>Promise.resolve(params)});
    if(state!=='empty')await assert.rejects(request,/Fixture eligibility failure/);
    else{const xml=await (await request()).text();assert.doesNotMatch(xml,/\/manufacturers\/|\/academy\/courses\//);assert.match(xml,/<loc>https:\/\/tngo.tv\/watch<\/loc>/);}
  }
});
