# StreetAudit — Google Play acceptance requirements

Written 2026-12-14. Status of the app this document describes: **offline Android build
(Capacitor 9) wrapping the StreetAudit UI, with the hosted Gemini analysis call removed from
the packaged bundle and replaced by the deterministic report builder + guided checklist.**
A debug APK builds and passes signature and manifest inspection
(`android\app\build\outputs\apk\debug\app-debug.apk`, 4,897,397 bytes, minSdk 26,
targetSdk 37, debug-signed v2) — see `ANDROID_BUILD.md`. **Installable is expected, not
proven: it has never been run on a physical phone.** There is no release signing, no `.aab`,
no store listing and no Play console work.
`bun test` passes 54/54 and `tsc --noEmit` is clean.

Read this as two different lists. One is **code and package requirements** — things we
control, and most are already satisfied (Part 1). The other is **account and paperwork
requirements** — things that are calendar-bound and need Yogesh's identity, payment and
consent (Part 2). Nothing on the second list can be finished by an agent. Part 3 ranks the
policy risks, Part 4 is the order to work in, and **Part 5 holds items the compliance
research pass surfaced after Parts 1–4 were written** — including two that can block a
release without being code: Play package-name registration and the government-affiliation
declaration.

**The honest answer on "acceptance without fail": nobody can promise that.** Google Play
review includes discretionary human judgement, and the single biggest rejection risk for
this specific app is a *policy* risk (a website wrapped in a WebView), not a technical one.
Everything below is written to make that risk small and provable, not to make it zero.

---

## Part 1 — Package and technical requirements

| # | Requirement | Current state | What is left |
|---|---|---|---|
| 1 | **Target API level 36 or higher.** From 31 Aug 2026 Google Play rejects new apps and updates that target below Android 16 (API 36). | **Met, with one thing to confirm.** Capacitor 9's template sets `compileSdkVersion = 37`, `targetSdkVersion = 37`, `minSdkVersion = 26`. SDK platform `android-37.0` and `android-36` are both installed locally. | The floor is satisfied. But API 37 is Android 17, not yet a finalised release — settle whether Console accepts a targetSdk 36/37 upload before submission day (see §5.10). Do not lower targetSdk to match an older Capacitor template. |
| 2 | **Submit an Android App Bundle (`.aab`), not an APK.** New apps must use the bundle format so Play can generate split APKs. | Debug `.apk` builds fine for sideloading. `.aab` has never been produced. | Run `./gradlew bundleRelease`. The debug APK is a test artefact and is **not** submittable. |
| 3 | **Version code must increase on every upload.** | `versionCode 1`, `versionName "1.0"` in `android/app/build.gradle`. | Keep a scheme, e.g. `versionName "1.0.0"` with a monotonically rising code. Never reuse. |
| 4 | **64-bit native libraries.** | Not a concern — Capacitor is Java/Kotlin plus web assets; no `.so` files of ours. Re-verify after adding an on-device inference runtime (ONNX Runtime / LiteRT ship native libs; both publish arm64-v8a). | Add a check to the release checklist. |
| 5 | **Play App Signing.** Required for bundles; Google holds the deployment key and you keep an upload key. | Not set up. No keystore exists. | Generate an upload keystore, keep it out of the repo, enrol in Play App Signing. |
| 6 | **Release build must be signed and minified.** | `release { minifyEnabled true }` with default ProGuard rules. | Add a real signing config. Test the minified release build — R8 can strip Capacitor bridge classes if rules are wrong, which shows up as a blank white screen, not an error. |
| 7 | **Declared permissions must match actual use, and each one needs a policy-legal reason.** | Now declared in `android/app/src/main/AndroidManifest.xml`: `INTERNET`, `CAMERA`, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, with `camera.any`, `camera.autofocus`, `location.gps` all `required="false"`. | `INTERNET` is arguably unnecessary in the offline build once Nominatim geocoding is optional — see §3.1. Keep it only while a network call genuinely exists. |
| 8 | **Foreground-location rules (Android 14+).** If a foreground service ever holds location, you need `FOREGROUND_SERVICE_LOCATION`, `android:foregroundServiceType="location"` **and** a filled-in Play Console declaration form justifying it. | Not triggered. Location is requested only while the app is on screen. | If offline GPS logging across a route is added later, this becomes a hard blocker — do it as its own task. |
| 9 | **No cleartext traffic / mixed content.** | `allowMixedContent: false` in `capacitor.config.json`. | None. |
| 10 | **App must not crash on first run and must be testable on a real device.** | Unverified. The APK has never been run on a phone. | Sideload and walk the full flow before submission. This is the single highest-value check remaining. |
| 11 | **Material design / no broken UI, no placeholder content, working links.** | The UI is a Tailwind web app; it renders responsively. The store listing must not contain placeholder text. | Review screenshots on a real device, including Hindi and Marathi. |
| 12 | **App name, package id and launcher icon.** | Package id `com.bilva.streetaudit`. Icon is Capacitor's default. | A default Capacitor icon is a visible quality flag. Replace icon (512×512 store icon + mipmap set) and splash. |
| 13 | **Account-deletion policy.** Required if the app supports sign-in. | Not applicable — there is no account system. | Re-check the moment any login is added. |

