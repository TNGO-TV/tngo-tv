import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { chromium } from "playwright";
import { createServer } from "./server.mjs";

let browser;
let opening;

async function openStudio() {
  browser = await chromium.launch({
    headless: false,
    executablePath: process.env.TNGO_CHROMIUM_PATH,
  });
  const instance = browser;
  instance.once("disconnected", () => {
    if (browser === instance) {
      browser = undefined;
      opening = undefined;
    }
  });
  try {
    const context = await instance.newContext();
    const page = await context.newPage();
    await page.goto("https://tngo.tv/studio/processing", { waitUntil: "domcontentloaded" });
    return context.request;
  } catch (error) {
    await instance.close();
    throw error;
  }
}

const server = createServer(() => {
  opening ??= openStudio().catch((error) => {
    opening = undefined;
    throw error;
  });
  return opening;
});
async function close() {
  try {
    await opening;
  } catch {
    // A failed browser launch leaves no context to close.
  }
  await browser?.close();
  await server.close();
}
process.stdin.once("end", close);
process.once("SIGTERM", close);
process.once("SIGINT", close);
await server.connect(new StdioServerTransport());
