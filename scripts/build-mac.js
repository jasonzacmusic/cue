// Builds Cue.app for macOS (Apple silicon or Intel), signed with the Developer ID so Gatekeeper trusts it.
// Usage: node scripts/build-mac.js            -> build/Cue-darwin-arm64/Cue.app
// Notarizing happens after, with ~/.claude/skills/nsm-mac-app/scripts/nsm-notarize.sh --no-resign
const { packager } = require('@electron/packager');
const { sign } = require('@electron/osx-sign');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');
const path = require('path');
const fs = require('fs');
const os = require('node:os');
const { execSync, execFileSync } = require('child_process');

const fixture = require('./upgrade-fixture');
const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));

// Cue runs on castLabs' Electron, which carries Widevine. It ships from castLabs' own repo rather
// than electron/electron, so the packager has to be pointed at it. npm already
// pulled the zip into the cache; use that rather than downloading it again,
// because the internet here is paid by the gigabyte.
const arch = process.env.CUE_ARCH || 'arm64';
if (!['x64', 'arm64'].includes(arch)) throw new Error(`Unsupported Cue architecture: ${arch}`);
const usesVMP = process.platform === 'darwin' && !process.env.CUE_NO_VMP;
const enginePath = 'Contents/Frameworks/Electron Framework.framework/Versions/A/Electron Framework';
const engineTemp = usesVMP ? fs.mkdtempSync(path.join(os.tmpdir(), 'cue-engine-')) : null;
const pristine = engineTemp && path.join(engineTemp, 'Electron Framework');
if (engineTemp) process.on('exit', () => fs.rmSync(engineTemp, { recursive: true, force: true }));
const electronVersion = fs.readFileSync(path.join(root, 'node_modules', 'electron', 'dist', 'version'), 'utf8').trim();
const zipName = `electron-v${electronVersion}-darwin-${arch}.zip`;
const cacheRoot = path.join(process.env.HOME || '', 'Library', 'Caches', 'electron');
let electronZipDir = '';
try {
  electronZipDir = fs.readdirSync(cacheRoot).map((d) => path.join(cacheRoot, d))
    .find((d) => fs.existsSync(path.join(d, zipName))) || '';
} catch {}
if (electronZipDir) console.log(`Using ${zipName} from the cache.`);

