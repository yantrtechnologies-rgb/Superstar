# ChatGPT review of the mobile app, push and build pipeline (1 Dec 2026)

Requested from the ChatGPT desktop app. Items fixed in commit after this file are listed in its commit message.



Pasted text(2).txt
Document
Please do the review described at the top of the attached text.

Superstar — Mobile App, Security & Production Readiness Review
Review perspective: Senior Mobile Engineer, Backend Architect, DevSecOps Engineer and App Store Compliance Reviewer.

Review scope: Android, iOS, Capacitor 9, Next.js, OAuth authentication, Firebase Cloud Messaging, GitHub Actions, TestFlight and application security.

I reviewed all nine source-file excerpts supplied in your attachment, including the native configuration, web-to-native bridge, push notification backend and automated build pipeline. I have also referenced official Apple, Google, Firebase and Capacitor documentation.

1. Executive summary
Superstar's architecture is suitable for developing and distributing an initial mobile MVP without maintaining two independent native applications. However, I would not recommend submitting the current version for public App Store release without addressing the authentication, notification privacy and minimum-functionality concerns.

Production readiness assessment
Qualitative engineering assessment based on the supplied source code
Architecture and scalability

7/10

Android readiness

6/10

iOS readiness

5/10

Authentication reliability

4/10

Security and privacy

4/10

Push notification reliability

5/10

Build and CI/CD

6/10

Apple App Store compliance

4/10

Production resilience

4/10

Release recommendation

Remediation required
These scores are engineering judgments, not automated security-test results or statistical predictions of store approval.

The five biggest concerns are:

Potential leakage of confidential social media content through push notifications after logout or account switching.

OAuth and deep-link handling that may fail during cold starts or browser-to-app authentication.

A remotely hosted WebView architecture that creates a significant Apple Guideline 4.2 rejection risk.

Insufficient control over the remotely loaded website's access to native application capabilities.

A CI pipeline that verifies compilation but does not adequately validate application functionality, security or release readiness.

Severity classification
Priority

Meaning

P0 — Critical

Potential exposure of confidential data or major security compromise

P1 — High

Release blocker, major functional failure or significant rejection risk

P2 — Medium

Reliability, operational or performance concern

P3 — Low

Code quality, maintainability or minor experience issue

Scope limitation: This is a static review of the supplied excerpts, not a complete repository audit or physical-device penetration test. Missing files and unshown implementations are identified as verification requirements rather than assumed defects. Line references below use the numbered lines in your uploaded text, together with the corresponding source filename.

2. Bugs and functional defects
BUG-01 — Push notifications may continue after logout or account switching
P0 — Critical · Privacy exposure

File: apps/web/app/app-bridge.tsx — Lines 320–327

const key = `superstar-push:${token.slice(-24)}`;
if (Number(localStorage.getItem(key) ?? 0) > Date.now() - 86_400_000) return;

The registration cache is based on the Firebase token, not the authenticated user.

Consider this scenario:

User A signs into Superstar and registers for push notifications.

User A logs out.

User B signs into Superstar on the same device.

The Firebase token remains unchanged.

The application skips registration because the token was registered within the last 24 hours.

User B could receive notifications intended for User A.

The backend provides a DELETE endpoint at lines 390–395 of apps/web/app/api/push/route.ts, but the supplied client bridge does not invoke it. A separate logout integration may exist, but it was not provided. 
Pasted text(2).txt
 
Pasted text(2).txt

Required fix:

Associate registration with the authenticated user and installation ID.

Unregister the device before terminating the authenticated session.

Re-register immediately whenever the account changes.

Clear delivered notifications and local registration state on logout.

Handle token rotation and expired sessions.

This should be the first issue investigated and remediated.

BUG-02 — Former workspace members may receive confidential notifications
P0 — Critical · Cross-tenant privacy risk

File: packages/data/src/push.ts — Lines 524–531

const actors = await prisma.auditEvent.findMany({
  where: {
    workspaceId: post.workspace.id,
    subjectId: postId,
    action: {
      in: ['post.submitted', 'post.approved', 'post.scheduled']
    },
    actorId: { not: null }
  }
});

Recipients are determined from historical audit events rather than current workspace membership.

For example, an employee approves a marketing campaign, leaves the organisation and loses workspace access. When the campaign is published later, the former employee could still receive its publishing result, including post content.

The risk exists if that user's push registration remains active. 
Pasted text(2).txt

Required fix: Intersect historical recipients with currently authorised workspace members before sending any notification. Also recheck authorisation when a queued notification is dispatched.

BUG-03 — OAuth callbacks may be lost during cold application starts
P1 — High

File: apps/web/app/app-bridge.tsx — Lines 342–347

keep(app.addListener('appUrlOpen', (({ url }) => {
  const target = sameSite(url);
  if (target) window.location.href = target;
})));

The bridge listens for incoming URLs but does not explicitly retrieve the URL responsible for initially launching the application using App.getLaunchUrl().

Depending on native lifecycle behaviour and event delivery, this may cause authentication or email confirmation to fail when the application is terminated and subsequently opened by a link.

Capacitor supports both mechanisms. Its version 9 migration documentation specifically identifies cold-start Universal Links as a case requiring validation. 

