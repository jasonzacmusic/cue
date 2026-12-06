const m = new URL(location.href).searchParams.get('m') || 'cue-trace-missing';
self.addEventListener('install', (e) => e.waitUntil(caches.open(`cue-sw-${m}`).then((c) => c.put(`/sw-${m}`, new Response(m)))));
