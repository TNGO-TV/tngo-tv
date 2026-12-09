// What counts as a visibly broken page. Shared by the CI check and its unit test.
export const WIDTHS = [390, 1440];
export const AGE_COOKIE = "tngo_age";

// Wireframe words that must never reach a page (AGENTS.md, Presentation).
export const PLACEHOLDER_WORDS = ["Label", "Title", "DD MON", "16:9 · 1920×1080", "Lorem ipsum"];

// Runs inside the page. Must be self-contained: Playwright serialises it.
export function inspectPage() {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  const doc = document.scrollingElement || document.documentElement;
  const body = getComputedStyle(document.body);
  const sheets = [...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => ({
    href: l.getAttribute("href"),
    media: l.media || "all",
    loaded: Boolean(l.sheet),
  }));
  const headers = [...document.querySelectorAll("header.tngoHeader")].filter(visible).length;
  // Any other full-width bar at the very top with several links is a second, page-drawn header.
  const otherTopBars = [...document.querySelectorAll("header, nav")]
    .filter((el) => !el.closest("header.tngoHeader") && visible(el))
    .filter((el) => {
      const r = el.getBoundingClientRect();
      return (
        r.top + scrollY < 8 && r.width >= innerWidth * 0.8 && el.querySelectorAll("a").length >= 4
      );
    }).length;
  // Tall, narrow menus down the side. More than one means a page drew its own rail inside the
  // shell's rail (Studio pages after #370).
  const sideRails = [...document.querySelectorAll("aside, nav")]
    .filter(visible)
    .filter((el) => {
      const r = el.getBoundingClientRect();
      return (
        r.height >= innerHeight * 0.6 &&
        r.width <= 360 &&
        r.left < innerWidth / 2 &&
        el.querySelectorAll("a, button").length >= 3
      );
    })
    .filter((el, _, all) => !all.some((other) => other !== el && other.contains(el))).length;
  const words = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent.trim();
    const parent = node.parentElement;
    if (!text || text.length >= 40 || !parent || !visible(parent)) continue;
    // A form field or table column may be called "Title"; that is a real label.
    if (parent.closest("label, th, legend, dt, option, select")) continue;
    const next = parent.nextElementSibling;
    if (next && /^(INPUT|TEXTAREA|SELECT)$/.test(next.tagName)) continue;
    words.push(text);
  }
  // Lines a short piece of text wraps onto. A short heading or button label that wraps at
  // desktop width means its column has collapsed (the Studio overview break of 8 Dec).
  const lines = (el) => {
    // A deliberate break (<br> or a block child) is design, not a collapse.
    if (
      [...el.querySelectorAll("*")].some(
        (c) => c.tagName === "BR" || !getComputedStyle(c).display.startsWith("inline"),
      )
    )
      return 1;
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()]
      .filter((r) => r.width > 1 && r.height > 1)
      .sort((a, b) => a.top - b.top);
    let count = 0;
    let bottom = -Infinity;
    for (const r of rects) {
      // Rects that overlap vertically (an icon beside its label) share one line.
      if (r.top >= bottom - 2) count++;
      bottom = Math.max(r.top >= bottom - 2 ? r.bottom : bottom, r.bottom);
    }
    return count;
  };
  const h1 = [...document.querySelectorAll("h1")].find(visible);
  const headingText = h1?.textContent.trim() ?? null;
  const headingLines = h1 && headingText.length <= 32 ? lines(h1) : null;
  const wrappedButtons = [...document.querySelectorAll("button, a[class]")]
    .filter((el) => visible(el) && !el.closest("header.tngoHeader"))
    .filter((el) => {
      const text = el.textContent.trim();
      return text.length >= 4 && text.length <= 22 && !text.includes("\n") && lines(el) > 1;
    })
    .slice(0, 5)
    .map((el) => el.textContent.trim());
  const wide = [...document.body.querySelectorAll("*")]
    .filter((el) => {
      const r = el.getBoundingClientRect();
      return r.right > innerWidth + 1 && r.width > 0 && getComputedStyle(el).position !== "fixed";
    })
    .filter((el) => {
      // Content inside a horizontal scroller (rails, carousels) is allowed to run off-screen.
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX;
        if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return false;
      }
      return true;
    })
    .slice(0, 3)
    .map(
      (el) =>
        el.tagName.toLowerCase() + (el.className ? "." + String(el.className).split(" ")[0] : ""),
    );
  // The app's own error screens (app/error.tsx, app/global-error.tsx).
  const errorPage = /This page could not load\.|TNGO could not load this page\./.test(
    document.body.innerText,
  );
  return {
    errorPage,
    innerWidth,
    scrollWidth: doc.scrollWidth,
    bodyFont: body.fontFamily,
    bodyMargin: body.marginTop,
    sheets,
    headers,
    otherTopBars,
    sideRails,
    words,
    headingText,
    headingLines,
    wrappedButtons,
    wide,
  };
}