Capacitor Documentation
+1

Required fix: Implement both launch URL retrieval and runtime event handling, queue events until authentication and navigation are ready, and deduplicate callbacks.

BUG-04 — Browser-to-WebView authentication session mismatch
P1 — High · Requires integration testing

Files:

mobile/android/app/src/main/AndroidManifest.xml — Lines 58–67

apps/web/app/app-bridge.tsx — Lines 344–346

mobile/capacitor.config.json — Lines 8–11

The application intercepts authentication callbacks and loads them directly into its WebView:

if (target) window.location.href = target;

The external browser and embedded WebView may have different cookie stores. If OAuth state or PKCE verification depends on browser cookies, the callback can reach a WebView that does not possess the authentication transaction's original cookies.

Possible symptoms include invalid OAuth state, login loops, successful social account authorisation without an authenticated Superstar session, and failed email sign-in.

Required fix: Introduce an explicit, secure browser-to-app authentication handoff using a short-lived, single-use code bound to the originating authentication transaction. Do not pass provider access tokens or long-lived session tokens in deep-link URLs.

BUG-05 — Missing notification URL resolves to the current page
P2 — Medium

File: apps/web/app/app-bridge.tsx — Lines 313–318

const target = new URL(url ?? '', window.location.href);

When url is undefined, the function resolves the empty string against the current page rather than rejecting it.

Consequently, a notification without a URL can unnecessarily reload the current page, potentially destroying unsaved post drafts.

Required fix: Reject missing, empty and malformed URLs before attempting URL resolution.

BUG-06 — Asynchronous listener cleanup race condition
P2 — Medium

File: apps/web/app/app-bridge.tsx — Lines 340–341, 367–368

Promise.resolve(value).then(
  (listener) => listeners.push(listener)
);

If the component unmounts before the asynchronous listener registration finishes, cleanup runs before the listener is added to the array.

The listener can remain active after component destruction, causing duplicate event handling, duplicate API requests or navigation conflicts.

Required fix: Track component disposal and immediately remove listeners that finish registering after cleanup.

BUG-07 — Invalid push registration may return HTTP 500
P2 — Medium

Files: apps/web/app/api/push/route.ts — Lines 378–387; packages/data/src/push.ts — Lines 447–448.

The API validates token length:

token: z.string().min(20).max(4096)

The database function performs stricter validation and throws an exception:

if (!/^[\w:.-]{20,4096}$/.test(token))
  throw new Error('Invalid push token');

An authenticated request can pass API validation but fail backend validation, producing an unhandled server error.

Required fix: Centralise validation and return a controlled HTTP 400 response.

BUG-08 — Valid Firebase tokens may be deleted incorrectly
P2 — Medium

File: packages/data/src/push.ts — Lines 483–485

if (
  response.status === 404 ||
  body.error?.status === 'INVALID_ARGUMENT'
)

The application deletes registration tokens based on broad HTTP and error status conditions.

Firebase can return INVALID_ARGUMENT for malformed notification payloads, not only invalid device tokens. Deleting tokens indiscriminately could disable notifications for valid installations. 

Firebase
+1

Required fix: Inspect structured FCM error details. Remove tokens on confirmed permanent token errors, such as UNREGISTERED, and only treat INVALID_ARGUMENT as a token failure when the payload is known to be valid.

BUG-09 — Push notification failures can affect business operations
P2 — Medium

File: packages/data/src/push.ts — Lines 405–407, 503–531.

The comment states:

// a notification that cannot be sent never fails
// the action that triggered it.

However, the database queries inside notifyApprovalNeeded() and notifyPublishResult() occur outside the exception-handling block in notifyUsers().

A database exception, malformed APP_URL or another preparation failure can therefore propagate to the caller.

Whether this interrupts post approval or publication depends on how these functions are called.

Required fix: Decouple notification delivery from business transactions through a durable notification queue or transactional outbox.

BUG-10 — Corrupted notification characters
P3 — Low

File: packages/data/src/push.ts — Lines 499, 511

'Ã¢â‚¬Â¦'

`Post waiting for your approval Ã‚Â· ${workspace.name}`

The supplied text contains character-encoding corruption.

Verify whether these characters are present in the actual repository or were introduced while exporting the source.

The expected characters are … and ·.

3. Security and privacy review
SEC-01 — Confidential campaign information exposed through push notifications
P1 — High

File: packages/data/src/push.ts — Lines 476–479, 510–513, 528–531

body: preview(revision?.content ?? 'A new post is ready for review.')

body: (detail ?? 'Open Superstar to see why and try again.')

Superstar sends actual campaign text, workspace names and potentially raw publishing error details to Firebase and ultimately to users' devices.

This introduces exposure through lock-screen previews, shared devices, notification history and third-party notification processing. Raw publishing errors could also contain internal information, depending on their origin. 
Pasted text(2).txt
 
Pasted text(2).txt

For an agency managing multiple corporate clients, this is particularly problematic when campaigns are confidential or embargoed.

Recommended payload design:

Current approach — illustrative

SUPERSTAR

now

Approval — Client ABC

Our confidential product launch campaign begins next Monday...

Unpublished content is visible outside the authenticated application.
Recommended approach

