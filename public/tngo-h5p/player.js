(function () {
  'use strict';
  const el = document.getElementById('lesson'), status = document.getElementById('lesson-status'), answers = new Map();
  let sending = false;
  new window.H5PStandalone.H5P(el, { h5pJsonPath: el.dataset.base, librariesPath: el.dataset.base + '/libraries',
    frameJs: '/tngo-h5p/standalone/frame.bundle.js', frameCss: '/tngo-h5p/standalone/styles/h5p.css',
    customCss: ['/tngo-h5p/theme.css'], customJs: ['/tngo-h5p/hls.min.js', '/tngo-h5p/video.js'],
    frame: false, copyright: false, export: false, icon: false, embed: false, fullScreen: true,
  }).then(function () {
    window.H5P.externalDispatcher.on('xAPI', async function (event) {
      if (el.dataset.readonly === 'true') return;
      const statement = event.data.statement, extensions = statement.object?.definition?.extensions || {};
      const id = extensions['http://h5p.org/x-api/h5p-subContentId'];
      if (id && typeof statement.result?.response === 'string') answers.set(id, { id, response: statement.result.response });
      const verb = statement.verb?.id?.split('/').pop();
      const root = !id;
      if (!root || !['completed', 'passed', 'failed'].includes(verb) || sending) return;
      sending = true;
      try {
        const response = await fetch(el.dataset.base + '/results', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ publicationId: el.dataset.publication, answers: [...answers.values()] }), cache: 'no-store' });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Result unavailable.');
        status.textContent = result.passed ? 'Completed' : 'Assessment not passed';
        parent.postMessage({ type: 'tngo-lesson-result', passed: result.passed }, location.origin);
      } catch (error) { status.textContent = error.message; }
      finally { sending = false; }
    });
  }).catch(function () { status.textContent = 'Lesson unavailable.'; });
}());
