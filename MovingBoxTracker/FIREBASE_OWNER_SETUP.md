# Firebase Owner Setup

BoxTracker uses one Firebase project owned by the app owner. End users should not create Firebase projects or paste Firebase configuration into the app.

## One-time setup

1. Create a Firebase project in the Firebase console.
2. Add a Web app to that Firebase project.
3. Copy the Firebase web config values.
4. In `app.js`, replace the placeholder `APP_FIREBASE_CONFIG` values:

```js
const APP_FIREBASE_CONFIG = {
  apiKey: '...',
  authDomain: '...',
  projectId: '...',
  appId: '...'
};
```

5. Enable Firestore Database.
6. Enable Firebase Authentication → Sign-in method → Anonymous.
7. Publish Firestore security rules similar to the rules below.
8. Build/regenerate the iOS wrapper after replacing the config.

## Firestore structure

```text
sharedProjects/{shareId}
  ownerUid
  inviteSecret
  createdAt
  updatedAt

sharedProjects/{shareId}/participants/{uid}
  joinedAt
  inviteSecret

sharedProjects/{shareId}/boxes/{boxId}
  box data
```

## Firestore security rules

Review these before production use. They are intended for the app’s anonymous-sharing model: a user can join a project only if they have the invite secret, and participants can read/write boxes in that project.

```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() {
      return request.auth != null;
    }

    function projectPath(shareId) {
      return /databases/$(database)/documents/sharedProjects/$(shareId);
    }

    function participantPath(shareId) {
      return /databases/$(database)/documents/sharedProjects/$(shareId)/participants/$(request.auth.uid);
    }

    function isOwnerOnCreate() {
      return signedIn() && request.resource.data.ownerUid == request.auth.uid;
    }

    function isParticipant(shareId) {
      return signedIn() && exists(participantPath(shareId));
    }

    function hasInviteSecret(shareId) {
      return signedIn()
        && request.resource.data.inviteSecret is string
        && request.resource.data.inviteSecret == get(projectPath(shareId)).data.inviteSecret;
    }

    match /sharedProjects/{shareId} {
      allow create: if isOwnerOnCreate()
        && request.resource.data.inviteSecret is string
        && request.resource.data.ownerUid is string;

      allow read: if isParticipant(shareId);
      allow update: if isParticipant(shareId)
        && request.resource.data.inviteSecret == resource.data.inviteSecret
        && request.resource.data.ownerUid == resource.data.ownerUid;
      allow delete: if false;

      match /participants/{uid} {
        allow create, update: if signedIn()
          && uid == request.auth.uid
          && hasInviteSecret(shareId);
        allow read: if isParticipant(shareId);
        allow delete: if signedIn() && uid == request.auth.uid;
      }

      match /boxes/{boxId} {
        allow read, create, update, delete: if isParticipant(shareId);
      }
    }
  }
}
```

## App Store and privacy notes

- The app is local-only by default.
- If sharing is enabled, project and box data is stored in your Firebase/Firestore database.
- Invite links and share codes allow other people to view and edit the shared project.
- There is no visible login, but Firebase Anonymous Authentication creates a technical anonymous user ID.
- The current app does not include advertising or analytics tracking.
- Update `ios-wrapper/PRIVACY_POLICY_DRAFT.md` with your real support contact and publication date before release.

## Important release checklist

Before TestFlight or App Store release:

- Replace every `REPLACE_WITH_FIREBASE_...` value in `app.js`.
- Confirm Firestore and Anonymous Authentication are enabled.
- Publish Firestore rules.
- Run the iOS web preparation script so `ios-wrapper/www/` contains the final app files.
- Test creating a sharing link on one device and joining it on another.
- Test local-only mode, export backup, and import backup.