SUPERSTAR

now

Approval required

A scheduled post needs your attention. Open Superstar to review.

Confidential details are retrieved only after authentication.
SEC-02 — Remotely hosted website has access to native capabilities
P1 — High · Architectural risk

File: mobile/capacitor.config.json — Lines 7–18

"server": {
  "url": "https://superstar.xolnet.in/app",
  "cleartext": false,
  "errorPath": "offline.html"
}

"limitsNavigationsToAppBoundDomains": false

The native binary loads executable web content directly from the production website.

If the website suffers an XSS vulnerability, compromised JavaScript dependency or malicious deployment, the impact may extend beyond an ordinary browser session to the native plugins exposed by Capacitor.

This is not proof that Superstar currently contains an XSS vulnerability. It is an increased attack surface inherent in the architecture.

Capacitor's documentation explicitly states that server.url is not intended for production usage. Android also recommends strictly controlling the content loaded by WebViews with native bridges. 

Capacitor Documentation
+1

Required controls:

Strict Content Security Policy.

Restricted navigation origins.

Open external websites in an isolated system browser.

Minimise installed native plugins.

Evaluate iOS App-Bound Domains and test compatibility.

Disable production WebView debugging.

Protect production website deployments with approval gates and rollback controls.

Prefer a locally bundled mobile application shell over a remotely hosted shell.

SEC-03 — Deep-link validation is insufficient
P1 — High

Files: apps/web/app/app-bridge.tsx — Lines 313–318, 344–346; mobile/android/app/src/main/AndroidManifest.xml — Lines 62–67; apps/web/app/api/well-known/[file]/route.ts — Line 543.

return target.origin === window.location.origin
  ? target.href
  : null;

The implementation validates the origin but does not validate individual paths, query parameters or the purpose of the link.

Additionally, Android claims broad route families:

android:pathPrefix="/api/auth/"
android:pathPrefix="/api/connect/"
android:pathPrefix="/app"

A malicious or unexpected same-origin URL could navigate to an authentication endpoint, unwanted application route or open redirect if such a route exists.

Verified App Links establish ownership of a domain; they do not establish that every incoming URL is safe.

Required fix: Allowlist specific callback and content routes, validate parameters, reject unexpected URL types and ensure that deep links cannot independently trigger destructive actions.

SEC-04 — Firebase token ownership can be reassigned
P1 — High

File: packages/data/src/push.ts — Lines 447–454

await prisma.pushDevice.upsert({
  where: { token },
  create: { token, userId, platform: kind },
  update: { userId, platform: kind, lastSeenAt: new Date() },
});

Any authenticated user possessing an existing Firebase token can submit it and change its associated user.

A token is difficult to guess, so this is not an unauthenticated exploit. Nevertheless, token possession alone should not be treated as strong proof of installation ownership.

Required fix: Introduce a device-installation identity, authenticated registration lifecycle, controlled account reassignment, rate limits and auditing of ownership changes. Consider App Attest or Play Integrity for additional abuse resistance.

SEC-05 — Android application backups are enabled
P2 — Medium

File: mobile/android/app/src/main/AndroidManifest.xml — Line 39

android:allowBackup="true"

Depending on Android version and backup configuration, application data may be copied into backups or transferred between devices.

Superstar may store authentication sessions, local drafts, preferences or registration metadata.

Required fix: Disable unnecessary backups or explicitly define Android backup and data extraction rules excluding credentials, session data and confidential content. Test device-to-device restoration.

SEC-06 — Long-lived Firebase service-account credentials
P2 — Medium

File: packages/data/src/push.ts — Lines 409–419, 427–443

process.env.FCM_SERVICE_ACCOUNT_B64

The backend stores a base64-encoded service-account credential containing a private key.

Base64 is encoding, not encryption. Environment-based credentials can be acceptable when protected by a proper secret-management system, but long-lived private keys increase the impact of a server compromise.

Required fix: Prefer workload identity or managed credentials where supported. Otherwise use a dedicated, least-privilege service account, restricted secret access and documented key rotation.

Using the official Google authentication library would also reduce maintenance of the manually implemented JWT token exchange.

SEC-07 — API abuse and CSRF protections require verification
P2 — Medium

File: apps/web/app/api/push/route.ts — Lines 381–395.

The endpoint correctly requires an authenticated session. However, the provided code does not show registration rate limits, device limits, request-size limits or explicit request-origin validation.

Existing middleware, cookie attributes and CORS configuration may already mitigate some risks.

Required fix: Verify CSRF protections, restrict registration requests to trusted clients, enforce per-user device limits and monitor unusual token-registration activity.

SEC-08 — Notification permissions are requested too early
P2 — Medium

File: apps/web/app/app-bridge.tsx — Lines 350–363

const permission = await messaging.requestPermissions();

The application requests permission whenever the bridge initially mounts within the application area, without a visible explanation of the benefits or a user-controlled setup flow.

The code also attaches the token-received listener before permission is checked. Depending on Firebase auto-initialisation and plugin behaviour, a token might be registered even when notification permission has not been granted.

Required fix: Check existing permission status, provide contextual opt-in, respect user preferences and ensure backend registration follows the intended consent model.

SEC-09 — Push token and notification data retention
P2 — Medium

