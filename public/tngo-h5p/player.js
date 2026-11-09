(function () {
  'use strict';
  const el = document.getElementById('lesson'), status = document.getElementById('lesson-status'), answers = new Map();
  let sending = false, submission = null;
  const retry = document.createElement('button');
  retry.type = 'button';retry.textContent = 'Retry saving result';retry.hidden = true;status.after(retry);
  async function deliver() {
    if (!submission || submission.saved || sending) return;
    const current = submission;
    sending = true;retry.disabled = true;retry.hidden = true;status.textContent = 'Saving result';
    try {
      const response = await fetch(el.dataset.base + '/results', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(current.body), cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Result unavailable.');
      current.saved = true;
      status.textContent = result.passed ? 'Completed' : 'Assessment not passed';
      parent.postMessage({ type: 'tngo-lesson-result' }, location.origin);
    } catch (error) { status.textContent = error.message;retry.hidden = false; }
    finally {
      sending = false;retry.disabled = false;
      if (submission && submission !== current) void deliver();
    }
  }
  retry.addEventListener('click', deliver);
  new window.H5PStandalone.H5P(el, { h5pJsonPath: el.dataset.base, librariesPath: el.dataset.base + '/libraries',
    frameJs: '/tngo-h5p/standalone/frame.bundle.js', frameCss: '/tngo-h5p/standalone/styles/h5p.css',
    customCss: ['/tngo-h5p/theme.css'], customJs: ['/tngo-h5p/hls.min.js', '/tngo-h5p/video.js'],
    frame: false, copyright: false, export: false, icon: false, embed: false, fullScreen: true,
  }).then(function () {
    window.H5P.externalDispatcher.on('xAPI', function (event) {
      if (el.dataset.readonly === 'true') return;
      const statement = event.data.statement, extensions = statement.object?.definition?.extensions || {};
      const id = extensions['http://h5p.org/x-api/h5p-subContentId'];
      if (id && typeof statement.result?.response === 'string') {
        answers.set(id, { id, response: statement.result.response });submission = null;retry.hidden = true;
      }
      const verb = statement.verb?.id?.split('/').pop();
      const root = !id;
      if (!root || !['completed', 'passed', 'failed'].includes(verb)) return;
      submission ??= { body: { publicationId: el.dataset.publication, submissionId: crypto.randomUUID(), answers: [...answers.values()] }, saved: false };
      void deliver();
    });
  }).catch(function () { status.textContent = 'Lesson unavailable.'; });
}());
