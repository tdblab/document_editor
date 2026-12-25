// Lets the app open without internet after the first visit. Only the app's own files are stored, never documents.
const CACHE = 'document-editor-6';
const FILES = ['./', 'index.html', 'icon.svg', 'manifest.webmanifest', 'css/style.css', 'lib/prosemirror.js',
  'js/zip.js', 'js/shared/ui.js', 'js/docfile.js', 'js/shared/package.js', 'js/shared/charts.js', 'js/math.js', 'js/schema.js', 'js/word/drawing.js', 'js/word/parts.js', 'js/word/review.js', 'js/word/equation.js', 'js/word/extras.js', 'js/word/writing.js', 'lib/harper.js', 'js/read.js', 'js/write.js', 'js/pages.js', 'js/editor.js', 'js/ui.js', 'js/sheets/numfmt.js', 'js/sheets/calc.js', 'js/sheets/functions.js', 'js/sheets/styles.js', 'js/sheets/book.js', 'js/sheets/ops.js', 'js/sheets/condfmt.js', 'js/sheets/grid.js', 'js/sheets/objects.js', 'js/sheets/insight.js', 'js/sheets/app.js', 'js/slides/geom.js', 'js/slides/deck.js', 'js/slides/draw.js', 'js/slides/textedit.js', 'js/slides/present.js', 'js/slides/check.js', 'js/slides/app.js', 'js/shared/recognize.js', 'js/shell.js'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k.startsWith('document-editor') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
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