File: packages/data/src/push.ts — Lines 450–458, 467–485.

No scheduled cleanup of inactive device registrations is shown. Tokens are removed through explicit unregistration or certain send failures.

Required fix: Define a retention period, periodically purge stale registrations, remove devices during account deletion and ensure users can disable notifications independently of account deletion.

Existing security controls worth retaining
File and lines

Positive implementation

capacitor.config.json, 10–14

Cleartext and mixed content disabled

AndroidManifest.xml, 71–76

FileProvider is not exported

api/push/route.ts, 382–385

Authentication and request validation

push.ts, 457–458

Token deletion scoped to the requesting user

push.ts, 437, 472

Request timeouts and redirect rejection

mobile.yml, 171–172

GitHub Actions permissions restricted to repository read access

app-bridge.tsx, 313–318

Basic same-origin navigation protection

These controls are good foundations, although they do not eliminate the issues identified above.

4. Apple App Store and Google Play rejection risks
Apple App Store

Significant architectural and functionality concerns
High risk
Google Play Store

More favourable architecture, subject to compliance and testing
Moderate risk
These are qualitative risk assessments, not predicted approval probabilities.

STORE-01 — Apple Guideline 4.2: Minimum Functionality
P1 — Highest store rejection risk

Files: mobile/capacitor.config.json — Lines 7–11; apps/web/app/app-bridge.tsx — Lines 330–369.

Apple explicitly requires applications to provide an experience beyond a repackaged website. 

Apple Developer

The problem is that Superstar's primary mobile functionality comes from:

"url": "https://superstar.xolnet.in/app"

The native capabilities demonstrated in the supplied source are:

Native capability

Evidence

Push notifications

Implemented

Universal Links and App Links

Implemented, requires verification

Splash screen

Configured

Native status bar

Configured

Native content creation

Not demonstrated

Offline draft management

Not demonstrated

Native approval actions

Not demonstrated

Native share extension

Not demonstrated

Native media integration

Not demonstrated

Native navigation

Not demonstrated

The social media scheduling functionality itself has genuine business utility. That works in Superstar's favour. However, push notifications and branding alone may not sufficiently distinguish the application from its website.

Apple does not categorically prohibit Capacitor or hybrid applications. The concern is the experience delivered to the reviewer, not merely the framework used.

Native features I recommend adding
Share photos and videos on iPhone - Apple Support

1. Native share extension

Very high business value
Allow users to share an image, video or link directly from another application into a Superstar social media draft.

Build Collaborative SaaS Apps with Notifications Pt 1

2. Interactive approval notifications

Very high business value
Review, approve or reject pending posts through native notification actions, with authentication and permission checks.

Hopper HQ Social Media Planner by Hopper HQ Limited

3. Offline draft composer

High business value
Create and edit social media drafts without internet connectivity, then synchronise them when connectivity returns.

Photo library changes in iOS 14 –  mackuba.eu

4. Native camera and media picker

High business value
Capture photos or videos, select campaign assets, compress media and upload them directly into Superstar.

The iPhone hacks we couldn't believe we didn't know about | Creative Bloq

5. Publishing calendar widget

Additional mobile differentiation
Display upcoming scheduled posts, failed publications and pending approval counts on the home screen.

These are proposed features, not confirmed existing functionality. Apple does not prescribe a specific number of native features, and adding them does not guarantee approval.

For Superstar, I would prioritise the first three over cosmetic changes because they provide a clear business reason to install the mobile application.

STORE-02 — Apple Guideline 2.5.2: Remotely delivered functionality
P1 — High

File: .github/workflows/mobile.yml — Lines 149–151.

website changes reach users without a store update
Updating ordinary web content is not automatically a policy violation. However, introducing substantial application functionality remotely to bypass App Review creates a compliance risk.

Recommendation: Separate backend and content updates from material changes to reviewed application functionality. Ship major mobile features through versioned native releases and maintain a deployment audit trail.

STORE-03 — Google OAuth within an embedded WebView
P1 — High

Files: mobile/capacitor.config.json — Lines 8–11; apps/web/app/app-bridge.tsx — Lines 342–347.

Google prohibits OAuth authorisation requests inside developer-controlled embedded user agents. This can lead to the disallowed_useragent error. 

Google for Developers
+1

The supplied files do not demonstrate how external OAuth sessions are opened.

Use system authentication surfaces such as ASWebAuthenticationSession on iOS and Chrome Custom Tabs or appropriate native identity libraries on Android. Test all supported social network providers separately.

STORE-04 — Apple Guideline 4.8: Equivalent login service
P1 — High, conditional

Files: AndroidManifest.xml — Lines 62–64; api/well-known/[file]/route.ts — Line 543.

If Superstar permits Google, Facebook or another third-party service to authenticate a user's primary Superstar account, Apple may require an equivalent privacy-preserving login option. Sign in with Apple is the usual solution, subject to the guideline's exceptions. 

Apple Developer

Connecting Instagram or LinkedIn as a publishing destination does not, by itself, mean the requirement applies.

Recommendation: Distinguish Superstar account authentication from social media account authorisation. Add Sign in with Apple if the primary authentication flow triggers this requirement.

