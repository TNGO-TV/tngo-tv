# TNGO native foundation

This is an isolated Expo/React Native **fixture preview**, not a store-ready app. Catalogue, Watch, Library, Lesson and Account use synthetic accounts and bundled existing TNGO system-test media. Data resets on account change or restart. Native Clerk/API preparation is not mounted; no server keys or real private content are bundled.

From this directory with Node22.13+:

```sh
npm ci
npm run typecheck
npm test
npm run export
npm run prebuild
npm run android
# macOS with authorized Xcode/provisioning only:
npm run ios
```

Use a development build; Expo Go is not the acceptance target. Exports create JavaScript/Hermes bundles, not signed IPA/APK files. Generated native projects are ignored/reproducible. See `../docs/app-readiness/CONTRACT.md`, `STORE-OPERATIONS.md` and `DEVICE-ACCEPTANCE.md` for architecture, missing mobile auth/API contract, custody and real-device gates. The eventual native adapter must supply reviewed embedded caption tracks; fixture VTT text is inline and does not appear inside native fullscreen.

No offline videos, push campaigns, charges, migration controls, production mode or store-submit script. The fixture account screen cannot delete a real account. Do not enable production access by setting an environment variable: integration needs explicit server adapters and provider receipts first.
