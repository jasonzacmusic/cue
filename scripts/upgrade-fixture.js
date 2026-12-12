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
  // This predecessor only visits the local update fixture. Load the real
  // bundled protection without concurrent external list downloads in CI.
  // The candidate remains unmodified, including its production feeds.
  const main = path.join(buildPath, 'src', 'main', 'main.js');
  const app = fs.readFileSync(main, 'utf8');
  const needle = 'shield = createShield({ dir:';
  if (!app.includes(needle)) throw Error('Cannot isolate fixture network');
  fs.writeFileSync(main, app.replace(needle,
    'shield = createShield({ fetchImpl: async () => ({ok:false,status:503}), dir:'));
  const updater = path.join(buildPath, 'src', 'main', 'updater.js');
  const source = fs.readFileSync(updater, 'utf8');
  fs.writeFileSync(updater, source.replace(
    /const (FEED|INTEL_FEED|CROSS_FEED) = '[^']+';/g,
    "const $1 = 'http://127.0.0.1:18132/feed';",
  ));
}

module.exports = { version, prepare };
