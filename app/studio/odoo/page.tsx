'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/react';
import { useCustomerSessionEnabled } from '../../account/account-panel';
import type { OdooCatalogDashboard } from '../../../lib/server/odoo-catalog';
import type { OdooEnquiryQueueHealth } from '../../../lib/server/odoo-enquiry-delivery';
import { OdooOperationsPanel } from './operations-panel';
import './odoo.css';

const freshnessLabels: Record<string, string> = {
  fresh: 'Up to date', stale: 'Update needed', refresh_failed: 'Latest update failed',
  missing: 'Awaiting first catalogue', invalid: 'Catalogue needs attention', unavailable: 'Catalogue unavailable',
};
const metadataLabels: Record<string, string> = {
  mapped: 'Odoo details available', unmapped: 'No Odoo mapping', stale_mapping: 'Mapped course missing from Odoo catalogue',
  restricted_metadata: 'Odoo details are restricted', catalog_unavailable: 'Odoo details unavailable',
  catalog_invalid: 'Odoo catalogue needs attention', catalog_stale: 'Odoo update needed', catalog_refresh_failed: 'Latest Odoo update failed',
};
function time(value: string | null) {
  return value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Not yet available';
}

const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const count = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
const optionalTime = (value: unknown) => value === null || (typeof value === 'string' && Number.isFinite(Date.parse(value)));
const text = (value: unknown): value is string => typeof value === 'string' && value.length <= 4096;
function catalogueData(value: unknown): OdooCatalogDashboard {
  if (!record(value) || !text(value.freshness) || !Object.hasOwn(freshnessLabels, value.freshness)
    || typeof value.transferConfigured !== 'boolean' || typeof value.nativeCoursesAvailable !== 'boolean'
    || typeof value.attachmentStoreAvailable !== 'boolean' || value.moduleReadiness !== 'unknown'
    || !optionalTime(value.receivedAt) || !optionalTime(value.sourceUpdatedAt)
    || !count(value.nativeListLimit) || !count(value.attachmentConflictCount)
    || ['sourceCourseCount', 'mappingCount', 'staleMappingCount', 'restrictedMappingCount', 'ownerAttachmentCount', 'sequence'].some(key => value[key] !== null && !count(value[key]))
    || !Array.isArray(value.courses) || value.courses.length > 60
    || !Array.isArray(value.mappingIssues) || value.mappingIssues.length > 100
    || !Array.isArray(value.attachmentIssues) || value.attachmentIssues.length > 100) throw new Error('Invalid catalogue status');
  if (value.lastSync !== null && (!record(value.lastSync) || typeof value.lastSync.ok !== 'boolean' || !text(value.lastSync.code) || !optionalTime(value.lastSync.at))) throw new Error('Invalid sync status');
  for (const item of value.courses) {
    if (!record(item) || !record(item.course) || !text(item.course.id) || !text(item.course.slug)
      || !text(item.course.title) || !text(item.course.shortDescription) || !text(item.metadataStatus)
      || !Object.hasOwn(metadataLabels, item.metadataStatus)
      || (item.odooMetadata !== null && (!record(item.odooMetadata) || !text(item.odooMetadata.title) || !count(item.odooMetadata.odooCourseId)))) throw new Error('Invalid course record');
  }
  for (const item of value.mappingIssues) {
    if (!record(item) || !text(item.programmeId) || !count(item.odooCourseId) || !['missing_in_odoo', 'restricted'].includes(String(item.status))) throw new Error('Invalid mapping issue');
  }
  for (const item of value.attachmentIssues) {
    if (!record(item) || !text(item.programmeId) || !count(item.odooCourseId) || !['mapping_conflict', 'native_course_unavailable'].includes(String(item.code))) throw new Error('Invalid attachment issue');
  }
  return value as OdooCatalogDashboard;
}

export default function OdooCatalogPage() {
  const sessionEnabled = useCustomerSessionEnabled();
  return sessionEnabled ? <ClerkOdooCatalogPage /> : <OdooCatalogWorkspace />;
}

function ClerkOdooCatalogPage() {
  const { isLoaded, isSignedIn, userId, sessionId } = useAuth();
  if (!isLoaded) return <p role="status">Checking your account…</p>;
  if (!isSignedIn || !userId || !sessionId) return <p role="status">Owner access is required to view Odoo status.</p>;
  return <OdooCatalogWorkspace key={JSON.stringify([userId, sessionId])} />;
}

