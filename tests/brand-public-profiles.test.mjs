import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFile, readdir } from 'node:fs/promises';
import { load, insert } from './helpers/studios-fixture.mjs';
async function fixture(existingSlug) {
    const raw = new DatabaseSync(':memory:');
    raw.exec('PRAGMA foreign_keys=ON');
    for (const file of (await readdir('drizzle')).filter(f => /^\d.*\.sql$/.test(f)).sort()) {
        raw.exec(await readFile('drizzle/' + file, 'utf8'));
        if (file.startsWith('0000_'))
            insert(raw, 'organizations', { id: 'org_tngo', slug: 'tngo', name: 'TNGO', kind: 'platform' });
    }
    let queryCount = 0, beforeBatch = null;
    class Statement {
        constructor(sql, args = []) { this.sql = sql; this.args = args; }
        bind(...args) { return new Statement(this.sql, args); }
        async first() { queryCount++; return raw.prepare(this.sql).get(...this.args) ?? null; }
        async all() { queryCount++; return { results: raw.prepare(this.sql).all(...this.args) }; }
        async run() { return { success: true, meta: { changes: Number(raw.prepare(this.sql).run(...this.args).changes) } }; }
    }
    const db = { prepare: sql => new Statement(sql), async batch(statements) { if (beforeBatch) {
            const callback = beforeBatch;
            beforeBatch = null;
            callback();
        } raw.exec('BEGIN IMMEDIATE'); try {
            const results = [];
            for (const s of statements)
                results.push(await s.run());
            raw.exec('COMMIT');
            return results;
        }
        catch (error) {
            raw.exec('ROLLBACK');
            throw error;
        } } };
    const deps = { getD1: () => db, requestId: () => crypto.randomUUID(), ...await load('lib/server/crypto.ts') };
    Object.assign(deps, await load('lib/server/brand-studio.ts', deps), await load('lib/domain/channel-studio.ts'));
    const helpers = await load('lib/server/brand-public-profiles.ts', deps);
    const resolver = await load('lib/server/founding-brand-channels.ts', { ...deps, ...helpers, ...await load('lib/domain/manufacturer-channels.ts') });
    const request = new Request('https://fixture.test/action');
    const existing = existingSlug ? raw.prepare('SELECT * FROM channels WHERE slug=?').get(existingSlug) : null;
    const channelId = existing?.id ?? 'new-manufacturer';
    const slug = existing?.slug ?? 'new-manufacturer';
    if (!existing)
        insert(raw, 'channels', { id: channelId, organization_id: 'org_tngo', slug: 'new-manufacturer', name: 'New Manufacturer', channel_type: 'manufacturer', verification_status: 'pending', publishing_status: 'draft', version: 1 });
    if (!existing)
        insert(raw, 'channel_studio_workspaces', { channel_id: channelId, organization_id: 'org_tngo', status: 'active', template_key: 'standard_channel_v1', template_version: 1, terms_version: 'manufacturer_media_terms_v1', created_by: 'owner@fixture.test', updated_by: 'owner@fixture.test', version: 1 });
    function artwork(slot, status = 'approved') {
        const spec = deps.CHANNEL_ARTWORK_SPECS.find(s => s.slot === slot);
        insert(raw, 'media_assets', { id: 'asset-' + slot, organization_id: 'org_tngo', kind: 'channel_artwork', storage_key: 'private/' + slot, status: 'ready', archive_provider: 'r2_owned', mime_type: 'image/png', byte_size: 16 });
        insert(raw, 'channel_artwork_assets', { id: 'art-' + slot, organization_id: 'org_tngo', channel_id: channelId, slot, asset_id: 'asset-' + slot, width: spec.width, height: spec.height, alt_text: 'Authentic ' + slot, status, submitted_by: 'editor@fixture.test', reviewed_by: status === 'approved' ? 'owner@fixture.test' : null, reviewed_at: status === 'approved' ? '2026-10-01T00:00:00Z' : null, version: 1 });
    }
    const draft = { description: 'An authentic manufacturer channel.', officialContactUrl: 'https://brand.example/contact', recipients: [{ id: 'sales', label: 'Sales', email: 'sales@brand.example' }] };
    const save = (expectedVersion, fields = {}) => helpers.saveBrandPublicProfile(channelId, 'editor@fixture.test', request, { expectedVersion, ...draft, ...fields });
    const review = (expectedVersion, action = 'publish', fields = {}) => helpers.reviewBrandPublicProfile(slug, 'owner@fixture.test', request, { expectedVersion, action, officialChannelDisclosure: 'From New Manufacturer’s official channel.', ...fields });
    return { raw, db, deps, helpers, resolver, request, channelId, artwork, draft, save, review, setRace(fn) { beforeBatch = fn; }, resetCount() { queryCount = 0; }, count: () => queryCount, close: () => raw.close() };
}
test('new brand publishes approved exact assets, keeps later profile drafts private, and withdraws', async () => {
    const f = await fixture();
    try {
        assert.equal((await f.helpers.getBrandPublicProfile(f.channelId)).version, 0);
        await f.save(0);
        assert.equal(await f.helpers.getPublishedBrandProfile('new-manufacturer'), null);
        await assert.rejects(f.review(1), error => error.code === 'PROFILE_APPROVAL_REQUIRED');
        for (const slot of ['logo_on_light', 'channel_hero', 'channel_hero_mobile'])
            f.artwork(slot);
        assert.equal(await f.resolver.getVerifiedBrandChannel('new-manufacturer'), null);
        const published = await f.review(1);
        assert.equal(published.status, 'published');
        assert.equal(published.version, 2);
        assert.ok((await f.resolver.getVerifiedFoundingBrandChannels()).some(c => c.slug === 'new-manufacturer'));
        const publicProfile = await f.helpers.getPublishedBrandProfile('new-manufacturer');
        assert.equal(publicProfile.name, 'New Manufacturer');
        assert.equal(publicProfile.logo.hero, publicProfile.logo.card);
        assert.ok(!JSON.stringify(publicProfile).includes('storageKey'));
        assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM channel_relationship_disclosures WHERE channel_id=?").get(f.channelId).n, 1);
        await f.save(2, { description: 'A later private draft.' });
        assert.equal((await f.resolver.getVerifiedBrandChannel('new-manufacturer')).description, f.draft.description);
        f.artwork('compact_mark', 'pending_review');
        assert.ok(await f.helpers.getPublishedBrandProfile('new-manufacturer'), 'optional draft is not part of published identity');
        f.resetCount();
        assert.equal((await f.helpers.getPublishedBrandProfiles()).length, 1);
        assert.equal(f.count(), 3, 'directory uses three queries regardless of brand count');
        await f.review(3, 'withdraw');
        assert.equal(await f.resolver.getVerifiedBrandChannel('new-manufacturer'), null);
        assert.equal(await f.helpers.getPublishedBrandProfile('new-manufacturer'), null);
        assert.equal(await f.helpers.getPublishedBrandArtwork('new-manufacturer', 'channel_hero'), null);
    }
    finally {
        f.close();
    }
});
test('stale publication is rejected and asset changes revoke exact public projection', async () => {
    const f = await fixture();
    try {
        await f.save(0);
        for (const slot of ['logo_on_light', 'channel_hero', 'channel_hero_mobile'])
            f.artwork(slot);
        await f.review(1);
        await assert.rejects(f.review(1), e => e.code === 'PROFILE_VERSION_CONFLICT');
        f.raw.exec("UPDATE channel_artwork_assets SET status='hidden',version=version+1 WHERE slot='channel_hero'");
        assert.equal(await f.helpers.getPublishedBrandProfile('new-manufacturer'), null);
        assert.equal(await f.helpers.getPublishedBrandArtwork('new-manufacturer', 'channel_hero'), null);
    }
    finally {
        f.close();
    }
});
test('publication race rolls back new disclosure, channel activation and audit', async () => {
    const f = await fixture();
    try {
        await f.save(0);
        for (const slot of ['logo_on_light', 'channel_hero', 'channel_hero_mobile'])
            f.artwork(slot);
        f.setRace(() => f.raw.exec("UPDATE channel_artwork_assets SET status='hidden',version=version+1 WHERE slot='channel_hero'"));
        await assert.rejects(f.review(1), e => e.code === 'PROFILE_VERSION_CONFLICT');
        assert.equal(f.raw.prepare("SELECT publishing_status FROM channels WHERE id=?").get(f.channelId).publishing_status, 'draft');
        assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM channel_relationship_disclosures WHERE channel_id=?").get(f.channelId).n, 0);
        assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM channel_audit_events WHERE action='channel_public_profile.published'").get().n, 0);
        assert.equal((await f.helpers.getBrandPublicProfile(f.channelId)).version, 1);
    }
    finally {
        f.close();
    }
});
test('safe input and draft CAS reject invalid URLs, duplicate routes and stale writers', async () => {
    const f = await fixture();
    try {
        for (const officialContactUrl of ['javascript:alert(1)', 'http://brand.example', 'https://user:secret@brand.example'])
            await assert.rejects(f.save(0, { officialContactUrl }), e => e.code === 'PROFILE_URL_INVALID');
        await assert.rejects(f.save(0, { recipients: [f.draft.recipients[0], f.draft.recipients[0]] }), e => e.code === 'PROFILE_ROUTE_DUPLICATE');
        await f.save(0);
        await assert.rejects(f.save(0), e => e.code === 'PROFILE_VERSION_CONFLICT');
        assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM channel_audit_events WHERE action='channel_public_profile.saved'").get().n, 1);
    }
    finally {
        f.close();
    }
});
test('founding brand never falls back to old static presentation after withdrawal', async () => {
    const f = await fixture('pof-usa');
    try {
        assert.ok(await f.resolver.getVerifiedBrandChannel('pof-usa'));
        await f.save(0);
        for (const slot of ['logo_on_light', 'channel_hero', 'channel_hero_mobile'])
            f.artwork(slot);
        await f.review(1);
        await f.review(2, 'withdraw');
        // Even a separate channel reactivation cannot undo explicit profile withdrawal.
        f.raw.prepare("UPDATE channels SET publishing_status='active',verification_status='verified' WHERE id=?").run(f.channelId);
        assert.equal(await f.resolver.getVerifiedBrandChannel('pof-usa'), null);
        assert.ok(!(await f.resolver.getVerifiedFoundingBrandChannels()).some(c => c.slug === 'pof-usa'));
    }
    finally {
        f.close();
    }
});
test('asset readiness race cannot commit profile approval or its new disclosure', async () => {
    const f = await fixture();
    try {
        await f.save(0);
        for (const slot of ['logo_on_light', 'channel_hero', 'channel_hero_mobile'])
            f.artwork(slot);
        f.setRace(() => f.raw.exec("UPDATE media_assets SET status='error' WHERE id='asset-channel_hero'"));
        await assert.rejects(f.review(1), e => e.code === 'PROFILE_VERSION_CONFLICT');
        assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM channel_relationship_disclosures WHERE channel_id=?").get(f.channelId).n, 0);
        assert.equal((await f.helpers.getBrandPublicProfile(f.channelId)).version, 1);
    }
    finally {
        f.close();
    }
});
test('thirty approved profiles use a bounded directory query count', async () => {
    const f = await fixture();
    try {
        await f.save(0);
        for (const slot of ['logo_on_light', 'channel_hero', 'channel_hero_mobile'])
            f.artwork(slot);
        await f.review(1);
        const original = JSON.parse(f.raw.prepare("SELECT published_json FROM channel_public_profiles WHERE channel_id=?").get(f.channelId).published_json);
        for (let i = 1; i < 30; i++) {
            const id = `additional-brand-${i}`, name = `Additional Brand ${i}`;
            insert(f.raw, 'channels', { id, organization_id: 'org_tngo', slug: id, name, channel_type: 'manufacturer', verification_status: 'verified', publishing_status: 'active', version: 2 });
            insert(f.raw, 'channel_studio_workspaces', { channel_id: id, organization_id: 'org_tngo', status: 'active', template_key: 'standard_channel_v1', template_version: 1, terms_version: 'manufacturer_media_terms_v1', created_by: 'owner@fixture.test', updated_by: 'owner@fixture.test', version: 1 });
            const snapshot = structuredClone(original);
            snapshot.name = name;
            for (const artwork of snapshot.artwork) {
                artwork.id = `${id}-${artwork.slot}`;
                artwork.channelId = id;
                const spec = f.deps.CHANNEL_ARTWORK_SPECS.find(s => s.slot === artwork.slot);
                insert(f.raw, 'channel_artwork_assets', { id: artwork.id, organization_id: 'org_tngo', channel_id: id, slot: artwork.slot, asset_id: artwork.assetId, width: spec.width, height: spec.height, alt_text: artwork.alt, status: 'approved', submitted_by: 'owner@fixture.test', reviewed_by: artwork.reviewedBy, reviewed_at: artwork.reviewedAt, version: artwork.version });
            }
            for (const disclosure of snapshot.disclosures) {
                disclosure.id = `${id}-disclosure`;
                disclosure.channelId = id;
                insert(f.raw, 'channel_relationship_disclosures', { id: disclosure.id, organization_id: 'org_tngo', channel_id: id, disclosure_kind: disclosure.kind, disclosure_text: disclosure.text, version: disclosure.version, status: 'active', recorded_by: 'owner@fixture.test' });
            }
            insert(f.raw, 'channel_public_profiles', { channel_id: id, organization_id: 'org_tngo', draft_json: JSON.stringify(f.draft), published_json: JSON.stringify(snapshot), status: 'published', version: 2, publication_token: id, updated_by: 'owner@fixture.test', published_by: 'owner@fixture.test', published_at: '2026-10-01' });
        }
        f.resetCount();
        assert.equal((await f.helpers.getPublishedBrandProfiles()).length, 30);
        assert.equal(f.count(), 3);
        f.resetCount();
        assert.equal((await f.resolver.getVerifiedFoundingBrandChannels()).filter(c => c.slug === 'new-manufacturer' || c.slug.startsWith('additional-brand-')).length, 30);
        assert.equal(f.count(), 4);
    }
    finally {
        f.close();
    }
});

