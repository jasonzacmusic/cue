// Build an older, unpublished app with a loopback-only feed for native CI acceptance.
const fs = require('node:fs');
const path = require('node:path');

const version = process.env.CUE_UPGRADE_FIXTURE;
if (version && !/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Invalid fixture version');

async function prepare({ buildPath }) {
  const packageFile = path.join(buildPath, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(packageFile, 'utf8'));
  pkg.version = version;
  fs.writeFileSync(packageFile, JSON.stringify(pkg));
  const updater = path.join(buildPath, 'src', 'main', 'updater.js');
  const source = fs.readFileSync(updater, 'utf8');
  fs.writeFileSync(updater, source.replace(
    /const (FEED|INTEL_FEED|CROSS_FEED) = '[^']+';/g,
    "const $1 = 'http://127.0.0.1:18132/feed';",
  ));
}

module.exports = { version, prepare };
