# Cue for Meta Quest

Cue's browser for the Quest 3: ordinary sites, big-screen video, WebXR and 180°/360° video,
with Vanish and Cue's shield (ads, trackers, malware and phishing) working the same way as on the
Mac, Windows and Linux.

**Status (6-Dec-2026): built and tested on the Mac and in CI; not yet tested on a headset.**

Current build: Cue for Quest 0.2.0 on GeckoView 153.8.0esr (engine run 47630041267, engine zip
sha256 ed6ab8e4c836bc4050ed1b806dd54428ccd430363b5e2d1cb807d9781c8a73ba; app run 48008539303).
Signed APK sha256 6a65db440a52b512ffaa7a32db8809e32682d271aeaf4ccc5dba461b511ee23f
(audit copy 9428afbb65176d0b42ef096440ddaeaf3f5b76d7228e079525e38dfc6fbb1628), certificate
SHA-256 1b8b3b8164aea249b99fad464485b6b10abdae20296286d38d7ee953e14edb80.
Nothing below the "Proven on a headset" line has been checked on a real Quest yet.

## Spatial Multi-View, Cue Circles, Gestures & Controller Chords (0.2.0)

- **5 Spatial Views + Always-In-Front Smart Follow-Me**:
  - Launches straight in front of your gaze (`1·Front`) with smooth ±16° deadzone Smart Follow-Me (zero reading micro-jitter; glides smoothly in front of you when turning your chair or reclining, and toggles to `○ Pin` in 1 tap).
  - 5 instant presets on the **Cue Spatial Cockpit Bar** above the focused window: `1·Front` (Focus), `2·Split` (Center + Right), `3·Studio` (Left + Center + Right), `4·Cinema` (16:9 theater screen + dimmed room, wings tucked away), and `5·Arc` (5-window panoramic arc: Far-Left, Left, Center, Right, Far-Right).
  - **1-tap Left/Right Wing Hide & Show** (`Hide L`, `Wings`, `Hide R` or Thumbstick Click L3/R3 or Middle-Pinch Flick Down), pausing hidden wing compositors so Cue never lags.
  - **Center-Behind Tab Parking** (`Park` / `Behind (N)`), **1-tap Wing → Center promotion** (`★ To Center`), **Left ↔ Right Swap** (`⇄`), and visible within-window `HorizontalTabsBar` enabled by default.
  - **12x Easier Resize & Distance**: 1-tap `−`/`+` scale and `Near`/`Far` distance buttons, enlarged bottom Move handle (`180dp × 38dp`), enlarged 4-corner + 4-edge drag handles, AND live two-hand / dual-grip 3D stretch-to-resize and push/pull depth.
- **Cue Circles & Multi-Account Containers**:
  - Signature circular quick-links on the Spatial Start Deck (`Netflix`, `Prime Video`, `JioHotstar`, `WhatsApp`, `Instagram`, `YouTube`, `Gmail`, `YT Studio`, `NSM Portal`, `NSM Apps`, plus `+ Pin Open Site`), with glowing emerald rings on already-open tabs and long-press / opposite-grip dealing straight into a Side Wing.
  - Isolated GeckoView `contextId` Account Containers (`Personal`, `School`, `Studio`) so separate WhatsApp, Google, and Instagram logins run side-by-side across VR windows.
  - Out-of-the-box Desktop Mode, Widevine EME CDM, and Storage Access SSO permissions for Prime Video, JioHotstar, WhatsApp Web QR, Instagram, YouTube, and Google sign-in.
- **Bare-Hand Finger Gestures (`XR_EXT_hand_tracking` 26-joint)**:
  - **Index + Thumb Pinch**: Click, scroll, type, drag Move bar & Resize handles.
  - **Middle-Finger + Thumb Pinch + Flick Left / Right**: Previous / Next Tab.
  - **Middle-Finger + Thumb Pinch + Flick Down / Up**: Hide/Show Side Wings / Park Center Behind.
  - **Double Middle-Pinch Tap**: Focus Quick URL Bar & VR Keyboard.
  - **Ring-Finger + Thumb Pinch + Flick Left / Right / Up**: Move Window Left / Right / Cycle 5 View Modes.
  - **Both Hands Middle-Pinch Simultaneously**: Pull apart/together to Resize; push/pull to adjust Distance.
  - **Pinky + Thumb Pinch Hold (0.55s)**: Toggle Vanish / Instant Boss-Cloak Exit.