test('explicit owner disclosure edits append versions and suspended workspaces fail closed', async () => {
 const f=await fixture();try {
  await f.save(0);for(const slot of ['logo_on_light','channel_hero','channel_hero_mobile'])f.artwork(slot);
  await f.review(1);await f.review(2,'publish',{officialChannelDisclosure:'Official manufacturer programming supplied by New Manufacturer.'});
  assert.equal((await f.helpers.getPublishedBrandProfile('new-manufacturer')).officialChannelDisclosure,'Official manufacturer programming supplied by New Manufacturer.');
  assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM channel_relationship_disclosures WHERE channel_id=?").get(f.channelId).n,2);
  f.raw.prepare("UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id=?").run(f.channelId);
  assert.equal(await f.helpers.getPublishedBrandProfile('new-manufacturer'),null);
  assert.equal(await f.helpers.getPublishedBrandArtwork('new-manufacturer','channel_hero'),null);
 }finally{f.close();}
});

test('profile HTTP routes require scoped editor or same-origin owner authorization before writes', async () => {
 const f=await fixture();try {
  const denial=new Response('Forbidden',{status:403});let writes=0;
  const brand=await load('app/api/brand-studio/channels/[slug]/public-profile/route.ts',{
   requireBrandChannel:async(_request,slug,role,options)=>{assert.equal(slug,'new-manufacturer');assert.equal(role,'brand_editor');assert.equal(options.sameOrigin,true);return {response:denial};},
   saveBrandPublicProfile:async()=>{writes++;},
  });
  assert.equal((await brand.POST(new Request('https://fixture.test',{method:'POST'}),{params:Promise.resolve({slug:'new-manufacturer'})})).status,403);
  const owner=await load('app/api/studio/brand-public-profiles/[slug]/route.ts',{
   requireStudioOwner:async(_request,options)=>{assert.equal(options.sameOrigin,true);return {response:denial};},
   reviewBrandPublicProfile:async()=>{writes++;},
  });
  assert.equal((await owner.POST(new Request('https://fixture.test',{method:'POST'}),{params:Promise.resolve({slug:'new-manufacturer'})})).status,403);assert.equal(writes,0);
 }finally{f.close();}
});

