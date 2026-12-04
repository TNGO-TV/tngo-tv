import { Readable } from "node:stream";
import { Buffer } from "node:buffer";
import InstalledLibrary from "@lumieducation/h5p-server/build/src/InstalledLibrary";
import type { ILibraryMetadata, ILibraryName, ILibraryStorage } from "@lumieducation/h5p-server";
import { h5pFilePath } from "./academy-h5p-content-storage";

type Asset = { size: number; sha256: string };
export type H5pLibraryRelease = {
  id: string;
  libraries: Record<
    string,
    { metadata: ILibraryMetadata; restricted?: boolean; files: Record<string, Asset> }
  >;
};
const immutable = async (): Promise<never> => {
  throw new Error("H5P libraries require a validated asset release");
};
const MAX_ASSET_BYTES = 16 * 1024 * 1024;

function libraryId(library: ILibraryName) {
  if (
    !/^[A-Za-z][A-Za-z0-9_.-]{0,127}$/.test(library.machineName) ||
    [library.majorVersion, library.minorVersion].some(
      (n) => !Number.isSafeInteger(n) || n < 0 || n > 100000,
    )
  )
    throw new Error("Invalid H5P library identity");
  return `${library.machineName}-${library.majorVersion}.${library.minorVersion}`;
}

/** Immutable public framework assets, never course content. The release manifest
 * must come from validated deployment source, never an editor request or upload.
 * Runtime authoring cannot install, replace or delete executable libraries.
 */