STORE-05 — Account deletion requirements
P1 — High, verification required

File: apps/web/app/api/push/route.ts — Lines 390–395.

The supplied DELETE endpoint removes a device registration, not a user account.

If Superstar supports account creation, verify that account deletion is available within the application. Google Play additionally requires an appropriate external account-deletion route. 

Apple Developer
+1

The deletion workflow should address authentication sessions, connected social accounts, user-specific data, push registrations, outstanding publishing jobs and any legally required retention.

For shared agency workspaces, ensure account deletion does not inadvertently destroy content belonging to other authorised users.

STORE-06 — Subscription payments and in-app purchases
P1 — High, conditional

File: mobile/capacitor.config.json — Lines 8–11.

Because the complete website is loaded within the application, any website subscription or checkout functionality could also become accessible within the mobile application.

Apple and Google impose rules on purchases of digital services and subscriptions, with exceptions depending on business model, storefront and applicable programmes.

Superstar may qualify for an enterprise or companion-application model in certain circumstances, but being a SaaS product does not automatically provide an exemption.

Recommendation: Review the pricing, upgrade and checkout screens separately for each store. Do not assume an existing website Stripe or Razorpay checkout is permissible inside the app.

STORE-07 — Privacy policy, privacy manifests and Data Safety declarations
P1 — High, verification required

Files: push.ts — Lines 447–479; AppDelegate.swift — Lines 94–110.

Superstar processes device registration identifiers and transfers notification data through Firebase. The complete product may additionally process social account tokens, media, unpublished campaigns and user analytics.

Verify the following before submission:

Compliance requirement

Apple

Google

Accessible privacy policy

Required

Required

Data collection declaration

Required

Required

Account deletion, where applicable

Required

Required

Third-party SDK review

Required

Required

Privacy manifests and required-reason APIs, where applicable

Required

—

Data Safety form

—

Required

Tracking consent if tracking occurs

Required

—

Firebase Cloud Messaging alone does not automatically require Apple's App Tracking Transparency permission. Actual tracking behaviour determines applicability.

STORE-08 — Google Play WebView and limited functionality policies
P2 — Medium

File: mobile/capacitor.config.json — Lines 8–11.

Google Play prohibits certain low-quality WebView applications, including unauthorised website wrappers and apps lacking adequate functionality. 

Play Console Help

Superstar benefits from loading its own website and offering genuine social media scheduling functionality. Verify domain ownership, responsive mobile usability, reliable login, publishing functionality and failure handling.

STORE-09 — Reviewer access and application completeness
P1 — High

Files: capacitor.config.json — Lines 8–11; app-bridge.tsx — Lines 330–369.

A reviewer must be able to experience the application's core value without depending on a real client's social media account or a developer manually approving access.

Apple explicitly asks developers to provide suitable demo access for account-based applications. 

Apple Developer

Create a fully populated review workspace with a publishing calendar, sample posts, approval workflows, simulated publishing results and notification demonstrations. Clearly disclose any simulated functionality to the reviewer.

5. Build pipeline and CI/CD problems
CI-01 — Current platform SDK requirements are not enforced
P1 — High

File: .github/workflows/mobile.yml — Lines 181–200, 227–247.

runs-on: macos-15

The workflow selects an operating system runner but does not explicitly select or validate the Xcode version.

As of December 1, 2026:

Platform

Current submission requirement

Apple App Store Connect

Xcode 26 or later, with iOS 26 SDK or later

Google Play mobile apps and updates

Android 16, API level 36 or higher


Apple Developer
+1
The Android Gradle configuration and iOS project build settings were not supplied, so compliance cannot be confirmed.

Required fix: Pin compatible Xcode, Java, Node.js, Android Gradle Plugin and Capacitor versions. Validate the actual SDK and deployment target during every release build. Also verify compatibility with Android's 16 KB memory-page-size requirements. 

Android Developers

CI-02 — TestFlight upload toggle does not reliably disable uploads
P1 — High · Confirmed logic defect

File: .github/workflows/mobile.yml — Lines 255–264

if [ -n "$KEY" ] && {
  [ "$MANUAL" = "true" ] || [ -n "$changed" ];
}; then
  echo "run=true" >> "$GITHUB_OUTPUT"
fi

On a manually triggered workflow, setting upload_ios to false does not necessarily prevent an upload. If the latest commit changed files under mobile/, the second condition still permits uploading.

Workflow event

Upload setting

Mobile changed

Actual result*

Manual

True

No

Upload

Manual

False

No

Skip

Manual

False

Yes

Upload — incorrect

Push

—

Yes

Upload

Push

—

No

Skip

*Assuming the App Store Connect key is configured.
Required fix: Evaluate manual and push-triggered workflows independently. A manual false setting must always prevent uploading.

CI-03 — Change detection can miss mobile updates
P1 — High

File: .github/workflows/mobile.yml — Lines 234, 261

git diff --name-only HEAD~1 HEAD -- .

The workflow examines only the most recent commit.

If multiple commits are pushed together and an earlier commit modified the mobile application, but the final commit did not, the workflow may incorrectly skip the TestFlight upload.

Required fix: Compare the full push event's before-and-after commit range. Handle first commits, merge commits and manual runs explicitly.

