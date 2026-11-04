'use client';
import { useEffect, useState } from 'react';
export function H5pLessonEditor({ courseId, lessonId }: { courseId: string; lessonId: string }) {
  const [draft, setDraft] = useState(''), [error, setError] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    void fetch('/api/academy-studio/h5p/drafts', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ courseId, lessonId }), signal: abort.signal, cache: 'no-store' })
      .then(async response => { const result = await response.json() as { id: string; message?: string };if (!response.ok) throw new Error(result.message || 'Lesson editor unavailable.');return result; })
      .then(result => setDraft(result.id)).catch(reason => { if (!abort.signal.aborted) setError(reason.message); });
    return () => abort.abort();
  }, [courseId, lessonId]);
  return <section aria-label="Lesson editor">{error && <p role="alert">{error}</p>}{draft && <iframe title="TNGO lesson editor" src={`/api/academy-studio/h5p/${encodeURIComponent(draft)}/editor`} className="osH5pEditor" allow="fullscreen; picture-in-picture" />}</section>;
}
