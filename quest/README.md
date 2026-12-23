# Cue for Meta Quest

Cue's browser for the Quest 3: ordinary sites, big-screen video, WebXR and 180°/360° video,
with Vanish and Cue's shield (ads, trackers, malware and phishing) working the same way as on the
Mac, Windows and Linux.

## Cue Quest 0.9.0 · signed, not yet tried on a headset · 23 December 2026

Patch 0023. VR and AR video from any website, your own films, and one library for both. No new permission, the same package and the same signing key. The Store build and listing are untouched.

It also holds everything 0.8.2 fixes: leaving a film no longer closes Cue, the shield is not lost, and Vanish leaves neither a site's icon on disk nor addresses in the log (see that section on the 0.8 branch, `claude/cue-quest-0.8.1`).

### Watch in VR

- A page with a video Cue takes for VR gets one button on the video: **Watch in VR**, with the shape it will use (180° 3D, 360°, Fisheye 3D, AR 3D and so on). **Save**, beside it, keeps the video in the library. **More** opens the chooser of 0.8.0 with every other control. On any other video the button comes when the pointer is on it.
- A video with an address of its own (https MP4, WebM, HLS or DASH) goes to the app's player. A video the page puts together itself, as YouTube does, is shown by the page over WebXR. Both have the same controls in front of the viewer.
- The controls show play and pause, a time line, back 10 and forward 30 seconds, sound, shape, which colour to cut out, lying down, recentre, the room, Save and close. A trigger or a pinch brings them and they go after 4 seconds. With them away a trigger no longer pauses the film. The sticks work as before.
- The shape comes from the file's own marks (st3d, sv3d, Apple's vexu, Matroska's), then what the site says, then the name, then the size of the picture. What somebody chooses is remembered for that website, or for that file. An unknown mark is left alone.
- YouTube gives this engine its 360° videos whole, in one eye. It gives VR180 only as a flat 2D copy, and Cue shows that flat and says **2D version**. So does Apple's spatial video, of which only one eye is shown.
- A film marked `_alpha`, or one with green, blue or black cut out, shows the room behind it by itself where the headset can. The room goes back to what it was afterwards.
- Pages with a VR button of their own keep it. Sites with protected video stay with their own player.

### VR Library

- Open it from the New Tab page, the menu or the library panel. Its sections are Continue watching, Saved videos, My VR sites, Recently added files, 180°, 360°, 3D, AR and passthrough, Films, Favourites and one for each folder. Empty ones are not shown.
- A saved video is the address of its page with the title, a small picture, the shape and the place. The address of the video file is never kept, because such addresses expire and can carry private keys. Opening it opens the page, with the button ready.
- **Add to My VR sites** is in the menu.
- Films come from folders chosen in Android's own chooser, which also reaches USB drives. Cue only reads them. MP4, M4V, MOV, MKV, WebM and TS.
- Where a film was left is kept, except in its first 30 seconds and last 2 %. With history off, or in Vanish, nothing about watching is written. **Remove history** clears it, and the shapes chosen on websites, and keeps favourites and saved videos.
- A web page cannot open the library, read it or start a file. All a page's copy of Cue's script can ask about is its own address.
- `quest/vr-media/send-to-quest.sh <files or folders>` copies films over USB into `Movies/Cue VR`, sorted by shape. It writes only to a Meta headset, skips what is there, checks each copy and deletes nothing.

### Into VR and out again

Every way out ends in one place in the app (`cueStopCinema`) and one in the page's script. The page is told where the film was, whether it played and why it stopped. Other tabs with sound wait while a film fills the view and go on afterwards. After the headset was taken off, everything waits.

| Test | What it covers |
|---|---|
| `quest/test/vr-page-gate.js` | The page's side in Chromium and in Firefox, with a stand-in headset: ten times by the app's player, ten times by WebXR, out by the bar, Back, the site, the end, an error, sleep and a lost picture |
| `quest/test/vr-gate.js` | The app itself over the cable, in the audit copy: the same, with real presses, a second tab with sound and a tab closed in the middle |
| `quest/test/run.sh` | Every order in which a window can be drawn, drawn again, dropped and shut down, shapes, marks, sections, addresses, resuming, and that the app and the copying script sort alike |
| `CueVrLibraryTest` | The library and the controls drawn from their real layouts, Vanish, history off, saved videos and sites |

`CUE_AUDIT=1` builds the audit copy, an app of its own (`…quest.audit`) that a computer on the cable may drive. `quest/audit` is added to that copy and the flat one only, and the build stops if it is found in the real app.

### A crash that was there before

The renderer asks the app to say when a window has been drawn. A window that shows the New Tab page and then a website said so twice, and the second time ran a function that had been freed: Cue closed, now and then, as the first page opened. It is in the browser Cue is built on, so 0.7.0 and 0.8.0 have it too. Seen on a Quest 3 on 23 December 2026 in one run of two. The renderer now keeps those functions itself, hands out numbers and runs each one once (`CueCallbacks.h`).

### Left for 0.9.1

Both eyes of Apple spatial video, cube maps (`cuv`), and moving website tiles.

## Cue Quest 0.8.0 · signed, not yet tried on a headset · 23 December 2026