### 1.1 Build reproducibility

Toolchain, all installed locally and nothing system-wide:

- JDK 21.0.13.1+2 (Temurin) at `C:\Bilva\android-build\jdk21` — required by Capacitor 9 / AGP 9.4.1. JDK 17 is also present and works for `sdkmanager` only.
- Android SDK at `C:\Bilva\android-build\sdk`: `platform-tools` 37.0.3, `platforms/android-36`, `platforms/android-37.0`, `build-tools/36.0.0`, `build-tools/37.0.0`.
- Node 24.24.0 at `C:\Bilva\android-build\node24` — the Capacitor 9 CLI refuses to run on Node 22, which is what is on `PATH`.
- Gradle 9.8.2 (wrapper) / Android Gradle Plugin 9.4.1 (from the Capacitor template).
- `android/local.properties` points `sdk.dir` at the SDK above. That file is machine-specific and must not be committed.

---

## Part 2 — Store-listing and console requirements

These are Play Console screens, not code. All are mandatory for a first release.

1. **Developer account type — decision needed from Yogesh.** Personal or Organisation. It changes the verification paperwork and the production-access path. An organisation account needs a D-U-N-S number and a company domain that matches the developer name.
2. **Identity verification.** New accounts must complete Google's verification: government ID, address, phone, and a payment profile on a verified account. This cannot be delegated to an agent and it is where most first-week delay happens.
3. **One-time USD 25 registration fee.**
4. **App name (≤30 chars), short description (≤80 chars), full description (≤4000 chars).** No keyword stuffing, no "best"/"#1" claims, no comparison to other apps.
5. **Graphics:** 512×512 launcher icon (store), 1024×500 feature graphic, and at least 2 phone screenshots (min 1080px on the short edge is the practical safe choice) plus a 15-second-or-longer promotional video if used. All must show the actual app.
6. **Content rating questionnaire** — must be answered honestly. Street photos of infrastructure are not inherently violent or sexual, but the questionnaire asks about user-generated content; answering it inconsistently with the app's behaviour is a rejection cause.
7. **Target audience and content.** Keep it 13+/18+. Do **not** declare children as a target audience: that switches the app into the Families policy set (stricter ads, data, and content rules, plus a required content review).
8. **Data safety section.** Must match reality exactly, form by form. See §2.1.
9. **Privacy policy URL.** Required for all apps, must be a live public page, must be reachable without a login, and must describe the on-device behaviour truthfully.
10. **Ads declaration.** Accurate "no ads" unless ads are integrated.
11. **In-app purchases declaration.** None.
12. **Pricing** — free.
13. **Categories** — likely Tools or Travel & Local. Pick the one the description actually supports.
14. **Rollout** — staged rollout for the first production release.
15. **Testing track before production.** If this is a **new personal developer account**: a closed test with **at least 12 opted-in testers** who stay opted in for **at least 14 consecutive days**, then a written production-access application in Play Console. That is a two-week floor that starts only after the app is uploadable — it is the main schedule risk, and it is calendar time, not engineering time. Organisation accounts created after the same policy change face an equivalent gate.

### 2.1 Data safety — what this app actually does

Data safety answers must match code, and Google does spot-check. Current, verified facts:

| Data type | Collected? | Where it actually goes today |
|---|---|---|
| Location (precise, coarse) | Yes, while in use | Attached to the report in memory; also sent to OpenStreetMap Nominatim as a lat/lng pair to reverse-geocode an address string. |
| Photos / videos (camera) | Yes, user-initiated | In the **offline APK build**: never leaves the device — the hosted-AI module is aliased out of the bundle at build time, so the endpoint URL, model name and prompt are not present in the APK bytes. In the **web build**: the image is POSTed to a hosted AI gateway. |
| Diagnostics / telemetry | **No.** | `src/lib/lovable-error-reporting.ts` looks like a telemetry sender but only calls optional `window.__lovableEvents?.` / `window.__lovableReportRuntimeError?.`, which exist solely inside the Lovable editor preview. Inert in the packaged app and in production. No Sentry, PostHog, Firebase or analytics was found anywhere in `src/`. |
| Contacts, device identifiers, files | No | Not requested, not read. |
| User content shared to third parties | Only on an explicit tap | On the website this uses the OS share sheet. **Inside the packaged Android app `navigator.share` is not available in the WebView**, so `src/lib/social-sharing.ts` falls back to copying the report text to the clipboard and then to a file download. The app itself does not transmit the report anywhere. |

