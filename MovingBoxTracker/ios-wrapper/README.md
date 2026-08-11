# BoxTracker iOS Wrapper

This folder is a separate Capacitor workspace for preparing BoxTracker for iOS.

It is intentionally kept separate from the live web app files one level up. The live web app continues to use:

- `../index.html`
- `../app.js`
- `../manifest.json`
- `../sw.js`
- `../icon-192.svg`
- `../icon-512.svg`

The iOS wrapper copies those files into `www/` and applies iOS-only wording and packaging changes there.

## What is in this folder

- `package.json` — Capacitor project setup and helper commands
- `capacitor.config.json` — app name, bundle identifier, and web bundle folder
- `scripts/prepare-ios-web.js` — copies the live app into `www/` and applies iOS-only cleanup
- `www/` — generated app bundle for Capacitor
- `APP_STORE_READINESS.md` — App Store and TestFlight checklist
- `PRIVACY_POLICY_DRAFT.md` — privacy-policy starting point

## Regenerate the iOS web bundle

From this folder, run:

```bash
npm run prepare:ios-web
```

This refreshes `www/` from the live app files without changing the live app files.

## Mac handoff

Capacitor iOS projects must be created and built on macOS with Xcode.

On a Mac:

```bash
cd ios-wrapper
npm install
npm run prepare:ios-web
npx cap add ios
npx cap sync ios
npx cap open ios
```

Then use Xcode to:

- choose the Apple developer team
- confirm the bundle identifier
- set app signing
- add App Store icons and launch screen assets
- run on a real iPhone
- archive and upload to App Store Connect

## Important placeholders to review

Before submitting to Apple, review:

- `capacitor.config.json` → `appId`
  - Current placeholder: `com.movingboxtracker.app`
  - Replace with the final Apple bundle ID if needed.
- `www/index.html` → `apple-itunes-app`
  - Contains a placeholder App Store ID until Apple assigns the app ID.
- App icons
  - The wrapper currently copies the existing SVG icons. Xcode/App Store submission normally needs a full iOS icon set.
- Privacy policy
  - Start from `PRIVACY_POLICY_DRAFT.md`, then publish the final version at a public URL before App Store submission.

## Live web app safety

The preparation script only reads from the parent app and writes inside this folder. It does not edit the live files.
