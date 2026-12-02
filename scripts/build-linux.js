// Builds Cue for Linux (x64 or arm64). Not signed.
// Meant to run in CI (see .github/workflows/build.yml); packager downloads the Linux Electron itself.
// Usage: node scripts/build-linux.js          -> build/Cue-linux-x64/Cue
const { packager } = require('@electron/packager');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');
const path = require('path');
const fs = require('node:fs');

const fixture = require('./upgrade-fixture');
const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const arch = process.env.CUE_ARCH || 'x64';
if (!['x64', 'arm64'].includes(arch)) throw new Error(`Unsupported Cue architecture: ${arch}`);

// Cue runs castLabs' Electron (it carries Widevine for protected video), so the engine comes from
// their releases, not Electron's: Electron's own site has no "+wvcus" build and answered 404.
const electronVersion = require(path.join(root, 'node_modules', 'electron', 'package.json')).version;

packager({
  dir: root,
  electronVersion,
  download: { mirrorOptions: { mirror: 'https://github.com/castlabs/electron-releases/releases/download/', customDir: `v${electronVersion}` } },
  out: path.join(root, 'build', fixture.version ? 'upgrade-fixture' : ''),
  overwrite: true,
  platform: 'linux',
  arch,
  name: 'Cue',
  executableName: 'Cue',
  appVersion: fixture.version || pkg.version,
  buildVersion: fixture.version || pkg.version,
  appCopyright: 'Nathaniel School of Music. Free and open source (GPL-3.0).',
  asar: { unpackDir: 'bin' },
  afterCopy: fixture.version ? [fixture.prepare] : undefined,
  prune: true,
  ignore: [/^\/build($|\/)/, /^\/dist($|\/)/, /^\/test($|\/)/, /^\/scripts($|\/)/, /^\/\.git($|\/)/, /^\/\.github($|\/)/, /\.md$/],
}).then(async (paths) => {
  // The fuses stop another program running Cue as a plain script host (and borrowing what the
  // computer lets Cue do), and keep its cookies encrypted on disk. Asar integrity and
  // "only load from asar" stay off: these builds embed no integrity hash, so with them on
  // Cue could refuse to start. The Mac build has no fuses at all; see build-mac.js.
  for (const dir of paths) {
    await flipFuses(path.join(dir, 'Cue'), {
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
    });
    // A running Electron exports CHROME_DESKTOP. On restart its early Linux helpers
    // resolve that desktop entry through GLib, start a thread and abort before they
    // can render the window. Start the new browser like a fresh desktop launch.
    // Keep the established executable name so updaters already in the field get the fix.
    const launcher = path.join(dir, 'Cue');
    fs.renameSync(launcher, launcher + '.bin');
    fs.writeFileSync(launcher, [
      '#!/bin/sh',
      'unset CHROME_DESKTOP',
      'launcher=$(readlink -f -- "$0") || exit 1',
      'exec "${launcher}.bin" "$@"',
      '',
    ].join('\n'), { mode: 0o755 });
  }
  console.log('built', paths.join(', '));
})
  .catch((e) => { console.error(e); process.exit(1); });
