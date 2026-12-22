// Run after replacing assets/shield/easylist-easyprivacy.txt.gz from Ghostery's repository:
//   node scripts/restore-bundled-filters.js
//
// Ghostery ships EasyList and EasyPrivacy beside a dozen other lists, and comments out any rule
// that one of the others also carries:
//   ! [dup] from peter-lowe/serverlist.txt
//   ! ||hotjar.com^$third-party
// Cue bundles only the two EasyLists, so those rules would be missing from a first launch.
// This puts them back. Running it twice changes nothing.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const file = path.join(__dirname, '../assets/shield/easylist-easyprivacy.txt.gz');
const lines = zlib.gunzipSync(fs.readFileSync(file)).toString('utf8').split('\n');
const out = [];
let restored = 0;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].startsWith('! [dup] from ') && (lines[i + 1] || '').startsWith('! ')) {
    out.push(lines[++i].slice(2));
    restored++;
  } else out.push(lines[i]);
}
if (restored) fs.writeFileSync(file, zlib.gzipSync(out.join('\n'), { level: 9 }));
console.log(`${restored} rules restored`);
