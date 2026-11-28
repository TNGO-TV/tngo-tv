import { BrandStudioInputError } from "./brand-studio";
export function validateVtt(value: string) {
  if (new TextEncoder().encode(value).byteLength > 48 * 1024)
    throw new BrandStudioInputError("CAPTIONS_TOO_LARGE", "Captions must fit within 48 KiB.");
  const blocks = value.replace(/\r\n?/g, "\n").split(/\n{2,}/);
  if (!/^WEBVTT(?:[ \t][^\n]*)?$/.test(blocks[0]))
    throw new BrandStudioInputError(
      "CAPTIONS_INVALID",
      "Captions must start with WEBVTT and a blank line.",
    );
  const timestamp = (part: string) => {
    const match = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/.exec(part);
    return match
      ? Number(match[1] ?? 0) * 3600000 +
          Number(match[2]) * 60000 +
          Number(match[3]) * 1000 +
          Number(match[4])
      : NaN;
  };
  let count = 0;
  for (const block of blocks.slice(1)) {
    if (/^NOTE(?:[ \t\n]|$)/.test(block)) continue;
    const lines = block.split("\n");
    const timeLine = lines[0]?.includes("-->") ? 0 : 1;
    const cue = /^(\S+) --> (\S+)(?:[ \t].*)?$/.exec(lines[timeLine] ?? "");
    if (
      !cue ||
      !(timestamp(cue[2]) > timestamp(cue[1])) ||
      !lines
        .slice(timeLine + 1)
        .join("\n")
        .trim()
    ) {
      throw new BrandStudioInputError(
        "CAPTIONS_INVALID",
        "Every caption needs a valid time range and caption text.",
      );
    }
    count++;
  }
  if (!count)
    throw new BrandStudioInputError("CAPTIONS_INVALID", "Include at least one timed caption.");
}
