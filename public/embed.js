(() => {
  const script = document.currentScript;
  const slot = script?.parentElement;
  const { key, video } = script?.dataset || {};
  if (!slot) return;
  const validIds = /^[\w-]+$/.test(key || "") && /^[\w-]+$/.test(video || "");

  function load() {
    const frame = document.createElement("iframe");
    frame.title = "TNGO PLAYER";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "origin";
    frame.style.cssText = "display:block;width:100%;height:100%;border:0";
    frame.src = new URL(validIds ? `/embed/${key}/${video}` : "/embed/", script.src).href;
    slot.insertBefore(frame, script);
  }

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect();
        load();
      }
    });
    observer.observe(slot);
  } else {
    load();
  }
})();