Two consequences worth stating plainly:

- Declaring "nothing leaves the device" is **only** true for the offline build. As long as the hosted AI path stays live on the website, the Data safety form must reflect whichever variant the user installs. Do not file a blanket no-collection declaration while the web build still exists.
- If a privacy policy or a listing promises "fully offline / private by design", then the Nominatim call in `src/routes/index.tsx` contradicts it. Either make reverse-geocoding opt-in with a visible label, or state the lookup in the policy and the Data safety form. This is currently an **open accuracy defect**, and it is the kind of thing that turns a Data safety mismatch into a policy strike rather than a warning.

---

## Part 3 — Policy risks specific to this app, ranked

### 3.1 Repackaged-website / minimum functionality (highest risk)

Play's Spam and Quality policies reject apps whose purpose is to display a website in a
WebView, and apps that offer "minimum functionality". A Capacitor wrapper of a live site is
the textbook shape that gets flagged, and this app also fails the "obviously native" sniff
test on the web build alone.

What genuinely reduces this risk here — in rough order of weight:

1. **The APK is not the website.** It has no server, the hosted-AI module is compiled out, and reports are assembled on-device. That is a real functional difference, not a cosmetic one.
2. **It uses native capabilities a browser tab cannot reach on the same terms** — runtime camera and GPS permission grants, install as an app, works with the network off.
3. **Local storage of reports** (still to be built) so the app accumulates history independent of the site.
4. **Native share / notifications**, which also make the "why an app?" question answerable in the submission notes.
5. **Do not ship the Gemini-backed flow inside the APK.** If the packaged app's headline feature is "upload photo, get text from a server", it looks like a thin client for a website and the argument above collapses.
6. In the Play Console release notes, state the offline/on-device behaviour explicitly so a reviewer does not have to infer it.

Also: `streetauditindia` is already published on a `lovable.app` domain. Reviewers do
sometimes check whether the wrapper mirrors a public site. Being the site owner is fine;
being unable to demonstrate it is not. Keep the domain/app ownership connection obvious.

### 3.2 User-generated content policy (conditional)

Play's UGC policy applies when users can share content that other users can view **inside
your app or service**. Today StreetAudit shares outward to the user's own social apps, and
there is no feed — so the UGC policy does not yet bite.

The moment any report is uploaded to a StreetAudit server and shown to anyone else, the
policy becomes mandatory, and it requires all of: published terms of use that define and
prohibit objectionable content, an **in-app reporting mechanism** for other users' content,
a **block/report-user** function, and an active takedown process with response times you can
demonstrate. That is a feature build plus a written policy, and it must land *before* a
community feed ships, not after.

### 3.3 Photo and video permissions policy

Camera access must serve a core, in-app purpose and must not be requested before the user
reaches the capture flow. Play also expects the permission to be asked for in context, with
a rationale. The current flow requests camera when the user taps Capture, which is the
behaviour they want. Keep it that way and never request camera at startup.

### 3.4 Location permissions policy

Fine location is under active policy scrutiny. The defensible story here is strong — a
pothole report without a position is useless — but it only holds if precise location is used
while the app is in the foreground, the user can decline and still use the app (manual
address entry must work), and background location is never requested. All three are true
today. Keep them true.

### 3.5 India-specific legal layer (not Play, but blocks a public launch)

Under the DPDP Act 2023 and the 2025 rules, a photo of a street can contain personal data —
faces of pedestrians and vehicle registration plates. That means: purpose-limited consent
text at capture, a stated retention position, a route for a data-principal request, and no
retroactive reuse of user uploads as training data without a fresh lawful basis and explicit
consent. This is a lawyer's sign-off item, not an engineering guess.

---

## Part 4 — Recommended order for a first submission

