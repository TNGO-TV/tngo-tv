/* H5P owns timing/interactions; this adapter supplies signed Mux HLS to its
 * native HTML video element on browsers without built-in HLS support. */
(function () {
  'use strict';
  if (!window.Hls || !window.Hls.isSupported()) return;
  const native = HTMLMediaElement.prototype.canPlayType;
  HTMLMediaElement.prototype.canPlayType = function (type) {
    return /application\/(?:x-mpegurl|vnd.apple.mpegurl)/i.test(type) ? 'probably' : native.call(this, type);
  };
  const attached = new WeakMap();
  function scan() {
    document.querySelectorAll('video').forEach(function (video) {
      const source = video.querySelector('source'), url = source?.src || video.getAttribute('src');
      if (!url || attached.has(video)) return;
      const signedMux = /^https:\/\/stream\.mux\.com\/[A-Za-z0-9]+\.m3u8\?token=/.test(url);
      const academyVideo = /^https:\/\/tngo\.tv\/api\/academy\/h5p-video\/[A-Za-z0-9_-]+$/.test(url);
      if (!signedMux && !academyVideo) return;
      const hls = new window.Hls();attached.set(video, hls);
      hls.loadSource(url);hls.attachMedia(video);
      video.addEventListener('emptied', function () { if (!video.isConnected) { hls.destroy();attached.delete(video); } });
    });
  }
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  scan();
}());
