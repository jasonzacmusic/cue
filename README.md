# Cue

**The browser for people who make things.** Musicians, teachers, YouTubers, editors, designers.
Free and open source, from [Nathaniel Labs](https://apps.nathanielschool.com) at Nathaniel School of Music.

Cue is built on Chromium (through Electron), so every site works the way it does in Chrome.
On top of that it adds the things creators reach for every day.

## What it does

- **New tabs across the top, favourites on the left.** A page you return to three times can move to the
  sidebar when you leave it. Drag it up to keep it temporary. The arrow keeps a tab on the left.
  Cue returns to an identical open page in the same account and Space. Right-click and choose Duplicate
  for a second copy. Switch to one sidebar or either classic layout under Settings → Tabs.
- **Earlier tabs and recent files** fold away without closing. For timed tabs the default is a day.
  Look in Library → Archived to recover expired pages when history is enabled. Close idle applies
  only to visible passing tabs in this Space. Reopen Closed Tab undoes a manual close.
- **Files beside the page.** A PDF from WhatsApp Web, Gmail or a portal opens next to the chat. Pictures, sound,
  video and text open in the same pane.
- **Pay now.** Open a bill from its reminder, in the right account, with a bar that says which site you are on.
  Cue never fills in or submits a payment. Addresses made to look like a bank's are stopped before they load.
- **A volume knob on every tab.** Hover the speaker on any tab and drag. A tab that is too loud
  comes down without touching the page. Mute and play/pause sit right on the tab, no right-click.
- **One player at a time.** Start a YouTube video and the other tab that was playing pauses.
- **Your accounts, kept apart.** Any number of folders, each with its own Google, WhatsApp, cookies, history,
  passwords and downloads, and its own passcode if you want one. Vanish tabs keep nothing at all.
- **Optional automatic grouping.** Nathaniel School, AI & Subscriptions (with billing pages),
  Google & YouTube, Social, Code. Drag to reorder; collapse a group; mute a group.
- **Split views.** Two side by side, top and bottom, three columns, or a grid of four, with
  synced scrolling.
- **Preview and On Air.** Cue a tab, press TAKE, and it goes to the *Cue Stage* window at 1920×1080.
  Share that window in Zoom, Meet or OBS; the audience never sees you hunting for tabs. Cue can
  also switch OBS scenes for you (obs-websocket).
- **Pop any tab into its own window**, titled `Cue · <page>`, so Zoom's share picker lists it by name.
- **Original sound** for music teaching: turns off echo cancel, noise cut and auto-volume on the mic.
- **Safe share.** Emails, phone numbers, prices and keys blur on the tab that is on air.
- **Search the way creators search.** Type `yt`, `i` (Google Images), `p` (Pinterest), `gh`,
  `c` (Claude) or `gpt` before your words. Right-click any image for Google Lens.
- **Built for AI agents.** A local, token-protected door (port 8813) and an MCP server let Claude
  Code, Codex and other AI tools open tabs, read, click and type, using your logins, without
  touching your private tabs or the tab that is on air. `cue_batch` runs up to 25 steps in one call, and a page is
  read as soon as it is ready. Every call is logged.
- **Ad and tracker blocking** is built in. Idle tabs can sleep to free memory. Archive timing is configurable.
- **Spaces.** Switch projects without changing accounts.
- **Move in.** Choose the destination account, preview a profile or file, then copy. Open pages become
  bookmarks under Imported tabs. History and direct password import are optional. Choose an HTML bookmark
  file, Safari ZIP on Mac with optional history and passwords, or an Apple Passwords or Chrome password CSV.
  Existing entries are kept. Conflicts are listed and skipped. Undo the latest import per account from Move in.
  Delete unencrypted export files after checking the result. Passkeys and verification codes stay with their
  provider. Sign in separately in Cue. The wizard never copies cookies.
- **Passwords** kept with your computer's keychain, per login, with optional auto sign-in per site. Never for Vanish tabs or AI agents.
- **⌘K finds anything.** Tabs in every Space, archived tabs, history, bookmarks, Boards, NSM apps, GitHub repos and commands.
- **Peek.** Alt-click a link to read it in a side panel without leaving your page.
- **Claude and ChatGPT side panel** with your own accounts. Ask about the page you are on.
- **Bills radar and alert tray.** Reads billing pages for due dates and failed cards, warns before you are charged, and gathers notifications in one place. During a live class they are held back.
- **Music kit.** Speed without changing pitch, A-B loop and transpose on any video.
- **Video kit.** Whole-page pictures, tab recording with clean tab sound, GIFs, timestamp links and frame grabs.
- **Designer kit.** Colour picker, palette from any image, font finder, ruler and Boards that keep every image's source.
- **Creator kit.** Thumbnail check, shown the way viewers see it, plus YouTube Studio shortcuts.
- **Downloads bar** along the bottom: open, preview, show in folder or drag a file out. The full shelf is sorted by
  type, with a warning before a big download on a nearly full disk.
- **Vanish tabs** keep nothing on disk and ask before saving a download. The test suite scans the disk to prove it.
- **Kits you can switch off.** Chrome extensions can be copied in from your other browsers.

## Use Cue with Claude Code or Codex

```bash
claude mcp add cue -- node /Applications/Cue.app/Contents/Resources/app.asar.unpacked/bin/cue-mcp.js
```

Or point any MCP client at `bin/cue-mcp.js`. Cue must be running. Tools are named `cue_*`
(`cue_identities`, `cue_tabs`, `cue_open`, `cue_read`, `cue_snapshot`, `cue_click`, `cue_type`,
`cue_screenshot`, …).

## Build from source

```bash
npm install
npm start            # run it
npm test             # in-app test against real sites
npm run dist:mac     # signed Cue.app in build/
```

Choose the installer for your processor. Cue supports Apple silicon and Intel on macOS 13+, and x64 and ARM64 on Windows and Linux. The Windows ARM64 build is for Windows 11. If you already run an x64 build under emulation, install the ARM64 download once to switch architectures.

Windows and Linux builds come from GitHub Actions and are not code-signed yet. The Linux build may
need `--no-sandbox`. For Google sign-in with a device passkey, open the site in Google Chrome from its tab menu. Authentication methods depend on the device and account. The cache cap is per login rather than per site, and
Chrome extensions that rely on Chrome's own toolbar may not work.

## Licence

GPL-3.0-or-later. Copyright Nathaniel School of Music.