export class H5pR2LibraryStorage implements ILibraryStorage {
  readonly prefix: string;
  private readonly release: H5pLibraryRelease;
  constructor(
    private bucket: R2Bucket,
    release: H5pLibraryRelease,
  ) {
    if (
      !/^[a-f0-9]{64}$/.test(release.id) ||
      !release.libraries ||
      Object.keys(release.libraries).length > 256
    )
      throw new Error("Invalid H5P library release");
    this.release = structuredClone(release);
    this.prefix = `academy/h5p/libraries/${release.id}/`;
    let assets = 0;
    for (const [id, library] of Object.entries(this.release.libraries)) {
      if (
        id !== libraryId(library.metadata) ||
        !Number.isSafeInteger(library.metadata.patchVersion) ||
        library.metadata.patchVersion < 0
      )
        throw new Error("Invalid H5P library metadata");
      for (const [filename, asset] of Object.entries(library.files)) {
        h5pFilePath(filename);
        if (
          !Number.isSafeInteger(asset.size) ||
          asset.size < 0 ||
          asset.size > MAX_ASSET_BYTES ||
          !/^[a-f0-9]{64}$/.test(asset.sha256)
        )
          throw new Error("Invalid H5P library asset");
        if (++assets > 10000) throw new Error("Too many H5P library assets");
      }
      for (const asset of [
        ...(library.metadata.preloadedJs ?? []),
        ...(library.metadata.preloadedCss ?? []),
      ]) {
        h5pFilePath(asset.path);
        if (!Object.hasOwn(library.files, asset.path))
          throw new Error("H5P preloaded asset missing from release");
      }
      for (const dependency of this.dependencies(library.metadata))
        if (!Object.hasOwn(this.release.libraries, libraryId(dependency)))
          throw new Error("H5P library dependency missing from release");
    }
  }
  private dependencies(metadata: ILibraryMetadata) {
    return [
      ...(metadata.preloadedDependencies ?? []),
      ...(metadata.editorDependencies ?? []),
      ...(metadata.dynamicDependencies ?? []),
    ];
  }
  private entry(library: ILibraryName) {
    const id = libraryId(library);
    if (!Object.hasOwn(this.release.libraries, id)) throw new Error("H5P library unavailable");
    return this.release.libraries[id];
  }
  private asset(library: ILibraryName, filename: string) {
    h5pFilePath(filename);
    const entry = this.entry(library);
    if (!Object.hasOwn(entry.files, filename)) throw new Error("H5P library asset unavailable");
    return { key: this.prefix + libraryId(library) + "/" + filename, ...entry.files[filename] };
  }
  private async bytes(library: ILibraryName, filename: string) {
    const asset = this.asset(library, filename),
      object = await this.bucket.get(asset.key);
    if (!object || object.size !== asset.size || object.size > MAX_ASSET_BYTES)
      throw new Error("H5P library asset unavailable");
    const bytes = await object.arrayBuffer();
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    if (bytes.byteLength !== asset.size || digest !== asset.sha256)
      throw new Error("H5P library asset integrity mismatch");
    return bytes;
  }
  async fileExists(library: ILibraryName, filename: string) {
    const entry = this.entry(library);
    h5pFilePath(filename);
    if (!Object.hasOwn(entry.files, filename)) return false;
    const asset = this.asset(library, filename);
    return (await this.bucket.head(asset.key))?.size === asset.size;
  }
  async getFileStats(library: ILibraryName, filename: string) {
    const asset = this.asset(library, filename),
      object = await this.bucket.head(asset.key);
    if (!object || object.size !== asset.size) throw new Error("H5P library asset unavailable");
    return { birthtime: object.uploaded, size: object.size };
  }
  async getFileStream(library: ILibraryName, filename: string) {
    return Readable.from([Buffer.from(await this.bytes(library, filename))]);
  }
  async getFileAsString(library: ILibraryName, filename: string) {
    return new TextDecoder("utf-8", { fatal: true }).decode(await this.bytes(library, filename));
  }
  async getFileAsJson(library: ILibraryName, filename: string) {
    if (this.asset(library, filename).size > 2 * 1024 * 1024)
      throw new Error("H5P library JSON is too large");
    return JSON.parse(await this.getFileAsString(library, filename));
  }
  async getLibrary(library: ILibraryName) {
    const entry = this.entry(library);
    // The pinned upstream submodule is CommonJS; Node and Worker bundlers can
    // expose its default class through an additional namespace wrapper.
    const Library =
      (InstalledLibrary as unknown as { default?: typeof InstalledLibrary }).default ??
      InstalledLibrary;
    return Library.fromMetadata({
      ...structuredClone(entry.metadata),
      restricted: entry.restricted ?? false,
    });
  }
  async isInstalled(library: ILibraryName) {
    return Object.hasOwn(this.release.libraries, libraryId(library));
  }
  async getInstalledLibraryNames(machineName?: string) {
    return Object.values(this.release.libraries)
      .map(({ metadata }) => ({
        machineName: metadata.machineName,
        majorVersion: metadata.majorVersion,
        minorVersion: metadata.minorVersion,
      }))
      .filter((library) => machineName === undefined || library.machineName === machineName);
  }
  async listFiles(library: ILibraryName) {
    return Object.keys(this.entry(library).files).sort();
  }
  async getLanguages(library: ILibraryName) {
    return (await this.listFiles(library))
      .filter((name) => /^language\/[A-Za-z0-9_-]+\.json$/.test(name))
      .map((name) => name.slice(9, -5));
  }
  async listAddons() {
    return structuredClone(
      Object.values(this.release.libraries)
        .map((entry) => entry.metadata)
        .filter((metadata) => Boolean(metadata.addTo)),
    );
  }
  async getAllDependentsCount() {
    const counts: Record<string, number> = {};
    for (const { metadata } of Object.values(this.release.libraries))
      for (const id of new Set(this.dependencies(metadata).map(libraryId)))
        counts[id] = (counts[id] ?? 0) + 1;
    return counts;
  }
  async getDependentsCount(library: ILibraryName) {
    this.entry(library);
    return (await this.getAllDependentsCount())[libraryId(library)] ?? 0;
  }
  readonly addFile: ILibraryStorage["addFile"] = immutable;
  readonly addLibrary: ILibraryStorage["addLibrary"] = immutable;
  readonly clearFiles: ILibraryStorage["clearFiles"] = immutable;
  readonly deleteLibrary: ILibraryStorage["deleteLibrary"] = immutable;
  readonly updateAdditionalMetadata: ILibraryStorage["updateAdditionalMetadata"] = immutable;
  readonly updateLibrary: ILibraryStorage["updateLibrary"] = immutable;
}