- **1-Controller & 2-Controller Super-Controls**:
  - **1 Controller (Left or Right)**: Click Stick (`L3`/`R3`) = Hide/Show Wings; `A`/`X` Tap = Quick URL, Hold = Voice Search; `B`/`Y` Tap = Back, Hold = Recenter Straight In Front; **Hold Grip + Stick L/R** = Prev/Next Tab (auto-repeats); **Grip + Stick Up** = New Tab + Type; **Grip + Stick Down** = Tap to Park Behind / Hold to Close Tab; **Grip + Trigger** = Cycle Window Slot; **Grip + A/X** = Cycle 5 Views; **Grip + B/Y** = Toggle / Boss-Exit Vanish.
  - **2 Controllers Together**: **Hold BOTH Grips** = Stretch apart to Resize & Push/Pull to set Distance; **Hold Opposite Grip + Trigger Click** on any Circle = Open directly in Side Wing; **Dual-Laser Haptic Typing** with Quick-Domain (`.com`, `.in`, `.org`, `https://`), `Paste & Go`, `Clear`, and live `↹ Open Tab` jump chips on the VR Keyboard.

## Why it is built on Wolvic

| | Meta Quest Browser | Wolvic (Igalia) | Our own Chromium |
|---|---|---|---|
| Can we change it | No | Yes, MPL-2.0 | Yes, years of work |
| WebXR, 180/360 video | Yes | Yes (Igalia's Gecko patches) | Would have to be written |
| Engine security fixes | Meta | Gecko; we pin **Firefox ESR 153.8**, Mozilla's supported branch | Ours to carry |
| Netflix, protected video | Up to 1080p | Widevine is not certified for it on Quest | Same problem |
| Reproducible build for Quest | n/a | Yes, from source (this folder) | n/a |

So: Wolvic's app, on GeckoView built from **Firefox ESR 153.8.0esr** with Igalia's WebXR patches
(`engine/engine.env` pins both, with the source hash). Wolvic's own builds use a Gecko nightly from
June 2026; we do not ship that, because nightlies stop getting security fixes. "Wolvic" is Igalia's
trademark, so the app is called Cue, and Cue is not endorsed by Igalia, Mozilla or Meta.

## What is in this folder

- `engine/` pins and `mozconfig` for the web engine, built by `.github/workflows/quest-engine.yml`.
- `patches/` Cue's changes to Wolvic, one commit each: the name and icon, Google as the search
  engine, Vanish, Cue's shield, and no telemetry. Rebasing onto a newer Wolvic = apply, fix, export.
- `shield/` Cue's shield as a Gecko extension, built from desktop Cue's own lists
  (`assets/shield/easylist-easyprivacy.txt.gz`) and exceptions (`src/main/shield.js`).
- `build.sh` builds the unsigned APK (CI: `.github/workflows/quest-app.yml`). `sign.sh` signs it
  on the Mac with Cue's own key (`~/.nsm-keys/cue-quest-android.jks`, password in the login
  keychain). Never replace that key: Android will not update an app signed with another one.
- `test/` the headset trace test (`device-test.sh`, `serve.js`, a synthetic test page).

## Vanish

What it does:
- Separate private Gecko context: nothing from normal tabs (cookies, sign-ins, storage) is visible
  inside it, and nothing from it reaches normal tabs.
- Closing the last Vanish tab, or choosing End Vanish, ends it: the private windows and sessions are
  destroyed, its thumbnails (kept only in memory) dropped, its site switches forgotten.
- No history, no bookmarks offered, no saved logins, no remembered permissions, no address-bar
  suggestions from history, no "send tab", no installing a page as an app.
- Gecko's private storage folder and crash dumps are deleted at every start, so a crash or a forced
  stop cannot leave a Vanish session to come back.
- Vanish tabs never come back after a restart; the app always starts in normal browsing.
- The window is marked secure while Vanish is open, which keeps it out of Android's Recents
  thumbnails and ordinary screenshots. Whether Horizon OS's own capture respects that in the
  immersive view is **unverified**.
