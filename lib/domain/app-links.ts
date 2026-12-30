/** Identity of the TNGO phone app. Public by design: phones read it to open invitation links in the app. */
export const ANDROID_PACKAGE = "tv.tngo.app";
export const IOS_BUNDLE_ID = "tv.tngo.app";

/** SHA-256 fingerprints of the certificates that sign the Android app. Add Google Play's own signing certificate when Play creates it. */
export const ANDROID_CERTIFICATES: readonly string[] = [
  "00:A9:6A:9C:9B:97:98:63:82:64:6C:AE:15:3A:EA:B1:84:08:29:14:94:DA:BC:82:DF:D0:28:D9:98:5F:AA:87",
];

/** The ten-character Apple team ID. Links open on the website on iPhone until Apple issues it. */
export const APPLE_TEAM_ID = "";

export function androidAssetLinks(certificates = ANDROID_CERTIFICATES) {
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: ANDROID_PACKAGE,
        sha256_cert_fingerprints: [...certificates],
      },
    },
  ];
}

export function appleAppSiteAssociation(teamId = APPLE_TEAM_ID) {
  return {
    applinks: {
      details: /^[A-Z0-9]{10}$/.test(teamId)
        ? [
            {
              appIDs: [`${teamId}.${IOS_BUNDLE_ID}`],
              components: [
                { "/": "/invite", comment: "Invitations open in the app." },
                { "/": "/r/*", comment: "Range module links open in the app." },
              ],
            },
          ]
        : [],
    },
  };
}

/** The two files phones read before they open a tngo.tv link in the app. The Worker answers them because the app router ignores folders that start with a period. */
export function appLinkResponse(request: Request): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const { pathname } = new URL(request.url);
  const file =
    pathname === "/.well-known/assetlinks.json"
      ? androidAssetLinks()
      : pathname === "/.well-known/apple-app-site-association"
        ? appleAppSiteAssociation()
        : null;
  return (
    file &&
    new Response(request.method === "HEAD" ? null : JSON.stringify(file), {
      headers: {
        "content-type": "application/json",
        "cache-control": "public, max-age=3600",
        "x-content-type-options": "nosniff",
      },
    })
  );
}
