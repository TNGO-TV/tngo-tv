(function () {
  'use strict';
  const el = document.getElementById('lesson'), status = document.getElementById('lesson-status'), answers = new Map();
  const displayVideo = el.dataset.displayVideo === 'true';
  let sending = false, submission = null, presentation = null;
  // The host page draws the lesson's states (saving, result, retry, final slide) from the
  // approved frames; this document reports them and acts on the host's commands.
  function report(state) { if (parent !== window) parent.postMessage(Object.assign({ type: 'tngo-lesson-state' }, state), location.origin); }
  new ResizeObserver(function () {
    parent.postMessage({ type: 'tngo-lesson-player-size', height: document.body.scrollHeight }, location.origin);
  }).observe(document.body);
  async function deliver() {
    if (!submission || submission.saved || sending) return;
    const current = submission;
    sending = true;status.textContent = 'Saving result';report({ save: 'saving' });
    try {
      const response = await fetch(el.dataset.base + '/results', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(current.body), cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Result unavailable.');
      current.saved = true;
      status.textContent = result.passed ? 'Completed' : 'Assessment not passed';
      report({ save: 'saved', result: { passed: result.passed === true, score: result.score, passMark: result.passMark, attemptsRemaining: result.attemptsRemaining, assessed: !presentation && !displayVideo } });
      parent.postMessage({ type: 'tngo-lesson-result' }, location.origin);
    } catch (error) { status.textContent = error.message;report({ save: 'failed', message: error.message }); }
    finally {
      sending = false;
      if (submission && submission !== current) void deliver();
    }
  }
  function complete() {
    if (el.dataset.readonly === 'true') return;
    submission ??= { body: { publicationId: el.dataset.publication, submissionId: crypto.randomUUID(), answers: [...answers.values()] }, saved: false };
    void deliver();
  }
  window.addEventListener('message', function (event) {
    if (event.source !== parent || event.origin !== location.origin || event.data?.type !== 'tngo-lesson-command') return;
    const command = event.data.command;
    if (command === 'retry') void deliver();
    if (command === 'complete' && presentation && presentation.getCurrentSlideIndex() === presentation.slides.length - 1) presentation.triggerXAPICompleted(0, 0);
    if (command === 'retake') {
      const runtime = el.querySelector('iframe')?.contentWindow?.H5P ?? window.H5P;
      for (const instance of runtime.instances ?? []) if (typeof instance.resetTask === 'function') instance.resetTask();
      answers.clear();submission = null;report({ save: 'idle' });
    }
  });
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
        answers.set(id, { id, response: statement.result.response });submission = null;
      }
      const verb = statement.verb?.id?.split('/').pop();
      const root = !id;
      if (!root || !['completed', 'passed', 'failed'].includes(verb)) return;
      complete();
    });
    if (displayVideo) {
      // Native Interactive Video has no submission UI for a caption-only lesson.
      // Capture the main video's non-bubbling ended event inside the H5P frame.
      const watchPlayback = function () {
        el.querySelector('iframe')?.contentDocument?.addEventListener('ended', onEnded, true);
      };
      function onEnded(event) {
        if (event.target.matches?.('.h5p-video-wrapper video') && event.target.ended) complete();
      }
      window.H5P.externalDispatcher.on('initialized', watchPlayback);
      watchPlayback();
    }
    // A presentation with no assessed interactions has no native summary
    // screen. Let the learner explicitly complete its final slide, using the
    // presentation's own xAPI dispatcher and the same authoritative D1 path.
    function presentationCompletion() {
      const runtime = el.querySelector('iframe')?.contentWindow?.H5P ?? window.H5P;
      const found = runtime.instances?.find(instance =>
        typeof instance.getCurrentSlideIndex === 'function' && typeof instance.getMaxScore === 'function' && instance.getMaxScore() === 0);
      if (!found || el.dataset.readonly === 'true' || presentation) return;
      presentation = found;
      const update = function () { report({ lastSlide: presentation.getCurrentSlideIndex() === presentation.slides.length - 1 }); };
      presentation.on('xAPI', update);update();
    }
    // Standalone resolves after creating the frame; its content libraries
    // initialize asynchronously inside it and announce readiness separately.
    window.H5P.externalDispatcher.on('initialized', presentationCompletion);
    presentationCompletion();
  }).catch(function () { status.textContent = 'Lesson unavailable.'; });
}());
