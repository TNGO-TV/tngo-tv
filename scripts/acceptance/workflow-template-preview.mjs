// Synthetic, loopback-only browser preview. No production services or secrets.
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createStudioTemplateDraft, listStudioTemplates } from '../../lib/domain/studio-templates/index.js';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const portArg = process.argv.slice(2);
if (portArg.length && (portArg.length !== 2 || portArg[0] !== '--port')) throw Error('Usage: node scripts/acceptance/workflow-template-preview.mjs [--port 5197]');
const port = portArg.length ? Number(portArg[1]) : 5197;
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Port must be 1024–65535.');
const output = await mkdtemp(join(tmpdir(), 'tngo-workflow-preview-'));
const require = createRequire(import.meta.url);
const academyIds = new Set(listStudioTemplates({ audience: 'academy' }).map(item => item.id));

await build({
  stdin: {
    contents: `import React from 'react';import{renderToStaticMarkup}from'react-dom/server';import Page from './app/studio/templates/page.tsx';export const html=renderToStaticMarkup(<div className="operationsStudio"><Page/></div>);`,
    resolveDir: repo, loader: 'tsx',
  },
  bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic',
  outfile: join(output, 'hub.cjs'), loader: { '.css': 'empty' },
});
const { html: hub } = require(join(output, 'hub.cjs'));

