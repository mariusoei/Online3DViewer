# Online 3D Viewer mobile app

Capacitor app for iOS (16 or newer) and Android (8.0 or newer) around the unmodified website of this repository.

## What is different from the website

- The build script copies the website and replaces the CDN urls of occt-import-js, rhino3dm, web-ifc and draco3d with bundled copies. It fails if a version does not match or a CDN url is left.
- Models can be opened with the system file picker or with "Open with" from other apps.
- Downloads, exports and snapshots go to the system share sheet.
- The default theme is dark. Settings are stored in `localStorage`, because iOS web views do not support cookies for app urls.
- There is no telemetry. The network is used only for "Open from url". Android needs the `INTERNET` permission for this, no other permission is requested.

As on the website, measuring, exporting and snapshots are only visible if the window is wider than 800 pixels (tablets, most phones in landscape).

## Build

Requires Node.js 24, plus Xcode 27 for iOS or Android Studio 2026.1.4 (JDK 21, SDK 37) for Android.

```
npm ci
cd mobile
npm ci
npm run sync
npm run open:ios        # or: npm run open:android
```

Run `npm run sync` again after every change to the web code.

| Command | Purpose |
|--|--|
| `npm test` | Unit tests |
| `CHROMIUM_PATH=... npm run test:browser` | App in Chromium with blocked network and mocked native plugins |
| `npm run assets` | Recreates icons and splash images from the upstream logo |

The workflow `.github/workflows/mobile.yml` builds a debug APK, an unsigned IPA and a simulator app.

## Third-party licenses

The app shows all license texts under "Open-source licenses". occt-import-js is licensed under LGPL-2.1 and web-ifc under MPL-2.0. Both are included unmodified as separate files in `www/libs`.
