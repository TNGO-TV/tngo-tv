import descriptor from "./h5p/release.json";
import type { H5pLibraryRelease } from "./academy-h5p-library-storage";
/** Source-owned manifest: dependencies, patch versions and every byte hash are
 * included in its content-addressed identity. Never accept a browser manifest. */
export const academyH5pRelease: H5pLibraryRelease & {
  framework: Record<
    string,
    { version: string; files: Record<string, { size: number; sha256: string }> }
  >;
} = descriptor as H5pLibraryRelease & {
  framework: Record<
    string,
    { version: string; files: Record<string, { size: number; sha256: string }> }
  >;
};