CI-04 — Firebase setup can silently fail in production builds
P1 — High

Files: mobile/ios/App/App/AppDelegate.swift — Lines 89–100; .github/workflows/mobile.yml — Lines 199–200, 240–241.

#if canImport(FirebaseCore)
if Bundle.main.path(
    forResource: "GoogleService-Info",
    ofType: "plist"
) != nil {
    FirebaseApp.configure()
}
#endif

The application is deliberately allowed to launch without Firebase.

That is reasonable for certain development builds, but dangerous for production because a release can compile successfully while its primary native differentiator is non-functional.

The workflow does not show provisioning or verification of the Firebase configuration files. They may already be committed to the repository.

Required fix: Fail production builds if Firebase configuration is missing or belongs to the wrong project. Validate iOS target membership, Android Google Services configuration and the APNs authentication configuration.

The APNs callback forwarding at lines 104–110 matches the documented messaging plugin integration and should be retained. 

Capawesome

CI-05 — Capacitor 9 iOS lifecycle migration needs validation
P1 — High, verification required

File: mobile/ios/App/App/AppDelegate.swift — Lines 93, 113–127.

The supplied AppDelegate appears consistent with important elements of Capacitor 9's SwiftUI-based architecture.

However, Capacitor 9 forwards URL and Universal Link events through the SwiftUI application's lifecycle. The relevant App.swift, SceneDelegate.swift and CapacitorView.swift files were not supplied. 

Capacitor Documentation

Required fix: Validate that the SwiftUI entry point correctly forwards both URL and Universal Link events and that the scene delegate does not intercept them incorrectly.

Do not replace the AppDelegate with an older Capacitor template as a workaround.

CI-06 — Automatic signing is not guaranteed on fresh macOS runners
P1 — High

Files: .github/workflows/mobile.yml — Lines 267–289; mobile/ios/App/App/App.entitlements — Lines 136–144.

CODE_SIGN_STYLE=Automatic

-allowProvisioningUpdates

Automatic signing with an App Store Connect API key is a valid approach. Its success nevertheless depends on the key permissions, registered app identifier, distribution certificates and provisioning configuration.

Verify that the final signed IPA contains the correct:

Distribution signing identity and team.

Application identifier.

Associated Domains entitlement.

Production APNs entitlement.

Provisioning profile and required capabilities.

The source entitlement's development APNs value is not automatically a defect; the final distribution signature is the authoritative evidence.

CI-07 — Simulator compilation is not sufficient testing
P1 — High

File: .github/workflows/mobile.yml — Lines 242–254.

The iOS job compiles the application and packages it for a simulator. It does not demonstrate that a test suite is executed.

Simulator testing can validate many UI and lifecycle behaviours, but it does not replace testing the actual signed application, production APNs configuration, physical-device behaviour and account-switching scenarios.

A local Mac is not essential. Continue using GitHub-hosted macOS runners, TestFlight and physical iPhones or a suitable cloud device-testing service.

CI-08 — Unsigned Android bundles can appear release-ready
P2 — Medium

File: .github/workflows/mobile.yml — Lines 201–224.

./gradlew --no-daemon assembleDebug bundleRelease

According to the workflow comments, signing credentials are optional.

This is acceptable for compilation checks but creates a risk that an unsigned AAB is mistaken for an upload-ready release.

Required fix: Separate development and distribution builds. Production jobs must fail if signing configuration is missing and must verify the output signature.

CI-09 — Domain association endpoints are not validated
P1 — High

Files: apps/web/app/api/well-known/[file]/route.ts — Lines 535–563; .github/workflows/mobile.yml — Lines 180–290.

The Next.js source exposes an API route under /api/well-known/[file], while the mobile platforms expect files under /.well-known/.

A rewrite or equivalent routing configuration is therefore required, but was not supplied.

There is also an apparent filename-mapping difference:

if (file === 'assetlinks')

Android expects assetlinks.json. This can work if a rewrite maps the requested filename correctly, but requires verification.

Both endpoints can also return an empty association configuration when environment variables are missing or invalid, while still returning HTTP 200.

Required fix: Add automated HTTP and content validation against these production endpoints:

Android assetlinks.json

Apple App Site Association

Validate correct identifiers, signing fingerprints, response content type, HTTP status and absence of redirects. Apple does not support HTTP redirects when retrieving AASA files. 

Apple Developer Documentation

Ensure the Play App Signing certificate is included. The upload certificate and debug certificate are separate identities and should not be unnecessarily trusted by the production domain.

I have not independently verified the live responses from these two URLs.

CI-10 — Release jobs can be cancelled unexpectedly
P2 — Medium

File: .github/workflows/mobile.yml — Lines 174–177

concurrency:
  group: mobile-apps
  cancel-in-progress: true

A new push can cancel a running release archive or upload operation.

This creates uncertainty about whether a particular version completed distribution.

Required fix: Allow cancellation of ordinary CI builds, but use a separate protected concurrency group for release workflows that prevents an in-progress upload from being cancelled by routine commits.

CI-11 — Build supply-chain controls are incomplete
P2 — Medium

File: .github/workflows/mobile.yml — Lines 189–199, 232–240.

