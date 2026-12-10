# Cue for Meta Quest — Meta Horizon Store Submission Package

Prepared for **Nathaniel School of Music** (`music@nathanielschool.com`, Meta Developer Organization: **Nathaniel School of Music**).

---

## 1. Release Summary & Build Identity

| Field | Value |
|---|---|
| **App Name** | Cue |
| **Meta Horizon App ID** | `1534659363060448` |
| **Meta Developer Dashboard URL** | `https://developers.meta.com/vr/manage/applications/1534659363060448/` |
| **Meta Organization** | Nathaniel School of Music (`1528135090379542`) |
| **Package ID** | `com.nathanielschool.cue.quest` |
| **Version Name** | `0.5.0` (`versionCode = 203441848`, Meta Build ID `1535121776347540`, built on Wolvic 1.11 + GeckoView) |
| **Target / Min SDK** | `targetSdk = 34`, `minSdk = 26` |
| **ABI** | `arm64-v8a` |
| **Supported Headsets** | Meta Quest 2, Meta Quest Pro, Meta Quest 3, Meta Quest 3S (`quest2\|questpro\|quest3\|quest3s`) |
| **Signing Certificate SHA-256** | `1b8b3b8164aea249b99fad464485b6b10abdae20296286d38d7ee953e14edb80` (`~/.nsm-keys/cue-quest-android.jks`, macOS Keychain: `Cue Quest Android signing key`) |
| **Meta Store APK (uploaded to `LIVE`)** | `build/quest/out/Cue-quest-MetaStore-v0.5.0.apk` (Meta Build ID `1535121776347540`, IARC Cert `0685f230-1763-8d0d-8520-3fd6c89b7ce2`) |
| **Privacy Policy URL** | `https://labs.nathanielschool.com/privacy` |
| **Website / Support URL** | `https://labs.nathanielschool.com/products/cue` |
| **Support Email** | `music@nathanielschool.com` |
| **Classification** | Immersive 3D / Mixed Reality WebXR Browser (Full VR VRC Track) |

---

## 2. Rebuild Store APK with Meta Horizon App ID (1 Command)

Once you create **Cue** inside the Meta Horizon Developer Dashboard and obtain its numeric **App ID** (found under **API** -> **App ID**), build and sign the official Meta Horizon Store APK so `VRC.Quest.Security.1` (Horizon Platform SDK entitlement verification) is active:

### Local Build (macOS / Linux)
```bash
cd "/Users/nphmacmini/Documents/Claude Code/cue-quest-vr-screen"
META_HORIZON_APP_ID=<YOUR_CUE_APP_ID> ./quest/build.sh
./quest/sign.sh build/quest/out/Cue-quest-unsigned.apk build/quest/out/Cue-quest-store.apk
```

*(For the Firefox ESR 153.8 engine build, also pass `CUE_GECKO_MAVEN=<path-to-geckoview-esr.zip>` or run `.github/workflows/quest-app.yml` with `engine_run=47630041267` and sign the downloaded artifact locally with `./quest/sign.sh`.)*

### Upload via `ovr-platform-util` or Dashboard Web UI
```bash
ovr-platform-util upload-quest-build \
  --app-id <YOUR_CUE_APP_ID> \
  --app-secret <YOUR_CUE_APP_SECRET> \
  --apk build/quest/out/Cue-quest-store.apk \
  --channel RC \
  --notes "Cue v0.4.0 — Spatial Multi-Window Browser, Effortless Tabs & Windows, Cue Shield, Vanish Mode"
```

*(Or upload the signed APK directly via **Meta Horizon Developer Dashboard -> Distribution -> Release Channels -> Upload Build**.)*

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
- **Removed unused/prohibited permissions:** `com.oculus.permission.EYE_TRACKING` removed and `oculus.software.eye_tracking` marked `required=false`; `REQUEST_DELETE_PACKAGES`, `REQUEST_INSTALL_PACKAGES`, and `QUERY_ALL_PACKAGES` strictly absent.

### Data Use Checkup (DUC)
- **User ID / Profile / Friends / IAP:** Not requested (only standard Entitlement Check).
- **Browsing Data:** Stored strictly locally on the user's headset; Vanish mode deletes private storage on exit/sleep/restart; zero telemetry servers or analytics SDKs.
- **Data Deletion:** Users can clear browsing data in Cue Settings or uninstall Cue from Meta Quest; privacy inquiries to `music@nathanielschool.com`.

---

## 6. Meta Horizon Store VRC Audit Checklist (v0.4.0)

| VRC | Requirement | Verification Status |
|---|---|---|
| **VRC.Quest.Security.1** | Horizon Platform SDK Entitlement Check (`Core.asyncInitialize` + `Entitlements.getIsViewerEntitled`) within 10s; graceful exit on failure | **IMPLEMENTED** (`PlatformActivity.java` + `com.meta.horizon.platform.ovr:android-platform-sdk:77.0.1` + R8 `-keep` rule in `proguard-rules.pro`; activates automatically when `META_HORIZON_APP_ID` is passed) |
| **VRC.Quest.Packaging.1–5** | `targetSdk = 34`, `arm64-v8a`, `headtrackingRequired = true`, `eye_tracking required = false`, zero prohibited permissions, no deprecated Quest 1 device target | **VERIFIED** (`app/build.gradle`, `oculusvrArmRelease/AndroidManifest.xml`, `aapt2` audit) |
| **VRC.Quest.Display.1** | OS splash screen (`com.oculus.ossplash=true`, `passthrough-contextual`) | **VERIFIED** (`oculusvrArmRelease/AndroidManifest.xml`) |
| **VRC.Quest.Functional / Stability** | Null-safe multi-window/tab lifecycle, clean close semantics (single window, keep only this, close all with confirmation, pop tab, reopen stack), smart tab focus, live window switcher | **IMPLEMENTED** (Patch `0017`, 6 NPE crash fixes, tabs bar live badge refresh) |
| **VRC.Quest.Privacy** | Live HTTPS Privacy Policy URL mentioning Cue | **READY** (`https://labs.nathanielschool.com/privacy`) |
| **Hardware Smoke Test** | On-headset Quest 3 verification of v0.4.0 tabs/windows + Universal Menu + entitlement build | **PENDING** (no Quest 3 connected via USB during this session; verify on headset before pressing final Submit for Review) |
