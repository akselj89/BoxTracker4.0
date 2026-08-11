# App Store Readiness Checklist

This checklist prepares BoxTracker for TestFlight and App Store review.

## Current wrapper status

Prepared in this folder:

- Separate Capacitor workspace
- iOS web bundle in `www/`
- iOS-only copy of app files
- Service-worker registration disabled when running inside Capacitor native shell
- Polished iOS wording for backup and sharing
- Privacy-policy draft
- Mac/Xcode handoff notes

The live web app files are not changed by this wrapper.

## App metadata to decide

Before App Store Connect setup, confirm:

- Final app name: `BoxTracker`
- Subtitle, for example: `Organize boxes while moving`
- Category: `Productivity` or `Utilities`
- Bundle identifier, for example: `com.yourname.movingboxtracker`
- Apple developer team
- Support URL
- Marketing URL, if any
- Privacy-policy URL

## App Store description draft

BoxTracker helps you keep track of boxes, contents, destination rooms, photos, and notes during a move.

Create projects for each move, add boxes, list what is inside, assign rooms, search quickly, and export backups. Data is saved on your device first. Optional sharing can be set up if you want multiple devices to work from the same box list.

## Suggested keywords

moving, boxes, inventory, home, packing, relocation, organizer, storage, labels, checklist

## Screenshots to prepare

Capture iPhone screenshots for:

- Project dashboard
- Box list with room filters
- Add/edit box screen
- Box detail screen with items
- Backup and sharing screen

Recommended: use a realistic sample move with non-sensitive example data.

## Privacy nutrition labels

Based on the current app design, likely answers are:

- No third-party advertising
- No analytics tracking
- No location tracking
- No account creation required
- User-entered moving data is stored on device by default
- Optional sharing can store box data in the user's configured Firebase/Firestore database
- Photos added to boxes are stored locally in the browser/app storage unless the app is later changed

Confirm this again before submission, especially if Firebase sharing or photo handling changes.

## TestFlight checklist

Before inviting testers:

- Run the app on a real iPhone
- Create a new project
- Add, edit, and delete boxes
- Add room names and item lists
- Search boxes
- Add and remove photos
- Export a backup
- Import a backup
- Test optional sharing setup, if included in the build
- Confirm the app still works after closing and reopening
- Confirm the app works with no network when using local-only data

## Xcode checklist

In Xcode:

- Select the correct Apple developer team
- Confirm signing works
- Confirm deployment target matches current App Store requirements
- Add all required app icons
- Confirm display name
- Confirm bundle identifier
- Test on a physical device
- Create an archive
- Upload to App Store Connect

## App Review notes draft

BoxTracker is a local-first productivity utility for organizing moving boxes. Users can create box records, add contents and rooms, search their inventory, attach photos, and export/import backups.

No account is required. Data is saved on the device by default. Optional sharing is available only if the user sets it up, and is intended for household members who want to edit the same box list from multiple devices.

## Known items to complete on Mac

This Windows/Linux environment can prepare the wrapper files, but cannot complete native iOS generation or signing. On a Mac, run the setup commands in `README.md`, then complete the Xcode and App Store Connect steps.