Third-party GitHub Actions are referenced using mutable version tags.

uses: actions/checkout@v4

There are no visible dependency vulnerability checks, software bills of materials, secret scans or signed build-provenance steps.

Required fix: Pin critical actions to reviewed commit SHAs, use automated dependency updates, add dependency and secret scanning, protect release environments and generate build provenance.

The workflow's use of npm ci and a package lockfile is a positive starting point.

CI-12 — Versioning strategy may become difficult to manage
P2 — Medium

File: .github/workflows/mobile.yml — Lines 186–187, 247, 277.

APP_VERSION_CODE: ${{ github.run_number }}
APP_VERSION_NAME: 1.0.${{ github.run_number }}

Every run changes the marketing version. Re-running the same workflow can also reuse the same run number, potentially conflicting with an already uploaded build.

The Android environment variables must additionally be consumed by Gradle; that integration was not supplied.

Required fix: Separate semantic product versions from monotonically increasing distribution build numbers. Verify uniqueness when retrying uploads.

6. Recommended target architecture
Current architecture

Current approach: inexpensive to maintain, but tightly coupled to the live production website.
Recommended production architecture

Recommended approach: retain the existing backend, reduce mobile deployment dependencies and isolate notification processing.
Do you need to rebuild Superstar in Flutter or React Native?
No. I would retain Capacitor and the existing Next.js backend for now.

Approach

Development effort

Maintainability

Store review risk

Current remote WebView

Low

Initially simple

High on iOS

Capacitor with bundled UI and native features

Moderate

Good

Reduced

React Native rebuild

High

Moderate

Lower wrapper-specific risk

Independent Swift and Kotlin applications

Very high

More complex

Lower wrapper-specific risk

My recommendation is the second approach.

Your existing Next.js application can continue serving desktop users, while a bundled mobile React frontend reuses compatible UI components, types and business logic.

However, this is not simply a matter of removing server.url. Next.js server-rendered pages and server-only functionality cannot automatically be packaged as static mobile assets. A locally bundled UI would require an explicit API and authentication architecture.

7. Additional backend and mobile improvements
These are recommended enhancements beyond the individual defects already identified.

Priority

Improvement

Source reference

P1

Introduce a durable notification queue and transactional outbox

push.ts, 462–490

P1

Enforce current workspace authorisation for every notification

push.ts, 503–531

P1

Make the authentication and notification bridge account-aware

app-bridge.tsx, 336–368

P1

Validate local offline fallback content and provide retry behaviour

capacitor.config.json, 7–11

P2

Add bounded concurrency and retry/backoff to Firebase sends

push.ts, 470–487

P2

Handle foreground notifications and background-to-foreground transitions

app-bridge.tsx, 349–367

P2

Add per-workspace and per-notification-type preferences

push.ts, 502–531

P2

Prevent duplicate notifications using event identifiers

push.ts, 462–490

P2

Link notifications to the specific post rather than the entire posts list

push.ts, 513, 530–531

P2

Validate and require the production APP_URL configuration

push.ts, 493–495

P2

Replace silent push errors with sanitised telemetry

app-bridge.tsx, 364; push.ts, 481–489

P2

Add Android notification channels and validate notification icons

push.ts, 478

P2

Replace excessive use of high-priority push delivery

push.ts, 478

P2

Introduce native-shell/backend compatibility versioning

capacitor.config.json, 9; mobile.yml, 149–151

P3

Replace unsafe TypeScript event casts with proper plugin types

app-bridge.tsx, 298–309, 344–357

One particularly important lifecycle issue is the use of an empty dependency array at app-bridge.tsx, line 368. If the bridge is mounted on a login page and remains mounted during client-side navigation to /app, notification registration may never initialise. Trigger registration from authenticated session changes rather than relying exclusively on the component's initial pathname.

Recommended notification delivery workflow

Currently, Promise.all() initiates delivery to every matching device concurrently. For an expanding SaaS customer base, queued delivery provides better resource control, error recovery and observability.

8. Recommended CI/CD operating model
Separate ordinary development builds from production distribution.


I recommend using the following separate GitHub Actions workflows in place of combining every operation into mobile.yml.

Proposed workflow

Responsibility

mobile-ci.yml

Pull request validation and compilation

mobile-android-release.yml

Signed Android releases

mobile-ios-release.yml

Signed iOS releases and TestFlight

security.yml

Dependency, secret and source scanning

e2e-tests.yml

Automated functional testing

mobile-production-health.yml

Website, API and domain association health checks

Continue using macOS cloud runners. Purchasing a Mac is not a prerequisite for fixing the current architecture or pipeline.

9. Prioritised remediation roadmap
Assuming one experienced full-stack/mobile engineer with additional QA support, the following is an indicative delivery plan. It is not a committed estimate because the full repository and existing feature implementations were not available.

Suggested six-week release plan
W1
W2
W3
W4
W5
W6
Security remediation

OAuth and deep links

Push reliability

CI/CD improvements

Native differentiation

Store compliance

Device testing

Release preparation

A full locally bundled frontend migration may require additional time depending on the existing Next.js architecture.
Phase

Deliverables

Exit criteria

Week 1

Push privacy, account switching, recipient authorisation

No cross-user notification exposure