const browserSource = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import CourseStudio from './app/course-studio/course-studio.tsx';
import AdvertisePage from './app/advertise/page.tsx';
import OdooCatalogPage from './app/studio/odoo/page.tsx';
import {listStudioTemplates} from './lib/domain/studio-templates/index.js';
import './app/globals.css';
import './app/studio/studio.css';
import './app/studio/studio-navigation.css';
import './app/studio/templates/templates.css';
import './app/course-studio/course-studio.css';
const nativeFetch=window.fetch.bind(window);
window.fetch=(input,init)=>{
  const url=new URL(input instanceof Request?input.url:String(input),location.href);
  if(url.origin!==location.origin)return Promise.reject(new Error('External requests are disabled in this synthetic preview.'));
  return nativeFetch(input,init);
};
const message=document.getElementById('preview-message');
document.addEventListener('click',event=>{
  const link=event.target instanceof Element?event.target.closest('a'):null;
  if(link&&new URL(link.href,location.href).origin!==location.origin){
    event.preventDefault();
    message.textContent='External Odoo links are disabled in this preview. Their displayed destinations are unchanged.';
  }
},true);
document.getElementById('preview-fail').addEventListener('click',async()=>{
  const action=location.pathname==='/advertise'?'fail-enquiry-next':'fail-next';
  const response=await fetch('/__preview/control',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action})});
  message.textContent=response.ok?'The next save attempt will fail once. Your typed text remains in place.':'Preview control failed.';
});
document.getElementById('preview-reset').addEventListener('click',async()=>{
  const response=await fetch('/__preview/control',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'reset'})});
  if(response.ok)location.assign(location.pathname+location.search.replace(/([?&])failFirst=1(?:&|$)/,'$1').replace(/[?&]$/,''));
});
const root=document.getElementById('course-root');
if(root){
  const values=new URLSearchParams(location.search).getAll('template');
  const candidate=values.length===1?values[0]:'';
  const initialTemplateId=listStudioTemplates({audience:'academy'}).some(item=>item.id===candidate)?candidate:'';
  createRoot(root).render(<CourseStudio initialTemplateId={initialTemplateId} previewAvailable={false}/>);
}
const enquiryRoot=document.getElementById('enquiry-root');
if(enquiryRoot)createRoot(enquiryRoot).render(<AdvertisePage/>);
const catalogueRoot=document.getElementById('catalogue-root');
if(catalogueRoot)createRoot(catalogueRoot).render(<div className="operationsStudio"><OdooCatalogPage/></div>);
`;
await build({
  stdin: { contents: browserSource, resolveDir: repo, loader: 'tsx' },
  bundle: true, platform: 'browser', format: 'iife', jsx: 'automatic', conditions: ['style'],
  outfile: join(output, 'app.js'),
  plugins: [{ name: 'preview-shell', setup(builder) {
    builder.onResolve({ filter: /^next\/link$/ }, () => ({ path: 'next/link', namespace: 'preview' }));
    builder.onResolve({ filter: /(?:^|\/)site-header$/ }, () => ({ path: 'site-header', namespace: 'preview' }));
    builder.onResolve({ filter: /(?:^|\/)age-gate$/ }, () => ({ path: 'age-gate', namespace: 'preview' }));
    builder.onLoad({ filter: /.*/, namespace: 'preview' }, args => ({
      contents: args.path === 'site-header'
        ? `import React from 'react';export function SiteHeader(){return React.createElement('header',{className:'previewSiteHeader'},React.createElement('a',{href:'/advertise'},'TNGo · synthetic public page'));}`
        : args.path === 'age-gate'
          ? `export function AgeGateBoundary(){return null;}`
          : `import React from 'react';export default function Link({children,prefetch,replace,scroll,...props}){return React.createElement('a',props,children);}`,
      loader: 'js', resolveDir: repo,
    }));
  } }],
});
const assets = new Map([
  ['/__preview/app.js', [await readFile(join(output, 'app.js')), 'text/javascript; charset=utf-8']],
  ['/__preview/app.css', [await readFile(join(output, 'app.css')), 'text/css; charset=utf-8']],
  ['/tngo-logo.png', [await readFile(join(repo, 'public/tngo-logo.png')), 'image/png']],
]);

function freshState() {
  return {
    failNext: false, attempts: [], replays: new Map(),
    enquiryFailNext: false, enquiryUnavailable: false, enquiryAttempts: [], enquiries: new Map(), catalogueScenario: 'fresh', queueScenario: 'held',
    payload: {
      actor: 'synthetic-owner@preview.invalid', isOwner: true, role: 'owner',
      academyChannels: [{ id: 'preview-academy', slug: 'academy', name: 'Synthetic Academy' }],
      instructors: [], courses: [], modules: [], lessons: [], opportunities: [],
      commerce: { providerConfigured: false, webhookConfigured: false, testCheckoutEnabled: false, paidPublicationEnabled: false, mode: 'test' },
    },
  };
}
let state = freshState();
const syntheticStyle = `.previewBanner{position:relative;z-index:200;background:#fff2c2;color:#201706;padding:14px 20px;font:14px/1.5 Arial,sans-serif;border-bottom:3px solid #ca7717}.previewBanner strong{display:block;font-size:16px}.previewControls{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:8px}.previewControls a,.previewControls button{display:inline-block;padding:8px 12px;min-height:40px;border:1px solid #785512;background:#fff;color:#201706;font:inherit;cursor:pointer}.previewControls a:focus-visible,.previewControls button:focus-visible{outline:3px solid #6b2400;outline-offset:2px}.previewBanner p{margin:8px 0 0}.previewOutside{padding:32px}.previewSiteHeader{padding:20px 4vw;border-bottom:1px solid #43503e}.previewSiteHeader a{color:#fff;text-decoration:none;font-size:20px;font-weight:700}`;
function page(content) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TNGo synthetic workflow preview</title><link rel="stylesheet" href="/__preview/app.css"><style>${syntheticStyle}</style></head><body><aside class="previewBanner" aria-label="Synthetic preview controls"><strong>Synthetic preview — no live saves</strong>Actual application screens with temporary in-memory records and a simulated owner. Public navigation and the age gate are preview substitutes. No real account, Odoo, email, payment or media service is connected. Use synthetic details only.<div class="previewControls"><a href="/studio/templates">Templates</a><a href="/course-studio?template=academy-programme">Course Studio</a><a href="/advertise">Enquiry form</a><a href="/studio/odoo">Odoo catalogue</a><button id="preview-fail" type="button">Fail next save once</button><button id="preview-reset" type="button">Reset preview data</button><a href="/__preview/state" target="_blank" rel="noopener">Inspect synthetic state ↗</a></div><p id="preview-message" role="status">${state.failNext || state.enquiryFailNext ? 'The next selected save attempt will fail once.' : 'Only course creation and enquiry receipts are simulated. Other save and publication actions are unavailable.'}</p></aside>${content}<script src="/__preview/app.js" defer></script></body></html>`;
}

function catalogueFixture() {
  const scenario = state.catalogueScenario;
  const freshAt = new Date().toISOString();
  const updatedAt = scenario === 'stale' ? new Date(Date.now() - 2 * 86400000).toISOString() : freshAt;
  const missing = scenario === 'missing';
  const restricted = scenario === 'restricted';
  return {
    transferConfigured: !missing, freshness: missing ? 'missing' : scenario === 'stale' ? 'stale' : 'fresh',
    receivedAt: missing ? null : freshAt, sourceUpdatedAt: missing ? null : updatedAt,
    sequence: missing ? null : 1, sourceCourseCount: missing ? null : 1,
    mappingCount: missing ? null : 1, staleMappingCount: missing ? null : 0,
    restrictedMappingCount: missing ? null : restricted ? 1 : 0,
    lastSync: missing ? null : { at: updatedAt, ok: true, code: 'SYNCED' },
    mappingIssues: restricted ? [{ programmeId: 'synthetic-published-course', odooCourseId: 11, status: 'restricted' }] : [],
    nativeCoursesAvailable: true, nativeListLimit: 60,
    courses: [{ course: { id: 'synthetic-published-course', slug: 'synthetic-published-course', title: 'Synthetic published course', shortDescription: 'A synthetic course used only to check the catalogue screen.' },
      metadataStatus: missing ? 'catalog_unavailable' : restricted ? 'restricted_metadata' : scenario === 'stale' ? 'catalog_stale' : 'mapped',
      odooMetadata: !missing && !restricted && scenario !== 'stale' ? { source: 'odoo_native', companyId: 1, websiteId: 1, odooCourseId: 11, title: 'Synthetic mapped Odoo course', courseType: 'training', visibility: 'public', enrollmentPolicy: 'invite', snapshotUpdatedAt: updatedAt } : null }],
  };
}
function send(response, status, body, type = 'application/json; charset=utf-8') {
  response.writeHead(status, {
    'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; media-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
    'referrer-policy': 'no-referrer',
  });
  response.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}
async function jsonBody(request) {
  let size = 0; const parts = [];
  for await (const part of request) {
    size += part.length;
    if (size > 16384) throw Error('BODY_TOO_LARGE');
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

const server = createServer(async (request, response) => {
  try {
    const host = request.headers.host ?? '';
    const url = new URL(request.url ?? '/', `http://${host}`);
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return send(response, 403, { message: 'Loopback preview only.' });
    if (request.method === 'POST' && request.headers.origin !== `http://${host}`) return send(response, 403, { message: 'Preview requests must use the same origin.' });
    if (request.method === 'GET' && assets.has(url.pathname)) {
      const [body, type] = assets.get(url.pathname); return send(response, 200, body, type);
    }
    if (request.method === 'GET' && ['/', '/studio/templates', '/course-studio', '/advertise', '/studio/odoo'].includes(url.pathname)) {
      if (url.pathname === '/course-studio' && url.searchParams.get('failFirst') === '1') state.failNext = true;
      if (url.pathname === '/advertise') {
        state.enquiryUnavailable = url.searchParams.get('unavailable') === '1';
        if (url.searchParams.get('failFirst') === '1') state.enquiryFailNext = true;
      }
      if (url.pathname === '/studio/odoo') {
        state.catalogueScenario = ['missing', 'stale', 'restricted', 'error'].includes(url.searchParams.get('catalogue')) ? url.searchParams.get('catalogue') : 'fresh';
        state.queueScenario = ['ready', 'empty', 'held', 'missing', 'error'].includes(url.searchParams.get('queue')) ? url.searchParams.get('queue') : 'held';
      }
      const content = url.pathname === '/course-studio' ? '<div id="course-root"></div>' : url.pathname === '/advertise' ? '<div id="enquiry-root"></div>' : url.pathname === '/studio/odoo' ? '<div id="catalogue-root"></div>' : hub;
      return send(response, 200, page(content), 'text/html; charset=utf-8');
    }
    if (request.method === 'GET' && url.pathname === '/api/academy-studio/session') return send(response, 200, state.payload);
    if (request.method === 'GET' && url.pathname === '/api/v1/tngo-enquiries') return send(response, 200, { available: !state.enquiryUnavailable });
    if (request.method === 'GET' && url.pathname === '/api/studio/odoo-catalog') return state.catalogueScenario === 'error' ? send(response, 503, { code: 'SYNTHETIC_UNAVAILABLE' }) : send(response, 200, catalogueFixture());
    if (request.method === 'GET' && url.pathname === '/api/studio/odoo-enquiries') return ['missing', 'error'].includes(state.queueScenario)
      ? send(response, 503, { ok: false, code: 'QUEUE_UNAVAILABLE' })
      : send(response, 200, { pendingEligible: state.queueScenario === 'empty' ? 0 : 2 + state.enquiries.size, held: state.queueScenario === 'held' ? 3 : 0 });
    if (request.method === 'GET' && url.pathname === '/__preview/state') return send(response, 200, { synthetic: true, failNext: state.failNext, attempts: state.attempts, payload: state.payload, enquiryAttempts: state.enquiryAttempts, enquiries: [...state.enquiries.values()] });
    if (request.method === 'POST' && url.pathname === '/__preview/control') {
      const body = await jsonBody(request);
      if (body.action === 'reset') state = freshState();
      else if (body.action === 'fail-next') state.failNext = true;
      else if (body.action === 'fail-enquiry-next') state.enquiryFailNext = true;
      else return send(response, 400, { message: 'Unknown preview control.' });
      return send(response, 200, { synthetic: true, failNext: state.failNext });
    }
    if (request.method === 'POST' && url.pathname === '/api/v1/tngo-enquiries') {
      if (state.enquiryUnavailable) return send(response, 503, { accepted: false });
      const body = await jsonBody(request);
      const key = request.headers['idempotency-key'];
      if (typeof key !== 'string' || key.length < 16 || !body.name || !body.replyEmail || !body.subject || typeof body.message !== 'string' || body.message.trim().length < 10 || body.consentConfirmed !== true || body.website) return send(response, 400, { accepted: false });
      const fingerprint = JSON.stringify(body);
      const attempt = { key, outcome: '' }; state.enquiryAttempts.push(attempt);
      if (state.enquiryFailNext) { state.enquiryFailNext = false; attempt.outcome = 'injected-failure'; return send(response, 503, { accepted: false }); }
      const prior = state.enquiries.get(key);
      if (prior && prior.fingerprint !== fingerprint) { attempt.outcome = 'conflict'; return send(response, 409, { accepted: false }); }
      const reference = prior?.reference ?? `TNGO-PREVIEW-${String(state.enquiries.size + 1).padStart(4, '0')}`;
      if (!prior) state.enquiries.set(key, { fingerprint, reference, synthetic: true });
      attempt.outcome = prior ? 'replayed' : 'created';
      return send(response, prior ? 200 : 201, { accepted: true, reference });
    }
    if (request.method === 'POST' && url.pathname === '/api/academy-studio/courses') {
      const body = await jsonBody(request);
      const key = request.headers['idempotency-key'];
      const templateId = body.templateId ?? '';
      if (typeof key !== 'string' || key.length < 16 || typeof body.title !== 'string' || body.title.trim().length < 4 ||
          typeof body.shortDescription !== 'string' || body.shortDescription.trim().length < 20 ||
          body.academyChannelId !== 'preview-academy' || (templateId !== '' && !academyIds.has(templateId))) {
        return send(response, 400, { message: 'Complete the synthetic course title, summary and Academy selection.' });
      }
      const fingerprint = JSON.stringify(body);
      const attempt = { key, templateId, title: body.title, outcome: '' };
      state.attempts.push(attempt);
      if (state.failNext) {
        state.failNext = false; attempt.outcome = 'injected-failure';
        return send(response, 503, { message: 'Synthetic first-attempt failure. Your form is unchanged; retry Create private course studio.' });
      }
      const prior = state.replays.get(key);
      if (prior) {
        attempt.outcome = prior.fingerprint === fingerprint ? 'replayed' : 'conflict';
        return send(response, prior.fingerprint === fingerprint ? 200 : 409, prior.fingerprint === fingerprint ? { ...prior.result, replayed: true } : { message: 'Synthetic retry key conflict.' });
      }
      const draft = templateId ? createStudioTemplateDraft(templateId) : null;
      const id = `preview-course-${state.payload.courses.length + 1}`;
      const modules = (draft?.sections ?? []).map((section, index) => ({
        id: `${id}-module-${index + 1}`, courseId: id, slug: `section-${index + 1}`, title: section.title,
        summary: '', position: (index + 1) * 10, version: 1,
      }));
      const course = {
        id, slug: id, title: body.title.trim(), shortDescription: body.shortDescription.trim(),
        description: '', outcomes: [], audience: '', prerequisites: '', essentials: '', recommendedTools: '',
        level: body.level ?? 'all_levels', accessModel: body.accessModel ?? 'free', paywallEnabled: false,
        priceMinor: Number(body.priceMinor ?? 0), currency: 'USD', estimatedDurationMinutes: null,
        status: 'draft', rightsConfirmed: false, academyChannelId: 'preview-academy',
        academyChannelName: 'Synthetic Academy', academyChannelSlug: 'academy', instructorChannelId: null,
        instructorName: null, instructorProfileStatus: null, role: 'owner', moduleCount: modules.length,
        lessonCount: 0, readyLessonCount: 0, version: 1, submittedAt: null, approvedAt: null, publishedAt: null, commerce: null,
      };
      state.payload.courses.unshift(course); state.payload.modules.push(...modules);
      const result = { course: { id, slug: id, title: course.title, version: 1 }, publication: { automatic: false }, syndication: { automatic: false }, ...(draft ? { template: { id: templateId, moduleCount: modules.length } } : {}) };
      state.replays.set(key, { fingerprint, result }); attempt.outcome = 'created';
      return send(response, 201, result);
    }
    if (url.pathname.startsWith('/api/')) return send(response, 501, { message: 'This operation is unavailable in the synthetic preview. No live request was sent.' });
    return send(response, 404, page('<main class="previewOutside"><h1>Outside this preview</h1><p>Use Templates or Course Studio in the preview controls.</p></main>'), 'text/html; charset=utf-8');
  } catch {
    if (!response.headersSent) send(response, 400, { message: 'Invalid synthetic preview request.' });
    else response.end();
  }
});
server.on('error', error => { console.error(`Preview could not listen: ${error.code ?? 'SERVER_ERROR'}`); process.exitCode = 1; });
server.listen(port, '127.0.0.1', () => console.log(JSON.stringify({
  synthetic: true, url: `http://127.0.0.1:${port}/studio/templates`,
  retryScenario: `http://127.0.0.1:${port}/course-studio?template=academy-programme&failFirst=1`,
  enquiryScenario: `http://127.0.0.1:${port}/advertise?failFirst=1`,
  catalogueScenario: `http://127.0.0.1:${port}/studio/odoo?catalogue=restricted&queue=held`,
  queueErrorScenario: `http://127.0.0.1:${port}/studio/odoo?queue=error`,
  output, note: 'No live saves. Bind address is loopback only. Ctrl+C stops the preview.',
})));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close());