function OdooCatalogWorkspace() {
  const [data, setData] = useState<OdooCatalogDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [queue, setQueue] = useState<OdooEnquiryQueueHealth | null>(null);
  const [queueError, setQueueError] = useState('');
  const activeRequest = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setLoading(true); setError(''); setQueueError(''); setData(null); setQueue(null);
    const [catalogueResult, queueResult] = await Promise.allSettled([
      fetch('/api/studio/odoo-catalog', { cache: 'no-store', signal: controller.signal, headers: { accept: 'application/json' } }).then(async response => {
        if (!response.ok) throw new Error('unavailable');
        return catalogueData(await response.json());
      }),
      fetch('/api/studio/odoo-enquiries', { cache: 'no-store', signal: controller.signal, headers: { accept: 'application/json' } }).then(async response => {
        if (!response.ok) throw new Error('unavailable');
        const payload: unknown = await response.json();
        if (!record(payload) || !count(payload.pendingEligible) || !count(payload.held)) throw new Error('Invalid delivery status');
        if(payload.deliveryFailure!==undefined){
          const failure=payload.deliveryFailure;
          if(!record(failure)||!count(failure.attempts)||typeof failure.retryable!=="boolean"||!optionalTime(failure.nextRetryAt)
            ||!optionalTime(failure.recordedAt)||typeof failure.code!=="string"||!/^[A-Z_]{3,64}$/.test(failure.code))throw new Error('Invalid delivery failure');
        }
        return payload as OdooEnquiryQueueHealth;
      }),
    ]);
    clearTimeout(timeout);
    if (activeRequest.current !== controller) return;
    if (catalogueResult.status === 'fulfilled' && !controller.signal.aborted) setData(catalogueResult.value);
    else { setData(null); setError('Catalogue status could not be loaded. Try again.'); }
    if (queueResult.status === 'fulfilled' && !controller.signal.aborted) setQueue(queueResult.value);
    else { setQueue(null); setQueueError('Enquiry delivery status could not be loaded. Refresh status to try again.'); }
    setLoading(false);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    return () => { activeRequest.current?.abort(); activeRequest.current = null; };
  }, [load]);

  return <main className="operationsWorkspace odooCatalogWorkspace">
    <header className="odooCatalogHeading"><div><h1>Odoo catalogue</h1><p>Check the latest course information and its links to published TNGo Academy courses.</p><a href="/course-studio">Manage draft and published course attachments</a></div><button onClick={() => void load()} disabled={loading}>{loading ? 'Loading…' : 'Refresh status'}</button></header>
    {error && <p role="alert" className="odooCatalogNotice">{error}</p>}
    {loading && !data && <p role="status">Loading catalogue status…</p>}
    {data && <>
      <section className="odooCatalogHealth" aria-labelledby="catalogue-health">
        <h2 id="catalogue-health">{freshnessLabels[data.freshness] ?? 'Catalogue status'}</h2>
        {!data.transferConfigured && <p className="odooCatalogNotice">The private Odoo connection is not configured yet.</p>}
        {!data.attachmentStoreAvailable && <p className="odooCatalogNotice">Owner attachments could not be checked. Odoo details are withheld until attachment storage is available.</p>}
        <p>Odoo application setup has not been verified by this catalogue. Course attachments do not enable Odoo learning apps.</p>
        {data.freshness === 'stale' && <p>Course information is older than 24 hours. Odoo details are withheld until a fresh catalogue arrives.</p>}
        {data.freshness === 'refresh_failed' && <p>The latest Odoo update did not complete. Published TNGo courses remain available; Odoo details are withheld.</p>}
        <dl>
          <div><dt>Odoo catalogue updated</dt><dd>{time(data.sourceUpdatedAt)}</dd></div>
          <div><dt>Received by TNGo</dt><dd>{time(data.receivedAt)}</dd></div>
          <div><dt>Odoo courses</dt><dd>{data.sourceCourseCount ?? 'Not yet available'}</dd></div>
          <div><dt>Explicit course mappings</dt><dd>{data.mappingCount ?? 'Not yet available'}</dd></div>
          <div><dt>Mapped Odoo courses missing</dt><dd>{data.staleMappingCount ?? 'Not yet available'}</dd></div>
          <div><dt>Mappings with restricted details</dt><dd>{data.restrictedMappingCount ?? 'Not yet available'}</dd></div>
          <div><dt>Owner course attachments</dt><dd>{data.ownerAttachmentCount ?? 'Not yet available'}</dd></div>
          <div><dt>Attachments needing review</dt><dd>{data.attachmentConflictCount}</dd></div>
        </dl>
        {data.lastSync?.ok === false && <p>Last update attempt: {time(data.lastSync.at)}. Reference: <code>{data.lastSync.code}</code>.</p>}
      </section>
      {data.mappingIssues.length > 0 && <section className="odooCatalogIssues" aria-labelledby="mapping-health"><h2 id="mapping-health">Mappings to check</h2><p>Showing up to 100 mappings whose Odoo record is missing or restricted.</p><ul>{data.mappingIssues.map(mapping => <li key={mapping.programmeId}><code>{mapping.programmeId}</code><span>Odoo course {mapping.odooCourseId} · {mapping.status === 'restricted' ? 'Details restricted' : 'Missing from current Odoo catalogue'}</span></li>)}</ul></section>}
      {data.attachmentIssues.length > 0 && <section className="odooCatalogIssues" aria-labelledby="attachment-health"><h2 id="attachment-health">Attachment conflicts</h2><p>These records are withheld from Odoo enrichment. Existing links are preserved for owner review. Showing up to 100 issues.</p><ul>{data.attachmentIssues.map(issue => <li key={`${issue.programmeId}:${issue.odooCourseId}:${issue.code}`}><a href={`/course-studio?course=${encodeURIComponent(issue.programmeId)}`}>{issue.programmeId}</a><span>Odoo course {issue.odooCourseId} · {issue.code === 'native_course_unavailable' ? 'TNGo course unavailable' : 'Different course mappings require reconciliation'}</span></li>)}</ul></section>}
      <section className="odooCatalogCourses" aria-labelledby="published-courses"><h2 id="published-courses">Published TNGo courses</h2><p>Showing up to {data.nativeListLimit} courses from the Academy catalogue. Odoo details appear only where an explicit mapping and current public metadata are available.</p>
        {!data.nativeCoursesAvailable ? <p role="alert" className="odooCatalogNotice">Published TNGo courses could not be loaded. Refresh status to try again.</p> : data.courses.length === 0 ? <p>No published TNGo courses are available in this catalogue.</p> : <ul>{data.courses.map(({ course, metadataStatus, odooMetadata }) => <li key={course.id}>
          <h3><a href={`/academy/courses/${encodeURIComponent(course.slug)}`}>{course.title}</a></h3><p>{course.shortDescription}</p><p className="odooCatalogMetadataStatus">{metadataLabels[metadataStatus] ?? 'Details unavailable'}</p>
          <p><a href={`/course-studio?course=${encodeURIComponent(course.id)}`}>Manage this course attachment</a></p>
          {odooMetadata && <dl><div><dt>Odoo course</dt><dd>{odooMetadata.title}</dd></div><div><dt>Odoo reference</dt><dd>{odooMetadata.odooCourseId}</dd></div></dl>}
        </li>)}</ul>}
      </section>
    </>}
    <section className="odooCatalogHealth odooEnquiryHealth" aria-labelledby="enquiry-health">
      <h2 id="enquiry-health">Enquiry delivery</h2>
      {queueError && <p role="alert" className="odooCatalogNotice">{queueError}</p>}
      {queue && <><dl><div><dt>Eligible pending</dt><dd>{queue.pendingEligible}</dd></div><div><dt>Held for review</dt><dd>{queue.held}</dd></div></dl>
        {queue.deliveryFailure && <p className="odooCatalogNotice" role="status">Latest delivery issue: {queue.deliveryFailure.code}. Attempt {queue.deliveryFailure.attempts}. {queue.deliveryFailure.retryable ? "Retry available after "+time(queue.deliveryFailure.nextRetryAt)+"." : 'Needs reconciliation before delivery can complete.'} Existing CRM records are preserved.</p>}
        {queue.held > 0 && <p className="odooCatalogNotice">Held enquiries are not confirmed delivered. Check consent, routing configuration and moderation history. If a delivery may already have started, reconcile its existing CRM lead before any retry; review alone does not release a held enquiry.</p>}
        <p>Each eligible enquiry is checked again before delivery.</p></>}
      {loading && !queue && <p role="status">Loading enquiry delivery status…</p>}
    </section>
    <OdooOperationsPanel />
    <p className="odooCatalogFootnote">Mappings add reference information. Course publication, rights, learner access, purchases and learning progress continue to follow TNGo’s existing workflow.</p>
  </main>;
}