Patches 0021 and 0022. The headset was not connected while this was made, so everything here is proved by building it, by tests on a computer and by using a flat copy of it in an Android emulator, never by wearing it. The Store build and listing are untouched.

### Tabs: just for now, or kept

- Every tab you open is **just for now**. These sit in one strip above the page. A tab clears 24 hours after it was last used.
- **Keep** (the pin on the tab) moves it to the **kept** list, a panel joined to the left edge of the window. Kept tabs stay until closed. The clock on a kept tab, or **Just for now** under the list, sends it back, and its 24 hours start then.
- A tab showing in a window, or one playing video, is never cleared while Cue runs. A headset clock set before 2020 clears nothing. Cleared tabs can be reopened from the menu, unless history is off.
- Tabs already open in 0.7.0 all become kept.
- Vanish tabs are neither kind, are never saved, and show in the strip only while Vanish is open. Vanish and the shield are otherwise unchanged.
- Both bars are children of the window, so they move with it. The bar under the window holds back, stop while loading, the address, new tab, all tabs, close, Vanish and the menu. Forward, reload, home, bookmarks, downloads, new window, reopen, End Vanish and settings are in the menu. **Show window controls** there brings back the 0.7.0 cockpit bar and the tray until Cue is closed.
- Each tab shows its site's logo, or the site's first letter until there is one.

### Keyboard

It now opens in one fixed place, centred below the window and clear of the address bar, and stays there while you type. Point and pinch, or point and pull the trigger. **Finger typing** is a switch, off at first: open **Keyboard** on the keyboard's top row. A fingertip has no surface to stop it and the hand tracking is only good to some millimetres, so pointing is the dependable way to type.

What was wrong in 0.7.0 (line numbers are in Wolvic with patches 0001-0020):

| Where | Fault | Now |
|---|---|---|
| `BrowserWorld.cpp` 1113-1151 | A fingertip within 8 cm of the keys took over from the ray, and pinches were then ignored | A finger is the pointer only within 3.5 cm of the keys; otherwise the ray and pinch work |
| `BrowserWorld.cpp` 1116-1131 | Pressed at 8 mm and let go at 14 mm, so a trembling finger typed twice | Presses at 4 mm, lets go at 18 mm, and must lift 22 mm before the next press |
| `BrowserWorld.cpp` 1213-1244 | A pinch turns the hand, so the ray slid to the next key, or off the keys and the letter was lost | If the hand was still, the press goes back to where the ray was 90 ms before (2 degrees at most, less than one key). A pointer that moved to another key is taken where it is. The press then holds there until it is let go |
| `BrowserWorld.cpp` 556-590, 523-549 | The keyboard followed the head after 2 seconds, and opened at whatever angle the head was | Fixed to the window. Following is a choice, and never happens mid-typing |
| `BrowserWorld.cpp` 593-985 | Finger gestures, A/X, stick click and grip chords stayed live while typing | They wait while the keyboard is open. B/Y still goes back |
| `MotionEventGenerator.java` `dispatch` | A second hand pressing before the first let go lost a letter. A position in a list was compared with a device number | Each press finishes in order |
| `CustomKeyboardView.java` 251-253, 1187-1197 | A press over 0.4 s became a long press and dropped the letter. Backspace ran at 20 a second | 0.85 s, and 12 a second after 0.6 s |
| `CustomKeyboardView.java` 1340, 1396-1400 | A disabled key never let go. A stale repeat swallowed the next letter | Both end with the press |
| `KeyboardWidget.java` 602-628, 2024 | It stayed connected to the previous window or tab, so letters went to the wrong place or nowhere | It leaves the old one fully before joining the new one |
| `KeyboardWidget.java` 715-770, 1900 | A page moving focus closed and reopened it, or reset shift and layout in the middle of a press | It waits 0.25 s before closing, and a change of text resets nothing |
| `KeyboardWidget.java` 1923-1938 | Every time the page reported its cursor, the keyboard set it there again. The report comes late, so quick typing came out in the wrong order ("exaplem") | The report changes nothing |
| `KeyboardWidget.java` 411 | Touching a gap between keys closed it | Gaps do nothing |
| `SessionState.java` | "A field is open" was saved, so a restored tab opened the keyboard for no field | Never saved, and ignored in older files |

A Bluetooth keyboard still goes straight to the field, and reconnects after a change of tab.

### Whose app it is

Patch 0002 had put Cue's name in place of Wolvic's inside the credit itself, so the first-run licence and privacy pages said Cue was built "from Cue by Igalia" and was Igalia's trademark. They now say: made by Nathaniel School of Music, built on Wolvic by Igalia under the Mozilla Public License 2.0, Wolvic is a trademark of Igalia, and Cue is not made or endorsed by Igalia, Mozilla or Meta. "Wolvic" as this app's own name is also gone from the certificate warning page and the Japanese, Korean, Tamil and Chinese words, and the home page choice named wolvic.com now says google.com, which is what it opens. `quest/test/wording.py` keeps it so.

Not changed: the background called City, which is the one a new install starts with, has billboards showing a wolf's head like Wolvic's logo. It is a picture inside Wolvic's own files.

### New Tab page