- Telemetry is never collected (Cue has no telemetry server), and is stopped during Vanish anyway.
- Downloads in Vanish ask first and say that the file stays on the headset after Vanish ends.
- The system clipboard is snapshotted on entering Vanish and scrubbed on exit if modified during Vanish.
- The URL bar enforces `IME_FLAG_NO_PERSONALIZED_LEARNING` so keyboards do not learn typed queries.
- Taking the headset off / headset screen sleep (`onStop` when non-interactive) immediately destroys an active Vanish session.
- Vanish downloads omit filename logcat lines, omit Android `DownloadManager` database registration, block Unicode BiDi / double-extension Trojan filenames, and require explicit confirmation for executables/APKs.
- Media is cached in memory only in Vanish; DNS-over-HTTPS is off (the system's, or the VPN's,
  resolver is used); WebRTC shows only the default route.
- **Require VPN for Vanish** (Settings > Privacy): Vanish will not open without an active VPN, and
  ends itself if the VPN drops. This is **not a kill switch**: pages already loaded stay on screen,
  and a request can leave in the moment between the VPN dropping and Vanish closing. Use the VPN
  app's own "always-on, block connections without VPN" setting for that.

What it does not do (say this plainly to anyone):
- It is not anonymity. Sites, your Meta account, your network, your ISP or VPN provider can still
  see what you visit. Signing in to a site in Vanish tells that site who you are, and services such
  as Netflix keep their own history on their servers.
- Horizon OS itself, the system keyboard, casting, screenshots and recordings you take, and the
  Meta account are outside Cue. Cue can only promise what happens inside its own storage.
- A downloaded file is yours to keep or delete; Vanish does not delete it.

## Cue's shield

The same lists and exceptions as desktop Cue (now 10x upgraded across both Desktop and Quest):
EasyList + EasyPrivacy + a bundled offline danger baseline (`assets/shield/danger-baseline.txt.gz`,
18,741 active malware, phishing, PUP/scareware, and abuse.ch Feodo Trojan C2 hosts & IPs so cold
offline launches are protected immediately), refreshed from URLhaus, Feodo C2, PUP, and phishing
lists every three days with per-feed ETag caching, plus RFC 3492 Punycode mixed-script/skeleton IDN
homograph phishing detection, `@`-authority credential-spoof blocking, full redirect-chain download
inspection, Unicode BiDi/RLO and double-extension Trojan executable blocking, and sender-verified
isolated Vanish warning bypasses. A dangerous page
gets Cue's warning with Go back / Open it anyway. The site switch in the address bar turns the
shield off for one site: kept in normal tabs, forgotten when Vanish ends. Google Safe Browsing is
**not** included: it needs a Google API key and Google's terms, which is Jason's decision.

`node test/shield-parity.js` (or `npm run test:shield`) runs one list of cases through desktop Cue
and the Quest shield and fails if either is wrong or they disagree. It runs in the Windows/Linux
build and the Quest app build.

## Video and immersive

- Flat video and full screen: Gecko, as in Wolvic.
- WebXR and 180°/360° (mono and stereo): Wolvic's immersive mode. Leaving it: the Quest's menu
  button, which returns to the browser window.
- **Netflix** in Cue is expected to fail or play in low resolution, because Widevine on Quest is
  certified for Meta's own browser. Cue never tries to get around DRM. On netflix.com Cue offers
  "Open in Meta Quest Browser" and says that Vanish's protections do not come along.

## Proven on a headset

| Check | Normal | Vanish |
|---|---|---|
| Installs (0.1.0, sha256 2f530c61…, Quest 3, Horizon OS UP1A.231005.007.A1, API 34; 7 Dec 2026) | yes | |
| Opens from Library > Unknown Sources | not yet | |
| Trace test (`test/device-test.sh trace`), after closing | not yet (control) | not yet |
| ... after a forced stop and after a restart of the headset | | not yet |
| Second headset user sees nothing | | not yet |
| YouTube flat and full screen, 180/360 mono and stereo | not yet | not yet |
| WebXR enter, exit, pointer back, sleep and wake | not yet | not yet |
| Netflix (and the hand-off to Meta Quest Browser) | not yet | not yet |
| NordVPN (official app) on, off, back on; DNS, IPv6, WebRTC | not yet | not yet |
| Shield: ads, trackers, synthetic dangerous host | CI only | CI only |
