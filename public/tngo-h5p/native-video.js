/* The native course upload owns video delivery. Keep upstream interaction
 * authoring while replacing its upload/URL selector with the bound source. */
(function () {
  'use strict';
  const ns = window.H5PEditor;
  ns.widgets.tngoVideo = function (parent, field, params, setValue) {
    this.parent = parent;this.field = field;this.params = params;this.changes = [];
    const path = window.parent.TNGOLesson?.nativeVideoPath;
    if (path) this.params = [{ path, mime: 'application/x-mpegURL' }];
    setValue(field, this.params);
    this.appendTo = function (wrapper) {
      this.element = document.createElement('p');
      this.element.className = 'tngo-video-source';
      this.element.textContent = path ? 'Course video' : 'Finish the native course video upload before review.';
      wrapper.append(this.element);
    };
    this.validate = function () { return Boolean(path); };
    this.remove = function () { this.element?.remove(); };
  };
}());
