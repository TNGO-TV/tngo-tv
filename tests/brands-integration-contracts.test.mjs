import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './helpers/studios-fixture.mjs';

test('Worker preserves both publication caches and the authentication/recovery renderer', async () => {
  const betaDomain=await load('lib/domain/beta.ts'),betaGate=await load('lib/server/beta-gate.ts',betaDomain);
  const watch = await load('worker/watch-cache.ts');
  const brand = await load('worker/brand-page-cache.ts');
  const entries = new Map(), pending = [], rendered = [], authenticated = [], recovered = [];
  let revision = 1;
  const cache = { match: async key => entries.get(key.url)?.clone(), put: async (key, response) => entries.set(key.url, response) };
  const db = { prepare: sql => ({ sql, first: async () => ({ version: revision }) }), batch: async () => [{ success: true, results: [{ revision }] }] };
  const priorCaches = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: { default: cache } });
  try {
    const { default: worker } = await load('worker/index.ts', {
      ...watch, ...brand, ...betaDomain, ...betaGate,
      applySecurityHeaders: headers => headers.set('x-fixture-security', 'applied'),
      serviceEntryRedirect: () => null, legacyWebsiteRedirect: () => null,
      merchandiseReturnRedirect: () => null, ownerBackup: async () => null,
      triggersNewsSync: () => false, isIndexableNewsPath: () => false,
      withPageRecovery: (request, render) => { recovered.push(request.url); return render(); },
      handleCustomerAuthentication: (request, _env, render) => { authenticated.push(request.url); return render(); },
      handler: { fetch: async request => { rendered.push(request.url); return new Response(`render ${rendered.length}`, { headers: { 'content-type': 'text/html' } }); } },
    });
    const run = async (path, headers = {}) => {
      const response = await worker.fetch(new Request(`https://fixture.test${path}`, { headers: { accept: 'text/html', ...headers } }), { DB: db, BETA_GATE:'off' }, { waitUntil: p => pending.push(p) });
      await Promise.all(pending.splice(0));
      assert.equal(response.headers.get('x-fixture-security'), 'applied');
      return response.text();
    };
    for (const path of ['/watch', '/brands', '/brands/pof-usa']) {
      const before = rendered.length;
      const first = await run(path);
      assert.equal(await run(path), first);
      assert.equal(rendered.length, before + 1, `${path} uses its own cache`);
      revision++;
      assert.notEqual(await run(path), first, `${path} invalidates on publication revision`);
      for (const headers of [{ cookie: 'fixture' }, { authorization: 'Bearer fixture' }, { rsc: '1' }]) {
        const count = rendered.length;
        await run(path, headers); await run(path, headers);
        assert.equal(rendered.length, count + 2, `${path} bypasses personalized/RSC HTML`);
      }
    }
    assert.deepEqual(authenticated, rendered);
    assert.deepEqual(recovered, rendered);
    assert.ok([...entries.keys()].some(url => url.includes('__watch_revision')));
    assert.ok([...entries.keys()].some(url => url.includes('__brand_revision')));
    delete globalThis.caches;
    const before = rendered.length;
    await run('/watch'); await run('/brands');
    assert.equal(rendered.length, before + 2, 'missing edge cache keeps the ordinary renderer');
  } finally {
    if (priorCaches) Object.defineProperty(globalThis, 'caches', priorCaches);
    else delete globalThis.caches;
  }
});

