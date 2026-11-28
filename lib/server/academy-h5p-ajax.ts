import H5PAjaxEndpoint from "@lumieducation/h5p-server/build/src/H5PAjaxEndpoint";
import { AcademyStudioInputError } from "./academy-studio";
import type { createAcademyH5pEditor } from "./academy-h5p-editor";

type EditorCapability = Awaited<ReturnType<typeof createAcademyH5pEditor>>;
const invalid = (): never => {
  throw new AcademyStudioInputError(
    "ACADEMY_H5P_ACTION_UNAVAILABLE",
    "Editor action unavailable.",
    400,
  );
};
const language = (value: string | null) =>
  value === null ? "en" : /^[a-z]{2,3}(?:-[A-Za-z]{2,8})?$/.test(value) ? value : invalid();
const uber = (library: EditorCapability["mainLibrary"]) =>
  `${library.machineName} ${library.majorVersion}.${library.minorVersion}`;

/** Only accepts an already D1-authorized, fresh server capability. The HTTP
 * adapter must authenticate and enforce same-origin before calling it. This is
 * deliberately not the unrestricted upstream Ajax dispatcher: installation,
 * hub downloads, exports and user/result data have no dispatch path here.
 */
export async function readAcademyH5pAjax(capability: EditorCapability, query: URLSearchParams) {
  const { editor, user, mainLibrary } = capability;
  const action = query.get("action"),
    locale = language(query.get("language"));
  if (action === "libraries" && !query.has("machineName")) {
    // With hubIsEnabled=false, the real client requests this legacy GET list.
    // Its upstream Node dispatcher only handles the detailed GET variant.
    // Keep the selected lesson format fixed; nested widgets use POST overviews.
    return editor.getLibraryOverview([uber(mainLibrary)], locale);
  }
  if (action === "libraries") {
    const machine = query.get("machineName"),
      major = query.get("majorVersion"),
      minor = query.get("minorVersion");
    if (
      !machine ||
      !/^[A-Za-z][A-Za-z0-9_.-]{0,127}$/.test(machine) ||
      !major ||
      !minor ||
      !/^(?:0|[1-9][0-9]{0,4})$/.test(major) ||
      !/^(?:0|[1-9][0-9]{0,4})$/.test(minor)
    )
      return invalid();
    if (
      !(await editor.libraryStorage.isInstalled({
        machineName: machine,
        majorVersion: Number(major),
        minorVersion: Number(minor),
      }))
    )
      return invalid();
    return editor.getLibraryData(machine, major, minor, locale);
  }
  if (action === "content-type-cache") {
    const catalog = await editor.getContentTypeCache(user, locale);
    return {
      ...catalog,
      libraries: catalog.libraries.filter(
        (library) => library.machineName === mainLibrary.machineName,
      ),
    };
  }
  if (action === "content-hub-metadata-cache") {
    const Ajax =
      (H5PAjaxEndpoint as unknown as { default?: typeof H5PAjaxEndpoint }).default ??
      H5PAjaxEndpoint;
    return new Ajax(editor).getAjax(action, undefined, undefined, undefined, locale, user);
  }
  return invalid();
}

export async function readAcademyH5pLibraryBatch(
  capability: EditorCapability,
  action: string,
  names: unknown,
  locale: string | null = null,
) {
  if (
    !["libraries", "translations"].includes(action) ||
    !Array.isArray(names) ||
    names.length > 100 ||
    names.some(
      (name) =>
        typeof name !== "string" ||
        !/^[A-Za-z][A-Za-z0-9_.-]{0,127} (?:0|[1-9][0-9]{0,4})\.(?:0|[1-9][0-9]{0,4})$/.test(name),
    )
  )
    return invalid();
  const installed = new Set(
    (await capability.editor.libraryStorage.getInstalledLibraryNames()).map(uber),
  );
  if (names.some((name) => !installed.has(name))) return invalid();
  const Ajax =
    (H5PAjaxEndpoint as unknown as { default?: typeof H5PAjaxEndpoint }).default ?? H5PAjaxEndpoint;
  return new Ajax(capability.editor).postAjax(
    action,
    { libraries: names },
    language(locale),
    capability.user,
  );
}
