'use client';

import { useCallback, useEffect, useState } from 'react';
import type { OdooCatalogDashboard } from '../../../lib/server/odoo-catalog';
import type { OdooEnquiryQueueHealth } from '../../../lib/server/odoo-enquiry-delivery';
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

export default function OdooCatalogPage() {
  const [data, setData] = useState<OdooCatalogDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [queue, setQueue] = useState<OdooEnquiryQueueHealth | null>(null);
  const [queueError, setQueueError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError(''); setQueueError('');
    const [catalogueResult, queueResult] = await Promise.allSettled([
      fetch('/api/studio/odoo-catalog', { cache: 'no-store', headers: { accept: 'application/json' } }).then(async response => {
        if (!response.ok) throw new Error('unavailable');
        return await response.json() as OdooCatalogDashboard;
      }),
      fetch('/api/studio/odoo-enquiries', { cache: 'no-store', headers: { accept: 'application/json' } }).then(async response => {
        if (!response.ok) throw new Error('unavailable');
        return await response.json() as OdooEnquiryQueueHealth;
      }),
    ]);
    if (catalogueResult.status === 'fulfilled') setData(catalogueResult.value);
    else { setData(null); setError('Catalogue status could not be loaded. Try again.'); }
    if (queueResult.status === 'fulfilled') setQueue(queueResult.value);
    else { setQueue(null); setQueueError('Enquiry delivery status could not be loaded. Refresh status to try again.'); }
    setLoading(false);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return <main className="operationsWorkspace odooCatalogWorkspace">
    <header className="odooCatalogHeading"><div><h1>Odoo catalogue</h1><p>Check the latest course information and its links to published TNGo Academy courses.</p></div><button onClick={() => void load()} disabled={loading}>{loading ? 'Loading…' : 'Refresh status'}</button></header>
    {error && <p role="alert" className="odooCatalogNotice">{error}</p>}
    {loading && !data && <p role="status">Loading catalogue status…</p>}
    {data && <>
      <section className="odooCatalogHealth" aria-labelledby="catalogue-health">
        <h2 id="catalogue-health">{freshnessLabels[data.freshness] ?? 'Catalogue status'}</h2>
        {!data.transferConfigured && <p className="odooCatalogNotice">The private Odoo connection is not configured yet.</p>}
        {data.freshness === 'stale' && <p>Course information is older than 24 hours. Odoo details are withheld until a fresh catalogue arrives.</p>}
        {data.freshness === 'refresh_failed' && <p>The latest Odoo update did not complete. Published TNGo courses remain available; Odoo details are withheld.</p>}
        <dl>
          <div><dt>Odoo catalogue updated</dt><dd>{time(data.sourceUpdatedAt)}</dd></div>
          <div><dt>Received by TNGo</dt><dd>{time(data.receivedAt)}</dd></div>
          <div><dt>Odoo courses</dt><dd>{data.sourceCourseCount ?? 'Not yet available'}</dd></div>
          <div><dt>Explicit course mappings</dt><dd>{data.mappingCount ?? 'Not yet available'}</dd></div>
          <div><dt>Mapped Odoo courses missing</dt><dd>{data.staleMappingCount ?? 'Not yet available'}</dd></div>
          <div><dt>Mappings with restricted details</dt><dd>{data.restrictedMappingCount ?? 'Not yet available'}</dd></div>
        </dl>
        {data.lastSync?.ok === false && <p>Last update attempt: {time(data.lastSync.at)}. Reference: <code>{data.lastSync.code}</code>.</p>}
      </section>
      {data.mappingIssues.length > 0 && <section className="odooCatalogIssues" aria-labelledby="mapping-health"><h2 id="mapping-health">Mappings to check</h2><p>Showing up to 100 mappings whose Odoo record is missing or restricted.</p><ul>{data.mappingIssues.map(mapping => <li key={mapping.programmeId}><code>{mapping.programmeId}</code><span>Odoo course {mapping.odooCourseId} · {mapping.status === 'restricted' ? 'Details restricted' : 'Missing from current Odoo catalogue'}</span></li>)}</ul></section>}
      <section className="odooCatalogCourses" aria-labelledby="published-courses"><h2 id="published-courses">Published TNGo courses</h2><p>Showing up to {data.nativeListLimit} courses from the Academy catalogue. Odoo details appear only where an explicit mapping and current public metadata are available.</p>
        {!data.nativeCoursesAvailable ? <p role="alert" className="odooCatalogNotice">Published TNGo courses could not be loaded. Refresh status to try again.</p> : data.courses.length === 0 ? <p>No published TNGo courses are available in this catalogue.</p> : <ul>{data.courses.map(({ course, metadataStatus, odooMetadata }) => <li key={course.id}>
          <h3><a href={`/academy/courses/${encodeURIComponent(course.slug)}`}>{course.title}</a></h3><p>{course.shortDescription}</p><p className="odooCatalogMetadataStatus">{metadataLabels[metadataStatus] ?? 'Details unavailable'}</p>
          {odooMetadata && <dl><div><dt>Odoo course</dt><dd>{odooMetadata.title}</dd></div><div><dt>Odoo reference</dt><dd>{odooMetadata.odooCourseId}</dd></div></dl>}
        </li>)}</ul>}
      </section>
    </>}
    <section className="odooCatalogHealth odooEnquiryHealth" aria-labelledby="enquiry-health">
      <h2 id="enquiry-health">Enquiry delivery</h2>
      {queueError && <p role="alert" className="odooCatalogNotice">{queueError}</p>}
      {queue && <><dl><div><dt>Eligible pending</dt><dd>{queue.pendingEligible}</dd></div><div><dt>Held for review</dt><dd>{queue.held}</dd></div></dl>
        {queue.held > 0 && <p className="odooCatalogNotice">Held enquiries need review and have not been marked as delivered.</p>}
        <p>Each eligible enquiry is checked again before delivery.</p></>}
      {loading && !queue && <p role="status">Loading enquiry delivery status…</p>}
    </section>
    <p className="odooCatalogFootnote">Mappings add reference information. Course publication, rights, learner access, purchases and learning progress continue to follow TNGo’s existing workflow.</p>
  </main>;
}
