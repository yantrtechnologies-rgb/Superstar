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

## Apple App Store without a Mac (one-time setup)

GitHub's cloud Macs build, sign and upload the iOS app; you never need a Mac.

1. Join the Apple Developer Program as the company (US$99/year; needs the D-U-N-S number) at
   https://developer.apple.com/programs/enroll/.
2. App Store Connect → Apps → **+** → New App: platform iOS, name **Superstar**, bundle ID `in.xolnet.superstar`
   (register it first under Certificates, Identifiers & Profiles → Identifiers, with **Push Notifications** and
   **Associated Domains** ticked), SKU `superstar-ios`.
3. App Store Connect → Users and Access → Integrations → App Store Connect API → **Generate API Key** with the
   **Admin** role (Apple's cloud signing needs it). Download the `.p8` file (only once) and note the Key ID and Issuer ID.
4. Add GitHub repository secrets: `APPLE_TEAM_ID` (Membership page), `ASC_KEY_ID`, `ASC_ISSUER_ID`,
   `ASC_KEY_P8_BASE64` (the .p8 file base64-encoded; in PowerShell:
   `[Convert]::ToBase64String([IO.File]::ReadAllBytes("AuthKey_XXXX.p8")) | Set-Clipboard`).
5. GitHub → Actions → Mobile apps → **Run workflow**. The ios job archives, signs and uploads to App Store Connect.
   The build appears in **TestFlight** after Apple processes it (10–30 minutes); install TestFlight on an iPhone to test.
6. Submit for review from App Store Connect (screenshots can be taken from TestFlight on any iPhone, or ask for
   simulator screenshots from CI). After that, every push that changes `mobile/` uploads a new TestFlight build.
7. Add the Team ID to `/superstar/mobile-env` as `APPLE_TEAM_ID=XXXXXXXXXX` (second line) and redeploy, so sign-ins
   return to the app. Check https://superstar.xolnet.in/.well-known/apple-app-site-association.

### Sign in with Google and the app's links

Google returns to `https://superstar.xolnet.in/login/google/return`, which must be listed under **Authorized redirect
URIs** of the OAuth client in Google Cloud. Keep that path out of the app's link rules (AndroidManifest.xml and
`apps/web/app/api/well-known`): if the app opens it, the browser's sign-in cookies are missing and the sign-in fails.

### App Review rules already handled

- **Guideline 4.8 (sign-in):** the iPhone app hides "Sign in with Google" (`.not-on-iphone`), so Sign in with Apple is not
  needed. People who joined with Google use the emailed sign-in link. Do not show Google there again without adding Apple.
- **Guideline 5.1.1(v) (account deletion):** "Delete account" at the bottom of the workspace list (`/app#delete-account`).
- **Guideline 3.1.1 (payments):** nothing is sold in the app (`.web-purchase` is hidden).

## Push notifications

The app registers for push after sign-in and the server sends, through Firebase Cloud Messaging:
- **Post waiting for your approval** to owners, admins and reviewers (not the person who submitted it);
- **Posted on …** / **Couldn't post on …** to whoever submitted, approved or scheduled the post;
- **Time to post on …** for reminder channels (WhatsApp, Facebook profile …), alongside the email.

Tapping a notification opens the matching page in the app. Setup (one time):
1. Firebase console (https://console.firebase.google.com) → project **Superstar** → add an Android app
   (`in.xolnet.superstar`) and an iOS app (same bundle ID). Commit `google-services.json` to
   `mobile/android/app/` and `GoogleService-Info.plist` to `mobile/ios/App/App/` (and add it to the App target).
2. iOS only: Apple Developer → Keys → **+** → Apple Push Notifications service key; upload the .p8 in Firebase →
   Project settings → Cloud Messaging → Apple app configuration.
3. Firebase → Project settings → Service accounts → **Generate new private key**, then save it to AWS (never commit it):
   `aws ssm put-parameter --profile superstar --region ap-southeast-2 --name /superstar/fcm-service-account --type
   SecureString --overwrite --value file://C:\path\to\the-downloaded-key.json` and redeploy.
## Native features (for App Store guideline 4.2)

Describe these in the App Review notes; they only exist in the app, not on the website:
- **Push notifications** for approvals, published and failed posts, and reminders, with an **app icon badge**
  showing how many posts wait for your approval.
- **Camera and photo library** in the composer ("Take photo", "Photo library"), using the phone's camera and picker.
- **Share sheet**: "Share" next to every published post sends its link through WhatsApp, Mail, Messages and so on.
- **App lock** with Face ID / Touch ID / fingerprint (workspace list → App lock), asked on open and after a minute away.
- **Home-screen quick actions**: long-press the icon for New post, Approvals and Calendar.
- **Haptic feedback** when you approve, schedule or publish.

Still to build (needs Xcode targets, so a Mac or a cloud Mac service): a share extension to send photos from other
apps into Superstar, and a home-screen widget with today's schedule.

## How sign-ins work in the app

Google, Facebook, LinkedIn and the others block sign-in inside in-app web views, so those pages open in the phone's
browser. The network then sends the person back to `https://superstar.xolnet.in/api/connect/...`, which Android App
Links / iOS Universal Links open in the app (`apps/web/app/app-bridge.tsx` loads it there). Until the fingerprints and
Team ID above are set, those returns open in the browser instead.

## Changing the app

- Icon or splash: replace `apps/web/public/brand/superstar-icon-genz-1024.png` (1024×1024), run `bash scripts/make-icons.sh` (needs ffmpeg), commit. It rebuilds the website, Android and iOS images.
- Permissions, plugins, app links: edit `mobile/android/app/src/main/AndroidManifest.xml`, `mobile/ios/App/App/Info.plist`,
  `mobile/capacitor.config.json`, then `npx cap sync` and commit.
