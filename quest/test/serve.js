// Serves the trace-test page to the headset: node quest/test/serve.js [port]
// The headset reaches it through `adb reverse tcp:8099 tcp:8099`, so nothing leaves the cable.
const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, 'marker-site');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webm': 'video/webm' };
const port = Number(process.argv[2] || 8099);
http.createServer((req, res) => {
  if (req.url.startsWith('/report?')) { console.log('REPORT', req.url.slice(8)); res.writeHead(204); return res.end(); }
  const file = path.join(ROOT, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html');
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    const index = path.join(ROOT, 'index.html');
    if (req.url.startsWith('/?') || req.url === '/') { res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'max-age=86400' }); return fs.createReadStream(index).pipe(res); }
    res.writeHead(404); return res.end();
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'max-age=86400', 'Service-Worker-Allowed': '/' });
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`trace page on http://localhost:${port}/?m=<word>`));