test('shared Flare endpoint retains Brands w and Watch width derivatives and publication checks', async () => {
  const transforms = [], outputs = [];
  let published = true, reads = 0;
  const env = { IMAGES: { input: () => ({ transform: options => {
    transforms.push(options);
    return { output: async options => { outputs.push(options); return { response: () => new Response('fixture bytes') }; } };
  } }) } };
  const domain = await load('lib/domain/brand-presentation.ts');
  const images = await load('lib/server/watch-image.ts', { env });
  const { GET } = await load('app/api/v1/channels/[slug]/flares/[flareId]/image/route.ts', {
    ...domain, ...images, env,
    flareImage: async () => published ? { imageKey: 'fixture' } : null,
    getMediaBucket: () => ({ get: async () => { reads++; return { body: new ReadableStream(), httpMetadata: { contentType: 'image/jpeg' } }; } }),
  });
  const context = { params: Promise.resolve({ slug: 'pof-usa', flareId: 'flare_' + 'a'.repeat(32) }) };
  const run = query => GET(new Request('https://fixture.test/image' + query, { headers: { accept: 'image/avif,image/webp' } }), context);
  const brand = await run('?w=640');
  assert.equal(brand.headers.get('content-type'), 'image/webp');
  assert.deepEqual(transforms.pop(), { width: 640, fit: 'scale-down' });
  assert.deepEqual(outputs.pop(), { format: 'image/webp', quality: 82 });
  const watch = await run('?width=800');
  assert.equal(watch.headers.get('content-type'), 'image/avif');
  assert.deepEqual(transforms.pop(), { width: 800 });
  assert.deepEqual(outputs.pop(), { format: 'image/avif', quality: 85 });
  const beforeInvalid = reads;
  assert.equal((await run('?w=123')).status, 400);
  assert.equal(reads, beforeInvalid);
  published = false;
  for (const query of ['?w=640', '?width=800']) assert.equal((await run(query)).status, 404);
  assert.equal(reads, beforeInvalid, 'withdrawn media never reaches storage for either caller');
});
test('beta gate denies private pages inside authentication before either public cache can be read',async()=>{
 const betaDomain=await load('lib/domain/beta.ts'),betaGate=await load('lib/server/beta-gate.ts',{...betaDomain,getCustomerContext:()=>({user:null})});let rendered=0,authenticated=0;
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'caches');Object.defineProperty(globalThis,'caches',{configurable:true,value:{default:{match:()=>{throw Error('Public cache must not be read while gated');}}}});
 try{const {default:worker}=await load('worker/index.ts',{...betaDomain,...betaGate,applySecurityHeaders:()=>{},serviceEntryRedirect:()=>null,legacyWebsiteRedirect:()=>null,merchandiseReturnRedirect:()=>null,ownerBackup:async()=>null,triggersNewsSync:()=>false,isIndexableNewsPath:()=>false,withPageRecovery:(_request,render)=>render(),handleCustomerAuthentication:(_request,_env,render,all)=>{assert.equal(all,true);authenticated++;return render();},handler:{fetch:async()=>{rendered++;return new Response('Private content');}}});
 const response=await worker.fetch(new Request('https://fixture.test/brands'),{DB:{}},{waitUntil:()=>{}});assert.equal(response.status,303);assert.equal(response.headers.get('location'),'/request-access');assert.equal(response.headers.get('cache-control'),'private, no-store');assert.equal(authenticated,1);assert.equal(rendered,0);
 }finally{if(descriptor)Object.defineProperty(globalThis,'caches',descriptor);else delete globalThis.caches;}
});
test('legal pages and authenticated provider callbacks remain independent of browser Clerk authentication',async()=>{
 const betaDomain=await load('lib/domain/beta.ts'),betaGate=await load('lib/server/beta-gate.ts',betaDomain),clerk=await load('lib/server/clerk-customer.ts',{clerkConfiguration:()=>{throw Error('Browser Clerk must not run for this public path');}});
 const {default:worker}=await load('worker/index.ts',{...betaDomain,...betaGate,...clerk,applySecurityHeaders:()=>{},serviceEntryRedirect:()=>null,legacyWebsiteRedirect:()=>null,merchandiseReturnRedirect:()=>null,ownerBackup:async()=>null,triggersNewsSync:()=>false,isIndexableNewsPath:()=>false,withPageRecovery:(_request,render)=>render(),handler:{fetch:async()=>new Response('Public entry')}});
 for(const path of ['/legal/privacy','/api/internal/beta/delivery-events','/api/mobile/v1/session']){
  const response=await worker.fetch(new Request('https://fixture.test'+path,{headers:{authorization:'Bearer provider-token'}}),{DB:{},TNGO_CLERK_ENABLED:'true'},{waitUntil:()=>{}});assert.equal(response.status,200,path);
 }
});