// Local-run noise only: the disposable Clerk issuer is not a real host, the sandbox has no
// internet, and failed same-origin requests are already reported with their path.
const IGNORED_CONSOLE = [
  /fixture\.clerk\.accounts\.dev/,
  /^Failed to load resource: (the server responded with a status|net::)/,
];

export function problemsFor({
  route,
  width,
  status,
  expectedStatus,
  bareResponse,
  facts,
  consoleErrors,
  failedRequests,
}) {
  const problems = [];
  if (status !== expectedStatus) problems.push(`HTTP ${status}, expected ${expectedStatus}`);
  // A bare answer (an embed refusal) has no site chrome to check.
  if (!facts || bareResponse) return problems;
  if (facts.errorPage) problems.push('page shows the "could not load" error screen');
  if (facts.scrollWidth > facts.innerWidth + 1)
    problems.push(
      `page is ${facts.scrollWidth}px wide at ${facts.innerWidth}px (sideways scroll): ${facts.wide.join(", ")}`,
    );
  const unloaded = facts.sheets.filter((s) => !s.loaded).map((s) => s.href);
  if (unloaded.length) problems.push("stylesheets did not load: " + unloaded.join(", "));
  const deferred = facts.sheets.filter((s) => s.media === "print").map((s) => s.href);
  if (deferred.length)
    problems.push(
      "stylesheets held back as media=print (unstyled first paint): " + deferred.join(", "),
    );
  if (/times/i.test(facts.bodyFont) || facts.bodyMargin === "8px")
    problems.push("page is unstyled (browser default font or body margin)");
  const studio = /^\/studio(\/|$)/.test(route);
  if (!studio && facts.headers !== 1)
    problems.push(`expected exactly one site header, found ${facts.headers}`);
  if (facts.otherTopBars > 0)
    problems.push(
      `page draws its own top navigation bar (${facts.otherTopBars}) besides the site header`,
    );
  if (width >= 1024 && facts.sideRails > 1)
    problems.push(
      `${facts.sideRails} side menus side by side (a page drew its own rail inside the shell)`,
    );
  const placeholders = [...new Set(facts.words.filter((w) => PLACEHOLDER_WORDS.includes(w)))];
  if (placeholders.length)
    problems.push("wireframe placeholder text on page: " + placeholders.join(", "));
  if (width >= 1024 && facts.headingLines > 1)
    problems.push(
      `main column collapsed: the short heading "${facts.headingText}" wraps onto ${facts.headingLines} lines at ${width}px`,
    );
  if (width >= 1024 && facts.wrappedButtons.length >= 3)
    problems.push(
      `main column collapsed: short buttons wrap at ${width}px: ${facts.wrappedButtons.join(", ")}`,
    );
  for (const error of consoleErrors.filter((e) => !IGNORED_CONSOLE.some((re) => re.test(e))))
    problems.push("console: " + error.slice(0, 200));
  for (const request of failedRequests) problems.push("request failed: " + request);
  return problems;
}
