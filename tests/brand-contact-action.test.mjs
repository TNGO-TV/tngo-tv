// The brand page's Website and Contact buttons: members get the destinations, visitors do not.
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const output = await build({
  stdin: {
    contents: `
      import React from "react";
      import { renderToStaticMarkup } from "react-dom/server";
      import { BrandContactAction } from "./app/brands/brand-contact-action";
      import { VisitorView } from "./app/figma-layouts/visitor-navigation";
      export function render(props, visitor) {
        const action = React.createElement(BrandContactAction, props);
        return renderToStaticMarkup(visitor ? React.createElement(VisitorView, null, action) : action);
      }`,
    resolveDir: process.cwd(),
    loader: "tsx",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  jsx: "automatic",
  external: ["react", "react-dom", "react-dom/*"],
  plugins: [
    {
      // next/link and next/navigation as plain anchors and no router, as the page fixtures do.
      name: "next-stub",
      setup(build) {
        build.onResolve({ filter: /^next\// }, (args) => ({
          path: args.path,
          namespace: "next-stub",
        }));
        build.onLoad({ filter: /.*/, namespace: "next-stub" }, () => ({
          contents: `import React from "react";
            export default function Link({ href, prefetch, children, ...props }) {
              return React.createElement("a", { href, ...props }, children);
            }
            export const useRouter = () => ({ push() {}, prefetch() {} });
            export const usePathname = () => "/brands/pof-usa";`,
          loader: "js",
          resolveDir: process.cwd(),
        }));
      },
    },
  ],
  loader: { ".css": "empty" },
  write: false,
});
const dir = new URL("./.brand-contact-action.mjs", import.meta.url);
const { writeFile, rm } = await import("node:fs/promises");
await writeFile(dir, output.outputFiles[0].text);
const { render } = await import(dir.href);
await rm(dir);

const links = [
  { label: "Website", href: "https://pof-usa.com" },
  { label: "Instagram", href: "https://instagram.com/pofusa" },
  { label: "Contact", href: "mailto:info@pof-usa.com" },
];
const props = (action, list = links) => ({ action, links: list, owner: "POF USA", panelId: "p1" });

test("members: Website opens the site and Contact opens the other links", () => {
  const website = render(props("Website"));
  assert.match(website, /<a [^>]*href="https:\/\/pof-usa\.com"/);
  assert.match(website, /target="_blank"/);
  assert.match(website, />Website</);
  const contact = render(props("Contact"));
  assert.match(contact, /<button [^>]*popovertarget="p1"/i);
  assert.match(contact, /id="p1"/);
  assert.match(contact, /instagram\.com\/pofusa/);
  assert.match(contact, /mailto:info@pof-usa\.com/);
  assert.doesNotMatch(contact, /href="https:\/\/pof-usa\.com"/);
});

test("without destinations each button shows its frame label and nothing to open", () => {
  assert.equal(render(props("Website", [])), '<span class="brandContactAction">Website</span>');
  assert.equal(render(props("Contact", [])), '<span class="brandContactAction">Contact</span>');
});

test("visitors see the same buttons with no outbound address", () => {
  for (const action of ["Website", "Contact"]) {
    const html = render(props(action), true);
    assert.ok(html.includes(action), action);
    assert.doesNotMatch(html, /href="(https?:|mailto:)/, action);
  }
});
