// Builds "cue_ui", the built-in Gecko extension that carries desktop Cue's own interface
// (src/ui: index.html, ui.css, ui.js, start.html, the fonts, Vanish's toolbar) into the Quest
// app's flat window, with the small shim that stands in for Electron (quest/flat/ui).
//
//   node quest/flat/build-ui.js <out-dir>
//
// Nothing in src/ui is edited by hand for the Quest: it is copied as it is, and only these
// changes are made to the copies, here, every build:
//   - index.html and vanish.html load the shim (host.js, then quest.js or quest-vanish.js)
//     before Cue's own scripts, and quest.css after ui.css;
//   - every page gets a viewport line, so the panel is laid out at its own width;
//   - start.html's and vanish-start.html's inline script moves to a file beside it, because an
//     extension page may only run scripts from files;
//   - src/main/groups.js (the sidebar's groups) is turned into quest/groups.js.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const CUE = path.resolve(__dirname, '..', '..');
const OUT = path.resolve(process.argv[2] || path.join(CUE, 'build', 'quest-ui'));
const UI_ID = 'ui@cue.nathanielschool.com';

fs.rmSync(OUT, { recursive: true, force: true });
const copy = (from, to) => fs.cpSync(path.join(CUE, from), path.join(OUT, to), { recursive: true });
const read = (p) => fs.readFileSync(path.join(OUT, p), 'utf8');
const write = (p, s) => { fs.mkdirSync(path.dirname(path.join(OUT, p)), { recursive: true }); fs.writeFileSync(path.join(OUT, p), s); };
const once = (s, find, put, what) => {
  if (s.split(find).length !== 2) throw new Error(`build-ui: ${what}: expected exactly one "${find}"`);
  return s.replace(find, put);
};

// ---- Cue's own interface, as it is
for (const f of ['index.html', 'ui.css', 'ui.js', 'beat-grid.js', 'metronome.js', 'start.html', 'vanish.html', 'vanish.js', 'vanish-start.html']) copy(`src/ui/${f}`, `src/ui/${f}`);
copy('src/ui/fonts', 'src/ui/fonts');
copy('assets/mark.svg', 'assets/mark.svg');
copy('assets/logos', 'assets/logos');
for (const f of ['host.js', 'quest.js', 'quest.css', 'quest-vanish.js', 'xr.js']) copy(`quest/flat/ui/${f}`, `quest/${f}`);

// ---- the sidebar's groups, from the desktop's own list
{
  const src = fs.readFileSync(path.join(CUE, 'src/main/groups.js'), 'utf8');
  const mod = { exports: {} };
  const sandbox = { module: mod, exports: mod.exports, require: (n) => { if (n === './presets') return { active: () => null }; throw new Error(`groups.js needs ${n}`); }, URL };
  vm.runInNewContext(`${src}\nmodule.exports.__rules = GROUPS;`, sandbox, { filename: 'groups.js' });
  const rules = mod.exports.__rules.map(({ id, hosts, paths }) => ({ id, hosts, paths }));
  write('quest/groups.js', `// Made by quest/flat/build-ui.js from src/main/groups.js. Do not edit.\nwindow.QUEST_GROUPS = ${JSON.stringify({ list: mod.exports.groupList(), rules })};\n`);
}

// ---- load the shim
{
  let s = read('src/ui/index.html');
  s = once(s, '<link rel="stylesheet" href="ui.css">', '<link rel="stylesheet" href="ui.css">\n<link rel="stylesheet" href="../../quest/quest.css">', 'index.html');
  s = once(s, '<script src="beat-grid.js"></script>', '<script src="../../quest/groups.js"></script>\n<script src="../../quest/host.js"></script>\n<script src="../../quest/quest.js"></script>\n<script src="beat-grid.js"></script>', 'index.html');
  write('src/ui/index.html', s);
  let v = read('src/ui/vanish.html');
  v = once(v, '<script src="vanish.js"></script>', '<script src="../../quest/host.js"></script>\n<script src="../../quest/quest-vanish.js"></script>\n<script src="vanish.js"></script>', 'vanish.html');
  write('src/ui/vanish.html', v);
}

// ---- the panel is the page's own width, at the headset's scale (no 980px desktop page, no zoom)
const VIEWPORT = '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">';
for (const page of ['index', 'vanish', 'start', 'vanish-start']) {
  const p = `src/ui/${page}.html`;
  write(p, once(read(p), '<meta charset="utf-8">', `<meta charset="utf-8">\n${VIEWPORT}`, `${page}.html`));
}

// ---- inline scripts into files
for (const page of ['start', 'vanish-start']) {
  let s = read(`src/ui/${page}.html`);
  const m = s.match(/<script>([\s\S]*?)<\/script>/);
  if (!m) throw new Error(`build-ui: ${page}.html has no inline script any more`);
  if (s.match(/<script>/g).length !== 1) throw new Error(`build-ui: ${page}.html has more than one inline script`);
  write(`src/ui/${page}.js`, m[1]);
  s = s.replace(m[0], `<script src="${page}.js"></script>`);
  write(`src/ui/${page}.html`, s);
}

// ---- the extension's manifest
const version = require(path.join(CUE, 'package.json')).version;
write('manifest.json', JSON.stringify({
  manifest_version: 2,
  name: 'Cue',
  description: "Cue's own interface for the Quest app's flat window.",
  version,
  browser_specific_settings: { gecko: { id: UI_ID } },
  permissions: ['nativeMessaging', 'nativeMessagingFromContent', 'geckoViewAddons'],
  content_scripts: [{ matches: ['<all_urls>'], js: ['quest/xr.js'], all_frames: true, run_at: 'document_start' }],
  // New tabs open on Cue's start page; a web page may link back to it.
  web_accessible_resources: ['src/ui/start.html', 'src/ui/start.js', 'src/ui/vanish-start.html', 'src/ui/vanish-start.js', 'src/ui/fonts/*', 'assets/*', 'assets/logos/*'],
}, null, 2));

let files = 0; let bytes = 0;
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { files++; bytes += fs.statSync(p).size; } } };
walk(OUT);
console.log(`cue_ui: ${files} files, ${(bytes / 1024).toFixed(0)} KB -> ${OUT}`);