test('anonymous artwork delivers only approved snapshot bytes and never exposes private storage keys',async()=>{
 const f=await fixture();try{
  await f.save(0);for(const slot of ['logo_on_light','channel_hero','channel_hero_mobile'])f.artwork(slot);await f.review(1);
  let reads=0;
  const route=await load('app/api/v1/brand-artwork/[slug]/[slot]/route.ts',{...f.helpers,getMediaBucket:()=>({async get(key){reads++;assert.equal(key,'private/channel_hero');return {body:new Uint8Array(16),size:16,httpEtag:'"fixture"'};}})});
  const context={params:Promise.resolve({slug:'new-manufacturer',slot:'channel_hero'})};
  const response=await route.GET(f.request,context);assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');assert.equal((await response.arrayBuffer()).byteLength,16);assert.ok(!JSON.stringify([...response.headers]).includes('private/'));
  await f.review(2,'withdraw');assert.equal((await route.GET(f.request,context)).status,404);assert.equal(reads,1);
 }finally{f.close();}
});

test('artwork approval identity cannot be redirected to different bytes',async()=>{
 const f=await fixture();try{
  f.artwork('channel_hero');
  for(const [column,value] of [['storage_key','other/private-key'],['sha256','different'],['mime_type','text/html'],['byte_size',999],['archive_provider','external']])assert.throws(()=>f.raw.prepare(`UPDATE media_assets SET ${column}=? WHERE id='asset-channel_hero'`).run(value),/artwork bytes are immutable/);
  f.raw.exec("UPDATE media_assets SET status='error' WHERE id='asset-channel_hero'");
  assert.equal(f.raw.prepare("SELECT status FROM media_assets WHERE id='asset-channel_hero'").get().status,'error');
 }finally{f.close();}
});

