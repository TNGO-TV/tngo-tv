import { existsSync } from "node:fs";

export function resolveChromiumPath(chromium, override, exists = existsSync) {
  return (
    override ||
    [
      chromium.executablePath(),
      "/usr/bin/chromium",
      "/opt/google/chrome/chrome",
      "/usr/bin/google-chrome",
    ].find(exists)
  );
}

export function launchBrowser(chromium, options = {}) {
  const executablePath = resolveChromiumPath(
    chromium,
    process.env.TNGO_CHROMIUM_PATH || options.executablePath,
  );
  return chromium.launch({ ...options, executablePath });
}

// Hosted runners provide branded Chrome for H.264/AAC media. Their Chromium
// snapshot can render pages but has neither decoder.
export function launchMediaBrowser(chromium, options = {}) {
  return launchBrowser(chromium, { executablePath: process.env.CHROME_BIN, ...options });
}
