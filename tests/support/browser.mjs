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
  const executablePath = resolveChromiumPath(chromium, process.env.TNGO_CHROMIUM_PATH);
  return chromium.launch({ ...options, executablePath });
}