1. Sideload the debug APK and complete a full manual pass (capture → GPS → checklist → report → language switch → share). Nothing else is worth doing until this is clean.
2. Make reverse-geocoding opt-in and label it, so the privacy claim matches the binary.
3. Add local persistence of reports (IndexedDB/OPFS) — this closes the minimum-functionality argument.
4. Decide the account type; start identity verification in parallel with development, because it has its own turnaround.
5. Replace the default Capacitor icon/splash, write the listing copy, generate the store graphics.
6. Confirm the package name shows as **registered** in Console, produce `bundleRelease`, enrol Play App Signing, upload to **internal** then **closed** testing.
7. Recruit 15–20 testers (12 is the floor) and keep 12+ opted in for 14 straight days — internal testing does not count. Start this the day the build is installable, not the day you want production.
8. Fill Data safety + content rating + **Government apps = No** with a non-affiliation disclaimer + privacy policy URL (public webpage, also linked in-app), then apply for production access.

**Not done and not attempted:** any commit, push, upload, account creation, or submission.
The repository is deliberately left uncommitted.

Before launch, re-read **Part 5** — it holds items surfaced by the compliance
research pass that Part 1 and Part 2 did not cover, including two that are calendar
and Console-side rather than code: Play package-name registration and the
government-affiliation declaration.

---

## Part 5 — Additions from the compliance research pass

These were researched against Google's official pages after Parts 1–4 were written.
They are **reported findings with citations, not things I verified in Play Console** —
only Google's own Console screens can confirm them for this account. They are listed
because each one can block a release.

### 5.1 Package-name registration — deadline already passed

As of **30 September 2026 every Play package must be registered**, and unregistered
apps are removed from the store. New apps are normally auto-registered subject to
eligibility, with a manual path as fallback. Practical consequence: before any upload,
open the Console and confirm `com.bilva.streetaudit` shows as **registered**. A missing
registration blocks submission and looks like a build problem when it is not.

### 5.2 Play will not accept an APK for a new app (restated with the reason)

Part 1 row 2 says produce an `.aab`. The reason is policy, not tooling: new apps must
publish as an Android App Bundle so Play can generate split APKs. The debug APK you are
testing is a sideloading and internal-testing artefact only. Compressed download size
must stay under 4 GB, and expansion (`.obb`) files are not usable.

### 5.3 Internal testing does not count toward the 12-tester gate

Part 2 item 15 understates this. On a **new personal account** the gate is a **closed**
test with at least 12 testers opted in **continuously** for the preceding 14 days, then a
production-access application. Internal testing is a different track and is not described
as satisfying it. If the count drops below 12 mid-window the window is at risk, so recruit
**15–20** testers and confirm opt-in status in the Console rather than by message replies.

### 5.4 Government-affiliation positioning — a real rejection path, and cheap to avoid

Play has a **Government apps** declaration under App content, and an organisation account
is mandatory for apps "developed by or on behalf of a government agency". StreetAudit is a
private tool, so the correct answer is **No**. What can still trigger Misleading Claims
review is wording, not architecture:

- Do not write "file a complaint with BMC / municipal corporation", "official", or
  imply the app triggers government action.
- Do not use government names, seals or logos in the icon, screenshots or listing.
- Use "create a street-condition report", "share with the responsible authority".
- Put a plain non-affiliation disclaimer in the full description **and** the in-app About
  screen. If a municipal portal is linked, cite it as a reference, not as an integration.
- If a municipality later becomes a partner, the app may cross into the government-app
  definition: that means an organisation account, written authorisation and a different
  declaration. Do not drift there by accident.

### 5.5 Native-library alignment if an on-device runtime ships

Part 1 row 4 covers 64-bit. Added: from **1 February 2027**, apps targeting API 35+ must
support **16 KB memory page size** for 64-bit native libraries (NDK r28+/AGP 8.5.1+, ELF
alignment `2**14`, `zipalign -P 16`). ONNX Runtime and LiteRT both ship `.so` files, so
this becomes live the moment the real detector is packaged — not before. Worth building
correctly now rather than firefighting in 2027.

### 5.6 The INTERNET permission is a declaration decision, not a build detail

If the shipped app is genuinely offline, omit `INTERNET` from the merged manifest; if it is
present, **every** network call must appear in Data safety. Today the APK declares
`INTERNET` and makes exactly one request — the Nominatim reverse geocode (verified: one
reference in the packaged JS, zero references to the AI gateway). So the current truthful
options are: keep `INTERNET` and declare the geocoding lookup, or remove the lookup and
drop the permission. What is not available is a "no data collected" filing while the
geocode call ships.

### 5.7 Privacy policy form and reachability

Beyond "must be a public URL": Play expects a standard, indexable webpage rather than a
PDF, no login and no geoblock, worldwide access, and the policy must name the developer,
the data types, who it is shared with, security, and retention/deletion. It must be linked
from the Console **and** from inside the app, reachable in about two taps from home.

### 5.8 Foreground-service location is the expensive version of a feature we do not have yet

