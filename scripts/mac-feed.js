// CI only, after the signed predecessor has updated to this exact notarized package.
// Keep top-level installer fields so Cue 0.8 and earlier can discover this release too.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/main/update-core');
const {version} = require('../package.json');

async function main(dir) {
  assert.equal(process.platform,'darwin');
  assert(['arm64','x64'].includes(process.arch));
  const intel = process.arch === 'x64';
  const name = intel ? 'Cue-Intel.dmg' : 'Cue.dmg';
  const file = path.join(dir,name);
  const notes = fs.readFileSync(path.join(dir,'notes.txt'),'utf8').trim();
  assert(notes && /^\d+\.\d+\.\d+$/.test(version));
  const entry = {
    url:'https://github.com/jasonzacmusic/labs-downloads/releases/download/cue-v'+version+'/'+name,
    size:fs.statSync(file).size, sha256:await core.sha256Of(file),
  };
  const key = core.platformKey('darwin',process.arch);
  const feed = core.signFeed({app:'Cue',version,date:new Date().toISOString().slice(0,10),notes,
    ...entry,platforms:{[key]:entry}},process.env.CUE_FEED_KEY);
  assert(core.verifyFeed(feed));
  assert.deepEqual(core.pickEntry(feed,key),entry);
  fs.writeFileSync(path.join(dir,intel?'cue-update-intel.json':'cue-update.json'),JSON.stringify(feed,null,2)+'\n');
}
main(process.argv[2]).catch(e=>{ console.error(e.message); process.exitCode=1; });
