import { logError } from "../lib/server/log";
// Each isolate serves one build. Only retain resolved strings across requests.
let firstPaintStyles: Record<string, string> | undefined;

async function readStyles(assets: Fetcher, request: Request, build: string) {
  if (firstPaintStyles) return firstPaintStyles;
  try {
    const resource = await assets.fetch(
      new URL(`/assets/brands-first-paint-${build}.json`, request.url),
    );
    if (resource.ok && resource.headers.get("content-type")?.includes("application/json")) {
      firstPaintStyles = await resource.json<Record<string, string>>();
    }
  } catch (error) {
    if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
      logError("public.brands.styles", error, { request });
    // The normal external stylesheets remain available if the static binding fails.
  }
  return firstPaintStyles;
}

// The server styles the complete Brands frame and entry dialog. Keep the
// original links discoverable by Vite and React to avoid duplicate requests.
function hydrateBrands(start: () => void) {
  const events = ["pointerdown", "keydown", "click"] as const;
  function hydrate() {
    for (const event of events) window.removeEventListener(event, hydrate, true);
    for (const sheet of document.querySelectorAll<HTMLLinkElement>("link[data-brand-href]")) {
      sheet.href = sheet.dataset.brandHref!;
      delete sheet.dataset.brandHref;
    }
    start();
  }
  function enableSiteStyles() {
    for (const event of ["pointerdown", "keydown", "popstate", "click"]) {
      window.removeEventListener(event, enableSiteStyles, true);
    }
    const link = document.querySelector<HTMLLinkElement>("link[data-brand-site-style]");
    if (link) link.media = "all";
  }
  try {
    if (sessionStorage.getItem("tngo-age-confirmed") === "yes") {
      enableSiteStyles();
      hydrate();
      return;
    }
  } catch {
    /* The native gate also works when storage is unavailable. */
  }
  // Everything available before acceptance is already styled. Load the rest
  // at low priority and enable it when the visitor enters or opens a policy.
  for (const event of ["pointerdown", "keydown", "popstate", "click"]) {
    window.addEventListener(event, enableSiteStyles, { capture: true });
  }
  // The native dialog and its policy links work without the React bundle.
  // Hydrate immediately on entry intent, or at once for an already-open page.
  if (!document.querySelector("#brands-root dialog.age[open]")) hydrate();
  else for (const event of events) window.addEventListener(event, hydrate, { capture: true });
}

export async function inlineBrandStyles(
  request: Request,
  response: Response,
  assets: Fetcher,
  build: string,
) {
  const url = new URL(request.url);
  if (
    !assets ||
    request.method !== "GET" ||
    !/^\/brands(?:\/[a-z0-9-]+)?$/.test(url.pathname) ||
    response.status !== 200 ||
    !response.headers.get("content-type")?.includes("text/html")
  )
    return response;

  const styles = await readStyles(assets, request, build);
  if (!styles) return response;

  return new HTMLRewriter()
    .on('head link[rel="stylesheet"][data-precedence]', {
      element(link) {
        const href = link.getAttribute("href") ?? "";
        if (!/^\/assets\/[\w.-]+\.css$/.test(href) || !Object.hasOwn(styles, href)) return;
        link.before(`<style>${styles[href]}</style>`, { html: true });
        link.setAttribute("data-brand-href", href);
        link.removeAttribute("href");
        link.setAttribute("media", "print");
        link.setAttribute("fetchpriority", "low");
        if (href.startsWith("/assets/site-layout-")) {
          link.setAttribute("data-brand-site-style", "");
          link.after(`<noscript><link rel="stylesheet" href="${href}"></noscript>`, { html: true });
        }
      },
    })
    .on('head link[rel="modulepreload"][href^="/assets/"]', {
      // Hydration imports these chunks normally. Reserve early bandwidth for the hero and its styles.
      element(link) {
        link.remove();
      },
    })
    .on("body script#_R_:not([src])", {
      element(script) {
        script.prepend(`(${hydrateBrands.toString()})(()=>{`, { html: true });
        script.append("})", { html: true });
      },
    })
    .transform(response);
}