Its card was 860 dp wide (908 with its margins) whatever the window was, and a window is 800 dp wide unless it is resized. So 54 dp was cut from each side of the card, on the headset as much as in the flat copy: a window's own pages are laid out at its width in dp times the display's density, and so is the card, so the density cancels out. The card, the sites and the experiences now fit the window. Below about 700 dp the account and search buttons go under the title and the search box. `CueStartPageTest` lays the page out at every width a window can have, 400 to 1200 dp, at three densities, growing and shrinking the same page.

### Checks

Shield parity passed 75/75 and the ten cinema checks passed. Patches 0001-0022 apply in order to the pinned Wolvic. `quest/test/run.sh <patched Wolvic>` tests the app's own files without Android: when a key counts as pressed (26 checks), which tabs clear and when (19), where the keyboard sits (85) and two-handed typing (8). The same two-handed test fails on 0.7.0's code. Run the app workflow with `tests` on to repeat them, together with Wolvic's own tests of saved tabs, which now cover a tab saved by an older Cue, and to draw the tab bars and the New Tab page from their real layouts.

The same source built flat (the workflow's `flat` option) was used in an Android emulator, at about 25 frames a second: tabs saved the way 0.7.0 saves them came back as kept, a just-for-now tab last used 25 hours earlier was gone after a restart, Keep and Just for now moved a tab both ways, both bars stayed joined to the window, and the keyboard opened clear of the field, closed on a change of tab and typed into the address and into a page's own search box. That run found four faults, now fixed: the kept list was not drawn after a restart, a quick hop to a key close by typed the one before, and quick typing in a page came out of order, which 0.7.0 does too; the fourth was only in the flat copy. Letters are lost there when the gap between two presses is shorter than one of its frames. It has no hands, controllers, stereo or OpenXR, so none of this shows how the headset behaves.

The signed 0.7.0 headset file was updated to this signed file in the emulator with `install -r`, holding 169 files of real browser data (saved tabs, bookmarks, cookies, settings, a pinned site): every file was byte for byte the same afterwards. Neither headset file can start there, because there is no OpenXR. So the flat copy built from the same commit was started on the same data, with the tabs saved the way 0.7.0 saves them: all three came back as kept, and the bookmark, cookies and pinned site were there. The New Tab page fitted at the usual size, and after making the window smaller twice and larger again.

Built from commit `e8a4acb` in run `51287667924` (flat copy: `51287689328`) with the engine from run `47630041267`: version code `203444001`, no Meta entitlement ID, so for installing by cable and not for the Store. Signed APK SHA-256 `e1946a85e5551a229d34446b2b524de97560a5c6a8710102b26363903dd696e7`, with the same certificate as 0.7.0. It replaces version code `203444000`, which was never installed on a headset.

### Only somebody wearing the headset can confirm

Whether the keys are comfortable to reach and read, whether pinches land on the right letter, finger typing, how the strip and the kept list look beside a real page, a Bluetooth keyboard, and that logins, bookmarks and open tabs are all there after the update.

## Cue Quest 0.7.0 · installed on Quest 3 · 13 December 2026

The Quest-only source is [585066c](https://github.com/jasonzacmusic/cue/commit/585066c17f20653d4aa49128cca29858e3c310a1). The headset and Store variants share the same source and GeckoView engine. Only the Store variant includes the Meta entitlement ID. Both use the existing package name. The Quest changes leave desktop Cue untouched.

- Confirm before closing a tab, multiple selected tabs, windows, or an entire Vanish session. If the selection or focused window changes during a confirmation, Cue cancels the close. The automatic sleep privacy policy still applies.
- Start with a single centered window. Use **Windows** to see counts and choose a title, **Next win** to cycle across modes, and **Arrange** to position windows independently. Cycling can reveal a hidden Vanish session. Choose **End Vanish** before sharing a headset.
- **+ Tab** and **+ Vanish** focus the address field. Drag **Move** or the keyboard preview strip using a trigger or pinch. **Mini**, **Full** and **Fit** control the keyboard.
- **Devices** puts the available audio output, volume, mute, Bluetooth and Wi-Fi shortcuts, controls guide, library and privacy settings together. Quest controls pairing. Use **History off** to stop adding visits and recently closed items. **Remove history** leaves cookies, bookmarks, open pages and downloads in place.
- **Watch VR** selects native playback for eligible HTTPS sources and WebXR for accessible video. Protected video keeps the site player. Check the format chip for projection and eye packing. **Native · Auto** adapts HLS and DASH. Tap it before playback for 35, 15 or 6 Mbps video track preferences. Individual files, DRM and site-controlled streams may lack alternate renditions. High resolution depends on source, codec and decoder.
- Guard VR transitions and stale callbacks, retain the native surface reference, check tracked joints, bound WebGL uploads and handle graphics context loss. These changes address possible crash paths. A native crash was observed on 0.5.1, but the available trace did not identify a conclusive cause.

### Controls

| Task | Hands | Controller |
|---|---|---|
| Select and drag | Thumb + index, or fingertip on keyboard | Trigger. Tilt stick during a drag for depth |
| Change tab | Thumb + middle flick left or right | Grip + stick sideways |
| New tab in current mode | Thumb + middle flick up | Grip + stick up |
| Next window | Thumb + middle flick down | Click stick or grip + trigger |
| Address | Double middle pinch | Tap A or X. Hold for voice search |
| Vanish | Hold thumb + little finger for one second | Grip + B or Y |
| Resize | Spread two middle pinches. Push or pull together for window distance | Hold grip + A or X and tilt vertically. With two controllers, spread both grips |
| Layout | Ring pinch up. Flick sideways to move a window to another slot | Tap grip + A or X |
| Park or close | Use the window controls | Grip + stick down briefly to park. Hold for 0.9 seconds for a close prompt |
| Back and recenter | Select the visible controls | Tap B or Y for Back. Hold to recenter |

Resize targets a visible keyboard first. In native video, use the trigger for play or pause, stick for zoom and pan, click for recenter, and Back to return. Grip + stick adjusts tilt and convergence on the left or lens distortion and height or tilt on the right. WebXR uses site controls where available. Without an overlay, select toggles playback, squeeze exits and stick click recenters.

### Checks

Both Android builds passed. Shield parity passed 75/75. Run `node --test quest/test/cinema.test.js` for ten projection and packing checks. Chrome tests exercised the quality and eye controls, fallback for a denied native request and unavailable XR runtime, simulated WebGL context loss and recovery, and four simulated stereo sessions with 40 eye draws. These checks do not certify headset rendering, Bluetooth pairing, protected services or maximum video rates.

### Quest 3 verification

The normal signed update installed over 0.5.1 and its installed SHA-256 matched. Five local WebXR sessions rendered a synthetic video texture to both eyes for 180 XR frames each, then exited normally. Sources included 180° mono and 360° side by side. The heaviest input was a short upscaled 8192 × 4096 HEVC clip encoded at 60 fps. The browser reported 5 dropped frames of 289 total. This does not establish sustained performance, native-player playback, adaptive throughput or compatibility with protected services. No new Cue crash was observed, including on relaunch. Physical hand and controller interactions, retained logins and audio pairing still need interactive acceptance.

Meta’s automated malware and security checks passed on the [Store build](META-STORE-SUBMISSION.md). Meta verified the organization and accepted the build and listing for review on 13 December 2026. Public release requires approval and a separate release action.

## Cue Quest 0.6.0 candidate

Patch 0019 uses the pinned Wolvic source and GeckoView ESR 153.8.0esr with Igalia's WebXR patches. Meta Horizon RC has Cue 0.6.0, build `1535275302998854`, which passed Meta Malware Review and Security Vulnerability Review. Production remains on 0.5.1, build `1535148256344892`, which passed Meta Malware Review and Security Vulnerability Review.

- **Cinema** offers ten projections. **Enter immersive** uses the two WebXR eye views. **Screen Fullscreen** keeps the browser canvas. **Wolvic VR** opens the existing player, including for sites that restrict access to video pixels.
- **Optics** has tilt, lying-down tilt, zoom, barrel correction, eye swap, virtual screen IPD scaling, convergence, and optional GPU convergence stabilization in the web renderer. In immersive mode without a web overlay, use the left stick for tilt and convergence, the right stick for zoom and barrel, Select for playback, and Squeeze to leave.
- **MR Key** has green, blue, black, alpha-packed and a canvas **Eyedropper**. Pick the color before entering immersive mode. Color passthrough requires runtime support.
- **Playlist** opens from the video chooser, or from the pill revealed at the upper left when a page has no large video. It opens public DeoVR JSON with scenes, nested video details, encoding choices and time markers. The WebGL player requires a compatible codec and access to the video pixels.
- **8K Native** hands an unprotected direct HTTPS video or HLS stream to Media3 and the headset's hardware decoder. Use Back to return to the browser. Frame rates and supported formats depend on the headset and source.
- **Headset files** opens the Android picker in Movies with a transient read grant. It can open SMB or DLNA media exposed by an installed file provider. HTTPS DLNA media links can be opened from the playlist drawer. Cue does not discover DLNA servers or mount SMB shares itself.
- **Windows** has Move tab to Left, Center and Right. A tab in the destination switches places with the active tab. **Find tab** appears with six or more tabs and searches the current browsing mode.
- Wing headers provide separate volume and mute controls with position-dependent audio for compatible HTML media. Global mute overrides the window mix. The controls and search query are kept for the current session.

The Store and sideload APKs are signed. Build codes, hashes, signing identity and delivery checks are in [the Store submission record](META-STORE-SUBMISSION.md). Use the space-free Wolvic build directory and the verified engine artifact from run `47630041267`. The [headset trace harness](test/device-test.sh) uses a separate audit package for its normal-session control and Vanish wipe.

### What 0.2.1 changed from 0.2.0
- **Storage Access** (embedded sites using their own cookies on another site's page) was granted
  to every site, in every tab including Vanish. Now: normal tabs only, and only for embedded
  sign-in providers (Google, Apple, Microsoft, Meta, GitHub).
- **Headset sleep** ends Vanish on Android's screen-off broadcast. 0.2.0 checked only in `onStop`,
  where the screen can still read as on, so the wipe could silently not happen.
- **Clipboard**: Android 10+ will not let a background app read the clipboard, so 0.2.0's scrub
  saw nothing and skipped. Now, if Cue cannot read it when Vanish ends, it clears it; and if the
  app dies with Vanish open, the next start clears it.
- **Gestures**: the pinky hold is 1 second with the other fingers clearly open (was 0.55 s, any
  hand shape). A gesture or Grip+B/Y opens Vanish at once, but asks before closing it, since
  closing loses every Vanish tab. Grip + stick-down close-tab needs 0.9 s. Removing a custom Cue
  Circle asks first.
- **Shield**: a host a list drops (cleaned up or a false alarm) stops being blocked at the next
  refresh; 0.2.0 kept every host forever. A malformed link no longer makes the shield throw.

### What 0.5.0 adds (patch 0018 + upgraded `vrscreen.js` — Pro VR Cinema, MR Chroma-Key, Ceiling Mode & Mute All)
- **Pro VR Cinema & MR Entertainment Engine (`quest/shield/src/vrscreen.js`, 100% local & Vanish-safe):**
  - **10 GPU projections** in one WebGL shader: Flat, 3D SBS, 3D TB, `180°`, `180° 3D`, `360°`, `360° 3D`, **Fisheye `180°`** (`MKX200`/`VRCA220`), **Fisheye `180° 3D`**, and **YouTube EAC `360°`**.
  - **Optical Comfort drawer (`⚙ Optics`, HereSphere-inspired):** 1-tap `🛏 Lying Down` (`+38°` overhead tilt), Pitch/Tilt (`−80°` to `+80°`), Lens/Barrel Scale (`0.75×`–`1.30×`), Eye Swap (`L ↔ R`), Stereo Horizontal Shift, and Brightness/Contrast/Saturation sliders.
  - **Mixed Reality Passthrough Keying (`🎭 MR Key`, DeoVR-inspired):** Real-time GLSL Green Screen, Blue Screen, Black Luma, and Alpha-Packed (Right-Half Alpha) transparency with Threshold, Softness, and Despill sliders so video subjects appear in Quest 3 passthrough.
  - **Open `deovr.json` auto-detection:** Reads `<link rel="deovr">` and DeoVR JSON metadata (`screenType`, `stereoMode`, `is3d`) to auto-select the right VR projection.
  - **Playback Power Tools (`⏱ Loop/Speed`):** A–B Loop (`Set A` / `Set B` / `Clear Loop`), Speed (`0.5×`–`2×`), `−10s`/`+10s` skip, and Mute.
- **Beyond-Browser Spatial Cockpit Controls (Patch `0018`):**
  - **1-tap `🛏 Lying` Ceiling Tilt** in `☰ More` tilts the entire browser rig `+36°` overhead for effortless browsing/cinema flat on your back in bed.
  - **1-tap `🔊 Mute` / `🔇 Muted`** browser-wide mute across all open tabs and windows (both normal and Vanish).
  - Removed unused `oculus.software.eye_tracking` `<uses-feature>` (`tools:node="remove"`), passing Meta's `ovr-platform-util` validation cleanly.
- **Status (10-Dec-2026):** `test:shield` 75/75 passed; Meta Store APK (`versionCode 203441848`, App ID `1534659363060448`) uploaded to Meta Horizon Store `LIVE` channel (`Build ID 1535121776347540`); sideload APK (`versionCode 203441851`) installed and smoke-tested live on Quest 3 (`pid 15487`, zero crashes).

### What 0.4.0 adds (patch 0017 — Meta Horizon Store VRC compliance & Pro Tabs/Windows)
- **Meta Horizon Store VRC compliance:**
  - `targetSdk = 34`, `headtrackingRequired = true`, `oculus.software.eye_tracking` marked `android:required="false"` (drops unused `EYE_TRACKING` permission so Quest 2/3/3S are never blocked), drops deprecated Quest 1 from `com.oculus.supportedDevices` (`quest2|questpro|quest3|quest3s`), adds `com.oculus.ossplash=true` (`passthrough-contextual`), fixes `cue://com.nathanielschool.cue.quest` deep link and store intent.
  - Integrates Meta Horizon Platform SDK (`com.meta.horizon.platform.ovr:android-platform-sdk:77.0.1`) with async `VRC.Quest.Security.1` entitlement verification in `PlatformActivity.java` (activated automatically when `META_HORIZON_APP_ID` is passed to `quest/build.sh`; skips cleanly for sideload builds) plus R8 `-keep` rules in `proguard-rules.pro`.
  - Complete Meta Horizon Store artwork suite in `quest/meta-store-assets/` and submission brief in `quest/META-STORE-SUBMISSION.md`.
- **Effortless tab-to-tab & window-to-window switching:**
  - Upgraded horizontal tab bar (`64dp` height, `192dp` tab width, `16sp` bold active title, `44dp` close hit target) with live `[C]`/`[L]`/`[R]`/`[FL]`/`[FR]` window-slot badges refreshed across every window transition.
  - Smart tab selection: clicking a tab already displayed in another window focuses that window (unhiding its wing if hidden) instead of silently swapping pages.
  - Top bar adds 1-tap `◀` / `▶` Prev/Next Tab and `⇄ Next win` pills alongside `＋ Tab`, `🗂 Windows (N)`, `● Follow`, `☰ More`, `End Vanish`, and `✕ Close`.
  - Expanding `🗂 Windows` opens a 2-row drawer: a **Live Window Switcher** with tappable pills for every open window by slot and live page title, plus **Window & Close actions** (`＋ Window`, `↗ Pop tab`, `↶ Reopen`, `Keep only this`, `✕ Close all`, and Vanish controls).
- **Predictable tab vs. window close logic & crash fixes:**
  - Closing ONE window (`✕ Close`) closes only that window and keeps all other open windows intact (promoting the next window if Center closes; opening fresh Home if the last normal window closes; ending Vanish if the last Vanish window closes).
  - Closing the last tab of a secondary window cleanly closes that window while keeping other windows open.
  - `Keep only this` closes all other windows; `Close all` asks for confirmation before clearing all open windows; `Pop tab` detaches the active tab into a new window; `Reopen` restores recently closed normal-mode tabs/windows (up to 12, strictly Vanish-safe).
  - Fixed 6 NullPointerException crash bugs across `Windows.java` and `AbstractTabsBar.java` lifecycle transitions.
- **Status (10-Dec-2026):** Compiled cleanly on macOS (all 17 patches applied cleanly, `test:shield` 75/75 passed), signed with Cue's permanent certificate (`1b8b3b81…edb80`, signed APK SHA-256 `5466493647f5199c83e59c327ce2106bf93d6e5849a1da29f53675b9ad65b994`, `versionCode 203441337`), and passed full `aapt2` Meta Horizon Store VRC manifest/permission audit (`targetSdk 34`, `headtracking required=true`, `eye_tracking required=false`, zero prohibited permissions). Physical Quest 3 hardware smoke test pending (no headset connected via USB during this session).

### What 0.3.3 adds (patch 0016, from Jason's first go with 0.3.2)
- **✕ Close** is always on the bar above the window, also when only one window is open (it was
  hidden then). Closing the last normal window leaves a fresh home page; closing the last Vanish
  window ends Vanish.
- **🗂 Windows** opens one row for normal and Vanish together: ＋ Window, ＋ Vanish window,
  ＋ Vanish tab, Hide Vanish / Show Vanish (n), End Vanish. Hidden Vanish keeps running behind the
  normal windows until it is ended; taking the headset off, the screen going off, End Vanish or
  losing the VPN (when required) still ends it. The two sets are not shown side by side: one is in
  front at a time, and the button flips between them.
- **Pointer**: a small plain ring by default. Wolvic's large hover circle (about four times
  bigger, over the keys being typed) is now "Big pointer" under ☰ More, off unless turned on.
- **Keyboard**: a typing line under the keys shows the last words typed into the field (dots in
  password fields; on screen only, never stored). Finger presses count 8 mm in front of the key,
  let go after lifting 1.4 cm (was 1.8), a held press stays on the key it started on even if the
  finger drifts, a 70 ms guard stops doubled letters, and the default size is 15% bigger.
- App run 48067239814 (engine run 47630041267). Signed APK sha256
  d601953eba7e646b82f2594897953de2ceb8b4b793ec70b7c0811cf22cd4ff74, Cue's certificate. Installed
  on the Quest 3 on 8 Dec. Not yet tried in the headset; the distances are still first guesses.

### What 0.3.1 adds (patch 0014)
- The touch keyboard follows you to a new posture: if it has been more than ~80° out of view for
  2 seconds (sitting up to lying down, turning onto one's side) it comes back in front of the face;
  never while a fingertip is at it. Fit has Follows me / Stays put. Signed APK sha256
  be8778be4dab3e4f844e5811670867d7c9c70a8a798c851cc813c094ea26e748, installed 8 Dec.
- Dark rooms: Horizon OS shows "Finding position in room / Continue without tracking" when its
  cameras cannot see the room. That is Meta's screen, not Cue's; the same cameras track the
  fingers, so finger typing needs some light. Horizon OS has Lying Down Mode (Settings >
  Accessibility > Mobility) for use in bed.

### What 0.3.0 adds (patch 0013)
**0.3.0 status (8-Dec-2026): built in CI (app run 48053065155, engine run 47630041267; compile check
48053064860 also green) and signed on the studio Mac (sha256
173ffc71ee2d6aed79c61f0332635db28a25600cfedea916c23e58023f2d8bf4, certificate 1b8b3b81…edb80).
Installed on the Quest 3 over USB on 8 Dec (over 0.2.1, data kept). Not yet seen running: the
headset was off-head in a dark room, so Horizon OS held the launch at its "Finding position in
room" prompt (screenshot over adb). Nothing below has been tried on a headset; the fingertip distances (press at 6 mm, release at 18 mm) and the default place are
first guesses to tune by hand.**
- **Finger-typing keyboard, for sitting up, lying down, or (rarely) standing.** Cue's keyboard is its
  own (Wolvic's, inside the app; Meta's system keyboard is not used by Cue). With hand tracking, a
  fingertip at the keys points straight into them and pushing the tip through the surface presses
  the key; a press only starts from in front of the keys, so a hand coming up from behind does
  nothing. Controller rays still work. Finger gestures pause while a fingertip is at the keyboard.
- **Near me** (default): the keyboard opens about 42 cm in front of the eyes and 26 cm below the
  line of sight, in the head's own frame at that moment. Lying on your back it floats above your
  chest; on your side it turns with your head; sitting or standing with the head nearly level it
  is kept level. It stays put after it opens (it does not swim with the head).
- **⚙ Fit** (first chip on the keyboard): Bigger / Smaller, Wider / Narrower, Up / Down,
  Closer / Farther, Flatter / Upright, **◎ Here** (bring it in front of you now), Reset, and
  Under window / Near me. Size and place are remembered across restarts. Only those numbers are
  stored; nothing typed is ever stored or learned, in Vanish or out.
- The extras stay: `.com`/`.in`/`.org`/`https://`, Paste & Go, Clear, open-tab chips, a small
  vibration per key (controllers only; hands cannot vibrate).
- **Readable bars.** The bar above the window is one row of big buttons (New tab, Side windows,
  Follow, Views & more, End Vanish, Close window), text 17 dp (was 11.5) and 48 dp targets; the
  five views, +Left/+Right, move, swap, park, size, distance, passthrough and help are under
  **Views & more**. The navigation bar is drawn 1.4× bigger, never narrower than 90% of a normal
  window, address text 18 sp. Removed from it: Wolvic's feedback and What's new buttons and the
  desktop-mode marker (desktop mode stays in the ☰ menu).

## Spatial views, Cue Circles, gestures and controller chords (0.2.0, not yet tried on a headset)

- **Five views** from the bar above the focused window: `1·Front`, `2·Split` (centre + right),
  `3·Studio` (left + centre + right), `4·Cinema` (16:9 screen, dimmed room) and `5·Arc` (five
  windows). Up to five windows at once (Wolvic allows three); a hidden side window pauses drawing.
  `1·Front` follows your gaze outside a ±16° dead zone; `○ Pin` stops that. Note: `1·Front` and
  `4·Cinema` set the window distance and it stays set.
- Hide/show side windows, park the centre window behind you, promote a side window to the centre,
  swap left and right. Bigger move bar, four corner handles and two-handed resize.
- **Cue Circles**: round quick links on the new-tab page (Netflix, Prime Video, JioHotstar,
  WhatsApp, Instagram, YouTube, Gmail, YT Studio, NSM Portal, NSM Apps, plus your own pinned sites).
- **Account containers** (`Personal`, `School`, `Studio`): each has its own cookies and site
  storage, so two Google or WhatsApp sign-ins can be open side by side. History, bookmarks, top
  sites and the shield's site switches are shared across containers, and the chosen container is
  not remembered across restarts.
- Desktop mode is the default user agent; autoplay and DRM prompts default to on. Widevine on
  Quest is certified only for Meta's browser, so protected video may still refuse (see below).
- **Hand gestures** (Quest hand tracking; Cue reads the thumb and the four fingertips):
  index pinch = click/scroll/drag; middle pinch + flick left/right = previous/next tab, down/up =
  hide side windows / park behind, double middle pinch = address bar; ring pinch + flick
  left/right = move window, up = next view; both hands middle pinch = resize and distance;
  pinky pinch held 1 s with the other fingers open = Vanish (asks before closing it).
  The distances are first guesses and need tuning on a headset.
- **Controllers**: stick click = hide/show side windows; A/X tap = address bar, hold = voice;
  B/Y tap = back, hold = recentre; hold Grip + stick left/right = tabs, up = new tab, down = park
  (hold 0.9 s = close tab); Grip + trigger = next window slot; Grip + A/X = next view;
  Grip + B/Y = Vanish (asks before closing). Both grips = resize and distance; opposite grip +
  trigger on a circle = open it in a side window. The keyboard has `.com`/`.in`/`.org`/`https://`,
  Paste & Go, Clear and open-tab chips, with a small vibration per key.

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
- `test/` the headset trace test (`device-test.sh`, `serve.js`, a synthetic test page), the cinema
  tests, and `run.sh`, which tests the keyboard and tab rules on a computer.

## Vanish

What it does:
- Separate private Gecko context: nothing from normal tabs (cookies, sign-ins, storage) is visible
  inside it, and nothing from it reaches normal tabs. Pages, cookies and the cache are in memory only,
  and so are the site icons fetched for its tabs (since 0.8.2; before, an icon was cached on disk).
- What a site stores for itself (IndexedDB, the Cache API) is on disk **while Vanish is open**: Gecko
  encrypts it with a key it holds only in memory, but the folder beside it names the site. It is deleted
  when Vanish ends.
- Closing the last Vanish tab, or choosing End Vanish, ends it: the private windows and sessions are
  destroyed, its thumbnails (kept only in memory) dropped, its site switches forgotten.
- No history, no bookmarks offered, no saved logins, no remembered permissions, no address-bar
  suggestions from history, no "send tab", no installing a page as an app.
- After a crash or a forced stop with Vanish open, that folder is still there until Cue is next
  opened: Gecko's private storage and crash dumps are deleted at every start. The session cannot come back.
- The Java side of Cue, with every library in it, writes nothing to Android's log (since 0.8.2; before, Mozilla's icon
  helper wrote the address of every page there, in Vanish too). `build.sh` stops if a call that does is left.
- `test/vr-gate.js quiet` visits a page, a redirect, two pages that fail, a search and a film in Vanish,
  all with a made-up word in them, then looks for the word in every log buffer, in what Android tells of
  its apps and Recents, and in every file, with Vanish open, ended, Cue closed and opened again. The same
  in a normal tab shows that the search finds it.
- Vanish tabs never come back after a restart; the app always starts in normal browsing.
- The window is marked secure while Vanish is open, which keeps it out of Android's Recents
  thumbnails and ordinary screenshots. Whether Horizon OS's own capture respects that in the
  immersive view is **unverified**.
- Telemetry is never collected (Cue has no telemetry server), and is stopped during Vanish anyway.
- Downloads in Vanish ask first and say that the file stays on the headset after Vanish ends.
- Clipboard: when Vanish ends, the clipboard is cleared if it changed during Vanish, or if Android
  will not let Cue read it at that moment. If the app dies with Vanish open, the next start clears it.
- Typing uses Cue's own in-app keyboard, which keeps no dictionary or history of what is typed
  (it stores only its own size and place). The address bar also asks keyboards not to learn
  (`IME_FLAG_NO_PERSONALIZED_LEARNING`), for any other keyboard Android might bring up.
- When the headset screen goes off (taken off, or put to sleep), Vanish ends. **Unverified on a
  headset**: it depends on Horizon OS sending the screen-off broadcast while Cue is running.
- Embedded sites never get Storage Access in Vanish.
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

The same lists and exceptions as desktop Cue: EasyList + EasyPrivacy, and dangerous sites from
URLhaus (malware), abuse.ch Feodo Tracker (botnet servers, by IP), the PUP list and the phishing
list, refreshed every three days. Each list replaces only its own hosts, so a site a list drops is
unblocked at the next refresh. Until every list has arrived once, a bundled snapshot
(`assets/shield/danger-baseline.txt.gz`, 18,741 hosts) protects a first launch offline. Cue also
catches look-alike addresses (Cyrillic or Greek letters posing as a brand, `google.com@other.site`
links) and disguised downloads (`invoice.pdf.exe`, right-to-left filename tricks). A dangerous page
gets Cue's warning with Go back / Open it anyway. The site switch in the address bar turns the
shield off for one site: kept in normal tabs, forgotten when Vanish ends. Google Safe Browsing is
**not** included: it needs a Google API key and Google's terms, which is Jason's decision.

`node test/shield-parity.js` (or `npm run test:shield`) runs one list of cases through desktop Cue
and the Quest shield and fails if either is wrong or they disagree. It runs in the Windows/Linux
build and the Quest app build.

## Video and immersive

- **VR or Screen (0.3.2)**: point at any big video and a small chooser appears on it.
  `◎ VR` makes the video full screen, where Cue's video bar takes you inside (180, 360, 3D);
  the picture then wraps around you and stays put. `▣ Screen` keeps it on a flat panel that
  Cue's window handles and views move nearer, further, sideways, bigger or smaller, and reshapes a
  VR video so it looks natural there: it shows the part of the 180/360 picture you are looking at,
  drag to look around, `−`/`+` or two fingers to zoom, `Centre` to reset. Shapes: Flat,
  3D side by side, 180, 180 3D, 360, 360 3D (top-bottom), guessed from the picture's shape and the
  page's words, always changeable. It is `quest/shield/src/vrscreen.js`, shipped inside Cue's
  shield extension, so it also works in Vanish and nothing leaves the page. A site that serves
  its video from another address without allowing it (no CORS) cannot be reshaped; Screen says so
  and offers VR. Checked on a desktop browser with a marked 360 test video (8-Dec-2026);
  **not yet tried on a headset**.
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
| Installs (0.2.1, sha256 da615d45…; 8 Dec 2026) | yes | |
| Installs (0.3.0, sha256 173ffc71…; 8 Dec 2026) | yes | |
| Installs (0.3.1, sha256 be8778be…, app run 48055085769; over Wi-Fi adb, 8 Dec 2026) | yes | |
| 0.3.0 finger keyboard (poke, Near me lying down, Fit) and bigger bars, seen in the headset | tried by Jason on 0.3.2: hard to type, Close missing | |
| Installs (0.3.3, sha256 d601953e…, app run 48067239814; over Wi-Fi adb, 8 Dec 2026) | yes | |
| 0.3.3 Close, Windows & Vanish row, plain pointer, typing line | not yet | not yet |
| Starts: OpenXR, Gecko, tab processes, no crash (launched over adb, headset asleep) | yes | |
| Pages drawn in the headset: start page, YouTube plays, 7 tabs (screenshots over adb, wear sensor off) | yes | |
| Netflix, Prime Video (trailer plays), JioHotstar home pages load; signed-in playback | load / not yet | not yet |
| Shield: IDN look-alike (xn--80ak6aa92e.com) shows the warning page | yes | not yet |
| `user@host` links: Gecko drops the user part before the shield sees it; the bar shows the real host | noted | |
| Opens from Library > Unknown Sources by hand | not yet | |
| Trace test (`test/device-test.sh trace`), after closing | not yet (control) | not yet |
| ... after a forced stop and after a restart of the headset | | not yet |
| Second headset user sees nothing | | not yet |
| YouTube flat and full screen, 180/360 mono and stereo | not yet | not yet |
| WebXR enter, exit, pointer back, sleep and wake | not yet | not yet |
| Netflix (and the hand-off to Meta Quest Browser) | not yet | not yet |
| NordVPN (official app) on, off, back on; DNS, IPv6, WebRTC | not yet | not yet |
| Shield: ads, trackers, synthetic dangerous host | CI only | CI only |
