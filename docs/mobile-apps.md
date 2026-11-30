# Superstar for Android and iOS

`mobile/` is a Capacitor app (id `in.xolnet.superstar`, name **Superstar**) that opens https://superstar.xolnet.in/app.
The app loads the live website, so **website changes reach app users immediately, with no store update**. A new store
build is needed only when `mobile/` changes (icon, splash, permissions, plugins, version).

## Builds

`.github/workflows/mobile.yml` runs on every push to `main` (and on demand from the Actions tab, "Run workflow"):

| Job | Output (run → Artifacts) | Use |
|---|---|---|
| android | `app-debug.apk` | Install on any Android phone to test |
| android | `app-release.aab` | Upload to Google Play (signed once the keystore secrets exist) |
| ios | Simulator build | Proves the iOS project compiles; App Store builds need Apple signing |

Version numbers come from the run number (`versionCode` / build number = run number, version name `1.0.<run>`), so every
build can be uploaded.

## Google Play (one-time setup)

1. Create a Google Play developer account (one-time US$25) at https://play.google.com/console with a business
   account (XOLNET TECHNOLOGIES PRIVATE LIMITED; D-U-N-S number needed for organisation accounts).
2. Create an **upload key** on any PC with Java: `keytool -genkeypair -v -keystore upload.jks -keyalg RSA -keysize 2048
   -validity 10000 -alias upload`. Keep the file and passwords safe.
3. Add GitHub repository secrets (Settings → Secrets and variables → Actions): `ANDROID_KEYSTORE_BASE64` (the .jks file
   base64-encoded), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`upload`), `ANDROID_KEY_PASSWORD`.
4. Re-run the workflow, download `app-release.aab`, and upload it in Play Console → Testing → Internal testing.
5. Play Console → App integrity → App signing: copy the **SHA-256** of the app signing key (and of the upload key), then
   set them on the server so sign-ins return to the app:
   `aws ssm put-parameter --profile superstar --region ap-southeast-2 --name /superstar/mobile-env --type String
   --overwrite --value "ANDROID_APP_CERT_SHA256=AA:BB:...,CC:DD:..."` and redeploy. Check
   https://superstar.xolnet.in/.well-known/assetlinks.json.
6. Store listing: privacy policy https://superstar.xolnet.in/legal/privacy, account deletion
   https://superstar.xolnet.in/legal/data-deletion, Data safety form (email, name, user content; no data sold).

## Apple App Store (one-time setup)

1. Apple Developer Program for the company (US$99/year; needs the D-U-N-S number).
2. A Mac with Xcode (or a cloud Mac service) to sign and upload: `cd mobile && npm ci && npx cap sync ios && npx cap
   open ios`, set the Team, then Product → Archive → Distribute.
3. In the Apple Developer portal, enable **Associated Domains** for `in.xolnet.superstar`, then add the Team ID to
   `/superstar/mobile-env` as a second line `APPLE_TEAM_ID=XXXXXXXXXX` and redeploy. Check
   https://superstar.xolnet.in/.well-known/apple-app-site-association.
4. Apple rejects apps that are "just a website" (guideline 4.2). Before submitting, plan at least one native feature
   (push notifications when a post is published or needs approval is the usual one).

## How sign-ins work in the app

Google, Facebook, LinkedIn and the others block sign-in inside in-app web views, so those pages open in the phone's
browser. The network then sends the person back to `https://superstar.xolnet.in/api/connect/...`, which Android App
Links / iOS Universal Links open in the app (`apps/web/app/app-bridge.tsx` loads it there). Until the fingerprints and
Team ID above are set, those returns open in the browser instead.

## Changing the app

- Icon or splash: replace `mobile/assets/*.png` (1024×1024), run `npm run assets` in `mobile/`, commit.
- Permissions, plugins, app links: edit `mobile/android/app/src/main/AndroidManifest.xml`, `mobile/ios/App/App/Info.plist`,
  `mobile/capacitor.config.json`, then `npx cap sync` and commit.
