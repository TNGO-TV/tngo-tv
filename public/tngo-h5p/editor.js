/* Course Studio owns the lifecycle; upstream owns the real authoring widgets. */
(function () {
  'use strict';
  const config = window.TNGOLesson;
  let editor, version = null, working = false;
  const status = document.getElementById('lesson-status');
  const save = document.getElementById('lesson-save');
  const review = document.getElementById('lesson-review');
  review.textContent = config.canReview ? 'Review and approve' : 'Submit for review';
  const message = value => { status.textContent = value; };
  // Course Studio draws the session's states (conflict, access, closed, image upload) from its
  // approved frames; this document reports them.
  const report = state => { if (parent !== window) parent.postMessage(Object.assign({ type: 'tngo-lesson-editor-state' }, state), location.origin); };
  const failed = error => { message(error.message);report({ state: error.status === 409 ? 'conflict' : error.status === 401 || error.status === 403 ? 'revoked' : 'error', message: error.message }); };
  const open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) { this.tngoUpload = method === 'POST' && /[?&]action=files\b/.test(String(url));return open.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    if (this.tngoUpload) {
      report({ upload: 'started' });
      this.addEventListener('loadend', () => report({ upload: this.status >= 200 && this.status < 300 ? 'done' : 'failed' }));
    }
    return send.apply(this, arguments);
  };
  new ResizeObserver(function () {
    parent.postMessage({ type: 'tngo-lesson-editor-size', height: document.body.scrollHeight }, location.origin);
  }).observe(document.body);
  async function write(action, body, headers) {
    const response = await fetch(config.base + '/' + action, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), credentials: 'same-origin', cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.message || 'Lesson unavailable.'), { status: response.status });
    return { response, result };
  }
  window.H5PEditor.init = async function () {
    try {
      const ns = window.H5PEditor, integration = window.H5PIntegration.editor;
      Object.assign(ns, { $: window.H5P.jQuery, basePath: integration.libraryUrl, fileIcon: integration.fileIcon,
        ajaxPath: integration.ajaxPath, filesPath: integration.filesPath, apiVersion: integration.apiVersion,
        contentLanguage: integration.language, copyrightSemantics: integration.copyrightSemantics,
        metadataSemantics: integration.metadataSemantics, assets: integration.assets, baseUrl: '', contentId: config.lessonId });
      let params = { params: {}, metadata: { title: config.title } };
      if (config.saved) {
        const response = await fetch(config.base + '/params/' + config.lessonId, { credentials: 'same-origin', cache: 'no-store' });
        if (!response.ok) throw Object.assign(new Error('Lesson unavailable.'), { status: response.status });
        params = (await response.json()).params;version = response.headers.get('etag');
      }
      if (config.nativeVideoPath) {
        // Rebind saved drafts too; keep every authored interaction and bookmark.
        const video = params.params.interactiveVideo ??= {};
        (video.video ??= {}).files = [{ path: config.nativeVideoPath, mime: 'application/x-mpegURL' }];
      }
      editor = new ns.Editor(config.library, JSON.stringify(params), document.getElementById('lesson-editor'));
      save.disabled = false;
      review.disabled = !version;
    } catch (error) { failed(error); }
  };
  window.H5PEditor.getAjaxUrl = function (action, parameters) {
    const url = new URL(window.H5PIntegration.editor.ajaxPath + action, location.href);
    for (const [key, value] of Object.entries(parameters || {})) url.searchParams.set(key, String(value));
    return url.href;
  };
  window.H5PEditor.enableContentHub = false;
  window.H5P.jQuery(document).ready(window.H5PEditor.init);
  save.addEventListener('click', function () {
    if (!editor || working) return;
    editor.getContent(async function (content) {
      working = true;save.disabled = true;review.disabled = true;
      try {
        const payload = JSON.parse(content.params);
        // The pinned editor adds this clipboard-only title alias. It is not
        // part of H5P content metadata; keep the server's strict schema intact.
        const metadata = { ...payload.metadata };delete metadata.extraTitle;
        const result = await write('save', { library: content.library, params: payload.params, metadata }, version ? { 'if-match': version } : { 'if-none-match': '*' });
        version = result.response.headers.get('etag');review.disabled = false;message('Saved');
        parent.postMessage({ type: 'tngo-lesson-saved' }, location.origin);report({ state: 'saved' });
      } catch (error) { failed(error); }
      finally { working = false;save.disabled = false; }
    }, function () { message('Complete the required lesson fields before saving.'); });
  });
  review.addEventListener('click', async function () {
    if (!version || working) return;
    working = true;
    try { await write(config.canReview ? 'review' : 'submit', {}, { 'if-match': version });message(config.canReview ? 'Reviewed snapshot approved' : 'Submitted for TNGO review');report({ state: 'submitted' }); }
    catch (error) { failed(error); }
    finally { working = false; }
  });
  document.getElementById('lesson-close').addEventListener('click', async function () {
    if (working) return;
    try { await write('close', {});save.disabled = true;review.disabled = true;message('Editing session closed');report({ state: 'closed' }); }
    catch (error) { failed(error); }
  });
}());
