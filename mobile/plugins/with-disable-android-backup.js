const { withAndroidManifest } = require("expo/config-plugins");

/**
 * Hardens AndroidManifest.xml on every Expo prebuild (OWASP MASVS-STORAGE / MASVS-NETWORK):
 * - Forces android:allowBackup="false" so encrypted messaging keys, OIDC session metadata,
 *   and local app data are never exported via Android Auto Backup or adb backup.
 * - Forces android:usesCleartextTraffic="false" explicitly across all API levels (minSdk 24+).
 */
function applyAndroidSecurityHardening(manifest) {
  const applications = manifest?.manifest?.application;
  if (!Array.isArray(applications) || applications.length === 0) {
    throw new Error("AndroidManifest.xml is missing an <application> element.");
  }
  const app = applications[0];
  app.$ = {
    ...(app.$ ?? {}),
    "android:allowBackup": "false",
    "android:usesCleartextTraffic": "false",
  };
  return manifest;
}

function withDisableAndroidBackup(config) {
  return withAndroidManifest(config, (mod) => {
    mod.modResults = applyAndroidSecurityHardening(mod.modResults);
    return mod;
  });
}

module.exports = withDisableAndroidBackup;
module.exports.applyAndroidSecurityHardening = applyAndroidSecurityHardening;