test('profile updates and customer stories stay bounded and destinations reject executable URLs', async()=>{
 const f=await fixture();
 try {
  const valid={...f.draft,websiteUrl:'https://example.com',updates:[{title:'Brand news',description:'A reviewed announcement.',url:'https://example.com/news',kind:'News'}],userExperienceVideoIds:['public-video']};
  const checked=f.helpers.validateBrandProfileDraft(valid);
  assert.equal(checked.updates.length,1);assert.deepEqual(checked.userExperienceVideoIds,['public-video']);
  assert.throws(()=>f.helpers.validateBrandProfileDraft({...valid,websiteUrl:'javascript:alert(1)'}));
  assert.throws(()=>f.helpers.validateBrandProfileDraft({...valid,updates:Array(4).fill(valid.updates[0])}));
  assert.throws(()=>f.helpers.validateBrandProfileDraft({...valid,userExperienceVideoIds:['same','same']}));
 } finally { f.raw.close(); }
});

test('customer stories and updates persist privately until profile review',async()=>{
 const f=await fixture();
 try {
  const fields={websiteUrl:'https://brand.example/',userExperienceVideoIds:['reviewed-story'],updates:[{kind:'News',title:'Company update',description:'Reviewed brand news.',url:'https://brand.example/news'}]};
  await f.save(0,fields);
  assert.equal(await f.helpers.getPublishedBrandProfile('new-manufacturer'),null);
  for(const slot of ['logo_on_light','channel_hero','channel_hero_mobile'])f.artwork(slot);
  await f.review(1);
  const published=await f.helpers.getPublishedBrandProfile('new-manufacturer');
  assert.equal(published.websiteUrl,fields.websiteUrl);assert.deepEqual(published.updates,fields.updates);assert.deepEqual(published.userExperienceVideoIds,fields.userExperienceVideoIds);
  await f.save(2,{...fields,updates:[]});
  assert.equal((await f.helpers.getPublishedBrandProfile('new-manufacturer')).updates.length,1);
 }finally{f.close();}
});
