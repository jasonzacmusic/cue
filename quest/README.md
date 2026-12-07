# Cue for Meta Quest

Cue's browser for the Quest 3: ordinary sites, big-screen video, WebXR and 180°/360° video,
with Vanish and Cue's shield (ads, trackers, malware and phishing) working the same way as on the
Mac, Windows and Linux.

## Two faces, one app

- **The flat window (what opens from the Library).** Cue's *own* interface: desktop Cue's
  `src/ui` (index.html, ui.css, ui.js, start.html, the fonts, Vanish's toolbar), copied in at build
  time by `flat/build-ui.js`, in a 2D panel. Each tab is a GeckoView laid over that page exactly
  where desktop Cue puts its page views, and `flat/ui/quest.js` answers `window.cue` the way
  Electron's main process does on the Mac. Folders are Gecko contexts (each its own sign-ins;
  Personal shares the immersive view's), Vanish is its own panel of private tabs, and the shield is
  the same extension as below. Code: `patches/0008` (`app/src/common/gecko/.../flat/`).
- **The immersive view (Wolvic).** Only for WebXR and 180°/360° video. A page that asks for VR,
  the VR button in the toolbar, or "Open in the immersive view" on a tab hands the page across.
  It runs in its own process with its own Gecko on the same profile; the two never run at once
  (whichever starts ends the other, `flat/CueProcesses`), and leaving it reopens the flat window.

Same package (`com.nathanielschool.cue.quest`) and the same signing key as before.

### In the flat window, and not

| In | Not on the Quest (Mac only), hidden rather than faked |
|---|---|
| Folders (add, rename, colour, email, remove), Spaces (all of Settings > Spaces) | WhatsApp tools, Gmail helpers, the agent port, MCP, AI side panel and "drive this tab" |
| Tabs: new, close, pin, Just for now, groups, drag to reorder, rename, mute, duplicate, move to a folder or Space | OBS, the live class, Stage, recording, screenshots to Boards, Boards, Bills and alerts |
| Split view (2, 3, 4 panes, drag the gutters) | Passwords (save, fill, import), Chrome/Safari import, carrying sign-ins from Chrome |
| Address bar, search engines, history suggestions (per folder) | Folder passcodes and Touch ID, sharing sign-ins between folders |
| Find on page, back/forward/reload, full screen, downloads to the headset's Downloads | The music bar, metronome sync, page tools (kits), the updater, Library pages (cue://) |
| Vanish (its own panel), the shield (on/off, per-site, blocked count) | Notifications settings, number keys, Chrome extensions, storage and disk tools |
| Hand-off to the immersive view for WebXR and 180/360 | Camera, microphone, location and notifications for pages (refused for now) |

Settings shows only the rooms that work here: Tabs and sound, Keeping tabs, Vanish, Folders and
accounts, Spaces, What you see, Shield. The handful of desktop-neutral lines in `src/ui/ui.js` that
make this possible read `window.cue.hide`, which desktop Cue never sets.

**Status (6-Dec-2026): built and tested on the Mac and in CI; not yet tested on a headset.**

Current build: Cue for Quest 0.1.0 on GeckoView 153.8.0esr (engine run 47630041267, engine zip
sha256 ed6ab8e4c836bc4050ed1b806dd54428ccd430363b5e2d1cb807d9781c8a73ba; app run 47644893286).
Signed APK sha256 2f530c610da418799c9f2c34432b856cf2f0350908fb2476d21237554c9f3d48
(audit copy 183b222fd722f18f8ade25df7787dabcba5a04391dc2b05bd42c4d93e4c02169), certificate
SHA-256 1b8b3b8164aea249b99fad464485b6b10abdae20296286d38d7ee953e14edb80.
Nothing below the "Proven on a headset" line has been checked on a real Quest yet.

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
  engine, Vanish, Cue's shield, no telemetry, and (0008) the flat window. Rebasing onto a newer
  Wolvic = apply, fix, export.
- `flat/` the flat window's web side: `build-ui.js` makes the `cue_ui` extension from `src/ui`, and
  `ui/` holds the shim (`host.js` the port to the app, `quest.js` the main window, `quest-vanish.js`
  Vanish, `quest.css` what is hidden, `xr.js` the VR hand-off in every page).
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

The same lists and exceptions as desktop Cue: EasyList + EasyPrivacy (bundled, so blocking works
from the first page with no download), the Meta/Google/Netflix sign-in and playback exceptions, and
URLhaus malware + phishing host lists fetched from malware-filter.gitlab.io (no cookies, refreshed
every three days, checked on the headset; no page address is ever sent anywhere). A dangerous page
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