Week 2

OAuth, deep links, Firebase configuration

Successful authentication across device states

Weeks 2–4

Native functionality and improved CI/CD

Reliable signed builds and meaningful mobile features

Week 5

Compliance and regression testing

All release-blocking tests pass

Week 6

Store review preparation

Approved internal release candidate

10. Developer acceptance testing checklist
The following checklist can be directly used by your developer and QA team. None of these tests should be marked as passed based on compilation alone.

Release acceptance progress
0 / 35
0%
Authentication and deep links

0/7

Email sign-in works from a terminated application

OAuth works using the system authentication browser

OAuth callback works with the application in the background

Expired and replayed authentication callbacks are rejected

Untrusted and unexpected deep links are rejected

Verified App Links work with the Google Play signing certificate

Universal Links work in the signed TestFlight build
Security and workspace isolation

0/6

User A logs out; User B receives no notifications belonging to User A

Removed workspace members receive no future workspace notifications

Users cannot retrieve posts belonging to unauthorised workspaces

Expired sessions cannot register push devices

Push notifications contain no confidential campaign content

Logout removes delivered notifications and user-specific cached data
Push notifications

0/8

Push delivery works on a physical Android phone

Push delivery works on a physical iPhone using TestFlight

Notification taps work when the app is terminated

Foreground and background notification handling works

Denied notification permission is handled correctly

Token rotation updates the correct user registration

Temporary Firebase failures do not interrupt post publishing

Invalid payloads do not incorrectly delete valid device tokens
Native mobile experience

0/6

Offline launch displays a functional recovery screen

Drafts survive interrupted connectivity and unexpected navigation

Native sharing creates a Superstar draft

Media selection and upload work correctly

Keyboard and safe-area layouts work across screen sizes

Android back navigation behaves correctly
CI/CD and compliance

0/8

Manual upload=false prevents TestFlight upload

Multiple-commit pushes correctly detect mobile changes

Production builds fail when mandatory credentials are missing

Signed APK/AAB and IPA capabilities are verified

Current Android and iOS SDK requirements are met

Privacy policy and account deletion functionality are available

Store-specific billing compliance is verified

App Review demo credentials and workspace are ready
11. Additional files required for a complete production audit
The following files or configurations were not included in the attachment. They would be necessary to validate the outstanding conditional findings.

File or configuration

Review purpose

mobile/package.json

Capacitor and plugin compatibility

mobile/package-lock.json

Dependency security and reproducibility

mobile/android/app/build.gradle

Signing, target SDK and release configuration

mobile/android/variables.gradle

Android SDK versions

MainActivity.java or .kt

Android lifecycle and link handling

mobile/android/app/src/main/res/xml/file_paths.xml

FileProvider security

mobile/ios/App/App/App.swift

Capacitor 9 URL forwarding

mobile/ios/App/App/SceneDelegate.swift

Scene lifecycle

mobile/ios/App/App/Info.plist

Permissions and platform configuration

project.pbxproj

Xcode target, resources and signing

PrivacyInfo.xcprivacy

Apple privacy manifest compliance

next.config.js or .ts

Domain verification rewrites and security headers

middleware.ts or equivalent

Authentication and route protection

auth.ts

Session security, OAuth state and cookies

OAuth callback route implementations

Secure authentication handoff

Prisma schema

Tenant isolation and push-device ownership

Logout and account deletion implementation

Privacy and registration cleanup

Notification invocation code

Business transaction failure isolation

Offline HTML and bundled web assets

Offline recovery

Pricing and subscription implementation

Store billing compliance

There is no need to provide actual private keys, signing passwords, access tokens or service-account credentials for this review.

12. Final release decision
Internal Android testing

Proceed with test accounts and non-confidential content.
Go
Internal TestFlight testing

Validate authentication, signing and push functionality.
Conditional go
Google Play public launch

Resolve security defects and verify compliance.
No-go
Apple App Store public launch

Resolve security, authentication and Guideline 4.2 risks.
No-go
13. Official technical references
Reference

Documentation

Apple App Review Guidelines

Official guidelines

Capacitor production configuration

Configuration documentation

Capacitor 9 migration

Migration guide

Capacitor Firebase Messaging

Plugin documentation

Firebase error handling

FCM error codes

Google OAuth

OAuth policies

Google Play compliance

Developer Policy Center

Google Play SDK requirements

Target API requirements

Apple Universal Links

Troubleshooting guide

Overall recommendation
Superstar has a viable technical foundation, and I would not discard the existing development investment.

I would instruct your developer to focus on five non-negotiable outcomes before public release:

Security: Eliminate cross-user and cross-workspace notification exposure.

Authentication: Guarantee reliable and secure browser-to-app OAuth handoffs.

Mobile functionality: Implement native sharing, offline drafts and interactive approvals.

Architecture: Progressively move away from an unrestricted remote website shell toward a versioned, locally bundled mobile frontend.

Release governance: Establish automated testing, security checks and protected production deployments.

The most important distinction is that a successfully compiled application is not necessarily a production-ready application, and a successful TestFlight upload is not an indication of final App Store approval.

I would treat the current Superstar mobile build as an internal beta and use the remediation roadmap above as the developer's production-release backlog.





