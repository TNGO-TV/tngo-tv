import { AcademyStudioInputError, readAcademyStudioJson } from "./academy-studio";
export async function readH5pBatch(request: Request) {
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "application/json"
  ) {
    return readAcademyStudioJson<{ action: string; libraries: string[]; language?: string }>(
      request,
      16384,
    );
  }
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/x-www-form-urlencoded"
  )
    throw new AcademyStudioInputError("ACADEMY_H5P_INVALID", "Invalid editor request.", 415);
  const reader = request.body?.getReader();
  if (!reader)
    throw new AcademyStudioInputError("ACADEMY_H5P_INVALID", "Invalid editor request.", 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > 16384) {
        await reader.cancel();
        throw new AcademyStudioInputError("ACADEMY_H5P_INVALID", "Editor request too large.", 413);
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  const form = new URLSearchParams(new TextDecoder().decode(bytes));
  return {
    action: new URL(request.url).searchParams.get("action") ?? "",
    libraries: form.getAll("libraries[]"),
    language: form.get("language") ?? "en",
  };
}