Parts 1 and 3 already say a foreground service holding location becomes a hard blocker.
Sharpened by the research: Play treats foreground-service location like background
location for approval, and the declaration asks for a description, user impact, a
use-case selection **and a video** walking through the user steps. The listed location
use cases are location sharing, navigation and geofencing — "local walk audit" is not a
clean fit. Recommended v1 stance: foreground-only, screen-on, explicit start/stop, no
`ACCESS_BACKGROUND_LOCATION`, no foreground service. If screen-off route logging is wanted
later, treat the approval as a separate project with its own risk of denial.

### 5.9 Two things that were checked in research and are now resolved by the build

- The research pass correctly said the repository as published **cannot** be wrapped for a
  WebView: it is a TanStack Start SSR app with a Nitro server entry and a live server
  function, which is why a plain `vite build` produces no `index.html`. That is no longer
  a blocker — see `ANDROID_BUILD.md` §4 for the static `cap/` entry that replaces the
  server module at build time.
- The same pass listed four off-device paths. Status in the packaged app today: the AI
  gateway is gone from the APK bytes, the Lovable error hooks are not in the bundle, the
  remote social-preview image lives only in the web root route, and **the Nominatim
  geocode remains** — so 5.6 is the one code item left on that list.

### 5.10 Unverified, and how to settle each

| Unknown | Why it matters | Smallest action |
|---|---|---|
| Whether targeting **API 37** (a not-yet-final platform) is acceptable for a production submission | The build targets 37; Play mandates **at least** 36. Requirements met on the floor, but a preview target may not be submittable | Verify in the Console upload flow, or retarget to 36 and re-run `bundleRelease`. Do not discover this at submission |
| DPDP Act 2023 / Rules 2025 commencement dates | Controls consent, retention and grievance duties if anything ever leaves the device | Official PIB and MeitY pages both returned HTTP 403 to the research pass. Get the eGazette text and Indian counsel's read; do not rely on this document for dates |
| Whether Play treats walk-tracking as background location | Heavier review, possible denial for an unmatched use case | Remove the foreground service from v1, or file the declaration on the closed-test build and read Console's answer |
| Whether an **unlisted** listing avoids the 12-tester gate | Would change the schedule | Assume it does not, until Console says otherwise |
| Exact store-asset counts and sizes | Missing assets block release | Read the inline spec in the Console uploader, not a remembered number |
| Whether linking a municipal portal counts as "facilitating government services" | Misleading Claims risk | Send the exact listing text to Play policy support before review, or keep the link as a cited reference with the disclaimer |

## Sources

Official pages first, then third-party analysis. The Part 5 links were supplied by the
compliance research pass; the normalised policy points were re-read here, but Console
screens remain the authority for this account.

- [Meet Google Play's target API level requirement](https://developer.android.com/google/play/requirements/target-sdk)
- [Target API level requirements for Google Play apps](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en)
- [App testing requirements for new personal developer accounts](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)
- [Provide information for Google Play's Data safety section](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)
- [User Generated Content — Play Console Help](https://support.google.com/googleplay/android-developer/answer/9876937?hl=en)
- [Developer Policy Center](https://play.google/developer-content-policy/)
- [Google Play WebView Spam Policy: how a rejection looks and is fixed](https://www.appsubmitter.io/app-rejection-guides/google-play-webview-spam-policy/)
- [Google Play Review for WebView apps](https://code2native.com/blog/webview-app-google-play-approval-2026)
- [Android App Bundle — new apps must publish with AAB](https://support.google.com/googleplay/android-developer/answer/9844679)
- [App Bundle format — 4 GB compressed download, no OBB](https://developer.android.com/guide/app-bundle)
- [Register your app's package name — 30 Sep 2026 requirement](https://support.google.com/googleplay/android-developer/answer/16984799)
- [Play App Signing — upload key and app signing key](https://support.google.com/googleplay/android-developer/answer/9842756)
- [16 KB page sizes — 1 Feb 2027 for API 35+](https://developer.android.com/guide/practices/page-sizes)
- [64-bit requirement — ABI pairing, Java/Kotlin exemption](https://developer.android.com/google/play/requirements/64-bit)
- [Government information requirements](https://support.google.com/googleplay/android-developer/answer/9514050)
- [Play Console requirements — where an organisation account is mandatory](https://support.google.com/googleplay/android-developer/answer/10788890)
- [Foreground service declaration — fields and location use cases](https://support.google.com/googleplay/android-developer/answer/13315670)
- [Background location policy — core-functionality test and declaration](https://support.google.com/googleplay/android-developer/answer/9799150)
- [User Data policy — privacy policy contents, hosting and in-app link](https://support.google.com/googleplay/android-developer/answer/10144311)
