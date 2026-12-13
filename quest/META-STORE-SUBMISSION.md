# Cue for Meta Quest — Meta Horizon Store Submission Package

Prepared for **Nathaniel School of Music** (`music@nathanielschool.com`, Meta Developer Organization: **Nathaniel School of Music**).

---

## Cue Quest 0.7.0 release record · installed, submitted for Store review

[Revision 585066c17f20653d4aa49128cca29858e3c310a1](https://github.com/jasonzacmusic/cue/commit/585066c17f20653d4aa49128cca29858e3c310a1) uses engine run 47630041267 and package `com.nathanielschool.cue.quest`. The Meta dashboard showed an unreleased draft with 0.5.1 selected on 13 December 2026. A production channel assignment alone does not establish Store availability.

| Target | Successful build | Version code | Unsigned APK SHA-256 |
|---|---|---|---|
| Headset | [49085684145](https://github.com/jasonzacmusic/cue/actions/runs/49085684145) | 203443002 | `55cd8e32828b230c8a1875fd2f0cce3835a456ad5975bc806f5d6a91f045f264` |
| Horizon Store | [49085716667](https://github.com/jasonzacmusic/cue/actions/runs/49085716667) | 203443003 | `41772d730d034f149da73de6e2f021d196a4db95cdc3767dec68a2dff1851c98` |

Both builds passed 75 Shield checks. The [Quest release notes](README.md) include controls and the scope of video testing. The earlier submission materials below describe previous versions.

### Signed release and delivery · 13 December 2026

Both APKs match the unsigned contents and original Cue certificate. Android alignment, package and version checks passed.

| Target | Signed SHA-256 | Outcome |
|---|---|---|
| Headset | `2b82874f8a5538b39b96cc0b5b38ff41bbb9ee71dbcac0894e2a192fc1ced400` | Updated 0.5.1 in place on Quest 3 and verified the installed hash, unchanged Android app ID and original install time. |
| Meta Horizon | `e281bc5f7a45fcbcf5839c59fab337433f30130c6abdcfb1098cf4051a6a1614` | [Build 1541060405753677](https://developers.meta.com/vr/manage/applications/1534659363060448/builds/1541060405753677/test-results/) passed Meta malware and security vulnerability checks. |

[Submission 1534659376393780](https://developers.meta.com/vr/manage/applications/1534659363060448/submissions/1534659376393780/) has 0.7.0 selected in the Production channel. The existing teens and adults audience and free price remain. Updated product copy, five headset captures, reviewer notes and permission justifications are saved. All six metadata sections show complete. Meta verified the organization on 13 December 2026. Meta confirmed submission that day, with status **Submitted** for both metadata v1 and build 1541060405753677. The review date was blank. After approval, select immediate release in the dashboard and verify the public listing and build.

The headset completed five short WebXR sessions and a normal relaunch. See the 0.7.0 test notes in [README](README.md). The following sections are historical 0.6.0 submission materials.

## 1. Release Summary & Build Identity

| Field | Value |
|---|---|
| **App Name** | Cue |
| **Meta Horizon App ID** | `1534659363060448` |
| **Meta Developer Dashboard URL** | `https://developers.meta.com/vr/manage/applications/1534659363060448/` |
| **Meta Organization** | Nathaniel School of Music (`1528135090379542`) |
| **Package ID** | `com.nathanielschool.cue.quest` |
| **Version Name** | `0.6.0` candidate (Store `203442000`, sideload `203442001`, Wolvic 1.11 and GeckoView ESR 153.8.0esr) |
| **Target / Min SDK** | `targetSdk = 34`, `minSdk = 26` |
| **ABI** | `arm64-v8a` |
| **Supported Headsets** | Meta Quest 2, Meta Quest Pro, Meta Quest 3, Meta Quest 3S (`quest2\|questpro\|quest3\|quest3s`) |
| **Signing Certificate SHA-256** | `1b8b3b8164aea249b99fad464485b6b10abdae20296286d38d7ee953e14edb80` (`~/.nsm-keys/cue-quest-android.jks`, macOS Keychain: `Cue Quest Android signing key`) |
| **Accepted Store build** | `0.5.1`, Meta Build ID `1535148256344892`, Production. Passed Meta Malware Review and Security Vulnerability Review. |
| **RC delivery** | v0.6.0 Store build [1535275302998854](https://developers.meta.com/vr/manage/applications/1534659363060448/builds/1535275302998854/test-results/). RC shows version code `203442000`. Meta Malware Review and Security Vulnerability Review passed on 10 December 2026. |
| **Privacy Policy URL** | `https://labs.nathanielschool.com/privacy` |
| **Website / Support URL** | `https://labs.nathanielschool.com/products/cue` |
| **Support Email** | `music@nathanielschool.com` |
| **Classification** | Immersive 3D / Mixed Reality WebXR Browser (Full VR VRC Track) |

---

## 2. Build, sign and submit

Build with the verified GeckoView ESR artifact from [engine run 47630041267](https://github.com/jasonzacmusic/cue/actions/runs/47630041267) and a space-free work directory such as `/tmp/cue-quest-build`. Pass `META_HORIZON_APP_ID=1534659363060448` and `CUE_QUEST_VERSION_CODE=203442000` for the Store variant. Build sideload without the App ID using `CUE_QUEST_VERSION_CODE=203442001`. Preserve each unsigned output before building the next variant. Sign both using `quest/sign.sh` and check the existing certificate above.

Verify the final Store APK with Android Build Tools. Check the package, version code, target SDK 34, automatic install location, cleartext disabled, required head tracking, OpenGL ES 3.1, App ID in DEX and absence of prohibited permissions and eye tracking. Run `npm run test:shield`. With a Quest 3 connected, install and test the sideload variant over the existing signed app and keep launch checks separate from interactive acceptance.

Upload the verified Store APK through Meta Horizon Developer Dashboard or the [OVR Platform Utility](https://developers.meta.com/vr/resources/publish-reference-platform-command-line-utility/). Record the returned channel and build ID. Meta review results apply to the exact uploaded build.

### Signed APKs and checks

Both variants were built with GeckoView ESR from source revision `0c540479492ee22c1dfb7cc189e80d5a69de2b4d`, signed with Cue's established key and verified with Android Build Tools. Both declare automatic installation, SDK 34, required VR head tracking, OpenGL ES 3.1, arm64, and disabled cleartext. Both exclude the five prohibited permission/feature names. The Store DEX includes app ID `1534659363060448`. The sideload DEX excludes it.

| Variant | CI run | Signed APK in the studio checkout | SHA-256 |
|---|---|---|---|
| Store | [48568013611](https://github.com/jasonzacmusic/cue/actions/runs/48568013611) | `build/quest/out/Cue-quest-MetaStore-v0.6.0.apk` | `c6008eb9501b24f6b59656ce4ee54425faa4620c3f24d33f0f9862daa2244403` |
| Sideload | [48568019482](https://github.com/jasonzacmusic/cue/actions/runs/48568019482) | `build/quest/out/Cue-quest-sideload-v0.6.0.apk` | `bbc175b26dbdd2043568137d4882d2df6370d6a9ffeda8aaf33bb00393ee0887` |

Cue Shield parity passed 75/75. Separate tests passed 23 WebGL pixel checks and nine native request and Vanish lifecycle checks. The sideload CI run also produced the separate audit APK for a future on-device Vanish trace.

**Candidate notes**

> Cue 0.6.0 adds per-eye VR cinema, a chroma-key eyedropper, public DeoVR playlists, hardware-decoded playback for supported media, and faster window and tab controls. Native network playback uses Cue Shield and retains no stream data on disk.

---

## 3. Meta Horizon Store Listing Copy (Copy-Paste Ready)

- **App Title:** `Cue`
- **Short Description (<= 150 chars):**
  `Fast spatial browser for Meta Quest with effortless multi-window tabs, built-in ad & tracker shield, and Vanish private mode.`
- **Long Description:**
  ```
  Cue is a fast, clutter-free spatial browser built to be your everyday browser on Meta Quest.

  Browse ordinary websites, big-screen cinema video, 180°/360° immersive video, and WebXR apps across up to 5 floating windows — with effortless tab and window management, zero telemetry, and a built-in privacy shield.

  EFFORTLESS TABS & MULTI-WINDOW WORKSPACE
  • Instant Tab Switching — Large, headset-readable horizontal tab bar (with [C], [L], [R] window badges) plus 1-tap Previous/Next Tab controls.
  • Live Window Switcher — Open up to 5 spatial windows (1·Front, 2·Split, 3·Studio, 4·Cinema, 5·Arc) and jump directly to any open window by title or with 1-tap Next Window.
  • Predictable Close Logic — Closing a single window keeps all your other windows open and untouched. Closing the last tab of a side window cleanly closes that window. Need a fresh start? Use "Keep only this", "Close all" (with confirmation), "Pop tab" to detach a tab into its own window, or "Reopen" to restore recently closed tabs or windows.
  • Smart Tab Focus — Clicking a tab that is already open in another window jumps straight to that window instead of scrambling your layout.

  BUILT-IN SHIELD & VANISH PRIVACY
  • Cue Shield — Blocks ads, trackers, malware, phishing, and look-alike domains right out of the box, with a per-site toggle in the address bar.
  • Vanish Mode — Dedicated private browsing with its own isolated storage and windows. End Vanish in one tap (or automatically when the headset sleeps) to wipe private sessions cleanly.
  • Zero Telemetry — No account required, no tracking servers, and no browser analytics.

  DESIGNED FOR HANDS, CONTROLLERS & LYING DOWN
  • Natural fingertip-poke keyboard that opens right in front of you whether sitting, standing, or lying down, with customizable Fit & Posture Follow.
  • Full WebXR, 180°/360° mono & stereo video, passthrough support, and Cue Circles quick-launch homepage.

  Open source (MPL-2.0, built on Igalia's Wolvic & GeckoView). Built by Nathaniel School of Music.
  ```
- **Category:** `Apps` -> `Utilities` (Secondary: `Media` / `Productivity`)
- **Comfort Rating:** `Comfortable` (Stationary / Seated / Standing / Lying Down)
- **Player Modes:** `Single User`
- **Play Area:** `Sitting`, `Standing`, `Roomscale`
- **Input Modes:** `Touch Controllers` (Supported), `Hand Tracking` (Supported)
- **Internet Connection:** `Required` (Web browsing)
- **Pricing:** `Free`
- **IARC Age Rating:** `Teen / 12+` (Open Web Browser — standard rating for general internet browsers)

---

## 4. Store Artwork Suite (`quest/meta-store-assets/`)

All assets conform to Meta Horizon Store VRC requirements (24-bit RGB PNG with zero alpha for covers, 32-bit RGBA PNG for transparent logo, zero price badges or promotional banners):

| Asset | File | Exact Dimensions | Format |
|---|---|---|---|
| Landscape Cover | `quest/meta-store-assets/cover-landscape-2560x1440.png` | `2560 × 1440` | 24-bit RGB PNG |
| Square Cover | `quest/meta-store-assets/cover-square-1440x1440.png` | `1440 × 1440` | 24-bit RGB PNG |
| Portrait Cover | `quest/meta-store-assets/cover-portrait-1008x1440.png` | `1008 × 1440` | 24-bit RGB PNG |
| Mini Landscape | `quest/meta-store-assets/cover-mini-landscape-1080x360.png` | `1080 × 360` | 24-bit RGB PNG |
| Hero Cover | `quest/meta-store-assets/hero-cover-3000x900.png` | `3000 × 900` | 24-bit RGB PNG |
| Transparent Logo | `quest/meta-store-assets/logo-transparent-1440x1440.png` | `1440 × 1440` | 32-bit RGBA PNG |

*Note: Meta Horizon Store also requests 3–5 in-headset screenshots (`2560 × 1440` PNG/JPG) captured from Quest 3 via Horizon OS capture or `adb` once running on hardware.*

---

## 5. Permissions & Data Use Checkup (DUC) Answers

### Requested Permissions & Reviewer Justifications
- `android.permission.INTERNET` & `android.permission.ACCESS_NETWORK_STATE` & `android.permission.ACCESS_WIFI_STATE`: Core web browser functionality — loading websites, streaming web video, refreshing ad/malware filter lists, and Meta Horizon Platform entitlement verification.
- `android.permission.RECORD_AUDIO`: Optional user-initiated WebRTC audio calls, website microphone access (prompted per-site), and optional voice search.
- `android.permission.CAMERA` (runtime only, `required=false`): Optional user-initiated WebRTC video calls (prompted per-site).
- `com.oculus.permission.HAND_TRACKING`: Enables natural fingertip typing, pinch-to-scroll, and hand gestures on Meta Quest.
- `com.oculus.permission.USE_ANCHOR_API` / Passthrough (`com.oculus.feature.PASSTHROUGH` `required=false`): Allows browsing in Mixed Reality passthrough over the user's real room.
- **Excluded permissions and features** include `POST_NOTIFICATIONS`, eye tracking, `REQUEST_DELETE_PACKAGES`, `REQUEST_INSTALL_PACKAGES` and `QUERY_ALL_PACKAGES`.

### Data Use Checkup (DUC)
- **User ID / Profile / Friends / IAP:** Not requested (only standard Entitlement Check).
- **Browsing Data:** Stored strictly locally on the user's headset; Vanish mode deletes private storage on exit/sleep/restart; zero telemetry servers or analytics SDKs.
- **Data Deletion:** Users can clear browsing data in Cue Settings or uninstall Cue from Meta Quest; privacy inquiries to `music@nathanielschool.com`.

---

## 6. Meta Horizon Store VRC Audit Checklist

| VRC | Requirement | Verification Status |
|---|---|---|
| **VRC.Quest.Security.1** | Horizon Platform SDK Entitlement Check (`Core.asyncInitialize` + `Entitlements.getIsViewerEntitled`) within 10s; graceful exit on failure | **IMPLEMENTED** (`PlatformActivity.java` + `com.meta.horizon.platform.ovr:android-platform-sdk:77.0.1` + R8 `-keep` rule in `proguard-rules.pro`; activates automatically when `META_HORIZON_APP_ID` is passed) |
| **VRC.Quest.Packaging.1–5** | SDK 34, arm64, install auto, cleartext disabled, head tracking required, OpenGL ES 3.1, prohibited permissions and eye tracking absent | Verified on both signed v0.6.0 APKs with `aapt2`. |
| **VRC.Quest.Display.1** | OS splash screen (`com.oculus.ossplash=true`, `passthrough-contextual`) | **VERIFIED** (`oculusvrArmRelease/AndroidManifest.xml`) |
| **VRC.Quest.Functional / Stability** | Null-safe multi-window/tab lifecycle, clean close semantics (single window, keep only this, close all with confirmation, pop tab, reopen stack), smart tab focus, live window switcher | **IMPLEMENTED** (Patch `0017`, 6 NPE crash fixes, tabs bar live badge refresh) |
| **VRC.Quest.Privacy** | Live HTTPS Privacy Policy URL mentioning Cue | **READY** (`https://labs.nathanielschool.com/privacy`) |
| **Hardware Smoke Test** | Quest 3 launch, WebXR, stereo 180°/360°, ceiling tilt, multi-window close and Vanish trace | The Quest 3 disconnected during the build and was no longer listed by adb. Installation and interactive acceptance are pending. |
