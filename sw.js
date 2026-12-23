// Lets the app open without internet after the first visit. Only the app's own files are stored, never documents.
const CACHE = 'document-editor';
const FILES = ['./', 'index.html', 'icon.svg', 'manifest.webmanifest', 'css/style.css', 'lib/prosemirror.js',
  'js/zip.js', 'js/docfile.js', 'js/math.js', 'js/schema.js', 'js/read.js', 'js/write.js', 'js/pages.js', 'js/editor.js', 'js/ui.js'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(e.request);
      if (fresh.ok) cache.put(e.request, fresh.clone());
      return fresh;
    } catch (x) { return (await cache.match(e.request, { ignoreSearch: true })) || Response.error(); }
  })());
});
