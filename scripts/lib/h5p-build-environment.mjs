import { join, resolve } from 'node:path';

/** Upstream compiler configuration can inline process.env into browser bundles.
 * Never hand it service credentials, user config or arbitrary inherited values.
 * npm adds its own non-secret lifecycle variables; resulting bytes still need
 * review and hashing, rather than assuming bit-for-bit reproducibility.
 */
export function h5pBuildEnvironment(workdir, inherited = process.env) {
  workdir = resolve(workdir);
  return {
    PATH: inherited.PATH ?? '/usr/local/bin:/usr/bin:/bin',
    LANG: 'C.UTF-8', TZ: 'UTC', CI: '1',
    npm_config_cache: join(workdir, 'npm-cache'),
    npm_config_userconfig: join(workdir, 'npm-user.config'),
    npm_config_globalconfig: join(workdir, 'npm-global.config'),
    TMPDIR: join(workdir, 'tmp'),
  };
}
