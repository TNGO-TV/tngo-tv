const fs = require("node:fs/promises");
const path = require("node:path");
const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withGradleProperties,
} = require("expo/config-plugins");

const NETWORK_SECURITY_CONFIG = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors>
      <certificates src="system" />
    </trust-anchors>
  </base-config>
</network-security-config>
`;

const PROGUARD_RULES = `# RN, Hermes, Expo modules and OkHttp ship their own consumer keep rules.
# Those cover JNI/DoNotStrip, Expo Module/Record reflection, secure-store,
# web-browser/auth-session, video, image-picker and font. Do not keep entire packages.
# @noble is JavaScript bundled by Metro/Hermes, not Java bytecode processed by R8.
-keepattributes Signature,InnerClasses,EnclosingMethod,*Annotation*
# Preserve native bridge entry points (including Nitro/quick-crypto) by signature.
-keepclasseswithmembernames,includedescriptorclasses class * {
    native <methods>;
}
# Remove only verbose/debug/info Android logging, including Throwable overloads.
-assumenosideeffects class android.util.Log {
    public static int v(java.lang.String, java.lang.String);
    public static int v(java.lang.String, java.lang.String, java.lang.Throwable);
    public static int d(java.lang.String, java.lang.String);
    public static int d(java.lang.String, java.lang.String, java.lang.Throwable);
    public static int i(java.lang.String, java.lang.String);
    public static int i(java.lang.String, java.lang.String, java.lang.Throwable);
}
`;

const RELEASE_SIGNING = `// Apply at the variant layer, including CI's android.injected.signing.* config.
// Do not change credentials or the debug variant's signing schemes.
androidComponents {
    onVariants(selector().withBuildType("release")) { variant ->
        if (variant.signingConfig == null) {
            throw new GradleException("Release APK requires a signing configuration")
        }
        variant.signingConfig.enableV1Signing.set(false)
        variant.signingConfig.enableV2Signing.set(true)
        variant.signingConfig.enableV3Signing.set(true)
    }
}`;

function viewFilter(data, verified = false) {
  return {
    ...(verified ? { $: { "android:autoVerify": "true" } } : {}),
    action: [{ $: { "android:name": "android.intent.action.VIEW" } }],
    category: ["DEFAULT", "BROWSABLE"].map((name) => ({
      $: { "android:name": `android.intent.category.${name}` },
    })),
    data: data.map((attributes) => ({ $: attributes })),
  };
}

/** Keep the sole public activity's routes separate to avoid Android data cross-products. */
function applyAndroidSecurityHardening(manifest) {
  const applications = manifest?.manifest?.application;
  if (!Array.isArray(applications) || applications.length !== 1) {
    throw new Error("AndroidManifest.xml must contain exactly one <application> element.");
  }
  const app = applications[0];
  app.$ = {
    ...(app.$ ?? {}),
    "android:allowBackup": "false",
    "android:usesCleartextTraffic": "false",
    "android:networkSecurityConfig": "@xml/network_security_config",
  };
  const main = (app.activity ?? []).filter((activity) =>
    [".MainActivity", "tv.tngo.app.MainActivity"].includes(activity.$?.["android:name"]),
  );
  if (main.length !== 1) throw new Error("Expected exactly one TNGO MainActivity.");
  // This audits every component in the generated app manifest. Library manifests
  // are merged later by AGP; their exported components still require APK review.
  for (const kind of ["activity", "activity-alias", "service", "receiver", "provider"]) {
    for (const component of app[kind] ?? []) {
      component.$ = {
        ...component.$,
        "android:exported": component === main[0] ? "true" : "false",
      };
    }
  }
  main[0]["intent-filter"] = [
    {
      action: [{ $: { "android:name": "android.intent.action.MAIN" } }],
      category: [{ $: { "android:name": "android.intent.category.LAUNCHER" } }],
    },
    viewFilter([
      {
        "android:scheme": "tv.tngo.app",
        "android:host": "auth",
        "android:path": "/callback",
      },
    ]),
    viewFilter([
      { "android:scheme": "tngo", "android:host": "invite", "android:path": "" },
      { "android:path": "/" },
    ]),
    viewFilter(
      [{ "android:scheme": "https", "android:host": "tngo.tv", "android:path": "/invite" }],
      true,
    ),
  ];
  return manifest;
}

function applyGradleProperties(properties) {
  const enforced = [
    ["android.enableMinifyInReleaseBuilds", "true"],
    ["android.enableShrinkResourcesInReleaseBuilds", "true"],
    ["android.minSdkVersion", "29"],
  ];
  const keys = enforced.map(([key]) => key);
  return [
    ...properties.filter((item) => item.type !== "property" || !keys.includes(item.key)),
    ...enforced.map(([key, value]) => ({ type: "property", key, value })),
  ];
}

function managedBlock(contents, body, comment) {
  const begin = `${comment} @generated begin tngo-android-security`;
  const end = `${comment} @generated end tngo-android-security`;
  const start = contents.indexOf(begin);
  if (start !== -1) {
    const finish = contents.indexOf(end, start);
    if (finish === -1) throw new Error("Incomplete TNGO Android security block.");
    contents = contents.slice(0, start) + contents.slice(finish + end.length);
  }
  return `${contents.trimEnd()}\n\n${begin}\n${body.trim()}\n${end}\n`;
}

function applyAppBuildGradle(contents) {
  // The non-optimizing Expo default disables the optimization needed to strip logs.
  const defaultRules = /getDefaultProguardFile\(["']proguard-android(?:-optimize)?\.txt["']\)/g;
  if (
    (contents.match(defaultRules) ?? []).length !== 1 ||
    !contents.includes("minifyEnabled enableMinifyInReleaseBuilds") ||
    !contents.includes("shrinkResources enableShrinkResources.toBoolean()")
  ) {
    throw new Error("Unrecognized Expo release R8 configuration; review the Android template.");
  }
  return managedBlock(
    contents.replace(defaultRules, 'getDefaultProguardFile("proguard-android-optimize.txt")'),
    RELEASE_SIGNING,
    "//",
  );
}

async function writeAndroidSecurityFiles(platformProjectRoot) {
  const xmlDirectory = path.join(platformProjectRoot, "app/src/main/res/xml");
  await fs.mkdir(xmlDirectory, { recursive: true });
  await fs.writeFile(
    path.join(xmlDirectory, "network_security_config.xml"),
    NETWORK_SECURITY_CONFIG,
  );
  const rulesPath = path.join(platformProjectRoot, "app/proguard-rules.pro");
  const existing = await fs.readFile(rulesPath, "utf8");
  await fs.writeFile(rulesPath, managedBlock(existing, PROGUARD_RULES, "#"));
}

function withDisableAndroidBackup(config) {
  config = withAndroidManifest(config, (mod) => {
    mod.modResults = applyAndroidSecurityHardening(mod.modResults);
    return mod;
  });
  config = withGradleProperties(config, (mod) => {
    mod.modResults = applyGradleProperties(mod.modResults);
    return mod;
  });
  config = withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== "groovy") throw new Error("Expected Groovy app build.gradle.");
    mod.modResults.contents = applyAppBuildGradle(mod.modResults.contents);
    return mod;
  });
  return withDangerousMod(config, [
    "android",
    async (mod) => {
      await writeAndroidSecurityFiles(mod.modRequest.platformProjectRoot);
      return mod;
    },
  ]);
}

module.exports = withDisableAndroidBackup;
module.exports.applyAndroidSecurityHardening = applyAndroidSecurityHardening;
module.exports.applyGradleProperties = applyGradleProperties;
module.exports.applyAppBuildGradle = applyAppBuildGradle;
module.exports.writeAndroidSecurityFiles = writeAndroidSecurityFiles;
