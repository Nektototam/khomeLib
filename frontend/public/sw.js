// Network-only worker. Chrome needs a fetch handler before it will install
// the site on a home screen. API requests and SSE streams bypass the worker.
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return;
  }

  try {
    const requestUrl = new URL(event.request.url);
    if (requestUrl.pathname.startsWith('/api/')) {
      return;
    }
  } catch {
    return;
  }

  event.respondWith(fetch(event.request));
});
