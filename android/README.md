# Zombie Defense for Android

A small app that opens the live website full screen (a *Trusted Web Activity*, library `androidbrowserhelper`).
The game itself is not inside: **an update of the website is an update of the app**, no new file for the store is needed.
A new file is only needed when something in this folder changes (name, icon, address, Android version).

## Build

Needs Java 17 or newer, Gradle 8.13 or newer (8.x) and the Android SDK (platform 36, build tools 36).

1. `android/key.properties` (never in the repository) says where the key is:
   ```
   storeFile=/path/to/upload.keystore
   storePassword=...
   keyAlias=upload
   keyPassword=...
   ```
2. In `android/app/build.gradle`: `versionCode` one higher for every file that goes to the store.
3. `cd android && ANDROID_HOME=/path/to/sdk gradle bundleRelease assembleRelease`
   - `app/build/outputs/bundle/release/app-release.aab` goes to the Play Console
   - `app/build/outputs/apk/release/app-release.apk` is for trying it on a phone

`gradle testReleaseUnitTest` starts the app on a pretended phone and checks that it asks the browser for the game, full screen.

## The link between app and website

The app shows the game without an address bar only when the website vouches for it:
`frontend/public/.well-known/assetlinks.json` lists the package name and the SHA-256 fingerprints of the keys.

- The first fingerprint is the upload key (the test `.apk` is signed with it).
- Google signs the app from the store with a key of its own: copy its SHA-256 from the Play Console
  (Test and release > App integrity > App signing) into the same list, or the store version shows the address bar.

When the game moves to another address, change `host` in `app/build.gradle`, and the new address needs the same file.

## Pictures

`python art/android.py <folder with icon.png and logo.png from art/logo.py>` makes the icon and the picture of the start screen.
