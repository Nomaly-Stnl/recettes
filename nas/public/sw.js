// Service worker : met l'appli en cache (hors connexion) et reçoit les partages Android vers Titi-Sti.
const CACHE = 'titi-sti-v15';
const FILES = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== 'titi-inbox').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // Partage reçu (image de carte, fichier, lien, texte) : on le dépose dans une « boîte aux lettres » puis on ouvre l'appli.
  if (e.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      const fd = await e.request.formData();
      const c = await caches.open('titi-inbox');
      const files = fd.getAll('files').filter(x => x && typeof x === 'object' && x.size).slice(0, 50);
      for (const [i, f] of files.entries()) await c.put('inbox-file-' + i, new Response(f));
      await c.put('inbox-meta', new Response(JSON.stringify({
        title: fd.get('title') || '', text: fd.get('text') || '', url: fd.get('url') || '',
        files: files.map(f => ({ type: f.type, name: f.name })),
      })));
      return Response.redirect(new URL('./?inbox=1', self.registration.scope).href, 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  // Réseau d'abord (mises à jour), cache si hors ligne.
  e.respondWith(
    // no-cache : on revalide toujours auprès de GitHub (sinon son cache de 10 min retarde les mises à jour)
    fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