packager({
  dir: root,
  electronVersion,
  ...(electronZipDir ? { electronZipDir } : {
    download: { mirrorOptions: { mirror: 'https://github.com/castlabs/electron-releases/releases/download/', customDir: `v${electronVersion}` } },
  }),
  out: path.join(root, 'build', fixture.version ? 'upgrade-fixture' : ''),
  overwrite: true,
  platform: 'darwin',
  arch,
  name: 'Cue',
  executableName: 'Cue',
  appBundleId: 'com.jasonzac.cue',
  appCategoryType: 'public.app-category.productivity',
  appVersion: fixture.version || pkg.version,
  buildVersion: fixture.version || pkg.version,
  appCopyright: 'Nathaniel School of Music. Free and open source (GPL-3.0).',
  icon: path.join(root, 'assets', 'icon.icns'),
  asar: { unpackDir: 'bin' },
  afterExtract: usesVMP ? [async ({ buildPath }) => {
    const engine = path.join(buildPath, 'Electron.app', enginePath);
    const expected = arch === 'x64' ? 'x86_64' : 'arm64';
    if (execFileSync('/usr/bin/lipo', ['-archs', engine], { encoding: 'utf8' }).trim() !== expected) {
      throw new Error(`The downloaded Electron engine is not ${expected}`);
    }
    fs.copyFileSync(engine, pristine);
  }] : undefined,
  afterCopy: [...(fixture.version ? [fixture.prepare] : []), async ({ buildPath }) => {
    // The fuses stop another program using Cue's camera and microphone rights by
    // running Cue as a plain script host. Flipping them rewrites castLabs' engine
    // file, and castLabs will only put their Widevine signature on an engine they
    // recognise byte for byte - without that signature Netflix refuses to play.
    // On a Mac the two cannot both be had, and Jason chose Netflix (5 Nov 2026), so the
    // normal Mac build ships with NO fuses flipped. They are flipped here only when
    // CUE_NO_VMP is set (a Mac build that gives up Netflix), or if this script is ever
    // run on a computer that is not a Mac. The Windows and Linux builds flip their own
    // fuses in build-win.js and build-linux.js, without the two asar ones.
    if (process.platform !== 'darwin' || process.env.CUE_NO_VMP) {
      await flipFuses(path.resolve(buildPath, '..', '..', '..'), {
        version: FuseVersion.V1,
        [FuseV1Options.RunAsNode]: false,
        [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
        [FuseV1Options.EnableNodeCliInspectArguments]: false,
        [FuseV1Options.EnableCookieEncryption]: true,
        [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
        [FuseV1Options.OnlyLoadAppFromAsar]: true,
      });
    } else {
      console.log('macOS: leaving the engine untouched so castLabs can sign it (Netflix).');
    }
  }],
  prune: true,
  // Only what Cue runs on goes in. A list of things to leave out let anything else
  // sitting in the folder ride along: on 12-Nov-2026 the studio Mac's checkout
  // produced a 585 MB app that way.
  ignore: (p) => {
    if (!p) return false;
    const top = p.split('/')[1];
    return !['package.json', 'LICENSE', 'assets', 'bin', 'src', 'node_modules'].includes(top) || /\.md$/.test(p);
  },
  extendInfo: {
    NSMicrophoneUsageDescription: 'Websites you allow (Zoom, Meet, YouTube Live) can use your microphone.',
    NSCameraUsageDescription: 'Websites you allow (Zoom, Meet, YouTube Live) can use your camera.',
    NSBluetoothAlwaysUsageDescription: 'Websites you allow can talk to Bluetooth MIDI devices.',
    LSApplicationCategoryType: 'public.app-category.productivity',
    CFBundleURLTypes: [{ CFBundleURLName: 'Web site URL', CFBundleURLSchemes: ['http', 'https'] }],
    CFBundleDocumentTypes: [{ CFBundleTypeName: 'HTML document', CFBundleTypeRole: 'Viewer', LSItemContentTypes: ['public.html', 'public.xhtml'] }],
  },
  // VMP writes into the bundle, so Apple signing must happen afterwards.
  osxSign: undefined,
}).then(async (paths) => {
  const app = path.join(paths[0], 'Cue.app');
  const fwBin = path.join(app, 'Contents', 'Frameworks', 'Electron Framework.framework', 'Versions', 'A', 'Electron Framework');
  // From Electron 41 the packager writes a tamper-check number for the app's own
  // code INTO castLabs' engine file and re-signs it. That makes the engine no
  // longer theirs, and they will not put the Widevine signature on it, so Netflix
  // refuses to play. Put their engine back exactly as it came. Electron simply
  // skips that tamper check when the number was never written, which is also what
  // happens whenever anyone packages a Mac app from a PC. Apple's own signature,
  // further down, still covers the whole app.
  if (usesVMP) {
    fs.copyFileSync(pristine, fwBin);
    console.log("Restored castLabs' engine from the requested architecture.");
  }
  // Netflix refuses a Widevine player that castLabs has not signed. Everything
  // else - every other site, and all of Cue - works without it, so a build may
  // skip it deliberately with CUE_NO_VMP=1 while the castLabs account is still
  // being set up. Never skip it by accident: without that flag a failure here
  // stops the build.
  if (process.env.CUE_NO_VMP) {
    console.log('CUE_NO_VMP is set: skipping castLabs VMP. Netflix will not play in this build.');
  } else {
    console.log('Signing the packaged app with castLabs VMP...');
    // It wants the folder the .app sits in, not the .app: it looks inside for
    // a bundle carrying Electron Framework. Hand it Cue.app and it finds nothing.
    execFileSync('python3', ['-m', 'castlabs_evs.vmp', '-n', 'sign-pkg', paths[0]], { stdio: 'inherit' });
  }
  // Chromium ships every language it knows, about 40 MB Cue never shows. English
  // stays. This happens AFTER castLabs have signed: they will only sign an engine
  // that is theirs byte for byte, and taking anything out of the engine's folder
  // first makes the packager rewrite the engine file itself. Their signature sits
  // in a file beside it and does not mind the languages going later. Apple's
  // signing comes after this and seals whatever is left.
  {
    const res = path.join(app, 'Contents', 'Frameworks', 'Electron Framework.framework', 'Versions', 'A', 'Resources');
    for (const f of fs.readdirSync(res)) { if (f.endsWith('.lproj') && !/^en(_GB)?\.lproj$/.test(f)) fs.rmSync(path.join(res, f), { recursive: true }); }
  }
  if (!process.env.CUE_NO_SIGN) {
    console.log('Signing nested code and the app with Developer ID...');
    await sign({
      app,
      identity: 'Developer ID Application: Jason Zachariah (R3UNCZH45H)',
      optionsForFile: (filePath) => ({
        hardenedRuntime: true,
        entitlements: path.join(root, 'scripts', /Helper/.test(filePath) ? 'entitlements.helper.plist' : 'entitlements.mac.plist'),
      }),
    });
  }
  // A browser that creeps up by a few megabytes every release ends up huge, so growth has to be a decision.
  const BUDGET_MB = 270;
  const mb = Math.round(Number(execSync(`du -sk "${path.join(paths[0], 'Cue.app')}"`).toString().split('\t')[0]) / 1024);
  console.log('built', paths.join(', '), `${mb} MB of ${BUDGET_MB} MB budget`);
  if (mb > BUDGET_MB) { console.error(`Cue.app is ${mb} MB, over the ${BUDGET_MB} MB budget.`); process.exit(1); }
})
  .catch((e) => { console.error(e); process.exit(1); });
